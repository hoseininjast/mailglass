import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReplyRaw, bareAddress, extractBody } from '../extension/src/lib/gmailapi.js';

const decode = (raw) => Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

test('reply has threading headers, Re: subject and a base64 UTF-8 body', () => {
  const msg = decode(buildReplyRaw({ to: 'Dana <dana@example.com>', subject: 'Plans', inReplyTo: '<a1@example.com>', references: '<a0@example.com>', text: 'Sounds good — ممنون' }));
  const [head, body] = msg.split('\r\n\r\n');
  assert.match(head, /^To: dana@example\.com$/m);
  assert.match(head, /^Subject: Re: Plans$/m);
  assert.match(head, /^In-Reply-To: <a1@example\.com>$/m);
  assert.match(head, /^References: <a0@example\.com> <a1@example\.com>$/m);
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Sounds good — ممنون');
});

test('header injection via CR/LF is neutralised', () => {
  const msg = decode(buildReplyRaw({ to: 'x@example.com\r\nBcc: victim@example.com', subject: 'Hi\r\nBcc: victim@example.com', inReplyTo: '<id>\nX-Evil: 1', references: '', text: 'body' }));
  const head = msg.split('\r\n\r\n')[0];
  assert.doesNotMatch(head, /^Bcc:/m);
  assert.doesNotMatch(head, /^X-Evil:/m);
  assert.match(head, /^To: x@example\.com$/m);
});

test('non-ASCII subjects are RFC 2047 encoded; existing Re: is kept', () => {
  const head = decode(buildReplyRaw({ to: 'a@example.com', subject: 'Re: جلسه', inReplyTo: '', references: '', text: '' })).split('\r\n\r\n')[0];
  const m = /^Subject: =\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/m.exec(head);
  assert.ok(m);
  assert.equal(Buffer.from(m[1], 'base64').toString('utf8'), 'Re: جلسه');
});

test('no recipient → refuses to build', () => {
  assert.throws(() => buildReplyRaw({ to: 'nobody', subject: 's', inReplyTo: '', references: '', text: '' }));
});

test('bareAddress', () => {
  assert.equal(bareAddress('"Dana, F" <dana@example.com>'), 'dana@example.com');
  assert.equal(bareAddress('sam@example.org'), 'sam@example.org');
  assert.equal(bareAddress('no address'), '');
});

test('extractBody prefers text/plain, falls back to html, decodes charset', () => {
  const payload = {
    mimeType: 'multipart/alternative',
    parts: [
      { mimeType: 'text/html', body: { data: b64url('<p>Hi <b>there</b></p>') } },
      { mimeType: 'text/plain', body: { data: b64url('Hi there — سلام') }, headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }] },
    ],
  };
  assert.deepEqual(extractBody(payload), { kind: 'text', body: 'Hi there — سلام' });
  assert.deepEqual(extractBody({ mimeType: 'text/html', body: { data: b64url('<p>x</p>') } }), { kind: 'html', body: '<p>x</p>' });
  assert.deepEqual(extractBody({ mimeType: 'multipart/mixed', parts: [] }), { kind: 'none', body: '' });
});

import { parseAddressList, buildMessageRaw } from '../extension/src/lib/gmailapi.js';

test('address lists accept names, separators and drop duplicates', () => {
  const r = parseAddressList('Dana <dana@example.com>, sam@example.org; DANA@example.com\nnot-an-address');
  assert.deepEqual(r.addresses, ['dana@example.com', 'sam@example.org']);
  assert.deepEqual(r.invalid, ['not-an-address']);
  assert.deepEqual(parseAddressList('').addresses, []);
});

test('new message carries To, Cc, Bcc and a base64 body', () => {
  const msg = decode(buildMessageRaw({ to: ['a@example.com', 'b@example.com'], cc: ['c@example.org'], bcc: ['d@example.net'], subject: 'Hello', text: 'Hi — سلام' }));
  const [head, body] = msg.split('\r\n\r\n');
  assert.match(head, /^To: a@example\.com, b@example\.com$/m);
  assert.match(head, /^Cc: c@example\.org$/m);
  assert.match(head, /^Bcc: d@example\.net$/m);
  assert.match(head, /^Subject: Hello$/m);
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Hi — سلام');
});

test('new message refuses missing or injected recipients', () => {
  assert.throws(() => buildMessageRaw({ to: [], subject: 's', text: '' }));
  assert.throws(() => buildMessageRaw({ to: ['x@example.com\r\nBcc: victim@example.com'], subject: 's', text: '' }), 'injected address is dropped, leaving none');
  const head = decode(buildMessageRaw({ to: ['ok@example.com'], subject: 'a\r\nBcc: victim@example.com', text: '' })).split('\r\n\r\n')[0];
  assert.doesNotMatch(head, /^Bcc:/m);
  assert.throws(() => buildMessageRaw({ to: Array.from({ length: 51 }, (_, i) => `u${i}@example.com`), subject: 's', text: '' }));
});
