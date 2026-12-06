// @ts-check

/** @typedef {import('./atom.js').AtomEntry} AtomEntry */

/** How many entry ids to remember per account. */
export const SEEN_LIMIT = 200;
/** Above this many new messages in one poll cycle, send one grouped notification. */
export const GROUP_THRESHOLD = 3;

/**
 * Work out which entries are new since the previous poll.
 *
 * - `prevSeen === undefined` means we have never checked this account: we
 *   record a silent baseline so installing the extension (or adding an
 *   account) does not produce a notification flood.
 * - Ids still visible stay first; ids that dropped out of the feed are kept
 *   (up to SEEN_LIMIT) so a message that briefly disappears and comes back
 *   is not announced twice.
 *
 * @param {string[] | undefined} prevSeen
 * @param {AtomEntry[]} entries
 * @returns {{ fresh: AtomEntry[], seen: string[], baseline: boolean }}
 */
export function detectNewMail(prevSeen, entries) {
  const currentIds = [];
  const currentSet = new Set();
  for (const e of entries) {
    if (e.id && !currentSet.has(e.id)) {
      currentSet.add(e.id);
      currentIds.push(e.id);
    }
  }
  if (!Array.isArray(prevSeen)) {
    return { fresh: [], seen: currentIds.slice(0, SEEN_LIMIT), baseline: true };
  }
  const prevSet = new Set(prevSeen);
  const fresh = [];
  const freshIds = new Set();
  for (const e of entries) {
    if (e.id && !prevSet.has(e.id) && !freshIds.has(e.id)) {
      freshIds.add(e.id);
      fresh.push(e);
    }
  }
  const older = prevSeen.filter((id) => !currentSet.has(id));
  return { fresh, seen: [...currentIds, ...older].slice(0, SEEN_LIMIT), baseline: false };
}

/**
 * @typedef {Object} FreshItem
 * @property {string} email   Account the message belongs to
 * @property {number} index   Account index (/u/N/)
 * @property {AtomEntry} entry
 */

/**
 * @typedef {{ kind: 'single', item: FreshItem }
 *   | { kind: 'group', items: FreshItem[], total: number }} NotificationPlan
 */

/**
 * Decide how to announce the new messages found in one poll cycle.
 * Up to GROUP_THRESHOLD messages: one notification each. More: one summary.
 * @param {FreshItem[]} items
 * @returns {NotificationPlan[]}
 */
export function planNotifications(items) {
  if (items.length === 0) return [];
  if (items.length > GROUP_THRESHOLD) return [{ kind: 'group', items: items.slice(0, 5), total: items.length }];
  return items.map((item) => ({ kind: 'single', item }));
}

/**
 * Format a badge number: "" for zero, "999+" above 999.
 * @param {number} n
 * @returns {string}
 */
export function badgeText(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n > 999 ? '999+' : String(Math.floor(n));
}
