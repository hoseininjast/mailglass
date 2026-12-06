import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortAccountName, accountDisplayName, normalizeSettings } from '../extension/src/lib/settings.js';

test('short name is the part before @', () => {
  assert.equal(shortAccountName('ali.rezaei@example.com', ['ali.rezaei@example.com', 'work@example.com']), 'ali.rezaei');
  assert.equal(shortAccountName('work@example.com', ['ali.rezaei@example.com', 'work@example.com']), 'work');
});

test('same local part on two domains keeps the full addresses', () => {
  const all = ['ali@example.net', 'ali@example.com', 'sara@example.net'];
  assert.equal(shortAccountName('ali@example.net', all), 'ali@example.net');
  assert.equal(shortAccountName('ali@example.com', all), 'ali@example.com');
  assert.equal(shortAccountName('sara@example.net', all), 'sara');
});

test('malformed input is returned unchanged', () => {
  assert.equal(shortAccountName('nobody', []), 'nobody');
  assert.equal(shortAccountName('@example.com', []), '@example.com');
});

test('a user label wins over the short name', () => {
  const s = normalizeSettings({ accounts: { 'ali@example.net': { label: 'Personal' } } });
  assert.equal(accountDisplayName('ali@example.net', s, ['ali@example.net']), 'Personal');
  assert.equal(accountDisplayName('sara@example.net', s, ['ali@example.net', 'sara@example.net']), 'sara');
});

test('the old "rose" accent migrates to "red"', () => {
  assert.equal(normalizeSettings({ accent: 'rose' }).accent, 'red');
  assert.equal(normalizeSettings({ accent: 'red' }).accent, 'red');
});
