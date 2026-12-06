// @ts-check
/**
 * Optional per-account Google sign-in for message actions (mark as read,
 * move to trash) via the Gmail API.
 *
 * Design:
 * - The user brings their own OAuth client ID (Web application type) from
 *   their own Google Cloud project; nothing is shipped in this repository.
 * - OAuth 2.0 implicit flow through chrome.identity.launchWebAuthFlow with
 *   `login_hint` for the account. No client secret, no refresh token: an
 *   access token lives ~1 hour in chrome.storage.session (memory only) and
 *   is renewed silently with `prompt=none` while the Google session exists.
 * - A random `state` is generated per request and checked on return.
 * - The token is only accepted after the Gmail API confirms it belongs to
 *   the expected address (the user could pick another account on Google's
 *   page; login_hint is a hint, not a guarantee).
 */

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.modify';
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Renew tokens this long before they expire. */
const EXPIRY_MARGIN_MS = 2 * 60 * 1000;

const CLIENT_ID_RE = /^[0-9]{6,30}-[a-z0-9]{10,64}\.apps\.googleusercontent\.com$/;

/**
 * @param {string} id
 * @returns {boolean}
 */
export function isValidClientId(id) {
  return typeof id === 'string' && CLIENT_ID_RE.test(id.trim());
}

/**
 * @param {{ clientId: string, redirectUri: string, email: string, state: string, interactive: boolean }} p
 * @returns {string}
 */
export function buildAuthUrl({ clientId, redirectUri, email, state, interactive }) {
  if (!isValidClientId(clientId)) throw new Error('invalid-client-id');
  const url = new URL(AUTH_ENDPOINT);
  url.searchParams.set('client_id', clientId.trim());
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'token');
  url.searchParams.set('scope', GMAIL_SCOPE);
  url.searchParams.set('login_hint', email);
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  // Interactive: let Google show the account/consent screens as needed.
  // Silent renewal: fail instead of showing any UI.
  url.searchParams.set('prompt', interactive ? 'consent' : 'none');
  return url.toString();
}

/**
 * Parse the redirect URL Google sends back (token is in the fragment).
 * @param {string} redirectedTo
 * @param {string} redirectUri The URI we registered (must match the prefix)
 * @param {string} expectedState
 * @param {number} now
 * @returns {{ ok: true, accessToken: string, expiresAt: number, scope: string } | { ok: false, error: string }}
 */
export function parseAuthRedirect(redirectedTo, redirectUri, expectedState, now) {
  if (typeof redirectedTo !== 'string' || !redirectedTo.startsWith(redirectUri)) return { ok: false, error: 'bad-redirect' };
  let url;
  try {
    url = new URL(redirectedTo);
  } catch {
    return { ok: false, error: 'bad-redirect' };
  }
  const params = new URLSearchParams(url.hash.slice(1) || url.search.slice(1));
  if (params.get('state') !== expectedState) return { ok: false, error: 'state-mismatch' };
  const error = params.get('error');
  if (error) return { ok: false, error: /^[a-z_]{1,40}$/.test(error) ? error : 'auth-error' };
  const accessToken = params.get('access_token') || '';
  const expiresIn = Number(params.get('expires_in'));
  const scope = params.get('scope') || '';
  if (!/^[A-Za-z0-9._~+/=-]{20,4096}$/.test(accessToken)) return { ok: false, error: 'no-token' };
  if (!scope.split(' ').includes(GMAIL_SCOPE)) return { ok: false, error: 'scope-denied' };
  const lifetime = Number.isFinite(expiresIn) && expiresIn > 0 ? Math.min(expiresIn, 3600) : 3600;
  return { ok: true, accessToken, expiresAt: now + lifetime * 1000, scope };
}

/** 16 random bytes as hex, for the OAuth `state`. */
export function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @typedef {{ accessToken: string, expiresAt: number }} StoredToken
 */

/**
 * @param {StoredToken | undefined} token
 * @param {number} now
 */
export function isTokenFresh(token, now) {
  return !!token && typeof token.accessToken === 'string' && token.expiresAt - EXPIRY_MARGIN_MS > now;
}

// ---- chrome.* glue (not unit-tested) ----

/** @returns {Promise<Record<string, StoredToken>>} */
async function readTokens() {
  const { tokens } = await chrome.storage.session.get('tokens');
  return tokens && typeof tokens === 'object' ? tokens : {};
}

/** @param {string} email @param {StoredToken | null} token */
async function writeToken(email, token) {
  const tokens = await readTokens();
  if (token) tokens[email] = token;
  else delete tokens[email];
  await chrome.storage.session.set({ tokens });
}

/**
 * Run the OAuth flow for one account and return a verified token.
 * @param {{ clientId: string, email: string, interactive: boolean, verifyEmail: (token: string) => Promise<string> }} p
 * @returns {Promise<{ ok: true, token: StoredToken } | { ok: false, error: string }>}
 */
export async function authorize({ clientId, email, interactive, verifyEmail }) {
  const redirectUri = chrome.identity.getRedirectURL();
  const state = randomState();
  let redirectedTo;
  try {
    redirectedTo = await chrome.identity.launchWebAuthFlow({
      url: buildAuthUrl({ clientId, redirectUri, email, state, interactive }),
      interactive,
      ...(interactive ? {} : { abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 10_000 }),
    });
  } catch {
    return { ok: false, error: interactive ? 'cancelled' : 'interaction_required' };
  }
  const parsed = parseAuthRedirect(redirectedTo || '', redirectUri, state, Date.now());
  if (!parsed.ok) return parsed;
  let actual;
  try {
    actual = (await verifyEmail(parsed.accessToken)).toLowerCase();
  } catch {
    return { ok: false, error: 'verify-failed' };
  }
  if (actual !== email.toLowerCase()) return { ok: false, error: 'wrong-account' };
  const token = { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
  await writeToken(email, token);
  return { ok: true, token };
}

/**
 * A fresh token for `email`: from session storage, else silent renewal.
 * @param {{ clientId: string, email: string, verifyEmail: (token: string) => Promise<string> }} p
 */
export async function getToken({ clientId, email, verifyEmail }) {
  const tokens = await readTokens();
  if (isTokenFresh(tokens[email], Date.now())) return { ok: /** @type {const} */ (true), token: tokens[email] };
  return authorize({ clientId, email, interactive: false, verifyEmail });
}

/** @param {string} email */
export async function forgetToken(email) {
  await writeToken(email, null);
}
