// @ts-check
import { localize, initTheme, t, el, locale } from '../shared/page.js';
import { THEME_IDS, ACCENTS, ACCENT_IDS, ACCOUNT_COLORS, resolveTheme, rgba } from '../lib/themes.js';
import { loadSettings, updateSettings, normalizeSettings, MIN_POLL, MAX_POLL, MAX_LABEL } from '../lib/settings.js';
import { formatCount } from '../lib/format.js';
import { authorize, forgetToken, isValidClientId } from '../lib/gauth.js';
import { profileEmail } from '../lib/gmailapi.js';

/** @typedef {import('../lib/poll.js').AccountState} AccountState */
/** @typedef {import('../lib/settings.js').Settings} Settings */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const COLOR_NAMES = ['colorBlue', 'colorRed', 'colorGreen', 'colorOrange', 'colorPurple', 'colorTeal', 'colorOlive'];
const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

let toastTimer = 0;
function saved() {
  const toast = $('saved');
  toast.textContent = t('saved');
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1500);
}

/** @param {(s: Settings) => Settings} fn */
async function save(fn) {
  await updateSettings(fn);
  saved();
}

// ------------------------------------------------------------- appearance

/** @param {Settings} s */
function renderThemes(s) {
  const grid = $('themes');
  grid.replaceChildren();
  for (const id of THEME_IDS) {
    const label = el('label', { className: 'choice' });
    const input = el('input', { attrs: { type: 'radio', name: 'theme', value: id } });
    input.checked = s.theme === id;
    input.addEventListener('change', () => save((x) => ({ ...x, theme: id })));

    const card = el('span', { className: 'theme-card' });
    const preview = el('span', { className: 'preview', attrs: { 'aria-hidden': 'true' } });
    const p = resolveTheme(id, s.accent, prefersDark());
    preview.style.setProperty('--p-bg', p.bg);
    preview.style.setProperty('--p-text', p.text);
    preview.style.setProperty('--p-muted', p.muted);
    preview.style.setProperty('--p-accent', p.accent);
    preview.style.setProperty('--p-glow1', rgba(p.glow1, p.glowAlpha));
    preview.style.setProperty('--p-glow2', rgba(p.glow2, p.glowAlpha));
    preview.append(el('i'), el('i'), el('i'));
    const nameRow = el('span', { className: 'theme-name' });
    nameRow.append(el('span', { text: t(themeKey(id)) }), el('span', { className: 'check-mark', text: '✓', attrs: { 'aria-hidden': 'true' } }));
    card.append(preview, nameRow);
    label.append(input, card);
    grid.append(label);
  }
}

/** @param {string} id */
function themeKey(id) {
  return `theme${id[0].toUpperCase()}${id.slice(1)}`;
}

/** @param {Settings} s */
function renderAccents(s) {
  const wrap = $('accents');
  wrap.replaceChildren();
  const scheme = resolveTheme(s.theme, s.accent, prefersDark()).scheme;
  for (const id of ACCENT_IDS) {
    const label = el('label', { className: 'choice' });
    const input = el('input', { attrs: { type: 'radio', name: 'accent', value: id } });
    input.checked = s.accent === id;
    input.addEventListener('change', () => save((x) => ({ ...x, accent: id })));
    const sw = el('span', { className: 'swatch' });
    const dot = el('span', { className: 'dot', attrs: { 'aria-hidden': 'true' } });
    dot.style.setProperty('--dot', ACCENTS[id][scheme]);
    sw.append(dot, el('span', { text: t(`accent${id[0].toUpperCase()}${id.slice(1)}`) }));
    label.append(input, sw);
    wrap.append(label);
  }
  if (s.theme === 'contrast') {
    wrap.append(el('p', { className: 'muted small', text: t('accentContrastNote') }));
  }
  const openAs = /** @type {HTMLSelectElement} */ ($('open-as'));
  openAs.value = s.openAs;
  openAs.onchange = () => save((x) => ({ ...x, openAs: openAs.value }));
  const effects = /** @type {HTMLInputElement} */ ($('effects'));
  effects.checked = s.effects;
  effects.onchange = () => save((x) => ({ ...x, effects: effects.checked }));
}

// --------------------------------------------------------------- checking

/** @param {Settings} s */
function renderChecking(s) {
  const poll = /** @type {HTMLSelectElement} */ ($('poll'));
  if (poll.options.length === 0) {
    for (let m = MIN_POLL; m <= MAX_POLL; m++) {
      poll.append(el('option', { text: t('minutes', [formatCount(m, locale)]), attrs: { value: String(m) } }));
    }
    poll.addEventListener('change', () => save((x) => ({ ...x, pollMinutes: Number(poll.value) })));
  }
  poll.value = String(s.pollMinutes);

  const notif = /** @type {HTMLInputElement} */ ($('notifications'));
  notif.checked = s.notifications;
  notif.onchange = () => save((x) => ({ ...x, notifications: notif.checked }));
}

// --------------------------------------------------------------- accounts

/**
 * @param {Settings} s
 * @param {AccountState[]} accounts
 */
function renderAccounts(s, accounts) {
  const list = $('accounts');
  // Re-rendering while someone is typing a label would steal focus.
  if (list.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text') return;
  list.replaceChildren();
  $('accounts-empty').hidden = accounts.length > 0;

  accounts.forEach((a, n) => {
    const prefs = s.accounts[a.email] ?? { enabled: true, label: '', color: ACCOUNT_COLORS[n % ACCOUNT_COLORS.length] };
    const li = el('li', { className: `account${prefs.enabled ? '' : ' disabled'}` });
    const idBase = `acct-${n}`;

    const top = el('div', { className: 'account-top' });
    const enabled = el('input', { attrs: { type: 'checkbox', role: 'switch', id: `${idBase}-on` } });
    enabled.checked = prefs.enabled;
    enabled.addEventListener('change', () => setPrefs(a.email, { enabled: enabled.checked }));
    const enabledLabel = el('label', { attrs: { for: `${idBase}-on` } });
    enabledLabel.append(el('span', { className: 'visually-hidden', text: t('enableAccount') + ' ' }), el('span', { className: 'account-email', text: a.email }));
    const status = el('span', { className: `account-status${a.status === 'ok' ? '' : ' bad'}`, text: statusText(a) });
    top.append(enabled, enabledLabel, status);
    li.append(top);
    if (a.status === 'ok' && s.oauthClientId) li.append(connectRow(a.email, prefs.actions === true));

    const fields = el('div', { className: 'account-fields' });
    const labelField = el('div', { className: 'field' });
    const labelInput = el('input', {
      attrs: { type: 'text', id: `${idBase}-label`, maxlength: String(MAX_LABEL), placeholder: a.email, dir: 'auto', autocomplete: 'off' },
    });
    labelInput.value = prefs.label;
    labelInput.addEventListener('change', () => setPrefs(a.email, { label: labelInput.value }));
    labelField.append(el('label', { text: t('accountLabel'), attrs: { for: `${idBase}-label` } }), labelInput);

    const dots = el('fieldset', { className: 'dots' });
    dots.append(el('legend', { text: t('accountColor') }));
    ACCOUNT_COLORS.forEach((c, ci) => {
      const lab = el('label', { className: 'choice' });
      const input = el('input', { attrs: { type: 'radio', name: `${idBase}-color`, value: c, 'aria-label': t(COLOR_NAMES[ci]) } });
      input.checked = prefs.color === c;
      input.addEventListener('change', () => setPrefs(a.email, { color: c }));
      const ring = el('span', { className: 'dot-choice' });
      const dot = el('span', { className: 'dot', attrs: { 'aria-hidden': 'true' } });
      dot.style.setProperty('--dot', c);
      ring.append(dot);
      lab.append(input, ring);
      dots.append(lab);
    });
    fields.append(labelField, dots);

    if (a.status === 'signed-out') {
      const forget = el('button', { className: 'btn', text: t('forgetAccount'), attrs: { type: 'button' } });
      forget.addEventListener('click', () => forgetAccount(a.email));
      fields.append(forget);
    }
    li.append(fields);
    list.append(li);
  });
}

/** @param {AccountState} a */
function statusText(a) {
  if (a.status === 'signed-out') return t('stateSignedOut');
  if (a.status === 'error') return t('stateError');
  return t('unreadCount', [formatCount(a.unread, locale)]);
}

/**
 * @param {string} email
 * @param {Partial<import('../lib/settings.js').AccountPrefs>} patch
 */
function setPrefs(email, patch) {
  return save((s) => {
    const cur = s.accounts[email] ?? { enabled: true, label: '', color: ACCOUNT_COLORS[0] };
    return { ...s, accounts: { ...s.accounts, [email]: { ...cur, ...patch } } };
  });
}

/** Remove a signed-out account and everything stored about it. @param {string} email */
async function forgetAccount(email) {
  const { accounts, seen } = await chrome.storage.local.get(['accounts', 'seen']);
  const nextSeen = { ...(seen || {}) };
  delete nextSeen[email];
  await chrome.storage.local.set({
    accounts: (Array.isArray(accounts) ? accounts : []).filter((a) => a.email !== email),
    seen: nextSeen,
  });
  await save((s) => {
    const next = { ...s.accounts };
    delete next[email];
    return { ...s, accounts: next };
  });
}

// ------------------------------------------------------- actions (OAuth)

/** Per-account connect error / status messages survive re-renders. */
const connectMessages = new Map();

/**
 * @param {string} email
 * @param {boolean} connected
 */
function connectRow(email, connected) {
  const row = el('div', { className: 'connect' });
  if (connected) {
    const off = el('button', { className: 'btn', text: t('disconnectAccount'), attrs: { type: 'button' } });
    off.addEventListener('click', async () => {
      await forgetToken(email);
      connectMessages.delete(email);
      await setPrefs(email, { actions: false });
    });
    row.append(el('span', { className: 'connected', text: t('connectedAccount') }), off);
  } else {
    const on = el('button', { className: 'btn btn-primary', text: t('connectAccount'), attrs: { type: 'button' } });
    on.addEventListener('click', () => connect(email, on));
    row.append(on);
  }
  const msg = connectMessages.get(email);
  if (msg) row.append(el('p', { className: `connect-msg${msg.bad ? ' bad' : ''}`, text: msg.text, attrs: { role: 'status' } }));
  return row;
}

/**
 * Interactive Google sign-in for one account. Runs in this page (not the
 * worker) so the flow is tied to the user's click and the page stays alive.
 * @param {string} email
 * @param {HTMLButtonElement} button
 */
async function connect(email, button) {
  const s = await loadSettings();
  if (!s.oauthClientId) return;
  button.disabled = true;
  button.textContent = t('connecting');
  const result = await authorize({
    clientId: s.oauthClientId,
    email,
    interactive: true,
    verifyEmail: (token) => profileEmail(fetch.bind(globalThis), token),
  });
  if (result.ok) {
    connectMessages.delete(email);
    await setPrefs(email, { actions: true });
    return;
  }
  const text = result.error === 'wrong-account' ? t('connectErrWrongAccount', [email])
    : result.error === 'cancelled' ? t('connectErrCancelled')
      : result.error === 'access_denied' || result.error === 'scope-denied' ? t('connectErrDenied')
        : t('connectErrGeneric', [result.error]);
  connectMessages.set(email, { text, bad: true });
  render();
}

/** @param {Settings} s */
function renderClientId(s) {
  const openIn = /** @type {HTMLInputElement} */ ($('open-in-popup'));
  const markRead = /** @type {HTMLInputElement} */ ($('mark-read-on-open'));
  openIn.checked = s.openInPopup;
  markRead.checked = s.markReadOnOpen;
  markRead.disabled = !s.openInPopup;
  openIn.onchange = () => save((x) => ({ ...x, openInPopup: openIn.checked }));
  markRead.onchange = () => save((x) => ({ ...x, markReadOnOpen: markRead.checked }));
  const mode = /** @type {HTMLSelectElement} */ ($('action-mode'));
  mode.value = s.actionMode;
  mode.onchange = () => save((x) => ({ ...x, actionMode: mode.value }));
  const input = /** @type {HTMLInputElement} */ ($('client-id'));
  if (document.activeElement !== input) input.value = s.oauthClientId;
  /** @type {HTMLInputElement} */ ($('redirect-uri')).value = chrome.identity.getRedirectURL();
}

$('client-id-save').addEventListener('click', async () => {
  const input = /** @type {HTMLInputElement} */ ($('client-id'));
  const msg = $('client-id-msg');
  const value = input.value.trim();
  if (value && !isValidClientId(value)) {
    msg.textContent = t('clientIdInvalid');
    msg.classList.add('bad');
    return;
  }
  msg.classList.remove('bad');
  if (!value) {
    // Removing the client ID turns actions off everywhere.
    const { tokens } = await chrome.storage.session.get('tokens');
    for (const email of Object.keys(tokens || {})) await forgetToken(email);
    await save((x) => ({
      ...x,
      oauthClientId: '',
      accounts: Object.fromEntries(Object.entries(x.accounts).map(([e, p]) => [e, { ...p, actions: false }])),
    }));
    msg.textContent = t('clientIdCleared');
    return;
  }
  await save((x) => ({ ...x, oauthClientId: value }));
  msg.textContent = t('clientIdSaved');
  await silentReconnect(msg);
});

/**
 * After a reinstall (or a new client ID), try every signed-in account
 * silently: accounts the user already approved earlier reconnect with no
 * window and no clicks; the rest keep their Connect button.
 * @param {HTMLElement} msg
 */
async function silentReconnect(msg) {
  const s = await loadSettings();
  if (!s.oauthClientId) return;
  const { accounts } = await chrome.storage.local.get('accounts');
  const candidates = (Array.isArray(accounts) ? accounts : []).filter((a) => a.status === 'ok' && s.accounts[a.email]?.actions !== true);
  if (!candidates.length) return;
  msg.textContent = t('reconnecting');
  let n = 0;
  for (const a of candidates) {
    const r = await authorize({
      clientId: s.oauthClientId,
      email: a.email,
      interactive: false,
      verifyEmail: (token) => profileEmail(fetch.bind(globalThis), token),
    });
    if (r.ok) {
      n++;
      await setPrefs(a.email, { actions: true });
    }
  }
  msg.textContent = n ? t('reconnected', [formatCount(n, locale)]) : t('clientIdSaved');
}

// ------------------------------------------------------------------ backup

$('export').addEventListener('click', async () => {
  const s = await loadSettings();
  const blob = new Blob([JSON.stringify({ app: 'mailglass', version: 1, settings: s }, null, 2)], { type: 'application/json' });
  const a = el('a', { attrs: { href: URL.createObjectURL(blob), download: 'mailglass-settings.json' } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('backup-msg').textContent = t('exported');
});

$('import-file').addEventListener('change', async (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  const file = input.files?.[0];
  input.value = '';
  const msg = $('backup-msg');
  if (!file) return;
  if (file.size > 200_000) {
    msg.textContent = t('importFailed');
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    // 'pigeonhole' files come from before the rename.
    if ((data?.app !== 'mailglass' && data?.app !== 'pigeonhole') || typeof data.settings !== 'object') throw new Error('not ours');
    // normalizeSettings drops anything unknown or invalid.
    const next = normalizeSettings(data.settings);
    await chrome.storage.local.set({ settings: next });
    msg.textContent = t('imported');
  } catch {
    msg.textContent = t('importFailed');
  }
});

$('redirect-copy').addEventListener('click', async (e) => {
  const btn = /** @type {HTMLButtonElement} */ (e.currentTarget);
  try {
    await navigator.clipboard.writeText(/** @type {HTMLInputElement} */ ($('redirect-uri')).value);
    btn.textContent = t('copied');
    setTimeout(() => { btn.textContent = t('copy'); }, 1500);
  } catch {
    /** @type {HTMLInputElement} */ ($('redirect-uri')).select();
  }
});

// ------------------------------------------------------------------ start

/** @param {any[]} log */
function renderLog(log) {
  const list = $('check-log');
  list.replaceChildren();
  const fmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  for (const e of (Array.isArray(log) ? log : []).slice(0, 30)) {
    const li = el('li', { className: e.errors?.length ? 'bad' : '' });
    li.append(
      el('time', { text: fmt.format(new Date(e.at)) }),
      el('span', { text: t(`trigger_${e.trigger}`) || e.trigger }),
      el('span', { text: t('logLine', [formatCount(e.found, locale), formatCount(e.unread, locale), formatCount(e.ms, locale)]) }),
    );
    if (e.errors?.length) li.append(el('span', { className: 'log-err', text: e.errors.join(', ') }));
    list.append(li);
  }
  if (!list.children.length) list.append(el('li', { className: 'muted', text: t('logEmpty') }));
}

async function render() {
  const [s, { accounts, checkLog }] = await Promise.all([loadSettings(), chrome.storage.local.get(['accounts', 'checkLog'])]);
  renderLog(checkLog);
  renderClientId(s);
  renderThemes(s);
  renderAccents(s);
  renderChecking(s);
  renderAccounts(s, Array.isArray(accounts) ? accounts : []);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.accounts || changes.checkLog)) render();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

localize();
$('version').textContent = t('versionLabel', [chrome.runtime.getManifest().version]);
await initTheme();
await render();
