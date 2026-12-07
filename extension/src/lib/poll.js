// @ts-check
import { detectNewMail } from './detect.js';

/** @typedef {import('./accounts.js').DiscoveryResult} DiscoveryResult */
/** @typedef {import('./atom.js').AtomEntry} AtomEntry */
/** @typedef {import('./detect.js').FreshItem} FreshItem */

/**
 * Persisted per-account state.
 * @typedef {Object} AccountState
 * @property {string} email
 * @property {number} index        Last known /u/N/ index (-1 if unknown)
 * @property {'ok' | 'signed-out' | 'error'} status
 * @property {number} unread       Gmail's fullcount (may exceed entries.length)
 * @property {AtomEntry[]} entries Up to 20 most recent unread messages
 * @property {number} lastChecked  Epoch ms of last attempt
 * @property {number} lastOk       Epoch ms of last successful fetch (0 = never)
 * @property {string} error        Short machine-readable reason, "" when ok
 */

const MAX_TRACKED_ACCOUNTS = 20;

/**
 * Merge one discovery run into the previous account list.
 *
 * Found accounts become `ok`. Previously known accounts that were not found:
 * - if discovery stopped because of a transient error, we cannot tell
 *   whether they still exist → `error`, keeping their last data (stale);
 * - otherwise they are no longer signed in → `signed-out`, data cleared.
 *
 * @param {AccountState[]} prev
 * @param {DiscoveryResult} discovery
 * @param {number} now
 * @returns {AccountState[]}
 */
export function mergeDiscovery(prev, discovery, now) {
  const byEmail = new Map(prev.map((a) => [a.email, a]));
  /** @type {AccountState[]} */
  const out = [];
  const found = new Set();
  for (const d of discovery.accounts) {
    found.add(d.email);
    out.push({
      email: d.email,
      index: d.index,
      status: 'ok',
      unread: d.feed.fullcount,
      entries: d.feed.entries,
      lastChecked: now,
      lastOk: now,
      error: '',
    });
  }
  // If the very first run fails there are no accounts to mark; the caller
  // stores the run-level error (meta.lastError) for the popup instead.
  const transient = discovery.stop.reason === 'error' || (discovery.errors?.length ?? 0) > 0;
  const firstError = discovery.stop.message || discovery.errors?.[0]?.message || 'error';
  for (const old of byEmail.values()) {
    if (found.has(old.email)) continue;
    out.push(transient
      ? { ...old, status: 'error', lastChecked: now, error: firstError }
      : { ...old, status: 'signed-out', unread: 0, entries: [], lastChecked: now, error: '' });
  }
  return out.slice(0, MAX_TRACKED_ACCOUNTS);
}

/**
 * Run new-mail detection for every `ok` account.
 * @param {AccountState[]} accounts
 * @param {Record<string, string[]>} seenByEmail
 * @returns {{ fresh: FreshItem[], seen: Record<string, string[]> }}
 */
export function collectFresh(accounts, seenByEmail) {
  /** @type {FreshItem[]} */
  const fresh = [];
  /** @type {Record<string, string[]>} */
  const seen = {};
  for (const a of accounts) {
    if (a.status !== 'ok') {
      // Keep memory for temporarily unreachable accounts so they do not
      // re-baseline (or re-announce) when they come back.
      if (seenByEmail[a.email]) seen[a.email] = seenByEmail[a.email];
      continue;
    }
    const r = detectNewMail(seenByEmail[a.email], a.entries);
    seen[a.email] = r.seen;
    for (const entry of r.fresh) fresh.push({ email: a.email, index: a.index, entry });
  }
  return { fresh, seen };
}

/**
 * Total unread across enabled accounts we have data for.
 * @param {AccountState[]} accounts
 * @param {(email: string) => boolean} isEnabled
 */
export function totalUnread(accounts, isEnabled) {
  return accounts.reduce((sum, a) => (a.status !== 'signed-out' && isEnabled(a.email) ? sum + a.unread : sum), 0);
}

/**
 * Overall status used for the badge color and popup banner.
 * @param {AccountState[]} accounts
 * @param {(email: string) => boolean} isEnabled
 * @returns {'ok' | 'error' | 'signed-out'}
 */
export function overallStatus(accounts, isEnabled) {
  const enabled = accounts.filter((a) => isEnabled(a.email));
  if (enabled.some((a) => a.status === 'error')) return 'error';
  if (enabled.length === 0 || enabled.every((a) => a.status === 'signed-out')) return 'signed-out';
  return 'ok';
}

/** How long an entry acted on stays hidden while the feed catches up. */
export const HIDE_MS = 3 * 60 * 1000;

/**
 * Hide entries the user just marked as read / deleted, so a feed that has
 * not caught up yet does not bring them back for a moment.
 * @param {AccountState[]} accounts
 * @param {Record<string, Record<string, number>>} hidden email -> entryId -> hide-until (ms)
 * @param {number} now
 * @returns {{ accounts: AccountState[], hidden: Record<string, Record<string, number>> }}
 */
export function applyHidden(accounts, hidden, now) {
  /** @type {Record<string, Record<string, number>>} */
  const live = {};
  for (const [email, ids] of Object.entries(hidden || {})) {
    for (const [id, until] of Object.entries(ids || {})) {
      if (typeof until === 'number' && until > now) (live[email] ??= {})[id] = until;
    }
  }
  const out = accounts.map((a) => {
    const ids = live[a.email];
    if (!ids || a.status === 'signed-out') return a;
    const entries = a.entries.filter((e) => !Object.hasOwn(ids, e.id));
    const removed = a.entries.length - entries.length;
    return removed ? { ...a, entries, unread: Math.max(0, a.unread - removed) } : a;
  });
  return { accounts: out, hidden: live };
}
