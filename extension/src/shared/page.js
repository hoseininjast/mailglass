// @ts-check
/**
 * Shared setup for extension pages (popup, options): localization, text
 * direction and theme. Pages never use innerHTML for dynamic content.
 */
import { applyTheme } from '../lib/themes.js';
import { loadSettings } from '../lib/settings.js';

export const locale = chrome.i18n.getUILanguage();

/**
 * @param {string} key
 * @param {(string | number)[]} [subs]
 */
export function t(key, subs) {
  return chrome.i18n.getMessage(key, subs?.map(String)) || key;
}

/** Fill data-i18n* attributes and set lang/dir on <html>. */
export function localize(root = document) {
  document.documentElement.lang = locale;
  document.documentElement.dir = chrome.i18n.getMessage('@@bidi_dir') || 'ltr';
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(/** @type {HTMLElement} */ (el).dataset.i18n || '');
  }
  for (const attr of ['aria-label', 'title', 'placeholder']) {
    for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) {
      el.setAttribute(attr, t(el.getAttribute(`data-i18n-${attr}`) || ''));
    }
  }
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

/** Apply the saved theme and keep it in sync with settings and the OS. */
export async function initTheme() {
  const apply = async () => {
    const s = await loadSettings();
    applyTheme(document.documentElement, s.theme, s.accent, darkQuery.matches, s.effects);
  };
  await apply();
  darkQuery.addEventListener('change', apply);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) apply();
  });
}

/**
 * Create an element with text content (never HTML).
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {{ className?: string, text?: string, attrs?: Record<string, string> }} [opts]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, opts = {}) {
  const node = document.createElement(tag);
  if (opts.className) node.className = opts.className;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  return node;
}

/**
 * Human message for a short error code from the worker.
 * @param {string} code
 */
export function errorText(code) {
  if (code === 'network') return t('errNetwork');
  if (code === 'timeout') return t('errTimeout');
  if (code === 'rate-limited') return t('errRateLimited');
  if (code.startsWith('parse-')) return t('errParse');
  if (code.startsWith('http-')) return t('errHttp', [code.slice(5)]);
  return t('errGeneric');
}
