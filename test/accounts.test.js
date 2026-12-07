import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  discoverAccounts, classifyResponse, createNetworkFetcher, feedUrl, messageUrl, inboxUrl, indexFromGmailUrl,
} from '../extension/src/lib/accounts.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** Build a minimal feed body for a given address. */
const feedFor = (email, count = 0) =>
  `<?xml version="1.0"?><feed version="0.3"><title>Gmail - Inbox for ${email}</title><fullcount>${count}</fullcount></feed>`;

const okResponse = (body) => ({ status: 200, contentType: 'application/atom+xml; charset=UTF-8', body });

/**
 * Fake fetcher driven by a table of index -> raw response.
 * @param {Record<number, {status:number,type?:string,contentType?:string,body:string} | 'throw'>} table
 */
function tableFetcher(table) {
  const calls = [];
  const fetcher = async (i) => {
    calls.push(i);
    const r = table[i];
    if (r === undefined) return { kind: 'signed-out' };
    if (r === 'throw') return { kind: 'error', message: 'network' };
    return classifyResponse(r);
  };
  return { fetcher, calls };
}

test('discovers consecutive accounts and stops at the first signed-out index', async () => {
  const { fetcher, calls } = tableFetcher({
    0: okResponse(feedFor('a@example.com', 3)),
    1: okResponse(feedFor('b@example.com', 0)),
    2: { status: 302, type: 'opaqueredirect', body: '' },
    3: okResponse(feedFor('c@example.com')),
  });
  const r = await discoverAccounts(fetcher);
  assert.deepEqual(r.accounts.map((a) => [a.index, a.email, a.feed.fullcount]), [[0, 'a@example.com', 3], [1, 'b@example.com', 0]]);
  assert.deepEqual(r.stop, { index: 2, reason: 'signed-out' });
  assert.deepEqual(calls, [0, 1, 2], 'does not probe past the stop');
});

test('stops on a duplicate address (Google mapping an unused index onto an existing account)', async () => {
  const { fetcher } = tableFetcher({
    0: okResponse(feedFor('a@example.com')),
    1: okResponse(feedFor('B@Example.com')),
    2: okResponse(feedFor('a@example.com')),
  });
  const r = await discoverAccounts(fetcher);
  assert.deepEqual(r.accounts.map((a) => a.email), ['a@example.com', 'b@example.com']);
  assert.equal(r.stop.reason, 'duplicate');
  assert.equal(r.stop.index, 2);
});

test('login-redirect HTML at index 0 means nobody is signed in', async () => {
  const { fetcher } = tableFetcher({ 0: { status: 200, contentType: 'text/html; charset=utf-8', body: fixture('login-redirect.html') } });
  const r = await discoverAccounts(fetcher);
  assert.deepEqual(r.accounts, []);
  assert.equal(r.stop.reason, 'signed-out');
});

test('HTML served with a non-HTML content type is still treated as signed-out', () => {
  const r = classifyResponse({ status: 200, contentType: 'application/octet-stream', body: fixture('login-redirect.html') });
  assert.equal(r.kind, 'signed-out');
});

test('401 and 403 are signed-out; 429/5xx are errors', () => {
  assert.equal(classifyResponse({ status: 401, body: '' }).kind, 'signed-out');
  assert.equal(classifyResponse({ status: 403, body: '' }).kind, 'signed-out');
  assert.deepEqual(classifyResponse({ status: 429, body: '' }), { kind: 'error', message: 'rate-limited' });
  assert.deepEqual(classifyResponse({ status: 503, body: '' }), { kind: 'error', message: 'http-503' });
});

test('malformed XML is an error, not a sign-out', () => {
  const r = classifyResponse(okResponse(fixture('malformed-truncated.xml')));
  assert.deepEqual(r, { kind: 'error', message: 'parse-malformed' });
});

test('a network error stops discovery with reason error', async () => {
  const { fetcher } = tableFetcher({ 0: okResponse(feedFor('a@example.com')), 1: 'throw' });
  const r = await discoverAccounts(fetcher, undefined, { retryDelayMs: 0 });
  assert.equal(r.accounts.length, 1);
  assert.deepEqual(r.stop, { index: 1, reason: 'error', message: 'network' });
});

test('a feed without a recognisable address stops discovery', async () => {
  const { fetcher } = tableFetcher({ 0: okResponse('<feed><title>Inbox</title><fullcount>0</fullcount></feed>') });
  const r = await discoverAccounts(fetcher);
  assert.equal(r.stop.reason, 'no-email');
});

test('probes at most indexes 0..9', async () => {
  const table = {};
  for (let i = 0; i < 12; i++) table[i] = okResponse(feedFor(`u${i}@example.com`));
  const { fetcher, calls } = tableFetcher(table);
  const r = await discoverAccounts(fetcher);
  assert.equal(r.accounts.length, 10);
  assert.equal(r.stop.reason, 'max');
  assert.deepEqual(calls, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('network fetcher sends cookies, disables cache, does not follow redirects', async () => {
  let seen;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return {
      status: 200,
      type: 'basic',
      headers: { get: () => 'application/atom+xml' },
      text: async () => feedFor('a@example.com', 7),
    };
  };
  const r = await createNetworkFetcher(/** @type {any} */ (fakeFetch))(4);
  assert.equal(seen.url, 'https://mail.google.com/mail/u/4/feed/atom');
  assert.equal(seen.init.credentials, 'include');
  assert.equal(seen.init.cache, 'no-store');
  assert.equal(seen.init.redirect, 'manual');
  assert.equal(r.kind, 'ok');
});

test('network fetcher maps thrown errors and redirects', async () => {
  const offline = createNetworkFetcher(/** @type {any} */ (async () => { throw new TypeError('Failed to fetch'); }));
  assert.deepEqual(await offline(0), { kind: 'error', message: 'network' });
  const redirected = createNetworkFetcher(/** @type {any} */ (async () => ({ status: 0, type: 'opaqueredirect', headers: { get: () => '' }, text: async () => '' })));
  assert.deepEqual(await redirected(1), { kind: 'signed-out' });
});

test('feedUrl rejects out-of-range indexes', () => {
  assert.throws(() => feedUrl(10), RangeError);
  assert.throws(() => feedUrl(-1), RangeError);
  assert.throws(() => feedUrl(1.5), RangeError);
});

test('messageUrl rewrites the feed link onto the right /u/N/ account', () => {
  const link = 'https://mail.google.com/mail?account_id=b%2Btag@example.org&message_id=18c0a1b2c3d4e5f6&view=conv&extsrc=atom';
  const url = new URL(messageUrl(3, link));
  assert.equal(url.origin, 'https://mail.google.com');
  assert.equal(url.pathname, '/mail/u/3/');
  assert.equal(url.searchParams.get('message_id'), '18c0a1b2c3d4e5f6');
  assert.equal(url.searchParams.get('account_id'), 'b+tag@example.org');
});

test('messageUrl falls back to the inbox for unsafe or unexpected links', () => {
  assert.equal(messageUrl(1, 'javascript:alert(1)'), inboxUrl(1));
  assert.equal(messageUrl(1, 'https://evil.example/mail?message_id=1'), inboxUrl(1));
  assert.equal(messageUrl(1, 'http://mail.google.com/mail?message_id=1'), inboxUrl(1));
  assert.equal(messageUrl(1, 'https://mail.google.com/mail?message_id=<x>'), inboxUrl(1));
  assert.equal(messageUrl(1, 'not a url'), inboxUrl(1));
  assert.equal(inboxUrl(1), 'https://mail.google.com/mail/u/1/#inbox');
});

test('indexFromGmailUrl recognises Gmail tabs per account', () => {
  assert.equal(indexFromGmailUrl('https://mail.google.com/mail/u/2/#inbox'), 2);
  assert.equal(indexFromGmailUrl('https://mail.google.com/mail/u/0'), 0);
  assert.equal(indexFromGmailUrl('https://mail.google.com/mail/#inbox'), 0);
  assert.equal(indexFromGmailUrl('https://mail.google.com/chat/u/1/'), -1);
  assert.equal(indexFromGmailUrl('https://example.com/mail/u/1/'), -1);
  assert.equal(indexFromGmailUrl('garbage'), -1);
});

test('a transient error is retried once and can succeed', async () => {
  let calls = 0;
  const fetcher = async (i) => {
    if (i === 0) {
      calls++;
      return calls === 1 ? { kind: 'error', message: 'rate-limited' } : classifyResponse(okResponse(feedFor('a@example.com', 2)));
    }
    return { kind: 'signed-out' };
  };
  const r = await discoverAccounts(fetcher, undefined, { retryDelayMs: 0 });
  assert.deepEqual(r.accounts.map((a) => a.email), ['a@example.com']);
  assert.deepEqual(r.errors, []);
  assert.equal(calls, 2);
});

test('one failing account does not freeze the accounts after it', async () => {
  const { fetcher, calls } = tableFetcher({
    0: okResponse(feedFor('a@example.com')),
    1: 'throw',
    2: okResponse(feedFor('c@example.com', 4)),
  });
  const r = await discoverAccounts(fetcher, undefined, { knownCount: 3, retryDelayMs: 0 });
  assert.deepEqual(r.accounts.map((a) => [a.index, a.email]), [[0, 'a@example.com'], [2, 'c@example.com']]);
  assert.deepEqual(r.errors, [{ index: 1, message: 'network' }]);
  assert.equal(r.stop.reason, 'signed-out', 'probing continued to index 3');
  assert.deepEqual(calls, [0, 1, 1, 2, 3]);
});
