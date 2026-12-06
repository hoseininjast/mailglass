// @ts-check
/**
 * Locale-aware date formatting for message timestamps. Uses Intl only, so
 * Persian gets the Solar Hijri calendar and Persian digits automatically.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * @param {string} iso
 * @param {number} now
 * @param {string} locale
 * @returns {string} "" when the timestamp is missing or invalid
 */
export function formatMessageTime(iso, now, locale) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  const today = new Date(now);
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
  if (now - ms < 6 * DAY && ms <= now) return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
  const sameYear = date.getFullYear() === today.getFullYear();
  return new Intl.DateTimeFormat(locale, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

/**
 * Full date-time for tooltips / screen readers.
 * @param {string} iso
 * @param {string} locale
 */
export function formatFullTime(iso, locale) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' }).format(new Date(ms));
}

/**
 * Locale-aware integer (e.g. Persian digits for fa).
 * @param {number} n
 * @param {string} locale
 */
export function formatCount(n, locale) {
  return new Intl.NumberFormat(locale).format(n);
}
