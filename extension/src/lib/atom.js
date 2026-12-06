// @ts-check
/**
 * Minimal, tolerant parser for the Gmail Atom feed (`/mail/u/N/feed/atom`).
 *
 * Why not DOMParser: MV3 service workers have no DOM. An offscreen document
 * would work but needs the extra `offscreen` permission and a second page
 * lifecycle to manage. The feed is a tiny, flat, well-known format, so a
 * small purpose-built scanner is simpler, auditable, and unit-testable in
 * Node. It never evaluates anything, never resolves external entities, and
 * caps input size and entry count.
 */

/** Maximum feed size we are willing to scan (bytes/chars). */
export const MAX_FEED_CHARS = 1_000_000;
/** Gmail returns at most 20 entries; cap defensively. */
export const MAX_ENTRIES = 50;
/** Cap individual text fields so a hostile/huge value cannot bloat storage. */
const MAX_FIELD_CHARS = 500;

/**
 * @typedef {Object} AtomEntry
 * @property {string} id
 * @property {string} title
 * @property {string} summary
 * @property {string} authorName
 * @property {string} authorEmail
 * @property {string} link
 * @property {string} modified ISO timestamp (may be empty)
 * @property {string} issued ISO timestamp (may be empty)
 */

/**
 * @typedef {Object} AtomFeed
 * @property {string} title
 * @property {string} email Account address extracted from the feed title ("" if not found)
 * @property {number} fullcount Total unread count reported by Gmail
 * @property {AtomEntry[]} entries
 */

export class AtomParseError extends Error {
  /**
   * @param {'not-feed' | 'malformed' | 'too-large'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'AtomParseError';
    this.code = code;
  }
}

const NAMED_ENTITIES = /** @type {Record<string, string>} */ ({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
});

/**
 * Decode XML character references and the predefined/common named entities.
 * Unknown named entities are left as-is (tolerant, never throws).
 * @param {string} s
 * @returns {string}
 */
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/g, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        return '�';
      }
      return String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[body];
    return named === undefined ? whole : named;
  });
}

/**
 * Turn raw element content into plain text: unwrap CDATA, drop any nested
 * tags, decode entities, collapse whitespace and cap length.
 * @param {string} raw
 * @returns {string}
 */
function toText(raw) {
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const cdata = raw.indexOf('<![CDATA[', i);
    if (cdata === -1) {
      out += decodeEntities(raw.slice(i).replace(/<[^>]*>/g, ''));
      break;
    }
    out += decodeEntities(raw.slice(i, cdata).replace(/<[^>]*>/g, ''));
    const end = raw.indexOf(']]>', cdata + 9);
    if (end === -1) {
      out += raw.slice(cdata + 9);
      break;
    }
    out += raw.slice(cdata + 9, end);
    i = end + 3;
  }
  const text = out.replace(/\s+/g, ' ').trim();
  return text.length > MAX_FIELD_CHARS ? text.slice(0, MAX_FIELD_CHARS) + '…' : text;
}

/**
 * Return the raw inner content of the first `<tag>…</tag>` in `xml`,
 * or null if absent. Namespace prefixes are not used by the Gmail feed.
 * @param {string} xml
 * @param {string} tag
 * @returns {string | null}
 */
function innerOf(xml, tag) {
  const open = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'i');
  const m = open.exec(xml);
  if (!m) {
    // Self-closing element (e.g. <summary/>) counts as present but empty.
    if (new RegExp(`<${tag}(?:\\s[^>]*)?/>`, 'i').test(xml)) return '';
    return null;
  }
  const start = m.index + m[0].length;
  const close = xml.toLowerCase().indexOf(`</${tag.toLowerCase()}>`, start);
  if (close === -1) return null;
  return xml.slice(start, close);
}

/**
 * Read an attribute value from the first matching start tag.
 * @param {string} xml
 * @param {string} tag
 * @param {string} attr
 * @returns {string}
 */
function attrOf(xml, tag, attr) {
  const m = new RegExp(`<${tag}\\s[^>]*?\\b${attr}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(xml);
  if (!m) return '';
  return decodeEntities(m[2] ?? m[3] ?? '').trim();
}

const EMAIL_RE = /[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[^\s<>()"',;:]+/g;

/**
 * Extract the account address from a feed title such as
 * "Gmail - Inbox for someone@example.com". The wording is localized, so we
 * take the last email-looking token instead of matching the phrase.
 * @param {string} title
 * @returns {string}
 */
export function emailFromTitle(title) {
  const all = title.match(EMAIL_RE);
  return all ? all[all.length - 1].toLowerCase() : '';
}

/**
 * Cheap check used before parsing: does this body look like an Atom feed
 * rather than an HTML login/interstitial page?
 * @param {string} body
 * @returns {boolean}
 */
export function looksLikeFeed(body) {
  const head = body.slice(0, 2000).trimStart().toLowerCase();
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) return false;
  return /<feed[\s>]/.test(head);
}

/**
 * Parse a Gmail Atom feed.
 * @param {string} body
 * @returns {AtomFeed}
 * @throws {AtomParseError}
 */
export function parseAtomFeed(body) {
  if (typeof body !== 'string') throw new AtomParseError('not-feed', 'Body is not text');
  if (body.length > MAX_FEED_CHARS) throw new AtomParseError('too-large', 'Feed exceeds size limit');
  if (!looksLikeFeed(body)) throw new AtomParseError('not-feed', 'Response is not an Atom feed');

  // Refuse DTDs outright: the real feed never has one, and this rules out
  // any entity-expansion games regardless of how tolerant we are elsewhere.
  if (/<!DOCTYPE/i.test(body) || /<!ENTITY/i.test(body)) {
    throw new AtomParseError('malformed', 'DTD/entity declarations are not allowed');
  }

  const feedOpen = /<feed[\s>]/i.exec(body);
  const feedClose = body.toLowerCase().lastIndexOf('</feed>');
  if (!feedOpen || feedClose === -1 || feedClose < feedOpen.index) {
    throw new AtomParseError('malformed', 'Missing </feed>');
  }
  const feedXml = body.slice(feedOpen.index, feedClose);

  const firstEntry = feedXml.search(/<entry[\s>]/i);
  const headerXml = firstEntry === -1 ? feedXml : feedXml.slice(0, firstEntry);

  const titleRaw = innerOf(headerXml, 'title');
  const countRaw = innerOf(headerXml, 'fullcount');
  if (titleRaw === null) throw new AtomParseError('malformed', 'Missing feed <title>');
  if (countRaw === null) throw new AtomParseError('malformed', 'Missing <fullcount>');
  const countText = toText(countRaw);
  if (!/^\d{1,7}$/.test(countText)) throw new AtomParseError('malformed', 'Invalid <fullcount>');

  const title = toText(titleRaw);

  /** @type {AtomEntry[]} */
  const entries = [];
  if (firstEntry !== -1) {
    const entriesXml = feedXml.slice(firstEntry);
    const openRe = /<entry(?:\s[^>]*)?>/gi;
    let m;
    while ((m = openRe.exec(entriesXml)) !== null) {
      const start = m.index + m[0].length;
      const end = entriesXml.toLowerCase().indexOf('</entry>', start);
      if (end === -1) throw new AtomParseError('malformed', 'Unclosed <entry>');
      const xml = entriesXml.slice(start, end);
      openRe.lastIndex = end + 8;

      const authorXml = innerOf(xml, 'author') ?? '';
      const entry = {
        id: toText(innerOf(xml, 'id') ?? ''),
        title: toText(innerOf(xml, 'title') ?? ''),
        summary: toText(innerOf(xml, 'summary') ?? ''),
        authorName: toText(innerOf(authorXml, 'name') ?? ''),
        authorEmail: toText(innerOf(authorXml, 'email') ?? '').toLowerCase(),
        link: attrOf(xml, 'link', 'href'),
        modified: toText(innerOf(xml, 'modified') ?? ''),
        issued: toText(innerOf(xml, 'issued') ?? ''),
      };
      // An entry without an id cannot be tracked for new-mail detection;
      // fall back to the link, which embeds the message id.
      if (!entry.id) entry.id = entry.link;
      if (!entry.id) continue;
      entries.push(entry);
      if (entries.length >= MAX_ENTRIES) break;
    }
  }

  return {
    title,
    email: emailFromTitle(title),
    fullcount: parseInt(countText, 10),
    entries,
  };
}
