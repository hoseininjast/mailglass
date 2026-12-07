// @ts-check
import { parseAtomFeed, AtomParseError } from './atom.js';

/** @typedef {import('./atom.js').AtomFeed} AtomFeed */

export const GMAIL_ORIGIN = 'https://mail.google.com';
/** Highest account index probed (Google supports /u/0 … /u/9). */
export const MAX_ACCOUNT_INDEX = 9;

/**
 * Result of fetching one account index.
 * - ok: a valid feed came back
 * - signed-out: no signed-in account at this index (redirect, 401/403, HTML)
 * - error: transient problem (offline, 5xx, rate limit, unparseable XML)
 * @typedef {{ kind: 'ok', feed: AtomFeed }
 *   | { kind: 'signed-out' }
 *   | { kind: 'error', message: string }} FetchResult
 */

/**
 * @typedef {(index: number) => Promise<FetchResult>} FeedFetcher
 */

/**
 * @param {number} index
 * @returns {string}
 */
export function feedUrl(index) {
  assertIndex(index);
  return `${GMAIL_ORIGIN}/mail/u/${index}/feed/atom`;
}

/**
 * @param {number} index
 */
function assertIndex(index) {
  if (!Number.isInteger(index) || index < 0 || index > MAX_ACCOUNT_INDEX) {
    throw new RangeError(`Invalid account index: ${index}`);
  }
}

/**
 * Classify an HTTP response (already read to text) into a FetchResult.
 * Pure function so it can be unit-tested without network access.
 *
 * @param {{ status: number, type?: string, contentType?: string, body: string }} res
 * @returns {FetchResult}
 */
export function classifyResponse(res) {
  // fetch(..., { redirect: 'manual' }) yields an opaque redirect: Gmail is
  // sending us to a login page or to a different account index.
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
    return { kind: 'signed-out' };
  }
  if (res.status === 401 || res.status === 403) return { kind: 'signed-out' };
  if (res.status === 429) return { kind: 'error', message: 'rate-limited' };
  if (res.status < 200 || res.status >= 300) return { kind: 'error', message: `http-${res.status}` };

  const ct = (res.contentType || '').toLowerCase();
  if (ct.includes('text/html')) return { kind: 'signed-out' };

  try {
    return { kind: 'ok', feed: parseAtomFeed(res.body) };
  } catch (err) {
    if (err instanceof AtomParseError) {
      // HTML login page served with a non-HTML content type, etc.
      if (err.code === 'not-feed') return { kind: 'signed-out' };
      return { kind: 'error', message: `parse-${err.code}` };
    }
    throw err;
  }
}

/**
 * Real network fetcher used by the service worker. Uses the browser's own
 * Google session cookies; never sends anything except the cookie Chrome
 * attaches for mail.google.com.
 * @param {typeof fetch} fetchImpl
 * @param {number} [timeoutMs]
 * @returns {FeedFetcher}
 */
export function createNetworkFetcher(fetchImpl, timeoutMs = 15_000) {
  return async (index) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(feedUrl(index), {
        credentials: 'include',
        cache: 'no-store',
        redirect: 'manual',
        signal: ctrl.signal,
      });
      const body = res.type === 'opaqueredirect' ? '' : await res.text();
      return classifyResponse({
        status: res.status,
        type: res.type,
        contentType: res.headers.get('content-type') || '',
        body,
      });
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      return { kind: 'error', message: aborted ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * @typedef {Object} DiscoveredAccount
 * @property {number} index
 * @property {string} email
 * @property {AtomFeed} feed
 */

/**
 * @typedef {Object} DiscoveryResult
 * @property {DiscoveredAccount[]} accounts
 * @property {{ index: number, message: string }[]} [errors] Indexes that failed but were skipped
 * @property {{ index: number, reason: 'signed-out' | 'error' | 'duplicate' | 'no-email' | 'max', message?: string }} stop
 */

/**
 * Probe account indexes 0..MAX in order. Stops at the first index that is
 * signed out, errors, has no recognizable address, or repeats an address
 * already seen (Google maps out-of-range indexes onto existing accounts).
 *
 * Transient errors are retried once. An index that still fails is skipped
 * (not a stop) while it is below `knownCount`, the number of accounts seen
 * last time, so later accounts keep updating.
 *
 * @param {FeedFetcher} fetcher
 * @param {number} [maxIndex]
 * @param {{ knownCount?: number, retryDelayMs?: number }} [opts]
 * @returns {Promise<DiscoveryResult>}
 */
export async function discoverAccounts(fetcher, maxIndex = MAX_ACCOUNT_INDEX, opts = {}) {
  const knownCount = Math.min(opts.knownCount ?? 0, maxIndex + 1);
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  /** @type {DiscoveredAccount[]} */
  const accounts = [];
  /** @type {{ index: number, message: string }[]} */
  const errors = [];
  const seen = new Set();
  for (let index = 0; index <= maxIndex; index++) {
    let result = await fetcher(index);
    if (result.kind === 'error') {
      // Transient (network blip, 429, 5xx): retry once before giving up.
      if (retryDelayMs > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
      result = await fetcher(index);
    }
    if (result.kind === 'signed-out') return { accounts, errors, stop: { index, reason: 'signed-out' } };
    if (result.kind === 'error') {
      // One failing account must not freeze the accounts after it: keep
      // probing while we are still within the accounts we knew about.
      if (index + 1 < knownCount) {
        errors.push({ index, message: result.message });
        continue;
      }
      return { accounts, errors, stop: { index, reason: 'error', message: result.message } };
    }
    const email = result.feed.email;
    if (!email) return { accounts, errors, stop: { index, reason: 'no-email' } };
    if (seen.has(email)) return { accounts, errors, stop: { index, reason: 'duplicate' } };
    seen.add(email);
    accounts.push({ index, email, feed: result.feed });
  }
  return { accounts, errors, stop: { index: maxIndex + 1, reason: 'max' } };
}

/**
 * Build the URL that opens one message in the right account. The feed link
 * looks like `https://mail.google.com/mail?account_id=…&message_id=…&view=conv&extsrc=atom`.
 * We only ever open mail.google.com URLs: anything else in the feed is ignored
 * and we fall back to the account's inbox.
 *
 * @param {number} index
 * @param {string} feedLink
 * @returns {string}
 */
export function messageUrl(index, feedLink) {
  assertIndex(index);
  const inbox = inboxUrl(index);
  let parsed;
  try {
    parsed = new URL(feedLink);
  } catch {
    return inbox;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'mail.google.com') return inbox;
  const messageId = parsed.searchParams.get('message_id');
  if (!messageId || !/^[0-9a-zA-Z_-]{1,64}$/.test(messageId)) return inbox;
  const out = new URL(`${GMAIL_ORIGIN}/mail/u/${index}/`);
  const accountId = parsed.searchParams.get('account_id');
  if (accountId) out.searchParams.set('account_id', accountId);
  out.searchParams.set('message_id', messageId);
  out.searchParams.set('view', 'conv');
  out.searchParams.set('extsrc', 'atom');
  return out.toString();
}

/**
 * @param {number} index
 * @returns {string}
 */
export function inboxUrl(index) {
  assertIndex(index);
  return `${GMAIL_ORIGIN}/mail/u/${index}/#inbox`;
}

/**
 * Account index of a Gmail tab URL, or -1 if it is not a Gmail mailbox URL.
 * `https://mail.google.com/mail/` with no /u/N/ is account 0.
 * @param {string} url
 * @returns {number}
 */
export function indexFromGmailUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return -1;
  }
  if (u.protocol !== 'https:' || u.hostname !== 'mail.google.com') return -1;
  const m = /^\/mail\/u\/(\d)(?:\/|$)/.exec(u.pathname);
  if (m) return Number(m[1]);
  return /^\/mail(?:\/|$)/.test(u.pathname) ? 0 : -1;
}
