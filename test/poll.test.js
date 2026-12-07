import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeDiscovery, collectFresh, totalUnread, overallStatus } from '../extension/src/lib/poll.js';

const entry = (id) => ({ id, title: id, summary: '', authorName: '', authorEmail: '', link: '', modified: '', issued: '' });
const feed = (email, fullcount, ids = []) => ({ title: '', email, fullcount, entries: ids.map(entry) });
const acct = (email, index, over = {}) => ({
  email, index, status: 'ok', unread: 1, entries: [entry(`${email}-1`)], lastChecked: 1, lastOk: 1, error: '', ...over,
});
const all = () => true;

test('found accounts become ok with fresh data', () => {
  const r = mergeDiscovery([], { accounts: [{ index: 0, email: 'a@example.com', feed: feed('a@example.com', 5, ['x']) }], stop: { index: 1, reason: 'signed-out' } }, 100);
  assert.equal(r.length, 1);
  assert.deepEqual({ ...r[0], entries: r[0].entries.length }, { email: 'a@example.com', index: 0, status: 'ok', unread: 5, entries: 1, lastChecked: 100, lastOk: 100, error: '' });
});

test('missing account after a clean stop is signed-out and cleared', () => {
  const prev = [acct('a@example.com', 0), acct('b@example.com', 1, { unread: 9 })];
  const r = mergeDiscovery(prev, { accounts: [{ index: 0, email: 'a@example.com', feed: feed('a@example.com', 0) }], stop: { index: 1, reason: 'signed-out' } }, 200);
  const b = r.find((a) => a.email === 'b@example.com');
  assert.equal(b.status, 'signed-out');
  assert.equal(b.unread, 0);
  assert.deepEqual(b.entries, []);
});

test('missing account after a transient error keeps stale data and is marked error', () => {
  const prev = [acct('a@example.com', 0, { unread: 4 })];
  const r = mergeDiscovery(prev, { accounts: [], stop: { index: 0, reason: 'error', message: 'network' } }, 300);
  assert.equal(r[0].status, 'error');
  assert.equal(r[0].error, 'network');
  assert.equal(r[0].unread, 4, 'last known count kept');
  assert.equal(r[0].lastOk, 1, 'lastOk not bumped');
});

test('index changes are picked up (accounts reordered after a sign-out)', () => {
  const prev = [acct('a@example.com', 0), acct('b@example.com', 1)];
  const r = mergeDiscovery(prev, { accounts: [{ index: 0, email: 'b@example.com', feed: feed('b@example.com', 2) }], stop: { index: 1, reason: 'signed-out' } }, 5);
  assert.equal(r.find((a) => a.email === 'b@example.com').index, 0);
  assert.equal(r.find((a) => a.email === 'a@example.com').status, 'signed-out');
});

test('collectFresh baselines new accounts and reports new mail for known ones', () => {
  const accounts = [acct('a@example.com', 0, { entries: [entry('m2'), entry('m1')] }), acct('b@example.com', 1, { entries: [entry('z')] })];
  const r = collectFresh(accounts, { 'a@example.com': ['m1'] });
  assert.deepEqual(r.fresh.map((f) => [f.email, f.index, f.entry.id]), [['a@example.com', 0, 'm2']]);
  assert.deepEqual(r.seen['b@example.com'], ['z'], 'b baselined silently');
});

test('collectFresh keeps seen ids for accounts in error', () => {
  const r = collectFresh([acct('a@example.com', 0, { status: 'error' })], { 'a@example.com': ['keep'] });
  assert.deepEqual(r.seen['a@example.com'], ['keep']);
  assert.deepEqual(r.fresh, []);
});

test('totals and overall status respect disabled accounts', () => {
  const accounts = [acct('a@example.com', 0, { unread: 3 }), acct('b@example.com', 1, { unread: 7, status: 'error' }), acct('c@example.com', 2, { unread: 0, status: 'signed-out' })];
  assert.equal(totalUnread(accounts, all), 10);
  assert.equal(overallStatus(accounts, all), 'error');
  const onlyA = (e) => e === 'a@example.com';
  assert.equal(totalUnread(accounts, onlyA), 3);
  assert.equal(overallStatus(accounts, onlyA), 'ok');
  assert.equal(overallStatus([], all), 'signed-out');
});

import { applyHidden } from '../extension/src/lib/poll.js';

test('recently acted-on entries stay hidden until the feed catches up', () => {
  const accounts = [acct('a@example.com', 0, { unread: 3, entries: [entry('m1'), entry('m2')] })];
  const r = applyHidden(accounts, { 'a@example.com': { m1: 500, gone: 50 } }, 100);
  assert.deepEqual(r.accounts[0].entries.map((e) => e.id), ['m2']);
  assert.equal(r.accounts[0].unread, 2);
  assert.deepEqual(r.hidden, { 'a@example.com': { m1: 500 } }, 'expired ids are dropped');
  const later = applyHidden(accounts, r.hidden, 600);
  assert.equal(later.accounts[0].entries.length, 2, 'shown again after expiry');
});

test('accounts not found while some index errored are kept as error, not signed out', () => {
  const prev = [acct('a@example.com', 0), acct('b@example.com', 1, { unread: 5 }), acct('c@example.com', 2)];
  const r = mergeDiscovery(prev, {
    accounts: [{ index: 0, email: 'a@example.com', feed: feed('a@example.com', 1) }, { index: 2, email: 'c@example.com', feed: feed('c@example.com', 2) }],
    errors: [{ index: 1, message: 'rate-limited' }],
    stop: { index: 3, reason: 'signed-out' },
  }, 9);
  const b = r.find((a) => a.email === 'b@example.com');
  assert.equal(b.status, 'error');
  assert.equal(b.error, 'rate-limited');
  assert.equal(b.unread, 5, 'stale count kept');
  assert.equal(r.find((a) => a.email === 'c@example.com').unread, 2, 'later account updated');
});
