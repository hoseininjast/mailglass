import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAtomFeed } from '../extension/src/lib/atom.js';
import { detectNewMail, planNotifications, badgeText, SEEN_LIMIT } from '../extension/src/lib/detect.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const entry = (id) => ({ id, title: id, summary: '', authorName: '', authorEmail: '', link: '', modified: '', issued: '' });

test('first run records a silent baseline (no notification flood)', () => {
  const { entries } = parseAtomFeed(fixture('twenty-entries.xml'));
  const r = detectNewMail(undefined, entries);
  assert.equal(r.baseline, true);
  assert.deepEqual(r.fresh, []);
  assert.equal(r.seen.length, 20);
});

test('an empty inbox baseline is still a baseline', () => {
  const r = detectNewMail(undefined, []);
  assert.deepEqual(r, { fresh: [], seen: [], baseline: true });
  // Next message after an empty baseline IS new.
  const next = detectNewMail(r.seen, [entry('m1')]);
  assert.deepEqual(next.fresh.map((e) => e.id), ['m1']);
});

test('only ids not seen before are reported, in feed order', () => {
  const r = detectNewMail(['a', 'b'], [entry('c'), entry('a'), entry('d'), entry('b')]);
  assert.deepEqual(r.fresh.map((e) => e.id), ['c', 'd']);
  assert.equal(r.baseline, false);
});

test('no change → nothing fresh', () => {
  const r = detectNewMail(['a', 'b'], [entry('a'), entry('b')]);
  assert.deepEqual(r.fresh, []);
});

test('a message that drops out and comes back is not announced twice', () => {
  const step1 = detectNewMail(['a', 'b'], [entry('a')]); // b read / archived
  assert.ok(step1.seen.includes('b'), 'b is remembered');
  const step2 = detectNewMail(step1.seen, [entry('a'), entry('b')]); // b marked unread again
  assert.deepEqual(step2.fresh, []);
});

test('duplicate ids inside one feed are counted once', () => {
  const r = detectNewMail([], [entry('x'), entry('x')]);
  assert.equal(r.fresh.length, 1);
  assert.deepEqual(r.seen, ['x']);
});

test('seen list is capped', () => {
  const prev = Array.from({ length: SEEN_LIMIT + 50 }, (_, i) => `old${i}`);
  const r = detectNewMail(prev, [entry('new')]);
  assert.equal(r.seen.length, SEEN_LIMIT);
  assert.equal(r.seen[0], 'new', 'current ids are kept first');
});

test('up to 3 new messages → one notification each', () => {
  const items = ['a', 'b', 'c'].map((id) => ({ email: 'x@example.com', index: 0, entry: entry(id) }));
  const plan = planNotifications(items);
  assert.equal(plan.length, 3);
  assert.ok(plan.every((p) => p.kind === 'single'));
});

test('more than 3 new messages → one grouped notification', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ email: 'x@example.com', index: 0, entry: entry(`m${i}`) }));
  const plan = planNotifications(items);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].kind, 'group');
  assert.equal(plan[0].total, 9);
  assert.equal(plan[0].items.length, 5, 'group preview is capped');
});

test('no new messages → no notifications', () => {
  assert.deepEqual(planNotifications([]), []);
});

test('badge text caps at 999+ and hides zero', () => {
  assert.equal(badgeText(0), '');
  assert.equal(badgeText(-1), '');
  assert.equal(badgeText(NaN), '');
  assert.equal(badgeText(7), '7');
  assert.equal(badgeText(999), '999');
  assert.equal(badgeText(1000), '999+');
});
