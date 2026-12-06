// @ts-check
import { localize, initTheme, t, el, locale } from '../shared/page.js';
import { THEME_IDS, ACCENTS, ACCENT_IDS, ACCOUNT_COLORS, resolveTheme, rgba } from '../lib/themes.js';
import { loadSettings, updateSettings, MIN_POLL, MAX_POLL, MAX_LABEL } from '../lib/settings.js';
import { formatCount } from '../lib/format.js';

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
    li.append(top, fields);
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

// ------------------------------------------------------------------ start

async function render() {
  const [s, { accounts }] = await Promise.all([loadSettings(), chrome.storage.local.get('accounts')]);
  renderThemes(s);
  renderAccents(s);
  renderChecking(s);
  renderAccounts(s, Array.isArray(accounts) ? accounts : []);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.accounts)) render();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

localize();
$('version').textContent = t('versionLabel', [chrome.runtime.getManifest().version]);
await initTheme();
await render();
