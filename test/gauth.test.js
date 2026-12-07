import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidClientId, buildAuthUrl, parseAuthRedirect, randomState, isTokenFresh, GMAIL_SCOPE,
} from '../extension/src/lib/gauth.js';
import { apiMessageId, applyAction, profileEmail, GmailApiError } from '../extension/src/lib/gmailapi.js';

// Shape-valid placeholder, not a real client.
const CLIENT = '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com';
const REDIRECT = 'https://plcmjlfgdnbjeholilecojpfmfkkhpde.chromiumapp.org/';
const TOKEN = 'test-token-' + 'x'.repeat(60); // fake

test('client id validation', () => {
  assert.equal(isValidClientId(CLIENT), true);
  assert.equal(isValidClientId(`  ${CLIENT}  `), true, 'surrounding spaces tolerated');
  assert.equal(isValidClientId('not-a-client'), false);
  assert.equal(isValidClientId('123-abc.apps.googleusercontent.com.evil.example'), false);
  assert.equal(isValidClientId(/** @type {any} */ (null)), false);
});

test('auth URL carries hint, state, scope and implicit response type', () => {
  const u = new URL(buildAuthUrl({ clientId: CLIENT, redirectUri: REDIRECT, email: 'a@example.com', state: 's1', interactive: true }));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('response_type'), 'token');
  assert.equal(u.searchParams.get('scope'), GMAIL_SCOPE);
  assert.equal(u.searchParams.get('login_hint'), 'a@example.com');
  assert.equal(u.searchParams.get('state'), 's1');
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('redirect_uri'), REDIRECT);
  const silent = new URL(buildAuthUrl({ clientId: CLIENT, redirectUri: REDIRECT, email: 'a@example.com', state: 's', interactive: false }));
  assert.equal(silent.searchParams.get('prompt'), 'none');
  assert.throws(() => buildAuthUrl({ clientId: 'bad', redirectUri: REDIRECT, email: 'a@example.com', state: 's', interactive: true }));
});

test('redirect parsing accepts a valid token response', () => {
  const r = parseAuthRedirect(`${REDIRECT}#state=s1&access_token=${TOKEN}&expires_in=3599&scope=${encodeURIComponent(GMAIL_SCOPE)}&token_type=Bearer`, REDIRECT, 's1', 1000);
  assert.deepEqual(r, { ok: true, accessToken: TOKEN, expiresAt: 1000 + 3599 * 1000, scope: GMAIL_SCOPE });
});

test('redirect parsing rejects state mismatch, errors, missing scope and foreign redirects', () => {
  const ok = `access_token=${TOKEN}&expires_in=3599&scope=${encodeURIComponent(GMAIL_SCOPE)}`;
  assert.deepEqual(parseAuthRedirect(`${REDIRECT}#state=other&${ok}`, REDIRECT, 's1', 0), { ok: false, error: 'state-mismatch' });
  assert.deepEqual(parseAuthRedirect(`${REDIRECT}#state=s1&error=interaction_required`, REDIRECT, 's1', 0), { ok: false, error: 'interaction_required' });
  assert.deepEqual(parseAuthRedirect(`${REDIRECT}#state=s1&access_token=${TOKEN}&scope=email`, REDIRECT, 's1', 0), { ok: false, error: 'scope-denied' });
  assert.deepEqual(parseAuthRedirect(`https://evil.example/#state=s1&${ok}`, REDIRECT, 's1', 0), { ok: false, error: 'bad-redirect' });
  assert.deepEqual(parseAuthRedirect(`${REDIRECT}#state=s1&access_token=short&scope=${encodeURIComponent(GMAIL_SCOPE)}`, REDIRECT, 's1', 0), { ok: false, error: 'no-token' });
  assert.deepEqual(parseAuthRedirect(`${REDIRECT}#state=s1&error=<script>`, REDIRECT, 's1', 0), { ok: false, error: 'auth-error' });
});

test('token lifetime is capped at one hour', () => {
  const r = parseAuthRedirect(`${REDIRECT}#state=s&access_token=${TOKEN}&expires_in=999999&scope=${encodeURIComponent(GMAIL_SCOPE)}`, REDIRECT, 's', 0);
  assert.equal(r.ok && r.expiresAt, 3600 * 1000);
});

test('state is 32 random hex chars', () => {
  const a = randomState();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, randomState());
});

test('token freshness keeps a renewal margin', () => {
  assert.equal(isTokenFresh({ accessToken: TOKEN, expiresAt: 10 * 60 * 1000 }, 0), true);
  assert.equal(isTokenFresh({ accessToken: TOKEN, expiresAt: 60 * 1000 }, 0), false);
  assert.equal(isTokenFresh(undefined, 0), false);
});

const entry = (link, id) => ({ id, link, title: '', summary: '', authorName: '', authorEmail: '', modified: '', issued: '' });

test('API message id comes from the feed link, else from the decimal tag id', () => {
  assert.equal(apiMessageId(entry('https://mail.google.com/mail?account_id=a@example.com&message_id=18C0A1B2C3D4E5F6&view=conv', 'x')), '18c0a1b2c3d4e5f6');
  assert.equal(apiMessageId(entry('', 'tag:gmail.google.com,2004:1785000000000000001')), BigInt('1785000000000000001').toString(16));
  assert.equal(apiMessageId(entry('javascript:alert(1)', 'tag:other,1:1')), '');
  assert.equal(apiMessageId(entry('https://mail.google.com/mail?message_id=../../x', 'nope')), '');
});

/** Fake fetch that records calls and answers from a table. */
function fakeFetch(table) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.Authorization, body: init.body, credentials: init.credentials });
    const key = `${init.method} ${url.replace('https://gmail.googleapis.com/gmail/v1/users/me', '')}`;
    const r = table[key] ?? { status: 404, body: {} };
    return { status: r.status, ok: r.status >= 200 && r.status < 300, json: async () => r.body };
  };
  return { f, calls };
}

test('mark as read clears UNREAD on the whole thread', async () => {
  const { f, calls } = fakeFetch({
    'GET /messages/18c0a1b2c3d4e5f6?format=minimal': { status: 200, body: { id: '18c0a1b2c3d4e5f6', threadId: '18c0a1b2c3d4e000' } },
    'POST /threads/18c0a1b2c3d4e000/modify': { status: 200, body: {} },
  });
  await applyAction(/** @type {any} */ (f), TOKEN, '18c0a1b2c3d4e5f6', 'read');
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1].body), { addLabelIds: [], removeLabelIds: ['UNREAD'] });
  assert.ok(calls.every((c) => c.auth === `Bearer ${TOKEN}` && c.credentials === 'omit'), 'bearer token, never cookies');
});

test('delete moves the thread to trash (no permanent delete)', async () => {
  const { f, calls } = fakeFetch({
    'GET /messages/abcdef12?format=minimal': { status: 200, body: { threadId: 'abcdef00' } },
    'POST /threads/abcdef00/trash': { status: 200, body: {} },
  });
  await applyAction(/** @type {any} */ (f), TOKEN, 'abcdef12', 'trash');
  assert.equal(calls[1].url.endsWith('/threads/abcdef00/trash'), true);
});

test('API errors are mapped to short codes', async () => {
  const { f } = fakeFetch({ 'GET /messages/abcdef12?format=minimal': { status: 401, body: {} } });
  await assert.rejects(applyAction(/** @type {any} */ (f), TOKEN, 'abcdef12', 'read'), (e) => e instanceof GmailApiError && e.code === 'unauthorized');
  await assert.rejects(applyAction(/** @type {any} */ (f), TOKEN, '../evil', 'read'), (e) => e.code === 'bad-id');
  const { f: f2 } = fakeFetch({ 'GET /messages/abcdef12?format=minimal': { status: 200, body: { threadId: '<x>' } } });
  await assert.rejects(applyAction(/** @type {any} */ (f2), TOKEN, 'abcdef12', 'read'), (e) => e.code === 'bad-response');
});

test('profile email lookup', async () => {
  const { f } = fakeFetch({ 'GET /profile': { status: 200, body: { emailAddress: 'A@example.com' } } });
  assert.equal(await profileEmail(/** @type {any} */ (f), TOKEN), 'A@example.com');
});

import { markAllInboxRead } from '../extension/src/lib/gmailapi.js';

test('mark all read pages through unread inbox ids and batches by 1000', async () => {
  const page1 = Array.from({ length: 500 }, (_, i) => ({ id: (0x100000 + i).toString(16) }));
  const page2 = Array.from({ length: 700 }, (_, i) => ({ id: (0x200000 + i).toString(16) }));
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
    const u = new URL(url);
    let body = {};
    if (u.pathname.endsWith('/messages')) {
      assert.equal(u.searchParams.get('q'), 'is:unread in:inbox');
      body = u.searchParams.get('pageToken') ? { messages: [...page2, { id: '../bad' }] } : { messages: page1, nextPageToken: 'p2' };
    }
    return { status: 200, ok: true, json: async () => body };
  };
  const n = await markAllInboxRead(/** @type {any} */ (f), 'test-token-' + 'x'.repeat(40));
  assert.equal(n, 1200, 'invalid ids are skipped');
  const batches = calls.filter((c) => c.url.endsWith('/messages/batchModify'));
  assert.deepEqual(batches.map((b) => b.body.ids.length), [1000, 200]);
  assert.deepEqual(batches[0].body.removeLabelIds, ['UNREAD']);
});

import { apiErrorFrom } from '../extension/src/lib/gmailapi.js';

test('API errors keep Google\'s reason and map known cases', () => {
  const scope = apiErrorFrom(403, { error: { message: 'Request had insufficient authentication scopes.', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } });
  assert.equal(scope.code, 'insufficient-scope');
  assert.equal(scope.detail, 'Request had insufficient authentication scopes.');
  assert.equal(apiErrorFrom(403, { error: { message: 'Gmail API has not been used in project 1 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } }).code, 'api-disabled');
  const bad = apiErrorFrom(400, { error: { message: 'Invalid To header\n\u0007' } });
  assert.equal(bad.code, 'http-400');
  assert.equal(bad.detail, 'Invalid To header', 'control characters stripped');
  assert.equal(apiErrorFrom(500, null).code, 'http-500');
  assert.equal(apiErrorFrom(401, null).code, 'unauthorized');
});
