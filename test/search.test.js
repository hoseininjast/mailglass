import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, queryTerms, entryMatches } from '../extension/src/lib/search.js';

const e = { authorName: 'Dana Café', authorEmail: 'dana@example.com', title: 'Invoice for March', summary: 'سلام، فاکتور ماه' };

test('every term must match somewhere', () => {
  assert.ok(entryMatches(e, queryTerms('invoice dana')));
  assert.ok(entryMatches(e, queryTerms('EXAMPLE.com')));
  assert.ok(!entryMatches(e, queryTerms('invoice april')));
});

test('empty query matches everything', () => {
  assert.ok(entryMatches(e, queryTerms('   ')));
});

test('accents and Arabic letter variants are folded', () => {
  assert.ok(entryMatches(e, queryTerms('cafe')));
  assert.ok(entryMatches(e, queryTerms('فاكتور')));
  assert.equal(fold('علي'), fold('علی'));
});

test('missing fields do not throw', () => {
  assert.ok(entryMatches({ title: 'Hi' }, queryTerms('hi')));
  assert.ok(!entryMatches({}, queryTerms('hi')));
});
