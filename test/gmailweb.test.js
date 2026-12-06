// These tests cover our own parsing/validation only. The page snippets are
// synthetic (written by hand to the shapes we look for), NOT captured from
// Gmail, so they say nothing about whether Gmail still uses these shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIk, buildWebAction } from '../extension/src/lib/gmailweb.js';
import { ACTIONS, ACTION_IDS, isAction } from '../extension/src/lib/actions.js';

test('parseIk finds the id in the shapes we support', () => {
  assert.equal(parseIk('<script>var GLOBALS=[null,null,123,"x","y",null,0,"z",1,"a1b2c3d4e5",false];</script>'), 'a1b2c3d4e5');
  assert.equal(parseIk('{"ik":"0123456789"}'), '0123456789');
  assert.equal(parseIk('<a href="?ik=abcdef0123&view=om">'), 'abcdef0123');
});

test('parseIk returns "" for login pages, junk and non-hex values', () => {
  assert.equal(parseIk('<html><body>Sign in</body></html>'), '');
  assert.equal(parseIk('{"ik":"<script>"}'), '');
  assert.equal(parseIk(/** @type {any} */ (null)), '');
});

const SESSION = { ik: 'a1b2c3d4e5', at: 'AF6bupN_fake_token_value' };

test('web action request targets only mail.google.com with validated values', () => {
  const { url, body } = buildWebAction(2, SESSION, '18c0a1b2c3d4e5f6', 'archive');
  const u = new URL(url);
  assert.equal(u.origin, 'https://mail.google.com');
  assert.equal(u.pathname, '/mail/u/2/');
  assert.equal(u.searchParams.get('act'), 'rc_^i');
  assert.equal(u.searchParams.get('t'), '18c0a1b2c3d4e5f6');
  assert.equal(new URLSearchParams(body).get('at'), SESSION.at);
});

test('web action rejects bad input instead of building a request', () => {
  assert.throws(() => buildWebAction(10, SESSION, 'abcdef12', 'read'));
  assert.throws(() => buildWebAction(0, SESSION, '../x', 'read'));
  assert.throws(() => buildWebAction(0, SESSION, 'abcdef12', 'delete-forever'));
  assert.throws(() => buildWebAction(0, { ik: 'zz', at: SESSION.at }, 'abcdef12', 'read'));
  assert.throws(() => buildWebAction(0, { ik: SESSION.ik, at: 'a&b=c' }, 'abcdef12', 'read'));
});

test('every action has an API mapping and a web code', () => {
  for (const id of ACTION_IDS) {
    const d = ACTIONS[id];
    assert.ok(d.trash || d.add.length || d.remove.length, `${id} changes something`);
    assert.ok(d.web, `${id} has a web code`);
  }
  assert.equal(isAction('toString'), false, 'prototype names are not actions');
});
