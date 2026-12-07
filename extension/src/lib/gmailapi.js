// @ts-check
import { ACTIONS, isAction } from './actions.js';

/**
 * Minimal Gmail API client. Actions work on whole conversations, like
 * Gmail's own UI (see actions.js). "Delete" moves the thread to Trash
 * (recoverable for 30 days); permanent deletion is deliberately not offered.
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
  /** @param {string} code @param {number} status @param {string} [detail] Google's own error text */
  constructor(code, status, detail = '') {
    super(code);
    this.name = 'GmailApiError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Map a failed Gmail API response to a short code plus Google's own message
 * (safe to show: it never contains tokens or mail content).
 * @param {number} status
 * @param {any} body Parsed JSON error body, if any
 * @returns {GmailApiError}
 */
export function apiErrorFrom(status, body) {
  const err = body && typeof body === 'object' ? body.error : null;
  const raw = typeof err?.message === 'string' ? err.message : '';
  const detail = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);
  const reasons = (Array.isArray(err?.errors) ? err.errors : []).map((e) => String(e?.reason || '')).concat(
    (Array.isArray(err?.details) ? err.details : []).map((d) => String(d?.reason || '')),
  );
  const has = (/** @type {string} */ r) => reasons.some((x) => x.toLowerCase().includes(r.toLowerCase()));
  if (status === 401) return new GmailApiError('unauthorized', 401, detail);
  if (status === 403 && (has('insufficientPermissions') || has('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || /insufficient/i.test(raw))) {
    return new GmailApiError('insufficient-scope', 403, detail);
  }
  if (status === 403 && (has('accessNotConfigured') || has('SERVICE_DISABLED') || /has not been used|is disabled/i.test(raw))) {
    return new GmailApiError('api-disabled', 403, detail);
  }
  if (status === 403) return new GmailApiError('forbidden', 403, detail);
  if (status === 404) return new GmailApiError('not-found', 404, detail);
  if (status === 429) return new GmailApiError('rate-limited', 429, detail);
  return new GmailApiError(`http-${status}`, status, detail);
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
  if (!res.ok) {
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    throw apiErrorFrom(res.status, body);
  }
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
 * @param {string} action One of ACTION_IDS
 */
export async function applyAction(fetchImpl, token, messageId, action) {
  if (!isAction(action)) throw new GmailApiError('bad-action', 0);
  const def = ACTIONS[action];
  const threadId = await threadIdOf(fetchImpl, token, messageId);
  if (def.trash) {
    await call(fetchImpl, token, `/threads/${threadId}/trash`, { method: 'POST' });
    return;
  }
  await call(fetchImpl, token, `/threads/${threadId}/modify`, {
    method: 'POST',
    body: { addLabelIds: def.add, removeLabelIds: def.remove },
  });
}

// ------------------------------------------------------------ read / reply

/** Upper bound on a message body we hand to the popup. */
const MAX_BODY_CHARS = 200_000;

/** @param {string} data base64url */
function b64urlToBytes(data) {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** @param {Uint8Array} bytes @param {string} charset */
function decodeText(bytes, charset) {
  try {
    return new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/**
 * Pick the readable body of a Gmail API message payload: the first
 * text/plain part, else the first text/html part (returned as HTML for the
 * popup to convert to plain text; it is never rendered as HTML).
 * @param {any} payload
 * @returns {{ kind: 'text' | 'html' | 'none', body: string }}
 */
export function extractBody(payload) {
  /** @type {any[]} */
  const stack = [payload];
  let html = null;
  let guard = 0;
  while (stack.length && guard++ < 500) {
    const part = stack.shift();
    if (!part || typeof part !== 'object') continue;
    const mime = String(part.mimeType || '').toLowerCase();
    if (Array.isArray(part.parts)) stack.push(...part.parts);
    const data = part.body?.data;
    if (typeof data !== 'string' || !data) continue;
    const ct = (part.headers || []).find((h) => /^content-type$/i.test(h?.name))?.value || '';
    const charset = /charset="?([\w-]+)"?/i.exec(ct)?.[1] || 'utf-8';
    if (mime === 'text/plain') return { kind: 'text', body: decodeText(b64urlToBytes(data), charset).slice(0, MAX_BODY_CHARS) };
    if (mime === 'text/html' && html === null) html = decodeText(b64urlToBytes(data), charset).slice(0, MAX_BODY_CHARS);
  }
  return html !== null ? { kind: 'html', body: html } : { kind: 'none', body: '' };
}

/**
 * @param {any[]} headers
 * @param {string} name
 */
function header(headers, name) {
  const h = (headers || []).find((x) => typeof x?.name === 'string' && x.name.toLowerCase() === name.toLowerCase());
  return typeof h?.value === 'string' ? h.value : '';
}

/**
 * @typedef {Object} MessageView
 * @property {string} threadId
 * @property {string} subject
 * @property {string} from
 * @property {string} to
 * @property {string} date
 * @property {string} replyTo   Bare address to reply to
 * @property {string} messageIdHeader RFC 5322 Message-ID
 * @property {string} references
 * @property {'text' | 'html' | 'none'} kind
 * @property {string} body
 */

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {string} messageId
 * @returns {Promise<MessageView>}
 */
export async function getMessage(fetchImpl, token, messageId) {
  if (!HEX_ID_RE.test(messageId)) throw new GmailApiError('bad-id', 0);
  const m = await call(fetchImpl, token, `/messages/${messageId}?format=full`);
  const headers = m?.payload?.headers || [];
  const { kind, body } = extractBody(m?.payload);
  return {
    threadId: typeof m?.threadId === 'string' && HEX_ID_RE.test(m.threadId) ? m.threadId : '',
    subject: header(headers, 'Subject'),
    from: header(headers, 'From'),
    to: header(headers, 'To'),
    date: header(headers, 'Date'),
    replyTo: bareAddress(header(headers, 'Reply-To') || header(headers, 'From')),
    messageIdHeader: header(headers, 'Message-ID') || header(headers, 'Message-Id'),
    references: header(headers, 'References'),
    kind,
    body,
  };
}

/**
 * The address part of "Name <a@b.c>" or "a@b.c" (first one only), or "".
 * @param {string} value
 */
export function bareAddress(value) {
  const m = /<([^<>\s@]+@[^<>\s@]+)>/.exec(value) || /([^\s<>",;:]+@[^\s<>",;:]+)/.exec(value);
  return m ? m[1] : '';
}

/** Remove CR/LF so a value can never start a new header. @param {string} v */
const oneLine = (v) => String(v).replace(/[\r\n]+/g, ' ').trim();

/** RFC 2047 encode when needed. @param {string} v */
function encodeHeaderWord(v) {
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  return `=?UTF-8?B?${toBase64(new TextEncoder().encode(v))}?=`;
}

/** @param {Uint8Array} bytes */
function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/**
 * Build a plain-text reply as a base64url RFC 5322 message for messages.send.
 * Every header value is single-line; the body is base64 (UTF-8).
 * @param {{ to: string, subject: string, inReplyTo: string, references: string, text: string }} p
 * @returns {string}
 */
export function buildReplyRaw({ to, subject, inReplyTo, references, text }) {
  const addr = bareAddress(oneLine(to));
  if (!addr) throw new GmailApiError('no-recipient', 0);
  const subj = oneLine(subject);
  return buildMessageRaw({ to: [addr], subject: /^re:/i.test(subj) ? subj : `Re: ${subj}`, text, inReplyTo, references });
}

/**
 * Send a reply in the same conversation.
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {MessageView} original
 * @param {string} text
 */
export async function sendReply(fetchImpl, token, original, text) {
  if (!original.threadId) throw new GmailApiError('bad-response', 200);
  const raw = buildReplyRaw({
    to: original.replyTo,
    subject: original.subject,
    inReplyTo: original.messageIdHeader,
    references: original.references,
    text,
  });
  await call(fetchImpl, token, '/messages/send', { method: 'POST', body: { raw, threadId: original.threadId } });
}

// ---------------------------------------------------------- mark all read

/** Safety cap on how many messages one "mark all as read" touches. */
export const MARK_ALL_LIMIT = 10_000;

/**
 * Mark every unread message in the inbox as read: list ids page by page,
 * then batchModify in chunks of 1000 (the API maximum).
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @returns {Promise<number>} how many messages were changed
 */
export async function markAllInboxRead(fetchImpl, token) {
  /** @type {string[]} */
  const ids = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({ q: 'is:unread in:inbox', maxResults: '500' });
    if (pageToken) q.set('pageToken', pageToken);
    const page = await call(fetchImpl, token, `/messages?${q}`);
    for (const m of Array.isArray(page?.messages) ? page.messages : []) {
      if (typeof m?.id === 'string' && HEX_ID_RE.test(m.id)) ids.push(m.id);
    }
    pageToken = typeof page?.nextPageToken === 'string' && /^[\w-]{1,200}$/.test(page.nextPageToken) ? page.nextPageToken : '';
  } while (pageToken && ids.length < MARK_ALL_LIMIT);
  const capped = ids.slice(0, MARK_ALL_LIMIT);
  for (let i = 0; i < capped.length; i += 1000) {
    await call(fetchImpl, token, '/messages/batchModify', {
      method: 'POST',
      body: { ids: capped.slice(i, i + 1000), removeLabelIds: ['UNREAD'] },
    });
  }
  return capped.length;
}

// ------------------------------------------------------------- new message

/** Limits for a composed message. */
export const MAX_RECIPIENTS = 50;
export const MAX_SUBJECT_CHARS = 500;
export const MAX_BODY_CHARS_OUT = 100_000;

const ADDRESS_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/**
 * Split a recipient field ("a@x.com, Name <b@y.org>; c@z.net") into bare
 * addresses. Display names are dropped on purpose: only the address goes
 * into the header, which keeps header building simple and injection-proof.
 * @param {string} value
 * @returns {{ addresses: string[], invalid: string[] }}
 */
export function parseAddressList(value) {
  const addresses = [];
  const invalid = [];
  for (const part of String(value || '').split(/[,;\n]+/)) {
    const raw = part.trim();
    if (!raw) continue;
    const addr = (bareAddress(raw) || raw).trim();
    if (ADDRESS_RE.test(addr) && addr.length <= 254) {
      if (!addresses.some((a) => a.toLowerCase() === addr.toLowerCase())) addresses.push(addr);
    } else {
      invalid.push(raw.slice(0, 80));
    }
  }
  return { addresses, invalid };
}

/**
 * Build a plain-text RFC 5322 message (base64url) for messages.send.
 * All header values are single-line and only bare addresses are used.
 * @param {{ to: string[], cc?: string[], bcc?: string[], subject: string, text: string, inReplyTo?: string, references?: string }} p
 * @returns {string}
 */
export function buildMessageRaw({ to, cc = [], bcc = [], subject, text, inReplyTo = '', references = '' }) {
  const clean = (/** @type {string[]} */ list) => list.map((a) => oneLine(a)).filter((a) => ADDRESS_RE.test(a));
  const [toList, ccList, bccList] = [clean(to), clean(cc), clean(bcc)];
  if (toList.length + ccList.length + bccList.length === 0) throw new GmailApiError('no-recipient', 0);
  if (toList.length + ccList.length + bccList.length > MAX_RECIPIENTS) throw new GmailApiError('too-many-recipients', 0);
  const msgId = oneLine(inReplyTo);
  const refs = oneLine([references, msgId].filter(Boolean).join(' ')).slice(0, 4000);
  const lines = [
    ...(toList.length ? [`To: ${toList.join(', ')}`] : []),
    ...(ccList.length ? [`Cc: ${ccList.join(', ')}`] : []),
    ...(bccList.length ? [`Bcc: ${bccList.join(', ')}`] : []),
    `Subject: ${encodeHeaderWord(oneLine(subject).slice(0, MAX_SUBJECT_CHARS))}`,
    ...(msgId ? [`In-Reply-To: ${msgId}`] : []),
    ...(refs ? [`References: ${refs}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    (toBase64(new TextEncoder().encode(String(text).slice(0, MAX_BODY_CHARS_OUT))).match(/.{1,76}/g) || ['']).join('\r\n'),
  ];
  return toBase64(new TextEncoder().encode(lines.join('\r\n'))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Send a new message.
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {{ to: string[], cc?: string[], bcc?: string[], subject: string, text: string }} msg
 */
export async function sendNewMessage(fetchImpl, token, msg) {
  await call(fetchImpl, token, '/messages/send', { method: 'POST', body: { raw: buildMessageRaw(msg) } });
}
