// @ts-check
/**
 * Pigeonhole service worker.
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
 * chrome.storage.session:
 *   notifs    – Record<notificationId, { url, index }> for click handling
 */
import { discoverAccounts, createNetworkFetcher, messageUrl, inboxUrl } from './lib/accounts.js';
import { planNotifications, badgeText } from './lib/detect.js';
import { mergeDiscovery, collectFresh, totalUnread, overallStatus } from './lib/poll.js';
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
function poll() {
  if (!inflight) {
    inflight = runPoll().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

async function runPoll() {
  const now = Date.now();
  const stored = await chrome.storage.local.get(['accounts', 'seen']);
  /** @type {AccountState[]} */
  const prev = Array.isArray(stored.accounts) ? stored.accounts : [];
  /** @type {Record<string, string[]>} */
  const prevSeen = stored.seen && typeof stored.seen === 'object' ? stored.seen : {};

  const discovery = await discoverAccounts(fetcher);
  const accounts = mergeDiscovery(prev, discovery, now);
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
  await chrome.storage.local.set({ accounts, seen, meta: { lastPoll: now, lastError } });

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
      map[id] = { url: messageUrl(index, entry.link), index };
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

chrome.notifications.onClicked.addListener(async (id) => {
  const { notifs } = await chrome.storage.session.get('notifs');
  const target = notifs?.[id];
  chrome.notifications.clear(id);
  if (!target) return;
  delete notifs[id];
  await chrome.storage.session.set({ notifs });
  await openInGmail(target.url, target.index);
});

chrome.notifications.onClosed.addListener(async (id) => {
  const { notifs } = await chrome.storage.session.get('notifs');
  if (notifs?.[id]) {
    delete notifs[id];
    await chrome.storage.session.set({ notifs });
  }
});

// ----------------------------------------------------------------- alarms

/** @param {number} minutes */
async function ensureAlarm(minutes) {
  const existing = await chrome.alarms.get(ALARM);
  if (!existing || existing.periodInMinutes !== minutes) {
    await chrome.alarms.create(ALARM, { delayInMinutes: minutes, periodInMinutes: minutes });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) poll();
});

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings();
  await chrome.storage.local.set({ settings });
  await ensureAlarm(settings.pollMinutes);
  await poll();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm((await loadSettings()).pollMinutes);
  await poll();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const before = normalizeSettings(changes.settings.oldValue);
  const after = normalizeSettings(changes.settings.newValue);
  if (before.pollMinutes !== after.pollMinutes) ensureAlarm(after.pollMinutes);
  refreshBadgeFromStorage();
});

// ---------------------------------------------------------------- messages

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own extension pages may talk to the worker.
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object') return false;
  if (msg.type === 'refresh') {
    poll().then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true; // async response
  }
  return false;
});

// Re-arm the alarm whenever the worker starts (covers updates/reloads where
// neither onInstalled nor onStartup fires for an existing profile).
loadSettings().then((s) => ensureAlarm(s.pollMinutes));
