// @ts-check
/**
 * Mailglass service worker.
 *
 * MV3 service workers are killed when idle and restarted on events, so all
 * state lives in chrome.storage. The only module-level variable is the
 * in-flight poll promise, which merely de-duplicates concurrent triggers
 * inside one worker lifetime and is safe to lose.
 *
 * Storage layout (chrome.storage.local; nothing uses storage.sync, so no
 * data is uploaded to a sync server):
 *   settings  – see lib/settings.js
 *   accounts  – AccountState[] (lib/poll.js)
 *   seen      – Record<email, string[]> entry ids already announced
 *   meta      – { lastPoll: number, lastError: string }
 * chrome.storage.session (memory only, cleared when the browser closes):
 *   notifs    – Record<notificationId, { url, index, email, entryId }> for clicks
 *   tokens    – Record<email, { accessToken, expiresAt }> Gmail API tokens
 *   hidden    – Record<email, Record<entryId, until>> entries just acted on
 */
import { discoverAccounts, createNetworkFetcher, messageUrl, inboxUrl } from './lib/accounts.js';
import { planNotifications, badgeText } from './lib/detect.js';
import { mergeDiscovery, collectFresh, totalUnread, overallStatus, applyHidden, HIDE_MS } from './lib/poll.js';
import { getToken, forgetToken } from './lib/gauth.js';
import { apiMessageId, applyAction, profileEmail, getMessage, sendReply, markAllInboxRead, sendNewMessage, parseAddressList, MAX_SUBJECT_CHARS, MAX_BODY_CHARS_OUT, GmailApiError } from './lib/gmailapi.js';
import { ACTIONS, isAction } from './lib/actions.js';
import { webSession, sendWebAction } from './lib/gmailweb.js';
import { loadSettings, normalizeSettings, withAccountDefaults, isDndActive, isEnabled, accountDisplayName } from './lib/settings.js';
import { resolveTheme } from './lib/themes.js';
import { openInGmail } from './lib/tabs.js';

/** @typedef {import('./lib/poll.js').AccountState} AccountState */
/** @typedef {import('./lib/settings.js').Settings} Settings */
/** @typedef {import('./lib/detect.js').NotificationPlan} NotificationPlan */

const ALARM = 'poll';
const MAX_NOTIF_MAP = 50;
const ICON = 'icons/icon-128.png';
const fetcher = createNetworkFetcher(fetch.bind(globalThis));

/** @type {Promise<void> | null} */
let inflight = null;

/** @param {string} key @param {(string|number)[]} [subs] */
const t = (key, subs) => chrome.i18n.getMessage(key, subs?.map(String)) || key;

// ---------------------------------------------------------------- polling

/** Poll all accounts once; concurrent callers share the same run. */
/** @param {string} [trigger] What started this check (shown in the check log). */
function poll(trigger = 'other') {
  if (!inflight) {
    inflight = runPoll(trigger).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/** @param {string} trigger */
async function runPoll(trigger) {
  const now = Date.now();
  const stored = await chrome.storage.local.get(['accounts', 'seen']);
  /** @type {AccountState[]} */
  const prev = Array.isArray(stored.accounts) ? stored.accounts : [];
  /** @type {Record<string, string[]>} */
  const prevSeen = stored.seen && typeof stored.seen === 'object' ? stored.seen : {};

  const knownCount = prev.filter((a) => a.status !== 'signed-out').reduce((n, a) => Math.max(n, a.index + 1), 0);
  const started = Date.now();
  const discovery = await discoverAccounts(fetcher, undefined, { knownCount });
  // Read the hidden list after the (slow) network part so an action taken
  // meanwhile is respected.
  const { hidden: storedHidden } = await chrome.storage.session.get('hidden');
  const { accounts, hidden } = applyHidden(mergeDiscovery(prev, discovery, now), storedHidden || {}, Date.now());
  await chrome.storage.session.set({ hidden });
  const { fresh, seen } = collectFresh(accounts, prevSeen);

  let settings = await loadSettings();
  const withDefaults = withAccountDefaults(settings, accounts.map((a) => a.email));
  if (withDefaults !== settings) {
    settings = withDefaults;
    await chrome.storage.local.set({ settings });
  }

  const lastError = discovery.stop.reason === 'error' && discovery.accounts.length === 0
    ? discovery.stop.message || 'error'
    : '';
  // Check log (last 30 runs) so missed checks can be diagnosed in Settings.
  const { checkLog } = await chrome.storage.local.get('checkLog');
  const entry = {
    at: now,
    ms: Date.now() - started,
    trigger,
    found: discovery.accounts.length,
    unread: discovery.accounts.reduce((n, a) => n + a.feed.fullcount, 0),
    errors: (discovery.errors || []).map((e) => `#${e.index} ${e.message}`).concat(discovery.stop.reason === 'error' ? [`#${discovery.stop.index} ${discovery.stop.message}`] : []),
  };
  const log = [entry, ...(Array.isArray(checkLog) ? checkLog : [])].slice(0, 30);
  await chrome.storage.local.set({ accounts, seen, meta: { lastPoll: now, lastError }, checkLog: log });

  await updateBadge(accounts, settings, lastError);

  const enabledFresh = fresh.filter((f) => isEnabled(f.email, settings));
  if (settings.notifications && !isDndActive(settings, Date.now()) && enabledFresh.length > 0) {
    await notify(planNotifications(enabledFresh), accounts, settings);
  }
}

// ------------------------------------------------------------------ badge

/**
 * @param {AccountState[]} accounts
 * @param {Settings} settings
 * @param {string} lastError
 */
async function updateBadge(accounts, settings, lastError) {
  const enabled = (/** @type {string} */ e) => isEnabled(e, settings);
  const total = totalUnread(accounts, enabled);
  const status = lastError ? 'error' : overallStatus(accounts, enabled);
  // The badge sits on the browser toolbar with white text, so always use the
  // darker (light-theme) accent shade, which is verified against white.
  let text = badgeText(total);
  let color = resolveTheme('light', settings.accent, false).accent;
  let title = t('badgeTitle', [total]);
  if (status === 'error') {
    color = '#b3261e';
    text = text || '!';
    title = t('badgeTitleError');
  } else if (status === 'signed-out') {
    color = '#5f6368';
    text = '?';
    title = t('badgeTitleSignedOut');
  }
  await chrome.action.setBadgeBackgroundColor({ color });
  if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title: `${t('extName')} — ${title}` });
}

async function refreshBadgeFromStorage() {
  const { accounts, meta } = await chrome.storage.local.get(['accounts', 'meta']);
  await updateBadge(Array.isArray(accounts) ? accounts : [], await loadSettings(), meta?.lastError || '');
}

// ---------------------------------------------------------- notifications

/**
 * @param {AccountState[]} accounts
 * @param {Settings} settings
 * @param {string} email
 */
function accountName(accounts, settings, email) {
  return accountDisplayName(email, settings, accounts.map((a) => a.email));
}

/**
 * @param {NotificationPlan[]} plans
 * @param {AccountState[]} accounts
 * @param {Settings} settings
 */
async function notify(plans, accounts, settings) {
  const { notifs } = await chrome.storage.session.get('notifs');
  /** @type {Record<string, { url: string, index: number }>} */
  const map = notifs && typeof notifs === 'object' ? notifs : {};

  for (const plan of plans) {
    const id = crypto.randomUUID();
    /** @type {chrome.notifications.NotificationOptions<true>} */
    let options;
    if (plan.kind === 'single') {
      const { entry, email, index } = plan.item;
      options = {
        type: 'basic',
        iconUrl: ICON,
        title: entry.authorName || entry.authorEmail || t('unknownSender'),
        message: entry.title || t('noSubject'),
        contextMessage: accountName(accounts, settings, email),
        priority: 0,
      };
      if (canAct(settings, email)) {
        options.buttons = [{ title: t('actionMarkRead') }, { title: t('actionArchive') }];
      }
      map[id] = { url: messageUrl(index, entry.link), index, email, entryId: entry.id };
    } else {
      const first = plan.items[0];
      const sameAccount = plan.items.every((i) => i.email === first.email);
      options = {
        type: 'basic',
        iconUrl: ICON,
        title: t('notifGroupTitle', [plan.total]),
        message: plan.items
          .map((i) => `${i.entry.authorName || i.entry.authorEmail}: ${i.entry.title || t('noSubject')}`)
          .join('\n'),
        contextMessage: sameAccount ? accountName(accounts, settings, first.email) : t('notifGroupManyAccounts'),
        priority: 0,
      };
      map[id] = { url: inboxUrl(first.index), index: first.index };
    }
    try {
      await chrome.notifications.create(id, options);
    } catch {
      delete map[id];
    }
  }

  const ids = Object.keys(map);
  for (const old of ids.slice(0, Math.max(0, ids.length - MAX_NOTIF_MAP))) delete map[old];
  await chrome.storage.session.set({ notifs: map });
}

/**
 * Sending runs here, so it finishes even if the popup closes meanwhile.
 * On success drop the saved draft (if it is still the one sent); with no
 * popup or side panel open to show the result, show it as a notification.
 * @param {{ ok: boolean, error?: string }} r
 * @param {{ email: string, to: string, subject: string, text: string }} msg
 */
async function afterSend(r, msg) {
  if (r.ok) {
    const { draft } = await chrome.storage.session.get('draft');
    if (draft && draft.to === msg.to && draft.subject === msg.subject && draft.text === msg.text) {
      await chrome.storage.session.remove('draft');
    }
  }
  const open = await chrome.runtime.getContexts({ contextTypes: ['POPUP', 'SIDE_PANEL'] }).catch(() => []);
  if (open.length) return;
  const [settings, { accounts }] = await Promise.all([loadSettings(), chrome.storage.local.get('accounts')]);
  const list = Array.isArray(accounts) ? accounts : [];
  await chrome.notifications.create(`sent-${crypto.randomUUID()}`, {
    type: 'basic',
    iconUrl: ICON,
    title: r.ok ? t('messageSent', [accountName(list, settings, msg.email)]) : t('sendFailed'),
    message: msg.subject || t('noSubject'),
    priority: 0,
  });
}

chrome.notifications.onClicked.addListener(async (id) => {
  const { notifs } = await chrome.storage.session.get('notifs');
  const target = notifs?.[id];
  chrome.notifications.clear(id);
  if (!target) return;
  delete notifs[id];
  await chrome.storage.session.set({ notifs });
  await openInGmail(target.url, target.index);
});

chrome.notifications.onButtonClicked.addListener(async (id, buttonIndex) => {
  const { notifs } = await chrome.storage.session.get('notifs');
  const target = notifs?.[id];
  chrome.notifications.clear(id);
  if (!target?.email || !target.entryId) return;
  const result = await performAction(target.email, target.entryId, buttonIndex === 0 ? 'read' : 'archive');
  if (!result.ok) {
    // Open the message instead so the user can act on it in Gmail.
    await openInGmail(target.url, target.index);
  }
});

chrome.notifications.onClosed.addListener(async (id) => {
  const { notifs } = await chrome.storage.session.get('notifs');
  if (notifs?.[id]) {
    delete notifs[id];
    await chrome.storage.session.set({ notifs });
  }
});

// ----------------------------------------------------------------- alarms

/**
 * Toolbar icon opens the popup or Chrome's side panel (same UI).
 * @param {string} openAs
 */
async function applyOpenAs(openAs) {
  const panel = openAs === 'sidepanel' && !!chrome.sidePanel;
  try {
    await chrome.action.setPopup({ popup: panel ? '' : 'src/popup/popup.html' });
    if (chrome.sidePanel) await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: panel });
  } catch {
    // Older Chrome without side panel support: keep the popup.
  }
}

/** @param {number} minutes */
async function ensureAlarm(minutes) {
  const existing = await chrome.alarms.get(ALARM);
  if (!existing || existing.periodInMinutes !== minutes) {
    await chrome.alarms.create(ALARM, { delayInMinutes: minutes, periodInMinutes: minutes });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) poll('timer');
});

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings();
  await chrome.storage.local.set({ settings });
  await ensureAlarm(settings.pollMinutes);
  await poll('install');
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm((await loadSettings()).pollMinutes);
  await poll('startup');
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const before = normalizeSettings(changes.settings.oldValue);
  const after = normalizeSettings(changes.settings.newValue);
  if (before.pollMinutes !== after.pollMinutes) ensureAlarm(after.pollMinutes);
  if (before.openAs !== after.openAs) applyOpenAs(after.openAs);
  refreshBadgeFromStorage();
});

// ----------------------------------------------------------------- actions

/** @param {Settings} settings @param {string} email */
function apiConnected(settings, email) {
  return !!settings.oauthClientId && settings.accounts[email]?.actions === true;
}

/** Can this account act at all with the current mode? @param {Settings} settings @param {string} email */
function canAct(settings, email) {
  return settings.actionMode === 'api' ? apiConnected(settings, email) : true;
}

const verifyEmail = (/** @type {string} */ token) => profileEmail(fetch.bind(globalThis), token);
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
/** After a web-mode failure, skip web mode for this long when the API is available. */
const WEB_BACKOFF_MS = 6 * 60 * 60 * 1000;

/**
 * Web mode: send the action like Gmail's web client, then confirm it by
 * re-reading the feed (the only trustworthy signal for an undocumented API).
 * @param {{ index: number, email: string }} account
 * @param {string} entryId
 * @param {string} messageId
 * @param {string} action
 * @param {boolean} verifiable The entry is currently in the feed, so its
 *   disappearance proves the action worked
 * @returns {Promise<boolean>}
 */
async function tryWeb(account, entryId, messageId, action, verifiable) {
  const f = fetch.bind(globalThis);
  let session = await webSession(account.index, f);
  if (!session) return false;
  let sent = await sendWebAction(f, account.index, session, messageId, action);
  if (!sent) {
    session = await webSession(account.index, f, { force: true });
    if (!session) return false;
    sent = await sendWebAction(f, account.index, session, messageId, action);
  }
  if (!sent) return false;
  // Nothing observable in the unread feed (star, unread, or an entry that
  // already left it): only Gmail's HTTP answer is available.
  if (!ACTIONS[action].hides || !verifiable) return true;
  for (const wait of [800, 2000]) {
    await sleep(wait);
    const r = await fetcher(account.index);
    if (r.kind === 'ok' && r.feed.email === account.email && !r.feed.entries.some((e) => e.id === entryId)) return true;
  }
  return false;
}

/**
 * Gmail API: needs the account to be connected with the user's client ID.
 * @param {Settings} settings
 * @param {string} email
 * @param {string} messageId
 * @param {string} action
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>}
 */
async function tryApi(settings, email, messageId, action) {
  const auth = { clientId: settings.oauthClientId, email, verifyEmail };
  let tok = await getToken(auth);
  if (!tok.ok) return { ok: false, error: 'reconnect' };
  try {
    await applyAction(fetch.bind(globalThis), tok.token.accessToken, messageId, action);
    return { ok: true };
  } catch (err) {
    if (!(err instanceof GmailApiError)) return { ok: false, error: 'error' };
    if (err.code !== 'unauthorized') return { ok: false, error: err.code };
    // Token revoked or expired early: renew silently once and retry.
    await forgetToken(email);
    tok = await getToken(auth);
    if (!tok.ok) return { ok: false, error: 'reconnect' };
    try {
      await applyAction(fetch.bind(globalThis), tok.token.accessToken, messageId, action);
      return { ok: true };
    } catch (retryErr) {
      return { ok: false, error: retryErr instanceof GmailApiError ? retryErr.code : 'error' };
    }
  }
}

/**
 * Apply an action to a conversation, choosing the backend by mode:
 * - auto (default): web mode first; if it cannot be confirmed, the Gmail
 *   API when the account is connected
 * - web: web mode only;  api: Gmail API only
 * @param {string} email
 * @param {string} entryId Feed entry id (looked up in our own stored state;
 *   the caller never supplies a URL or API id directly)
 * @param {string} action
 * @returns {Promise<{ ok: true, via: string } | { ok: false, error: string }>}
 */
async function performAction(email, entryId, action) {
  if (!isAction(action)) return { ok: false, error: 'bad-request' };
  const settings = await loadSettings();
  const mode = settings.actionMode;
  const { webMode } = await chrome.storage.local.get('webMode');
  const found = await findEntry(email, entryId);
  if (!found) return { ok: false, error: 'not-found' };
  const { account, messageId } = found;
  // Web-mode verification needs "the entry left the feed"; that cannot be
  // checked for "unread" (it re-appears) or "star", so those trust the HTTP answer.

  const api = apiConnected(settings, email);
  const webRecentlyFailed = webMode?.ok === false && Date.now() - (webMode.at || 0) < WEB_BACKOFF_MS;
  // Prefer the API when it is connected and web mode either failed recently
  // or could not be verified for this entry.
  const useWeb = mode === 'web' || (mode === 'auto' && !(api && (webRecentlyFailed || !found.inFeed)));
  const useApi = api && (mode === 'api' || mode === 'auto');

  /** @type {{ ok: true, via: string } | { ok: false, error: string } | null} */
  let result = null;
  if (useWeb) {
    const ok = await tryWeb(account, entryId, messageId, action, found.inFeed);
    // Only a verified result says something about whether web mode works.
    if (found.inFeed && ACTIONS[action].hides) await chrome.storage.local.set({ webMode: { ok, at: Date.now() } });
    if (ok) result = { ok: true, via: 'web' };
  }
  if (!result && useApi) {
    const r = await tryApi(settings, email, messageId, action);
    result = r.ok ? { ok: true, via: 'api' } : r;
  }
  if (!result) result = { ok: false, error: mode === 'web' ? 'web-failed' : api ? 'error' : 'needs-connect' };
  if (!result.ok) return result;

  if (ACTIONS[action].hides) await hideLocally(settings, email, found.entry, found.account.index);
  else if (action === 'unread') await unhideLocally(email, entryId);
  return result;
}

/**
 * Remove an acted-on entry from local state right away (and keep it hidden
 * until the feed catches up).
 * @param {Settings} settings
 * @param {string} email
 * @param {{ id: string }} entry
 * @param {number} index
 */
async function hideLocally(settings, email, entry, index) {
  const entryId = entry.id;
  await rememberActed(email, entry, index);
  // Do not race a poll that is writing the same keys.
  if (inflight) await inflight.catch(() => {});
  const { hidden: h } = await chrome.storage.session.get('hidden');
  const hidden = h && typeof h === 'object' ? h : {};
  (hidden[email] ??= {})[entryId] = Date.now() + HIDE_MS;
  await chrome.storage.session.set({ hidden });
  const { accounts: latest, meta } = await chrome.storage.local.get(['accounts', 'meta']);
  const next = applyHidden(Array.isArray(latest) ? latest : [], hidden, Date.now()).accounts;
  await chrome.storage.local.set({ accounts: next });
  await updateBadge(next, settings, meta?.lastError || '');
}

/** Acted-on entries stay findable (reader open, a second action) this long. */
const ACTED_TTL_MS = 30 * 60 * 1000;
const MAX_ACTED = 60;

/**
 * Keep a copy of an entry that just left the unread list, so the reader and
 * follow-up actions (archive after auto mark-as-read, "mark as unread") can
 * still find it. Memory only.
 * @param {string} email
 * @param {{ id: string }} entry
 * @param {number} index
 */
async function rememberActed(email, entry, index) {
  const { acted: a } = await chrome.storage.session.get('acted');
  const now = Date.now();
  /** @type {Record<string, { email: string, index: number, entry: any, at: number }>} */
  const acted = {};
  for (const [k, v] of Object.entries(a && typeof a === 'object' ? a : {})) if (now - v.at < ACTED_TTL_MS) acted[k] = v;
  acted[`${email}\n${entry.id}`] = { email, index, entry, at: now };
  const keys = Object.keys(acted);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ACTED))) delete acted[k];
  await chrome.storage.session.set({ acted });
}

/**
 * "Mark as unread": stop hiding the entry and re-check so it comes back.
 * @param {string} email
 * @param {string} entryId
 */
async function unhideLocally(email, entryId) {
  const { hidden: h } = await chrome.storage.session.get('hidden');
  if (h?.[email]) {
    delete h[email][entryId];
    await chrome.storage.session.set({ hidden: h });
  }
  poll();
}

/**
 * Run `fn` with a valid API token for `email`, renewing once on 401.
 * @template T
 * @param {Settings} settings
 * @param {string} email
 * @param {(token: string) => Promise<T>} fn
 * @returns {Promise<{ ok: true, value: T } | { ok: false, error: string, detail?: string }>}
 */
async function withApi(settings, email, fn) {
  if (!apiConnected(settings, email)) return { ok: false, error: 'needs-connect' };
  const auth = { clientId: settings.oauthClientId, email, verifyEmail };
  for (let attempt = 0; attempt < 2; attempt++) {
    const tok = await getToken(auth);
    if (!tok.ok) return { ok: false, error: 'reconnect' };
    try {
      return { ok: true, value: await fn(tok.token.accessToken) };
    } catch (err) {
      if (err instanceof GmailApiError && err.code === 'unauthorized' && attempt === 0) {
        await forgetToken(email);
        continue;
      }
      return err instanceof GmailApiError ? { ok: false, error: err.code, detail: err.detail } : { ok: false, error: 'error' };
    }
  }
  return { ok: false, error: 'reconnect' };
}

/**
 * Resolve a feed entry from our own stored state.
 * @param {string} email
 * @param {string} entryId
 */
async function findEntry(email, entryId) {
  const { accounts } = await chrome.storage.local.get('accounts');
  const account = (Array.isArray(accounts) ? accounts : []).find((a) => a.email === email && a.status === 'ok');
  let entry = account?.entries.find((/** @type {{ id: string }} */ e) => e.id === entryId);
  let index = account?.index;
  const inFeed = !!entry;
  if (!entry) {
    // Recently acted on (e.g. auto-marked read when opened in the popup).
    const { acted } = await chrome.storage.session.get('acted');
    const hit = acted?.[`${email}\n${entryId}`];
    if (hit && Date.now() - hit.at < ACTED_TTL_MS) {
      entry = hit.entry;
      index = hit.index;
    }
  }
  const messageId = entry ? apiMessageId(entry) : '';
  if (!entry || !messageId || typeof index !== 'number') return null;
  return { account: { email, index }, entry, messageId, inFeed };
}

const MAX_REPLY_CHARS = 20_000;

/**
 * Mark every unread inbox message of one account as read.
 * Gmail API (connected): all of them. Quick method: only the ones in the
 * feed (Gmail's feed lists at most 20), verified by re-reading the feed.
 * @param {string} email
 * @returns {Promise<{ ok: true, count: number } | { ok: false, error: string }>}
 */
async function markAllRead(email) {
  const settings = await loadSettings();
  const { accounts } = await chrome.storage.local.get('accounts');
  const account = (Array.isArray(accounts) ? accounts : []).find((a) => a.email === email && a.status === 'ok');
  if (!account) return { ok: false, error: 'not-found' };
  const before = account.unread;

  if (apiConnected(settings, email) && settings.actionMode !== 'web') {
    const r = await withApi(settings, email, (token) => markAllInboxRead(fetch.bind(globalThis), token));
    if (r.ok) {
      for (const e of account.entries) await hideLocally(settings, email, e, account.index);
      poll();
      return { ok: true, count: r.value };
    }
    if (settings.actionMode === 'api') return r;
  }
  if (settings.actionMode === 'api') return { ok: false, error: 'needs-connect' };

  const f = fetch.bind(globalThis);
  const session = await webSession(account.index, f, { force: true });
  if (!session) return { ok: false, error: apiConnected(settings, email) ? 'error' : 'needs-connect' };
  for (const e of account.entries) {
    const id = apiMessageId(e);
    if (id) await sendWebAction(f, account.index, session, id, 'read');
  }
  await sleep(1500);
  const check = await fetcher(account.index);
  const ok = check.kind === 'ok' && check.feed.email === email && check.feed.fullcount < before;
  await chrome.storage.local.set({ webMode: { ok, at: Date.now() } });
  poll();
  return ok ? { ok: true, count: before - (check.kind === 'ok' ? check.feed.fullcount : 0) } : { ok: false, error: 'needs-connect' };
}

// ---------------------------------------------------------------- messages

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own extension pages may talk to the worker.
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object') return false;
  if (msg.type === 'action') {
    const { email, entryId, action } = msg;
    if (typeof email !== 'string' || typeof entryId !== 'string' || !isAction(action)) {
      sendResponse({ ok: false, error: 'bad-request' });
      return false;
    }
    performAction(email, entryId, action).then(sendResponse, () => sendResponse({ ok: false, error: 'error' }));
    return true;
  }
  if (msg.type === 'send') {
    const { email, to, cc, bcc, subject, text } = msg;
    const fields = [email, to, cc, bcc, subject, text];
    if (fields.some((f) => typeof f !== 'string') || subject.length > MAX_SUBJECT_CHARS || text.length > MAX_BODY_CHARS_OUT) {
      sendResponse({ ok: false, error: 'bad-request' });
      return false;
    }
    (async () => {
      const [t, c, b] = [parseAddressList(to), parseAddressList(cc), parseAddressList(bcc)];
      if (t.invalid.length || c.invalid.length || b.invalid.length) return { ok: false, error: 'invalid-address' };
      if (!t.addresses.length && !c.addresses.length && !b.addresses.length) return { ok: false, error: 'no-recipient' };
      // Only accounts that are actually signed in and known to us can send.
      const { accounts } = await chrome.storage.local.get('accounts');
      if (!(Array.isArray(accounts) ? accounts : []).some((a) => a.email === email && a.status === 'ok')) return { ok: false, error: 'not-found' };
      const settings = await loadSettings();
      const r = await withApi(settings, email, (token) => sendNewMessage(fetch.bind(globalThis), token, {
        to: t.addresses, cc: c.addresses, bcc: b.addresses, subject, text,
      }));
      return r.ok ? { ok: true } : r;
    })()
      .catch(() => ({ ok: false, error: 'error' }))
      .then(async (r) => {
        await afterSend(r, msg).catch(() => {});
        sendResponse(r);
      });
    return true;
  }
  if (msg.type === 'markAllRead') {
    if (typeof msg.email !== 'string') {
      sendResponse({ ok: false, error: 'bad-request' });
      return false;
    }
    markAllRead(msg.email).then(sendResponse, () => sendResponse({ ok: false, error: 'error' }));
    return true;
  }
  if (msg.type === 'getMessage' || msg.type === 'reply') {
    const { email, entryId, text } = msg;
    if (typeof email !== 'string' || typeof entryId !== 'string') {
      sendResponse({ ok: false, error: 'bad-request' });
      return false;
    }
    if (msg.type === 'reply' && (typeof text !== 'string' || !text.trim() || text.length > MAX_REPLY_CHARS)) {
      sendResponse({ ok: false, error: 'bad-request' });
      return false;
    }
    (async () => {
      const found = await findEntry(email, entryId);
      if (!found) return { ok: false, error: 'not-found' };
      const settings = await loadSettings();
      const f = fetch.bind(globalThis);
      if (msg.type === 'getMessage') {
        const r = await withApi(settings, email, (token) => getMessage(f, token, found.messageId));
        return r.ok ? { ok: true, message: r.value } : r;
      }
      const r = await withApi(settings, email, async (token) => {
        const original = await getMessage(f, token, found.messageId);
        await sendReply(f, token, original, text);
      });
      return r.ok ? { ok: true } : r;
    })().then(sendResponse, () => sendResponse({ ok: false, error: 'error' }));
    return true;
  }
  if (msg.type === 'refresh') {
    poll('popup').then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true; // async response
  }
  return false;
});

// Re-arm the alarm whenever the worker starts (covers updates/reloads where
// neither onInstalled nor onStartup fires for an existing profile).
loadSettings().then((s) => {
  ensureAlarm(s.pollMinutes);
  applyOpenAs(s.openAs);
});
