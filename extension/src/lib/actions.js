// @ts-check
/**
 * The message actions Pigeonhole supports, and how each maps onto the two
 * backends:
 * - `api`: Gmail API label changes / trash on the whole conversation
 * - `web`: the `act` code Gmail's own web client sends (undocumented)
 * `hides` = the conversation leaves the unread inbox list afterwards, which
 * is also how a web-mode action is verified (re-read the feed).
 */

/**
 * @typedef {Object} ActionDef
 * @property {string[]} add       Labels to add (API)
 * @property {string[]} remove    Labels to remove (API)
 * @property {boolean} trash      Use threads.trash instead of modify (API)
 * @property {string} web         Gmail web `act` code
 * @property {boolean} hides      Removes the item from the unread inbox list
 */

/** @type {Record<string, ActionDef>} */
export const ACTIONS = {
  read: { add: [], remove: ['UNREAD'], trash: false, web: 'rd', hides: true },
  unread: { add: ['UNREAD'], remove: [], trash: false, web: 'ur', hides: false },
  archive: { add: [], remove: ['INBOX'], trash: false, web: 'rc_^i', hides: true },
  trash: { add: [], remove: [], trash: true, web: 'tr', hides: true },
  spam: { add: ['SPAM'], remove: ['INBOX'], trash: false, web: 'sp', hides: true },
  star: { add: ['STARRED'], remove: [], trash: false, web: 'st', hides: false },
};

export const ACTION_IDS = Object.keys(ACTIONS);

/** @param {unknown} a @returns {a is keyof typeof ACTIONS} */
export function isAction(a) {
  return typeof a === 'string' && Object.hasOwn(ACTIONS, a);
}

/** How actions are carried out. */
export const ACTION_MODES = ['auto', 'web', 'api'];
