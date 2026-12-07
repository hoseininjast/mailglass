// @ts-check
import { THEME_IDS, ACCENT_IDS, ACCOUNT_COLORS } from './themes.js';
import { isValidClientId } from './gauth.js';
import { ACTION_MODES } from './actions.js';

/**
 * @typedef {Object} AccountPrefs
 * @property {boolean} enabled
 * @property {string} label   User-chosen display name ("" = use the address)
 * @property {string} color   One of ACCOUNT_COLORS
 * @property {boolean} actions Connected with Google for mark-as-read / delete
 */

/**
 * @typedef {Object} Settings
 * @property {number} pollMinutes 1–15
 * @property {boolean} notifications
 * @property {string} theme   One of THEME_IDS
 * @property {string} accent  One of ACCENT_IDS
 * @property {number} dndUntil Epoch ms; 0 = Do Not Disturb off
 * @property {boolean} effects Glass effects (blur, color wash); off = solid, cheapest to draw
 * @property {string} oauthClientId User's own OAuth client ID ("" = API actions unavailable)
 * @property {string} actionMode 'auto' (web first, API fallback) | 'web' | 'api'
 * @property {boolean} openInPopup Clicking a message opens it in the popup (else in Gmail)
 * @property {string} openAs Toolbar icon opens 'popup' | 'sidepanel'
 * @property {boolean} markReadOnOpen Opening a message in the popup marks it as read
 * @property {Record<string, AccountPrefs>} accounts Keyed by lowercase address
 */

/** @type {Settings} */
export const DEFAULT_SETTINGS = Object.freeze({
  pollMinutes: 1,
  notifications: true,
  theme: 'system',
  accent: 'blue',
  dndUntil: 0,
  effects: true,
  oauthClientId: '',
  actionMode: 'auto',
  openInPopup: true,
  openAs: 'popup',
  markReadOnOpen: true,
  accounts: {},
});

export const MIN_POLL = 1;
export const MAX_POLL = 15;
export const MAX_LABEL = 40;
const MAX_ACCOUNTS = 20;

/**
 * Coerce anything read from storage (or sent by a page) into a valid
 * Settings object. Unknown keys are dropped; bad values fall back to defaults.
 * @param {unknown} raw
 * @returns {Settings}
 */
export function normalizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  const poll = Number(r.pollMinutes);
  /** @type {Record<string, AccountPrefs>} */
  const accounts = {};
  if (r.accounts && typeof r.accounts === 'object') {
    for (const [email, p] of Object.entries(r.accounts).slice(0, MAX_ACCOUNTS)) {
      if (typeof email !== 'string' || !email.includes('@') || email.length > 254) continue;
      accounts[email.toLowerCase()] = normalizeAccountPrefs(p, 0);
    }
  }
  return {
    pollMinutes: Number.isInteger(poll) && poll >= MIN_POLL && poll <= MAX_POLL ? poll : DEFAULT_SETTINGS.pollMinutes,
    notifications: typeof r.notifications === 'boolean' ? r.notifications : DEFAULT_SETTINGS.notifications,
    theme: typeof r.theme === 'string' && THEME_IDS.includes(r.theme) ? r.theme : DEFAULT_SETTINGS.theme,
    // "rose" was replaced by "red" in 1.1.
    accent: r.accent === 'rose' ? 'red' : typeof r.accent === 'string' && ACCENT_IDS.includes(r.accent) ? r.accent : DEFAULT_SETTINGS.accent,
    dndUntil: Number.isFinite(r.dndUntil) && Number(r.dndUntil) > 0 ? Number(r.dndUntil) : 0,
    effects: typeof r.effects === 'boolean' ? r.effects : DEFAULT_SETTINGS.effects,
    openAs: r.openAs === 'sidepanel' ? 'sidepanel' : 'popup',
    openInPopup: typeof r.openInPopup === 'boolean' ? r.openInPopup : DEFAULT_SETTINGS.openInPopup,
    markReadOnOpen: typeof r.markReadOnOpen === 'boolean' ? r.markReadOnOpen : DEFAULT_SETTINGS.markReadOnOpen,
    actionMode: typeof r.actionMode === 'string' && ACTION_MODES.includes(r.actionMode) ? r.actionMode : DEFAULT_SETTINGS.actionMode,
    oauthClientId: typeof r.oauthClientId === 'string' && isValidClientId(r.oauthClientId) ? r.oauthClientId.trim() : '',
    accounts,
  };
}

/**
 * @param {unknown} raw
 * @param {number} position Used to pick a default color for new accounts
 * @returns {AccountPrefs}
 */
export function normalizeAccountPrefs(raw, position) {
  const p = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  const fallbackColor = ACCOUNT_COLORS[position % ACCOUNT_COLORS.length];
  return {
    enabled: typeof p.enabled === 'boolean' ? p.enabled : true,
    label: typeof p.label === 'string' ? p.label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_LABEL) : '',
    color: typeof p.color === 'string' && ACCOUNT_COLORS.includes(p.color) ? p.color : fallbackColor,
    actions: p.actions === true,
  };
}

/**
 * Ensure every known account address has prefs, assigning colors in order.
 * Returns the same object if nothing changed.
 * @param {Settings} settings
 * @param {string[]} emails
 * @returns {Settings}
 */
export function withAccountDefaults(settings, emails) {
  let changed = false;
  const accounts = { ...settings.accounts };
  let pos = Object.keys(accounts).length;
  for (const email of emails) {
    if (!accounts[email]) {
      accounts[email] = normalizeAccountPrefs(undefined, pos++);
      changed = true;
    }
  }
  return changed ? { ...settings, accounts } : settings;
}

/**
 * @param {Settings} settings
 * @param {number} now
 * @returns {boolean}
 */
export function isDndActive(settings, now) {
  return settings.dndUntil > now;
}

/**
 * Epoch ms for "until tomorrow": the next local midnight after `now`.
 * @param {number} now
 * @returns {number}
 */
export function startOfTomorrow(now) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/**
 * Compact account name: the part before "@" (so "ali.rezaei@example.com"
 * shows as "ali.rezaei"). If another known account has the same local part
 * (e.g. ali@example.net and ali@example.org) the full address is kept so the
 * two stay distinguishable.
 * @param {string} email
 * @param {string[]} allEmails
 */
export function shortAccountName(email, allEmails) {
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const clash = allEmails.some((other) => other !== email && other.slice(0, other.lastIndexOf('@')) === local);
  return clash ? email : local;
}

/**
 * Name to show for an account: the user's label if set, else the short name.
 * @param {string} email
 * @param {Settings} settings
 * @param {string[]} allEmails
 */
export function accountDisplayName(email, settings, allEmails) {
  return settings.accounts[email]?.label || shortAccountName(email, allEmails);
}

/** @param {string} email @param {Settings} settings */
export function isEnabled(email, settings) {
  return settings.accounts[email]?.enabled !== false;
}

// ---- chrome.storage helpers (not used by unit tests) ----

/** @returns {Promise<Settings>} */
export async function loadSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return normalizeSettings(settings);
}

/**
 * Read-modify-write the settings object.
 * @param {(s: Settings) => Settings} update
 * @returns {Promise<Settings>}
 */
export async function updateSettings(update) {
  const next = normalizeSettings(update(await loadSettings()));
  await chrome.storage.local.set({ settings: next });
  return next;
}
