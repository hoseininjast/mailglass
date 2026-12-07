/**
 * Local search over the unread messages the extension already has.
 * Every word of the query must appear in the sender, address, subject or
 * snippet; case- and (Latin) accent-insensitive, Persian/Arabic letter
 * variants folded so "ي" finds "ی" and "ك" finds "ک".
 */

/** @param {string} s */
export function fold(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ًͯ-ٰٟ]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/‌/g, ' ')
    .toLowerCase();
}

/** @param {string} query */
export function queryTerms(query) {
  return fold(query).split(/\s+/).filter(Boolean).slice(0, 20);
}

/**
 * @param {{ authorName?: string, authorEmail?: string, title?: string, summary?: string }} entry
 * @param {string[]} terms From queryTerms()
 */
export function entryMatches(entry, terms) {
  if (terms.length === 0) return true;
  const hay = fold([entry.authorName, entry.authorEmail, entry.title, entry.summary].join(' \u0000 '));
  return terms.every((t) => hay.includes(t));
}
