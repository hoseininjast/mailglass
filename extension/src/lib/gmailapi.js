// @ts-check
/**
 * Minimal Gmail API client for the two supported actions. Works on whole
 * conversations, like Gmail's own UI: "mark as read" clears UNREAD on the
 * thread, "delete" moves the thread to Trash (recoverable for 30 days).
 * Permanent deletion is deliberately not offered.
 */

export const API_ORIGIN = 'https://gmail.googleapis.com';
const BASE = `${API_ORIGIN}/gmail/v1/users/me`;
const HEX_ID_RE = /^[0-9a-f]{6,32}$/i;

/** @typedef {import('./atom.js').AtomEntry} AtomEntry */

/**
 * Gmail API message id for a feed entry. The feed link carries it as the
 * hex `message_id` parameter; the entry `<id>` carries the same number in
 * decimal (tag:gmail.google.com,2004:<decimal>), used as a fallback.
 * @param {AtomEntry} entry
 * @returns {string} "" if no usable id
 */
export function apiMessageId(entry) {
  try {
    const fromLink = new URL(entry.link).searchParams.get('message_id') || '';
    if (HEX_ID_RE.test(fromLink)) return fromLink.toLowerCase();
  } catch {
    // fall through to the tag id
  }
  const m = /^tag:gmail\.google\.com,2004:(\d{1,30})$/.exec(entry.id);
  if (m) {
    const hex = BigInt(m[1]).toString(16);
    if (HEX_ID_RE.test(hex)) return hex;
  }
  return '';
}

export class GmailApiError extends Error {
  /** @param {string} code @param {number} status */
  constructor(code, status) {
    super(code);
    this.name = 'GmailApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {string} path Already validated / encoded
 * @param {{ method?: string, body?: unknown }} [opts]
 */
async function call(fetchImpl, token, path, opts = {}) {
  let res;
  try {
    res = await fetchImpl(`${BASE}${path}`, {
      method: opts.method || 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
  } catch {
    throw new GmailApiError('network', 0);
  }
  if (res.status === 401) throw new GmailApiError('unauthorized', 401);
  if (res.status === 403) throw new GmailApiError('forbidden', 403);
  if (res.status === 404) throw new GmailApiError('not-found', 404);
  if (res.status === 429) throw new GmailApiError('rate-limited', 429);
  if (!res.ok) throw new GmailApiError(`http-${res.status}`, res.status);
  return res.json();
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @returns {Promise<string>} the account's address
 */
export async function profileEmail(fetchImpl, token) {
  const data = await call(fetchImpl, token, '/profile');
  if (!data || typeof data.emailAddress !== 'string') throw new GmailApiError('bad-response', 200);
  return data.emailAddress;
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {string} messageId hex
 * @returns {Promise<string>} thread id
 */
async function threadIdOf(fetchImpl, token, messageId) {
  if (!HEX_ID_RE.test(messageId)) throw new GmailApiError('bad-id', 0);
  const data = await call(fetchImpl, token, `/messages/${messageId}?format=minimal`);
  const threadId = data && data.threadId;
  if (typeof threadId !== 'string' || !HEX_ID_RE.test(threadId)) throw new GmailApiError('bad-response', 200);
  return threadId;
}

/**
 * Apply one action to the conversation containing `messageId`.
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {string} messageId
 * @param {'read' | 'trash'} action
 */
export async function applyAction(fetchImpl, token, messageId, action) {
  const threadId = await threadIdOf(fetchImpl, token, messageId);
  if (action === 'read') {
    await call(fetchImpl, token, `/threads/${threadId}/modify`, { method: 'POST', body: { removeLabelIds: ['UNREAD'] } });
  } else if (action === 'trash') {
    await call(fetchImpl, token, `/threads/${threadId}/trash`, { method: 'POST' });
  } else {
    throw new GmailApiError('bad-action', 0);
  }
}
