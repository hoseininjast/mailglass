// @ts-check
import { localize, initTheme, t, el, errorText, locale } from '../shared/page.js';
import { messageUrl, inboxUrl, GMAIL_ORIGIN } from '../lib/accounts.js';
import { parseAddressList, MAX_SUBJECT_CHARS, MAX_BODY_CHARS_OUT } from '../lib/gmailapi.js';
import { formatMessageTime, formatFullTime, formatCount } from '../lib/format.js';
import { loadSettings, updateSettings, startOfTomorrow, isEnabled, accountDisplayName } from '../lib/settings.js';
import { openInGmail } from '../lib/tabs.js';
import { queryTerms, entryMatches } from '../lib/search.js';
import { findOtp } from '../lib/otp.js';

/** @typedef {import('../lib/poll.js').AccountState} AccountState */
/** @typedef {import('../lib/settings.js').Settings} Settings */
/** @typedef {import('../lib/atom.js').AtomEntry} AtomEntry */

/**
 * The message open in the popup. `entry` is a copy, so the reader keeps
 * working after the message leaves the unread list (e.g. marked as read).
 * @typedef {{ email: string, entryId: string, index: number, entry: AtomEntry, read: 'idle' | 'busy' | 'read' | 'unread' | 'failed' }} Reader
 */

const ALL = '__all__';
/** Running in Chrome's side panel (panel.html → popup.html?panel=1) instead of the popup. */
const IN_PANEL = new URLSearchParams(location.search).has('panel');
if (IN_PANEL) document.documentElement.classList.add('panel');

/** Close the popup after handing off to Gmail; the side panel stays open. */
function closeUi() {
  if (!IN_PANEL) window.close();
}

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @type {{ accounts: AccountState[], settings: Settings | null, meta: { lastPoll?: number, lastError?: string }, selected: string, reader: Reader | null, compose: boolean, query: string }} */
const view = { accounts: [], settings: null, meta: {}, selected: ALL, reader: null, compose: false, query: '' };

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
  $('tabs-wrap').hidden = $('tabs-wrap').hidden || !!view.reader || view.compose;
  if (view.compose) renderCompose();
  else if (view.reader) renderReader();
  else renderPanel(accounts);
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

  if (view.query) {
    renderResults(panel, items, single);
    return;
  }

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
  if (single && unread > 0 && canAct(single.email)) head.append(markAllButton(single, unread));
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

/**
 * Search results: the unread messages already loaded that match the query,
 * plus a way to run the same search over all mail in Gmail.
 * @param {HTMLElement} panel
 * @param {{ entry: AtomEntry, account: AccountState }[]} items
 * @param {AccountState | null} single
 */
function renderResults(panel, items, single) {
  const terms = queryTerms(view.query);
  const hits = items.filter(({ entry }) => entryMatches(entry, terms));
  const card = el('section', { className: 'list-card glass results', attrs: { 'aria-live': 'polite' } });
  const head = el('h2', { className: 'group-head' });
  head.append(
    el('span', { className: 'results-title', text: t('searchResultsFor', [view.query]), attrs: { dir: 'auto' } }),
    el('span', { className: 'count', text: t('searchMatches', [formatCount(hits.length, locale)]) }),
  );
  const clear = el('button', { className: 'link-btn mark-all', text: t('searchClear'), attrs: { type: 'button', id: 'search-clear' } });
  clear.addEventListener('click', () => clearSearch(true));
  head.append(clear);
  card.append(head);

  if (hits.length) {
    const list = el('ul', { className: 'list' });
    const now = Date.now();
    for (const { entry, account } of hits) list.append(messageRow(entry, account, now, !single));
    card.append(list);
  } else {
    card.append(el('p', { className: 'state', text: t('searchNoUnread') }));
  }

  const more = el('div', { className: 'search-all' });
  const go = el('button', { className: 'btn', attrs: { type: 'button', id: 'search-gmail' } });
  go.append(svgIcon('#i-search', 'icon icon-sm'), el('span', { text: t('searchAllInGmail') }), svgIcon('#i-open', 'icon icon-sm'));
  go.addEventListener('click', () => searchInGmail(view.query));
  more.append(go);
  card.append(more);
  panel.append(card);
}

/**
 * "Mark all as read" for one account, with a second click to confirm.
 * @param {AccountState} account
 * @param {number} unread
 */
function markAllButton(account, unread) {
  const b = el('button', { className: 'link-btn mark-all', text: t('markAllRead'), attrs: { type: 'button', id: `mark-all-${account.email}` } });
  let armed = false;
  /** @type {number} */
  let timer = 0;
  b.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      b.textContent = t('markAllConfirm', [formatCount(unread, locale)]);
      b.classList.add('armed');
      timer = setTimeout(() => {
        armed = false;
        b.textContent = t('markAllRead');
        b.classList.remove('armed');
      }, 4000);
      return;
    }
    clearTimeout(timer);
    b.disabled = true;
    b.textContent = t('markingAll');
    const res = await chrome.runtime.sendMessage({ type: 'markAllRead', email: account.email }).catch(() => ({ ok: false }));
    if (!res?.ok) {
      b.disabled = false;
      armed = false;
      b.textContent = t('markAllRead');
      b.classList.remove('armed');
      showError(res?.error, account.email);
    }
  });
  return b;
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
    if (view.settings?.openInPopup !== false) {
      openReader(account, entry);
      return;
    }
    await openInGmail(messageUrl(account.index, entry.link), account.index);
    closeUi();
  });
  li.append(btn);
  const code = findOtp(entry);
  if (code) {
    li.classList.add('has-otp');
    li.append(otpButton(code));
  }
  if (canAct(account.email)) li.append(actionButtons(entry, account, subject));
  return li;
}

/** Copy a one-time code from the list without opening the message. @param {string} code */
function otpButton(code) {
  const label = t('copyCodeAria', [code]);
  const b = el('button', { className: 'otp-btn', attrs: { type: 'button', 'aria-label': label, title: label } });
  const text = el('span', { text: code, attrs: { dir: 'ltr' } });
  b.append(svgIcon('#i-copy', 'icon icon-sm'), text);
  /** @type {number} */
  let timer = 0;
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code);
      text.textContent = t('copied');
      b.classList.add('done');
    } catch {
      text.textContent = t('copyFailed');
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      text.textContent = code;
      b.classList.remove('done');
    }, 1500);
  });
  return b;
}

/** @param {string} email */
function canAct(email) {
  const s = view.settings;
  if (!s) return false;
  return s.actionMode === 'api' ? !!s.oauthClientId && s.accounts[email]?.actions === true : true;
}

/** @param {string} email */
function apiConnected(email) {
  const s = view.settings;
  return !!s?.oauthClientId && s.accounts[email]?.actions === true;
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
  /** @type {[string, string, string, string][]} action, icon, visible label key, aria key */
  const defs = [
    ['read', '#i-check', 'actionMarkRead', 'actionMarkReadAria'],
    ['archive', '#i-archive', 'actionArchive', 'actionArchiveAria'],
    ['spam', '#i-spam', 'actionSpam', 'actionSpamAria'],
    ['trash', '#i-trash', 'actionDelete', 'actionDeleteAria'],
  ];
  for (const [action, icon, labelKey, ariaKey] of defs) {
    const b = el('button', {
      className: `act-btn${action === 'trash' || action === 'spam' ? ' danger' : ''}`,
      attrs: { type: 'button', 'aria-label': t(ariaKey, [subject]), title: t(labelKey) },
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
 * @param {string} action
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
  showError(res?.error, email);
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
      closeUi();
    });
    box.append(b);
  }
  return box;
}

function renderUpdated() {
  const btn = $('refresh');
  const last = view.meta.lastPoll;
  if (!last) {
    btn.title = t('refresh');
    return;
  }
  const mins = Math.round((Date.now() - last) / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const updated = t('updated', [mins < 1 ? t('justNow') : rtf.format(-mins, 'minute')]);
  btn.title = `${t('refresh')} · ${updated}`;
  btn.setAttribute('aria-label', `${t('refresh')}. ${updated}`);
}

// ------------------------------------------------------------------ reader

/** @type {{ key: string, state: 'loading' | 'ready' | 'error', message?: any, error?: string } | null} */
let readerCache = null;

/**
 * Plain text from an HTML email body. DOMParser builds an inert document:
 * no scripts run and nothing is fetched. Only text ever reaches the page.
 * @param {string} html
 */
function htmlToText(html) {
  const marked = html.replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/blockquote)\b[^>]*>/gi, '$&\n');
  const doc = new DOMParser().parseFromString(marked, 'text/html');
  doc.querySelectorAll('script, style, head, title, noscript, template').forEach((n) => n.remove());
  return (doc.body?.textContent || '').replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function closeReader() {
  view.reader = null;
  readerCache = null;
  render();
  /** @type {HTMLElement} */ ($('panel')).focus();
}

/**
 * Open a message in the popup and, if enabled, mark it as read (like Gmail).
 * @param {AccountState} account
 * @param {AtomEntry} entry
 */
function openReader(account, entry) {
  view.reader = { email: account.email, entryId: entry.id, index: account.index, entry: { ...entry }, read: 'idle' };
  readerCache = null;
  render();
  document.getElementById('reader-back')?.focus();
  if (view.settings?.markReadOnOpen !== false && canAct(account.email)) setRead('read');
}

/**
 * Mark the open message as read / unread.
 * @param {'read' | 'unread'} action
 */
async function setRead(action) {
  const r = view.reader;
  if (!r) return;
  r.read = 'busy';
  render();
  const res = await chrome.runtime.sendMessage({ type: 'action', email: r.email, entryId: r.entryId, action }).catch(() => ({ ok: false }));
  if (view.reader !== r) return;
  r.read = res?.ok ? action : 'failed';
  render();
}

function renderReader() {
  const panel = $('panel');
  const r = view.reader;
  if (!r) return;
  const entry = r.entry;
  const api = apiConnected(r.email);
  const key = `${r.email}|${r.entryId}`;
  if (api && (!readerCache || readerCache.key !== key)) {
    readerCache = { key, state: 'loading' };
    chrome.runtime.sendMessage({ type: 'getMessage', email: r.email, entryId: r.entryId }).then(
      (res) => {
        if (readerCache?.key !== key) return;
        readerCache = res?.ok ? { key, state: 'ready', message: res.message } : { key, state: 'error', error: res?.error || 'error' };
        render();
      },
      () => {
        if (readerCache?.key === key) readerCache = { key, state: 'error', error: 'error' };
        render();
      },
    );
  }

  // Keep a half-typed reply across background re-renders.
  const draft = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('reply-text'))?.value || '';
  const hadFocus = document.activeElement?.id || '';
  panel.replaceChildren();
  const card = el('article', { className: 'reader glass' });

  const top = el('div', { className: 'reader-top' });
  const back = el('button', { className: 'icon-btn', attrs: { type: 'button', id: 'reader-back', 'aria-label': t('back'), title: t('back') } });
  back.append(svgIcon('#i-back', 'icon icon-flip'));
  back.addEventListener('click', closeReader);
  const open = el('button', { className: 'link-btn', attrs: { type: 'button', id: 'reader-open' } });
  open.append(el('span', { text: t('openInGmail') }), svgIcon('#i-open', 'icon icon-sm'));
  open.addEventListener('click', async () => {
    await openInGmail(messageUrl(r.index, entry.link), r.index);
    closeUi();
  });
  top.append(back, open);
  card.append(top);

  const m = api && readerCache?.state === 'ready' ? readerCache.message : null;
  card.append(el('h2', { className: 'reader-subject', text: (m?.subject || entry.title) || t('noSubject'), attrs: { dir: 'auto' } }));
  card.append(el('p', {
    className: 'reader-meta',
    text: [m?.from || entry.authorName || entry.authorEmail, formatFullTime(entry.modified || entry.issued, locale), name(r.email)].filter(Boolean).join(' · '),
    attrs: { dir: 'auto' },
  }));

  // Read state + toggle (Gmail marks a message read when you open it).
  if (canAct(r.email)) {
    const status = el('div', { className: 'reader-status', attrs: { role: 'status' } });
    const label = r.read === 'busy' ? t('markingRead') : r.read === 'read' ? t('markedRead') : r.read === 'failed' ? t('markReadFailed') : '';
    if (label) status.append(el('span', { className: r.read === 'failed' ? 'bad' : '', text: label }));
    if (r.read !== 'busy') {
      const toggle = el('button', {
        className: 'link-btn',
        text: r.read === 'read' ? t('actionMarkUnread') : t('actionMarkRead'),
        attrs: { type: 'button', id: 'reader-toggle-read' },
      });
      toggle.addEventListener('click', () => setRead(r.read === 'read' ? 'unread' : 'read'));
      status.append(toggle);
    }
    card.append(status);
  }

  if (!api) {
    card.append(el('div', { className: 'reader-body', text: entry.summary || t('readerEmpty'), attrs: { dir: 'auto', tabindex: '0', 'aria-label': t('messageBody') } }));
    card.append(el('p', { className: 'reader-note', text: t('previewOnly') }));
  } else if (readerCache?.state === 'loading') {
    card.append(el('p', { className: 'state', text: t('loadingMessage') }));
  } else if (readerCache?.state === 'error') {
    card.append(el('div', { className: 'reader-body', text: entry.summary || '', attrs: { dir: 'auto' } }));
    card.append(el('p', { className: 'reader-error', text: readerCache.error === 'reconnect' ? t('actionErrReconnect', [name(r.email)]) : t('readerError') }));
  } else if (m) {
    const text = m.kind === 'html' ? htmlToText(m.body) : m.kind === 'text' ? m.body : '';
    card.append(el('div', { className: 'reader-body', text: text || t('readerEmpty'), attrs: { dir: 'auto', tabindex: '0', 'aria-label': t('messageBody') } }));
  }

  // Archive / spam / delete: done with the message, back to the list.
  if (canAct(r.email)) {
    const acts = el('div', { className: 'reader-actions' });
    for (const [action, icon, labelKey] of [['archive', '#i-archive', 'actionArchive'], ['spam', '#i-spam', 'actionSpam'], ['trash', '#i-trash', 'actionDelete']]) {
      const b = el('button', { className: `btn${action !== 'archive' ? ' btn-danger' : ''}`, attrs: { type: 'button' } });
      b.append(svgIcon(icon, 'icon icon-sm'), el('span', { text: t(labelKey) }));
      b.addEventListener('click', async () => {
        acts.querySelectorAll('button').forEach((x) => { /** @type {HTMLButtonElement} */ (x).disabled = true; });
        const res = await chrome.runtime.sendMessage({ type: 'action', email: r.email, entryId: r.entryId, action }).catch(() => ({ ok: false }));
        if (res?.ok) {
          closeReader();
        } else {
          acts.querySelectorAll('button').forEach((x) => { /** @type {HTMLButtonElement} */ (x).disabled = false; });
          showError(res?.error, r.email);
        }
      });
      acts.append(b);
    }
    card.append(acts);
  }

  // Quick reply (Gmail API only).
  if (m) {
    const form = el('form', { className: 'reply' });
    const label = el('label', { className: 'visually-hidden', text: t('replyLabel'), attrs: { for: 'reply-text' } });
    const ta = el('textarea', { attrs: { id: 'reply-text', rows: '3', dir: 'auto', maxlength: '20000', placeholder: t('replyPlaceholder', [m.replyTo || '']) } });
    ta.value = draft;
    const send = el('button', { className: 'btn btn-primary', text: t('send'), attrs: { type: 'submit' } });
    const status = el('p', { className: 'reply-status', attrs: { role: 'status' } });
    const row = el('div', { className: 'reply-row' });
    row.append(status, send);
    form.append(label, ta, row);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      send.disabled = true;
      status.textContent = t('sending');
      const res = await chrome.runtime.sendMessage({ type: 'reply', email: r.email, entryId: r.entryId, text }).catch(() => ({ ok: false }));
      send.disabled = false;
      if (res?.ok) {
        ta.value = '';
        status.textContent = t('replySent');
      } else {
        status.textContent = apiErrorText(res, r.email, 'replyFailed');
      }
    });
    card.append(form);
  }
  panel.append(card);
  if (hadFocus) document.getElementById(hadFocus)?.focus({ preventScroll: true });
}

/** @param {string} href @param {string} cls */
function svgIcon(href, cls) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', href);
  svg.append(use);
  return svg;
}

/**
 * Human text for a failed Gmail API request, including Google's own reason
 * so problems can be diagnosed (e.g. a missing permission).
 * @param {{ error?: string, detail?: string } | undefined} res
 * @param {string} email
 * @param {string} fallbackKey
 */
function apiErrorText(res, email, fallbackKey) {
  const code = res?.error || 'error';
  if (code === 'reconnect') return t('actionErrReconnect', [name(email)]);
  if (code === 'insufficient-scope') return t('errScope', [name(email)]);
  if (code === 'api-disabled') return t('errApiDisabled');
  if (code === 'needs-connect') return t('actionErrNeedsConnect');
  if (code === 'invalid-address') return t('composeInvalid', ['']);
  if (code === 'network') return t('errNetwork');
  return `${t(fallbackKey)} (${res?.detail ? `${code}: ${res.detail}` : code})`;
}

/** @param {string | undefined} error @param {string} email */
function showError(error, email) {
  const banner = $('banner');
  banner.className = 'banner glass';
  banner.textContent = error === 'reconnect' ? t('actionErrReconnect', [name(email)])
    : error === 'needs-connect' ? t('actionErrNeedsConnect')
      : error === 'web-failed' ? t('actionErrWebFailed')
        : error === 'not-found' ? t('actionErrNotFound')
          : t('actionErrGeneric');
  if (error === 'needs-connect' || error === 'reconnect' || error === 'web-failed') {
    const go = el('button', { className: 'link-btn banner-action', text: t('openActionSettings'), attrs: { type: 'button' } });
    go.addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
      closeUi();
    });
    banner.append(' ', go);
  }
  banner.hidden = false;
}

// ---------------------------------------------------------- search, compose

/** Account the footer actions apply to: the selected one, else the first ok one. */
function targetAccount() {
  const accounts = visibleAccounts();
  return accounts.find((a) => a.email === (view.reader?.email || view.selected)) || accounts.find((a) => a.status === 'ok');
}

const searchBox = /** @type {HTMLInputElement} */ ($('search-q'));

/** Typing (or Enter) searches the unread messages here; results offer "search all mail in Gmail". */
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(searchTimer);
  applySearch();
});

let searchTimer = 0;
searchBox.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applySearch, 120);
});

function applySearch() {
  const q = searchBox.value.trim().slice(0, 500);
  if (q === view.query) return;
  if (!q) {
    clearSearch(false);
    return;
  }
  view.query = q;
  view.reader = null;
  if (view.compose) {
    view.compose = false;
    $('panel').replaceChildren();
  }
  render();
}

searchBox.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && view.query) {
    e.preventDefault();
    e.stopPropagation();
    clearSearch(false);
  }
});

/** @param {boolean} focusList Move focus back to the list (from the Clear button) */
function clearSearch(focusList) {
  searchBox.value = '';
  if (!view.query) return;
  view.query = '';
  render();
  if (focusList) $('panel').focus();
}

/** Same search over all mail, in Gmail. @param {string} q */
async function searchInGmail(q) {
  const index = targetAccount()?.index ?? 0;
  await openInGmail(`${GMAIL_ORIGIN}/mail/u/${index}/#search/${encodeURIComponent(q)}`, index);
  closeUi();
}

$('compose').addEventListener('click', () => {
  if (!sending) openCompose();
});

// ------------------------------------------------------------------ compose

/**
 * @typedef {{ from: string, to: string, cc: string, bcc: string, subject: string, text: string, showCc: boolean }} Draft
 */

/** @type {Draft} */
let draft = { from: '', to: '', cc: '', bcc: '', subject: '', text: '', showCc: false };
let draftTimer = 0;

async function openCompose() {
  const { draft: saved } = await chrome.storage.session.get('draft');
  if (saved && typeof saved === 'object') draft = { ...draft, ...saved };
  const ok = visibleAccounts().filter((a) => a.status === 'ok');
  if (!ok.some((a) => a.email === draft.from)) draft.from = (targetAccount() || ok[0])?.email || '';
  view.reader = null;
  view.compose = true;
  render();
  document.getElementById(draft.to ? 'compose-text' : 'compose-to')?.focus();
}

/** Close the composer; the draft stays saved unless `discard`. @param {boolean} [discard] */
async function closeCompose(discard = false) {
  if (discard) {
    draft = { from: draft.from, to: '', cc: '', bcc: '', subject: '', text: '', showCc: false };
    await chrome.storage.session.remove('draft');
  }
  view.compose = false;
  $('panel').replaceChildren();
  render();
  $('panel').focus();
}

/** Drafts live in session storage (memory, this browser session only). */
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => chrome.storage.session.set({ draft }), 300);
}

/** Gmail's own compose page, prefilled (works without the Gmail API). @param {number} index */
function gmailComposeUrl(index) {
  const u = new URL(`${GMAIL_ORIGIN}/mail/u/${index}/`);
  u.searchParams.set('view', 'cm');
  u.searchParams.set('fs', '1');
  u.searchParams.set('tf', '1');
  if (draft.to) u.searchParams.set('to', draft.to);
  if (draft.cc) u.searchParams.set('cc', draft.cc);
  if (draft.bcc) u.searchParams.set('bcc', draft.bcc);
  if (draft.subject) u.searchParams.set('su', draft.subject);
  if (draft.text) u.searchParams.set('body', draft.text.slice(0, 8000));
  return u.toString();
}

function renderCompose() {
  const panel = $('panel');
  // Built once; background refreshes must not wipe what is being typed.
  if (document.getElementById('compose-form')) {
    updateComposeMode();
    return;
  }
  panel.replaceChildren();
  const accounts = visibleAccounts().filter((a) => a.status === 'ok');
  const form = el('form', { className: 'compose glass', attrs: { id: 'compose-form', novalidate: '' } });

  const top = el('div', { className: 'reader-top' });
  const back = el('button', { className: 'icon-btn', attrs: { type: 'button', 'aria-label': t('back'), title: t('back') } });
  back.append(svgIcon('#i-back', 'icon icon-flip'));
  back.addEventListener('click', () => closeCompose());
  const title = el('h2', { className: 'compose-title', text: t('newMessage') });
  const inGmail = el('button', { className: 'link-btn', attrs: { type: 'button', id: 'compose-in-gmail' } });
  inGmail.append(el('span', { text: t('continueInGmail') }), svgIcon('#i-open', 'icon icon-sm'));
  inGmail.addEventListener('click', async () => {
    const acct = accounts.find((a) => a.email === draft.from);
    const index = acct?.index ?? 0;
    await openInGmail(gmailComposeUrl(index), index);
    closeUi();
  });
  top.append(back, title, inGmail);
  form.append(top);

  /** @param {string} id @param {string} labelKey @param {HTMLElement} control */
  const row = (id, labelKey, control) => {
    const r = el('div', { className: 'compose-row', attrs: { id: `${id}-row` } });
    r.append(el('label', { text: t(labelKey), attrs: { for: id } }), control);
    return r;
  };

  const from = el('select', { attrs: { id: 'compose-from' } });
  for (const a of accounts) {
    const o = el('option', { text: a.email, attrs: { value: a.email } });
    from.append(o);
  }
  from.value = draft.from;
  from.addEventListener('change', () => {
    draft.from = from.value;
    saveDraft();
    updateComposeMode();
  });
  form.append(row('compose-from', 'composeFrom', from));

  /** @param {keyof Draft} key @param {string} id @param {string} type */
  const input = (key, id, type = 'text') => {
    const i = el('input', { attrs: { id, type, dir: 'auto', autocomplete: 'off', spellcheck: key === 'subject' ? 'true' : 'false' } });
    i.value = String(draft[key] || '');
    i.addEventListener('input', () => {
      // @ts-ignore string fields only
      draft[key] = i.value;
      saveDraft();
    });
    return i;
  };
  const toRow = row('compose-to', 'composeTo', input('to', 'compose-to'));
  const ccToggle = el('button', { className: 'link-btn cc-toggle', text: t('composeCcBcc'), attrs: { type: 'button', 'aria-expanded': String(draft.showCc) } });
  ccToggle.addEventListener('click', () => {
    draft.showCc = !draft.showCc;
    saveDraft();
    $('compose-cc-row').hidden = !draft.showCc;
    $('compose-bcc-row').hidden = !draft.showCc;
    ccToggle.setAttribute('aria-expanded', String(draft.showCc));
    if (draft.showCc) $('compose-cc').focus();
  });
  toRow.append(ccToggle);
  form.append(toRow);
  const ccRow = row('compose-cc', 'composeCc', input('cc', 'compose-cc'));
  const bccRow = row('compose-bcc', 'composeBcc', input('bcc', 'compose-bcc'));
  ccRow.hidden = bccRow.hidden = !draft.showCc;
  form.append(ccRow, bccRow);
  const subj = input('subject', 'compose-subject');
  subj.maxLength = MAX_SUBJECT_CHARS;
  form.append(row('compose-subject', 'composeSubject', subj));

  const text = el('textarea', { attrs: { id: 'compose-text', dir: 'auto', maxlength: String(MAX_BODY_CHARS_OUT), 'aria-label': t('composeBody'), placeholder: t('composeBody') } });
  text.value = draft.text;
  text.addEventListener('input', () => {
    draft.text = text.value;
    saveDraft();
  });
  form.append(text);

  const note = el('p', { className: 'compose-note', attrs: { id: 'compose-note' } });
  const status = el('p', { className: 'reply-status', attrs: { id: 'compose-status', role: 'status' } });
  const discard = el('button', { className: 'link-btn', text: t('discard'), attrs: { type: 'button' } });
  discard.addEventListener('click', () => closeCompose(true));
  const send = el('button', { className: 'btn btn-primary', attrs: { type: 'submit', id: 'compose-send' } });
  const actions = el('div', { className: 'reply-row' });
  const left = el('div', { className: 'compose-left' });
  left.append(discard, status);
  actions.append(left, send);
  form.append(note, actions);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const acct = accounts.find((a) => a.email === draft.from);
    if (!acct) return;
    // Client-side check for a clear message; the worker validates again.
    const bad = [draft.to, draft.cc, draft.bcc].flatMap((v) => parseAddressList(v).invalid);
    const any = [draft.to, draft.cc, draft.bcc].some((v) => parseAddressList(v).addresses.length);
    if (bad.length || !any) {
      status.textContent = bad.length ? t('composeInvalid', [bad.join(', ')]) : t('composeNoRecipient');
      status.classList.add('bad');
      return;
    }
    status.classList.remove('bad');
    if (!apiConnected(acct.email)) {
      await openInGmail(gmailComposeUrl(acct.index), acct.index);
      closeUi();
      return;
    }
    sendInBackground(acct, form, send);
  });

  panel.append(form);
  updateComposeMode();
}

/** True while a message is on its way; the composer stays closed meanwhile. */
let sending = false;

/**
 * Shrink the composer away and send in the background. The compose button
 * in the footer spins while sending, flashes green when done, then returns
 * to normal. On failure the composer comes back with the draft and the reason.
 * @param {AccountState} acct
 * @param {HTMLElement} form
 * @param {HTMLButtonElement} send
 */
async function sendInBackground(acct, form, send) {
  if (sending) return;
  sending = true;
  const sent = { ...draft };
  clearTimeout(draftTimer);
  await chrome.storage.session.set({ draft: sent });
  send.disabled = true;
  send.classList.add('busy');
  send.setAttribute('aria-busy', 'true');
  setComposeButton('busy');
  form.classList.add('shrinking');
  const request = chrome.runtime.sendMessage({
    type: 'send', email: acct.email, to: sent.to, cc: sent.cc, bcc: sent.bcc, subject: sent.subject, text: sent.text,
  }).catch(() => ({ ok: false, error: 'error' }));
  await animationDone(form, 260);
  if (view.compose) {
    view.compose = false;
    $('panel').replaceChildren();
    render();
  }
  const res = await request;
  sending = false;
  if (res?.ok) {
    draft = { from: sent.from, to: '', cc: '', bcc: '', subject: '', text: '', showCc: false };
    const { draft: saved } = await chrome.storage.session.get('draft');
    if (saved && saved.to === sent.to && saved.subject === sent.subject && saved.text === sent.text) await chrome.storage.session.remove('draft');
    setComposeButton('done');
    announce(t('messageSent', [name(acct.email)]));
    setTimeout(() => setComposeButton(''), 1800);
    return;
  }
  setComposeButton('');
  await openCompose();
  const status = document.getElementById('compose-status');
  if (status) {
    status.classList.add('bad');
    status.textContent = apiErrorText(res, acct.email, 'sendFailed');
  }
}

/** Resolve when the element's CSS animation ends (or after `ms`, e.g. reduced motion). @param {HTMLElement} node @param {number} ms */
function animationDone(node, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    node.addEventListener('animationend', () => {
      clearTimeout(timer);
      resolve(undefined);
    }, { once: true });
  });
}

/** @param {'' | 'busy' | 'done'} state */
function setComposeButton(state) {
  const b = $('compose');
  b.dataset.state = state;
  b.setAttribute('aria-busy', String(state === 'busy'));
  const label = state === 'busy' ? t('sending') : state === 'done' ? t('sentShort') : t('compose');
  b.setAttribute('aria-label', label);
  b.title = label;
}

/** Polite screen-reader + visual note in the banner. @param {string} text */
function announce(text) {
  const banner = $('banner');
  banner.className = 'banner glass info';
  banner.textContent = text;
  banner.hidden = false;
}

/** Send through the API when the From account is connected, else hand off to Gmail. */
function updateComposeMode() {
  const send = document.getElementById('compose-send');
  const note = document.getElementById('compose-note');
  if (!send || !note) return;
  const api = apiConnected(draft.from);
  send.textContent = api ? t('send') : t('continueInGmail');
  note.textContent = api ? '' : t('composeNeedsApi');
  note.hidden = api;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && view.compose) {
    e.preventDefault();
    closeCompose();
  } else if (e.key === 'Escape' && view.reader) {
    e.preventDefault();
    closeReader();
  } else if (e.key === 'Escape' && view.query) {
    e.preventDefault();
    clearSearch(true);
  }
});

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
// Move from the popup into the side panel (needs this click as the user gesture).
const sideBtn = /** @type {HTMLButtonElement} */ ($('open-side-panel'));
if (IN_PANEL || !chrome.sidePanel?.open) {
  sideBtn.hidden = true;
} else {
  sideBtn.addEventListener('click', async () => {
    try {
      const win = await chrome.windows.getCurrent();
      if (win.id !== undefined) await chrome.sidePanel.open({ windowId: win.id });
      window.close();
    } catch {
      sideBtn.hidden = true;
    }
  });
}

$('settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  closeUi();
});
$('open-gmail').addEventListener('click', async () => {
  const target = targetAccount();
  const index = target ? target.index : 0;
  await openInGmail(inboxUrl(index), index);
  closeUi();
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
// Always check when the popup opens, so what you see is current.
refresh();
