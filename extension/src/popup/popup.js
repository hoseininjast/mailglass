// @ts-check
import { localize, initTheme, t, el, errorText, locale } from '../shared/page.js';
import { messageUrl, inboxUrl, GMAIL_ORIGIN } from '../lib/accounts.js';
import { formatMessageTime, formatFullTime, formatCount } from '../lib/format.js';
import { loadSettings, updateSettings, startOfTomorrow, isEnabled, accountDisplayName } from '../lib/settings.js';
import { openInGmail } from '../lib/tabs.js';

/** @typedef {import('../lib/poll.js').AccountState} AccountState */
/** @typedef {import('../lib/settings.js').Settings} Settings */
/** @typedef {import('../lib/atom.js').AtomEntry} AtomEntry */

const STALE_MS = 45_000;
const ALL = '__all__';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @type {{ accounts: AccountState[], settings: Settings | null, meta: { lastPoll?: number, lastError?: string }, selected: string }} */
const view = { accounts: [], settings: null, meta: {}, selected: ALL };

async function load() {
  const [{ accounts, meta, ui }, settings] = await Promise.all([
    chrome.storage.local.get(['accounts', 'meta', 'ui']),
    loadSettings(),
  ]);
  view.accounts = Array.isArray(accounts) ? accounts : [];
  view.meta = meta && typeof meta === 'object' ? meta : {};
  view.settings = settings;
  if (typeof ui?.selected === 'string') view.selected = ui.selected;
  render();
}

/** @param {string} email */
function name(email) {
  const all = view.accounts.map((a) => a.email);
  return view.settings ? accountDisplayName(email, view.settings, all) : email;
}

/** @param {string} email */
function color(email) {
  return view.settings?.accounts[email]?.color || 'var(--accent)';
}

function visibleAccounts() {
  const s = view.settings;
  return view.accounts.filter((a) => !s || isEnabled(a.email, s));
}

// ------------------------------------------------------------------ render

function render() {
  // Re-rendering replaces the tab and row buttons; keep keyboard focus on
  // the same tab / message when a background poll updates the data.
  const focusedId = document.activeElement instanceof HTMLElement && document.activeElement.id ? document.activeElement.id : '';
  const accounts = visibleAccounts();
  if (view.selected !== ALL && !accounts.some((a) => a.email === view.selected)) view.selected = ALL;
  renderDnd();
  renderTabs(accounts);
  renderBanner(accounts);
  renderPanel(accounts);
  renderUpdated();
  if (focusedId && document.activeElement === document.body) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

/** @param {AccountState[]} accounts */
function renderTabs(accounts) {
  const wrap = $('tabs-wrap');
  const tabs = $('tabs');
  wrap.hidden = accounts.length < 2;
  tabs.replaceChildren();
  if (wrap.hidden) return;

  const total = accounts.reduce((n, a) => (a.status === 'signed-out' ? n : n + a.unread), 0);
  tabs.append(makeTab(ALL, t('allAccounts'), total, null, ''));
  for (const a of accounts) {
    const state = a.status === 'signed-out' ? t('stateSignedOutShort') : a.status === 'error' ? '!' : '';
    tabs.append(makeTab(a.email, name(a.email), a.unread, color(a.email), state));
  }
  tabs.classList.toggle('overflowing', tabs.scrollWidth > tabs.clientWidth + 1);
  document.getElementById(`tab-${view.selected}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * @param {string} id
 * @param {string} label
 * @param {number} count
 * @param {string | null} dotColor
 * @param {string} state
 */
function makeTab(id, label, count, dotColor, state) {
  const selected = id === view.selected;
  const tab = el('button', {
    className: 'tab',
    attrs: {
      type: 'button',
      role: 'tab',
      id: `tab-${id}`,
      'aria-selected': String(selected),
      'aria-controls': 'panel',
      tabindex: selected ? '0' : '-1',
      title: id === ALL ? label : id,
    },
  });
  tab.dataset.id = id;
  if (dotColor) {
    const dot = el('span', { className: 'dot', attrs: { 'aria-hidden': 'true' } });
    dot.style.setProperty('--dot', dotColor);
    tab.append(dot);
  }
  tab.append(el('span', { className: 'tab-name', text: label, attrs: { dir: 'auto' } }));
  if (state) {
    tab.append(el('span', { className: 'tab-state', text: state }));
  } else {
    tab.append(el('span', { className: 'tab-count', text: formatCount(count, locale) }));
  }
  const srLabel = state
    ? `${label}, ${state === '!' ? t('stateError') : t('stateSignedOut')}`
    : `${label}, ${t('unreadCount', [formatCount(count, locale)])}`;
  tab.setAttribute('aria-label', srLabel);
  tab.addEventListener('click', () => select(id));
  return tab;
}

/** @param {string} id */
function select(id) {
  view.selected = id;
  chrome.storage.local.set({ ui: { selected: id } });
  render();
  /** @type {HTMLElement | null} */ (document.getElementById(`tab-${id}`))?.focus();
}

/** @param {AccountState[]} accounts */
function renderBanner(accounts) {
  const banner = $('banner');
  banner.className = 'banner';
  const relevant = view.selected === ALL ? accounts : accounts.filter((a) => a.email === view.selected);
  const failing = relevant.filter((a) => a.status === 'error');

  if (view.meta.lastError && accounts.length === 0) {
    banner.textContent = errorText(view.meta.lastError);
    banner.hidden = false;
  } else if (failing.length > 0) {
    banner.textContent = failing.length === 1
      ? t('bannerAccountError', [name(failing[0].email), errorText(failing[0].error)])
      : t('bannerManyErrors', [errorText(failing[0].error)]);
    banner.hidden = false;
  } else {
    banner.hidden = true;
    banner.textContent = '';
  }
}

/** @param {AccountState[]} accounts */
function renderPanel(accounts) {
  const panel = $('panel');
  panel.replaceChildren();
  panel.setAttribute('aria-labelledby', `tab-${view.selected}`);

  if (accounts.length === 0) {
    if (!view.meta.lastPoll) {
      panel.append(el('p', { className: 'state glass', text: t('loading') }));
      return;
    }
    if (view.meta.lastError) {
      panel.append(stateBox(t('emptyErrorTitle'), t('emptyErrorBody'), null));
      return;
    }
    panel.append(stateBox(t('signedOutTitle'), t('signedOutBody'), { label: t('signIn'), url: `${GMAIL_ORIGIN}/mail/`, index: 0 }));
    return;
  }

  const shown = view.selected === ALL ? accounts : accounts.filter((a) => a.email === view.selected);
  const single = shown.length === 1 ? shown[0] : null;

  if (single && single.status === 'signed-out') {
    panel.append(stateBox(t('accountSignedOutTitle'), t('accountSignedOutBody', [single.email]), { label: t('signIn'), url: `${GMAIL_ORIGIN}/mail/`, index: 0 }));
    return;
  }

  /** @type {{ entry: AtomEntry, account: AccountState }[]} */
  const items = [];
  let unread = 0;
  for (const a of shown) {
    if (a.status === 'signed-out') continue;
    unread += a.unread;
    for (const entry of a.entries) items.push({ entry, account: a });
  }
  items.sort((x, y) => (Date.parse(y.entry.modified) || 0) - (Date.parse(x.entry.modified) || 0));

  const card = el('section', { className: 'list-card glass' });
  const head = el('h2', { className: 'group-head' });
  if (single) {
    const dot = el('span', { className: 'dot', attrs: { 'aria-hidden': 'true' } });
    dot.style.setProperty('--dot', color(single.email));
    head.append(dot, el('span', { text: name(single.email), attrs: { dir: 'auto' } }));
  } else {
    head.append(el('span', { text: t('allAccounts') }));
  }
  head.append(el('span', { className: 'count', text: t('unreadCount', [formatCount(unread, locale)]) }));
  card.append(head);
  panel.append(card);

  if (items.length === 0) {
    card.append(el('p', { className: 'state', text: unread > 0 ? t('unreadNotInInbox') : t('emptyInbox') }));
    return;
  }

  const list = el('ul', { className: 'list' });
  const now = Date.now();
  const showAccount = !single;
  for (const { entry, account } of items) {
    list.append(messageRow(entry, account, now, showAccount));
  }
  card.append(list);

  if (unread > items.length) {
    card.append(el('p', { className: 'more', text: t('moreInGmail', [formatCount(unread - items.length, locale)]) }));
  }
}

const graphemes = new Intl.Segmenter(locale, { granularity: 'grapheme' });

/** First visible character of a name, for the avatar (emoji-safe). @param {string} name */
function initial(name) {
  const trimmed = name.replace(/^[\s"'(<\[]+/, '');
  const first = graphemes.segment(trimmed)[Symbol.iterator]().next().value;
  return first ? first.segment.toLocaleUpperCase(locale) : '?';
}

/**
 * @param {AtomEntry} entry
 * @param {AccountState} account
 * @param {number} now
 * @param {boolean} showAccount Show the account name (the "All" view)
 */
function messageRow(entry, account, now, showAccount) {
  const li = el('li');
  const btn = el('button', { className: 'msg', attrs: { type: 'button', id: `msg-${account.email}-${entry.id}` } });
  const from = entry.authorName || entry.authorEmail || t('unknownSender');
  const avatar = el('span', { className: 'avatar', text: initial(from), attrs: { 'aria-hidden': 'true' } });
  avatar.style.setProperty('--dot', color(account.email));
  const subject = entry.title || t('noSubject');
  const when = entry.modified || entry.issued;
  const time = el('time', { className: 'msg-time', text: formatMessageTime(when, now, locale) });
  if (when) {
    time.setAttribute('datetime', when);
    time.title = formatFullTime(when, locale);
  }
  const meta = el('span', { className: 'msg-meta' });
  if (showAccount) meta.append(el('span', { className: 'msg-account', text: name(account.email), attrs: { dir: 'auto' } }));
  meta.append(time);
  btn.append(
    avatar,
    el('span', { className: 'msg-from', text: from, attrs: { dir: 'auto', title: entry.authorEmail } }),
    meta,
    el('span', { className: 'msg-subject', text: subject, attrs: { dir: 'auto' } }),
  );
  if (entry.summary) btn.append(el('span', { className: 'msg-snippet', text: entry.summary, attrs: { dir: 'auto' } }));
  btn.setAttribute('aria-label', t('messageAria', [from, subject, formatFullTime(when, locale), name(account.email)]));
  btn.addEventListener('click', async () => {
    await openInGmail(messageUrl(account.index, entry.link), account.index);
    window.close();
  });
  li.append(btn);
  if (canAct(account.email)) li.append(actionButtons(entry, account, subject));
  return li;
}

/** @param {string} email */
function canAct(email) {
  return !!view.settings?.oauthClientId && view.settings.accounts[email]?.actions === true;
}

/**
 * "Mark as read" and "Delete" for one message. The worker looks the entry up
 * in its own stored state by id; the popup never sends URLs or API ids.
 * @param {AtomEntry} entry
 * @param {AccountState} account
 * @param {string} subject
 */
function actionButtons(entry, account, subject) {
  const box = el('div', { className: 'msg-actions' });
  /** @type {[('read' | 'trash'), string, string][]} */
  const defs = [['read', '#i-check', 'actionMarkReadAria'], ['trash', '#i-trash', 'actionDeleteAria']];
  for (const [action, icon, labelKey] of defs) {
    const b = el('button', {
      className: `act-btn${action === 'trash' ? ' danger' : ''}`,
      attrs: { type: 'button', 'aria-label': t(labelKey, [subject]), title: t(action === 'read' ? 'actionMarkRead' : 'actionDelete') },
    });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', icon);
    svg.append(use);
    b.append(svg);
    b.addEventListener('click', () => runAction(account.email, entry.id, action, box));
    box.append(b);
  }
  return box;
}

/**
 * @param {string} email
 * @param {string} entryId
 * @param {'read' | 'trash'} action
 * @param {HTMLElement} box
 */
async function runAction(email, entryId, action, box) {
  const buttons = /** @type {HTMLButtonElement[]} */ ([...box.querySelectorAll('button')]);
  buttons.forEach((b) => { b.disabled = true; });
  box.closest('li')?.classList.add('pending');
  /** @type {{ ok: boolean, error?: string } | undefined} */
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type: 'action', email, entryId, action });
  } catch {
    res = { ok: false, error: 'error' };
  }
  if (res?.ok) {
    // Storage changes re-render the list without this row; move focus to
    // the list so keyboard users are not left on a removed element.
    $('panel').focus();
    return;
  }
  box.closest('li')?.classList.remove('pending');
  buttons.forEach((b) => { b.disabled = false; });
  const banner = $('banner');
  banner.className = 'banner glass';
  banner.textContent = res?.error === 'reconnect' || res?.error === 'not-connected' ? t('actionErrReconnect', [name(email)])
    : res?.error === 'not-found' ? t('actionErrNotFound')
      : t('actionErrGeneric');
  banner.hidden = false;
}

/**
 * @param {string} title
 * @param {string} body
 * @param {{ label: string, url: string, index: number } | null} action
 */
function stateBox(title, body, action) {
  const box = el('div', { className: 'state-box glass' });
  const img = el('img', { attrs: { src: '../../icons/icon-48.png', width: '48', height: '48', alt: '' } });
  box.append(img, el('strong', { text: title }), el('p', { text: body }));
  if (action) {
    const b = el('button', { className: 'btn btn-primary', text: action.label, attrs: { type: 'button' } });
    b.addEventListener('click', async () => {
      await openInGmail(action.url, action.index);
      window.close();
    });
    box.append(b);
  }
  return box;
}

function renderUpdated() {
  const out = $('updated');
  const last = view.meta.lastPoll;
  if (!last) {
    out.textContent = '';
    return;
  }
  const mins = Math.round((Date.now() - last) / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  out.textContent = t('updated', [mins < 1 ? t('justNow') : rtf.format(-mins, 'minute')]);
}

// --------------------------------------------------------- do not disturb

function renderDnd() {
  const s = view.settings;
  if (!s) return;
  const select = /** @type {HTMLSelectElement} */ ($('dnd'));
  const activeOpt = /** @type {HTMLOptionElement} */ ($('dnd-active'));
  const active = s.dndUntil > Date.now();
  $('dnd-wrap').classList.toggle('on', active);
  if (active) {
    const until = new Intl.DateTimeFormat(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(s.dndUntil));
    activeOpt.textContent = t('dndUntil', [until]);
    activeOpt.hidden = false;
    select.value = 'active';
  } else {
    activeOpt.hidden = true;
    select.value = 'off';
  }
}

$('dnd').addEventListener('change', async (e) => {
  const value = /** @type {HTMLSelectElement} */ (e.target).value;
  const now = Date.now();
  const dndUntil = value === 'hour' ? now + 60 * 60 * 1000 : value === 'tomorrow' ? startOfTomorrow(now) : 0;
  if (value === 'active') return;
  view.settings = await updateSettings((s) => ({ ...s, dndUntil }));
  render();
});

// ----------------------------------------------------------------- actions

async function refresh() {
  const btn = $('refresh');
  if (btn.getAttribute('aria-busy') === 'true') return;
  btn.setAttribute('aria-busy', 'true');
  btn.querySelector('svg')?.classList.add('spin');
  try {
    await chrome.runtime.sendMessage({ type: 'refresh' });
  } catch {
    // Worker unavailable; the next alarm will retry.
  } finally {
    btn.removeAttribute('aria-busy');
    btn.querySelector('svg')?.classList.remove('spin');
    await load();
  }
}

$('refresh').addEventListener('click', refresh);
$('settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});
$('open-gmail').addEventListener('click', async () => {
  const accounts = visibleAccounts();
  const target = accounts.find((a) => a.email === view.selected) || accounts.find((a) => a.status === 'ok');
  const index = target ? target.index : 0;
  await openInGmail(inboxUrl(index), index);
  window.close();
});

// --------------------------------------------------------------- keyboard

// A vertical mouse wheel scrolls the one-row account strip sideways.
$('tabs').addEventListener('wheel', (e) => {
  const strip = $('tabs');
  if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  const rtl = document.documentElement.dir === 'rtl';
  strip.scrollLeft += rtl ? -e.deltaY : e.deltaY;
}, { passive: false });

$('tabs').addEventListener('keydown', (e) => {
  const tabs = /** @type {HTMLElement[]} */ ([...$('tabs').querySelectorAll('[role="tab"]')]);
  const i = tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement));
  if (i === -1) return;
  const rtl = document.documentElement.dir === 'rtl';
  let next = -1;
  if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (i + 1) % tabs.length;
  else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (i - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  if (next === -1) return;
  e.preventDefault();
  select(tabs[next].dataset.id || ALL);
});

$('panel').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = /** @type {HTMLElement[]} */ ([...$('panel').querySelectorAll('.msg')]);
  const i = rows.indexOf(/** @type {HTMLElement} */ (document.activeElement));
  if (i === -1) return;
  e.preventDefault();
  rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
});

// ------------------------------------------------------------------- start

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.accounts || changes.meta || changes.settings)) load();
});

localize();
await initTheme();
await load();
if (!view.meta.lastPoll || Date.now() - view.meta.lastPoll > STALE_MS) refresh();
