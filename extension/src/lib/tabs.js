// @ts-check
import { GMAIL_ORIGIN, indexFromGmailUrl } from './accounts.js';

/**
 * Open a Gmail URL, reusing an existing tab for the same account if there is
 * one, otherwise opening a new tab. Only https://mail.google.com URLs are
 * accepted; anything else is ignored.
 *
 * Needs no "tabs" permission: the mail.google.com host permission lets us
 * see the URLs of Gmail tabs only.
 *
 * @param {string} url
 * @param {number} index Account index the URL belongs to
 */
export async function openInGmail(url, index) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return;
  }
  if (target.origin !== GMAIL_ORIGIN) return;

  const tabs = await chrome.tabs.query({ url: `${GMAIL_ORIGIN}/mail/*` });
  const match = tabs.find((t) => t.url && indexFromGmailUrl(t.url) === index);
  if (match && match.id !== undefined) {
    await chrome.tabs.update(match.id, { url: target.toString(), active: true });
    if (match.windowId !== undefined) await chrome.windows.update(match.windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url: target.toString() });
}
