import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMessageTime, formatCount } from '../extension/src/lib/format.js';

const now = Date.parse('2026-12-07T15:00:00');

test('same day shows a time, older shows weekday or date', () => {
  assert.match(formatMessageTime('2026-12-07T09:05:00', now, 'en'), /9:05/);
  assert.equal(formatMessageTime('2026-12-05T09:05:00', now, 'en'), new Intl.DateTimeFormat('en', { weekday: 'short' }).format(new Date('2026-12-05T09:05:00')));
  assert.match(formatMessageTime('2026-10-01T09:05:00', now, 'en'), /Oct/);
  assert.match(formatMessageTime('2025-10-01T09:05:00', now, 'en'), /2025/);
});

test('Persian locale uses Persian digits', () => {
  const s = formatMessageTime('2026-12-07T09:05:00', now, 'fa');
  assert.match(s, /[۰-۹]/);
  assert.equal(formatCount(42, 'fa'), '۴۲');
});

test('invalid or missing timestamps give an empty string', () => {
  assert.equal(formatMessageTime('', now, 'en'), '');
  assert.equal(formatMessageTime('not a date', now, 'en'), '');
});
