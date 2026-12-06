// @ts-check
/**
 * "Web mode": perform actions the way Gmail's own web client does, using
 * the browser's existing session. No Google Cloud project needed.
 *
 * WARNING: this is an undocumented interface. It is used only because the
 * user asked for a no-setup default, and it is built to fail safe:
 * - every value taken from Gmail is validated against a strict pattern;
 * - requests go only to https://mail.google.com/mail/u/<0-9>/;
 * - the caller verifies every action by re-reading the Atom feed, and falls
 *   back to the Gmail API (if connected) when the item did not change.
 *
 * Two session values are needed:
 * - `ik`: a short hex id embedded in the Gmail page (GLOBALS[9]);
 * - `at`: the anti-forgery token Gmail keeps in the GMAIL_AT cookie.
 */
import { ACTIONS, isAction } from './actions.js';
import { GMAIL_ORIGIN } from './accounts.js';

const IK_RE = /^[0-9a-f]{8,16}$/;
const AT_RE = /^[A-Za-z0-9_-]{10,200}$/;
const MSG_RE = /^[0-9a-f]{6,32}$/;
const MAX_PAGE_CHARS = 8_000_000;

/**
 * Find `ik` in Gmail page HTML. Tries the known shapes; returns "" if none
 * matches (the caller then falls back to the API).
 * @param {string} html
 * @returns {string}
 */
export function parseIk(html) {
  if (typeof html !== 'string') return '';
  const text = html.length > MAX_PAGE_CHARS ? html.slice(0, MAX_PAGE_CHARS) : html;
  const patterns = [
    // var GLOBALS=[a,b,c,d,e,f,g,h,i,"<ik>",...]
    /GLOBALS\s*=\s*\[(?:(?:null|true|false|-?[\d.]+|"(?:[^"\\]|\\.)*"),\s*){9}"([0-9a-f]{8,16})"/,
    /["']ik["']\s*[:=]\s*["']([0-9a-f]{8,16})["']/,
    /[?&]ik=([0-9a-f]{8,16})\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && IK_RE.test(m[1])) return m[1];
  }
  return '';
}

/**
 * Build the request for one web-mode action.
 * @param {number} index Account index 0..9
 * @param {{ ik: string, at: string }} session
 * @param {string} messageId hex message/thread id from the feed
 * @param {string} action
 * @returns {{ url: string, body: string }}
 */
export function buildWebAction(index, session, messageId, action) {
  if (!Number.isInteger(index) || index < 0 || index > 9) throw new Error('bad-index');
  if (!isAction(action)) throw new Error('bad-action');
  if (!IK_RE.test(session.ik) || !AT_RE.test(session.at)) throw new Error('bad-session');
  if (!MSG_RE.test(messageId)) throw new Error('bad-id');
  const url = new URL(`${GMAIL_ORIGIN}/mail/u/${index}/`);
  url.searchParams.set('ik', session.ik);
  url.searchParams.set('at', session.at);
  url.searchParams.set('act', ACTIONS[action].web);
  url.searchParams.set('t', messageId);
  const body = new URLSearchParams({ t: messageId, at: session.at }).toString();
  return { url: url.toString(), body };
}

/**
 * Get (and cache in session storage) the `ik` / `at` pair for an account.
 * @param {number} index
 * @param {typeof fetch} fetchImpl
 * @param {{ force?: boolean }} [opts]
 * @returns {Promise<{ ik: string, at: string } | null>}
 */
export async function webSession(index, fetchImpl, opts = {}) {
  const key = `web${index}`;
  if (!opts.force) {
    const cached = (await chrome.storage.session.get(key))[key];
    if (cached && IK_RE.test(cached.ik) && AT_RE.test(cached.at)) return cached;
  }
  let at = '';
  try {
    const cookie = await chrome.cookies.get({ url: `${GMAIL_ORIGIN}/mail/u/${index}/`, name: 'GMAIL_AT' });
    at = cookie?.value || '';
  } catch {
    at = '';
  }
  if (!AT_RE.test(at)) return null;
  let html = '';
  try {
    const res = await fetchImpl(`${GMAIL_ORIGIN}/mail/u/${index}/`, { credentials: 'include', cache: 'no-store', redirect: 'manual' });
    if (res.status !== 200) return null;
    html = await res.text();
  } catch {
    return null;
  }
  const ik = parseIk(html);
  if (!ik) return null;
  const session = { ik, at };
  await chrome.storage.session.set({ [key]: session });
  return session;
}

/**
 * Send one web-mode action. Returns true if Gmail answered 2xx; the caller
 * must still verify the result against the feed.
 * @param {typeof fetch} fetchImpl
 * @param {number} index
 * @param {{ ik: string, at: string }} session
 * @param {string} messageId
 * @param {string} action
 */
export async function sendWebAction(fetchImpl, index, session, messageId, action) {
  const { url, body } = buildWebAction(index, session, messageId, action);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body,
    });
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}
