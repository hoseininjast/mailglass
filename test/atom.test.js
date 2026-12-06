import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseAtomFeed, AtomParseError, decodeEntities, emailFromTitle, looksLikeFeed, MAX_FEED_CHARS,
} from '../extension/src/lib/atom.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** @param {() => unknown} fn @param {string} code */
function assertParseError(fn, code) {
  assert.throws(fn, (err) => err instanceof AtomParseError && err.code === code);
}

test('empty inbox: zero count, no entries, email extracted', () => {
  const feed = parseAtomFeed(fixture('empty-inbox.xml'));
  assert.equal(feed.fullcount, 0);
  assert.equal(feed.email, 'alice@example.com');
  assert.deepEqual(feed.entries, []);
});

test('20 entries: all parsed in order with every field', () => {
  const feed = parseAtomFeed(fixture('twenty-entries.xml'));
  assert.equal(feed.fullcount, 137, 'fullcount is the total, not the entry count');
  assert.equal(feed.email, 'carol@example.com');
  assert.equal(feed.entries.length, 20);
  const first = feed.entries[0];
  assert.equal(first.title, 'Subject number 1');
  assert.equal(first.summary, 'Snippet for message 1');
  assert.equal(first.authorName, 'Sender 1');
  assert.equal(first.authorEmail, 'sender1@example.com');
  assert.equal(first.id, 'tag:gmail.google.com,2004:1700000000000000001');
  assert.match(first.link, /^https:\/\/mail\.google\.com\/mail\?account_id=carol@example\.com&message_id=/);
  assert.equal(first.modified, '2026-12-01T11:58:00Z');
  assert.equal(new Set(feed.entries.map((e) => e.id)).size, 20, 'ids are unique');
  assert.equal(feed.entries[19].title, 'Subject number 20');
});

test('special characters, emoji, RTL subjects and CDATA', () => {
  const feed = parseAtomFeed(fixture('special-chars.xml'));
  assert.equal(feed.email, 'bob.test+tag@example.org', 'email found in a localized (Persian) title');
  assert.equal(feed.fullcount, 4);
  const [a, b, c, d] = feed.entries;

  assert.equal(a.title, `Q&A: <script>alert(1)</script> "quoted" 'single'`, 'entities decoded to plain text, not markup');
  assert.equal(a.summary, 'Tom & Jerry 😀 café — done');
  assert.equal(a.authorName, 'Tom & Co.');
  assert.equal(a.authorEmail, 'tom@example.com', 'author email lowercased');
  assert.match(a.link, /&message_id=18c0a1b2c3d4e5f6&/);

  assert.equal(b.title, 'سلام! جلسه‌ی فردا ساعت ۱۰ 📅', 'RTL + ZWNJ + Persian digits + emoji preserved');
  assert.equal(b.authorName, 'مریم');

  assert.equal(c.title, 'Raw <b>CDATA</b> & stuff', 'CDATA content kept verbatim');
  assert.equal(c.summary, '', 'self-closing <summary/> is empty');
  assert.equal(c.authorName, '');
  assert.equal(c.link, 'javascript:alert(1)', 'parser reports raw link; URL building must reject it');

  assert.equal(d.title, 'שלום 👋🏽 multi‑line subject', 'whitespace collapsed, skin-tone emoji intact');
  assert.equal(d.summary, 'Emoji family 👨‍👩‍👧 and unknown &bogus; entity', 'unknown entity left untouched');
});

test('login-redirect HTML is reported as not-feed', () => {
  const html = fixture('login-redirect.html');
  assert.equal(looksLikeFeed(html), false);
  assertParseError(() => parseAtomFeed(html), 'not-feed');
});

test('malformed XML is rejected with a malformed code', () => {
  assertParseError(() => parseAtomFeed(fixture('malformed-unclosed-entry.xml')), 'malformed');
  assertParseError(() => parseAtomFeed(fixture('malformed-truncated.xml')), 'malformed');
  assertParseError(() => parseAtomFeed(fixture('malformed-bad-count.xml')), 'malformed');
});

test('DTD / entity declarations are refused (no entity expansion)', () => {
  assertParseError(() => parseAtomFeed(fixture('malformed-dtd.xml')), 'malformed');
});

test('oversized input is refused before scanning', () => {
  const huge = '<feed>' + 'x'.repeat(MAX_FEED_CHARS) + '</feed>';
  assertParseError(() => parseAtomFeed(huge), 'too-large');
});

test('non-string and empty bodies are not feeds', () => {
  assertParseError(() => parseAtomFeed(/** @type {any} */ (null)), 'not-feed');
  assertParseError(() => parseAtomFeed(''), 'not-feed');
  assertParseError(() => parseAtomFeed('{"json":true}'), 'not-feed');
});

test('very long fields are capped', () => {
  const long = 'a'.repeat(5000);
  const xml = `<feed><title>Inbox for x@example.com</title><fullcount>1</fullcount><entry><id>1</id><title>${long}</title></entry></feed>`;
  const feed = parseAtomFeed(xml);
  assert.ok(feed.entries[0].title.length <= 501);
});

test('entry without id falls back to link; entry without either is skipped', () => {
  const xml = '<feed><title>Inbox for x@example.com</title><fullcount>2</fullcount>'
    + '<entry><title>A</title><link href="https://mail.google.com/mail?message_id=abc"/></entry>'
    + '<entry><title>B</title></entry></feed>';
  const feed = parseAtomFeed(xml);
  assert.equal(feed.entries.length, 1);
  assert.equal(feed.entries[0].id, 'https://mail.google.com/mail?message_id=abc');
});

test('decodeEntities handles numeric, hex, named and invalid references', () => {
  assert.equal(decodeEntities('&#65;&#x42;&amp;&lt;&gt;&quot;&apos;'), 'AB&<>"\'');
  assert.equal(decodeEntities('&#0;&#xD800;&#x110000;'), '���');
  assert.equal(decodeEntities('&unknown; & alone'), '&unknown; & alone');
});

test('emailFromTitle takes the last address and lowercases it', () => {
  assert.equal(emailFromTitle('Gmail - Inbox for Some.One@Example.com'), 'some.one@example.com');
  assert.equal(emailFromTitle('Gmail - Posteingang für x@example.de'), 'x@example.de');
  assert.equal(emailFromTitle('No address here'), '');
});
