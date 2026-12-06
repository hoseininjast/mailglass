# Pigeonhole — unread notifier for Gmail

[فارسی](README.fa.md)

Pigeonhole is a free, open-source Chrome extension that shows how many unread
messages you have across **all** of your Gmail accounts, lists them in a
popup, and notifies you about new mail. Unlimited accounts, every theme, no
paywall, no tracking.

It was written as a free replacement for notifiers whose extra accounts and
themes moved behind a subscription. Everything here is MIT-licensed and
stays free.

> Pigeonhole is an independent project. It is not made, endorsed or
> supported by Google. Gmail is a trademark of Google LLC.

## Features

- Toolbar badge with the total unread count across enabled accounts (999+ cap)
- Act on mail from the popup or a notification: mark as read, archive,
  report spam, move to Trash (see [Actions](#actions-two-ways))
- Clicking a message opens it inside the popup and marks it as read (both
  can be turned off), with "Open in Gmail" and "Mark as unread" one click
  away. Without the API you see Gmail's preview text; with the optional
  Gmail API connection you read the full message and can send a quick reply
- Search Gmail and compose a new message from the popup footer
- "Mark all as read" per account, and settings export/import
- Popup with an account switcher (All + each account, with its own color),
  unread list (sender, subject, snippet, time), per-account counts, refresh
- Desktop notifications for new mail; more than three new messages in one
  check become a single summary notification
- Do Not Disturb: 1 hour or until tomorrow
- Clicking a message or notification opens it in an existing Gmail tab for
  that account, or a new tab
- Per-account enable/disable, display name and color
- Check interval from 1 to 15 minutes
- Glass look: translucent rounded panels over a soft color wash, sticky
  blurred header and footer, sender avatars, iOS-style switches
- 6 themes plus "match system" (Light, Paper, Dark, AMOLED black, Forest,
  High contrast) and 6 accent colors, all free
- Light on old hardware: the wash is one static fixed layer, blur is only
  used on the two small sticky bars, animations are opacity/transform only,
  and a "Glass effects" switch (plus the OS "reduce transparency" setting)
  turns everything solid
- English and Persian, full right-to-left layout, locale-aware dates
- Keyboard navigation, visible focus, respects `prefers-reduced-motion` and
  `prefers-reduced-transparency`
- WCAG AA contrast verified by tests for every theme × accent, measured on
  the actual composited colors (glass over each part of the color wash,
  hover and selected states, nested panels, and the sticky bars with text
  scrolling underneath)

## How it works

There is no OAuth and no server. Pigeonhole uses the Google session that
already exists in your browser:

1. Every *N* minutes (`chrome.alarms`), the service worker requests
   `https://mail.google.com/mail/u/<i>/feed/atom` for `i = 0, 1, 2, …` with
   your browser cookies.
2. Each response is classified: a valid Atom feed → account found; a
   redirect, 401/403 or an HTML login page → no account at that index;
   network errors, timeouts, 429/5xx or unreadable XML → temporary error.
3. Probing stops at the first index that is not a valid feed, or that repeats
   an address already seen (Google maps unused indexes back onto existing
   accounts). At most indexes 0–9 are probed.
4. The feed's `<title>` gives the account address, `<fullcount>` the unread
   total, and each `<entry>` a message (title, summary, author, link, time, id).
5. New mail is detected by remembering the entry ids already seen per
   account. The first check of an account only records a baseline, so
   installing the extension does not produce a flood of notifications.

**Why a hand-written XML parser?** MV3 service workers have no `DOMParser`.
An offscreen document would work, but it needs an extra `offscreen`
permission and a second page lifecycle. The Gmail feed is a tiny, flat,
well-known format, so [`atom.js`](extension/src/lib/atom.js) is a small
tolerant scanner: it refuses DTDs/entity declarations, caps input size, entry
count and field length, decodes only standard character references, and is
fully unit-tested in Node.

**Service-worker restarts.** All state (settings, accounts, seen ids, last
check) lives in `chrome.storage.local`; notification click targets live in
`chrome.storage.session`. The only module-level variable is the in-flight
poll promise used to merge concurrent refreshes, which is safe to lose.

### Account states

| State | Meaning | What you see |
| --- | --- | --- |
| ok | Feed read successfully | Count and messages |
| signed-out | No longer signed in at any index | "Signed out" in the switcher; sign-in button |
| error | Gmail unreachable or returned something unexpected | Red badge and a message in the popup; the last known messages stay visible. No error notifications. |

## Actions (two ways)

| | Quick method (default, no setup) | Gmail API (optional) |
| --- | --- | --- |
| How | Sends the same request Gmail's own page sends, with your existing session (`GMAIL_AT` cookie + the page's `ik` id) | Official API with your own OAuth client ID |
| Setup | None | One-time Google Cloud setup (below) |
| Mark as read, archive, spam, Trash | Yes | Yes |
| Read full message + reply in popup | No | Yes |
| Stability | **Unofficial and untested by the author against a live account**; can break whenever Gmail changes | Stable, documented |

In **Automatic** mode (the default) Pigeonhole tries the quick method first
and **verifies** it by re-reading the inbox feed. If the message did not
change, it retries through the Gmail API for accounts you connected, and
otherwise tells you to connect. After a failed quick attempt it goes straight
to the API for six hours. You can force either method in Settings.

Actions always apply to the whole conversation, like Gmail. "Delete" moves
it to Trash (recoverable for 30 days); permanent deletion is not offered.

### Gmail API setup (once, about 5 minutes)

1. Create a project at <https://console.cloud.google.com/projectcreate>.
2. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com).
3. [Google Auth Platform](https://console.cloud.google.com/auth/overview) →
   *Get started*: app name `Pigeonhole` (do not use "Gmail"/"Google"),
   your email as support and developer contact, audience **External**.
   Leave the logo empty (a logo forces Google's review).
4. *Data Access* → add the scope `https://www.googleapis.com/auth/gmail.modify`.
5. *Audience* → either keep **Testing** and add your own addresses as test
   users (Google then asks you to re-approve every 7 days), or fill in the
   Branding links (a home page and privacy policy, e.g. this repository's
   GitHub Pages site) and **Publish**. Google will say the app "requires
   verification": for personal use you can skip that; you will see an
   "unverified app" screen once per account (Advanced → continue).
6. *Clients* → *Create client* → **Web application** → authorized redirect
   URI: `https://plcmjlfgdnbjeholilecojpfmfkkhpde.chromiumapp.org/`
   (Settings shows it with a Copy button). Copy the **Client ID**; the
   client secret is not used.
7. In Pigeonhole Settings → Actions, paste the Client ID, Save, then press
   *Connect for actions* on each account.

## Privacy

Nothing leaves your browser except the feed requests to `mail.google.com`,
which carry the cookies Chrome already holds for that site. No analytics, no
telemetry, no remote code, no external fonts or CDNs. Settings use
`chrome.storage.local` (not `storage.sync`), so they are never uploaded to a
sync server. See [PRIVACY.md](PRIVACY.md).

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `alarms` | Wake the service worker every 1–15 minutes to check mail. |
| `notifications` | Show desktop notifications for new messages. |
| `storage` | Keep settings, account list, unread messages and seen ids on this device. |
| host `https://mail.google.com/*` | Read the Atom feed with your existing session, perform quick-method actions, and find an already-open Gmail tab to reuse when you open a message. |
| `cookies` | Quick method only: read Gmail's `GMAIL_AT` anti-forgery token. Chrome limits this to hosts the extension has access to (mail.google.com); no other cookies are readable. |
| `identity` | Optional Gmail API sign-in (`chrome.identity.launchWebAuthFlow`). Not used until you add a client ID and press Connect. |
| host `https://gmail.googleapis.com/*` | Optional Gmail API calls (actions, reading, replying) with the token from that sign-in. |

Not requested: `tabs`, `<all_urls>`, `offscreen`, `scripting`, content
scripts. The extension pages run under a strict CSP
(`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self';
connect-src https://mail.google.com https://gmail.googleapis.com`). There is no `eval`, no inline script
and no `innerHTML` with feed data: all mail text is inserted with
`textContent`, and links are rebuilt so that only `https://mail.google.com`
URLs can ever be opened.

## Install (Load unpacked)

1. Download the source (or a release zip and unzip it).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the **`extension`** folder.
4. Pin Pigeonhole to the toolbar. Make sure you are signed in to Gmail in
   this browser profile; the badge appears after the first check.

Requires Chrome 116 or newer (or another Chromium browser with MV3 support).

## Limitations

- **Unofficial endpoint.** The Gmail Atom feed is not a documented, supported
  API. Google could change or remove it at any time; Pigeonhole would then
  show "Gmail's feed looks different than expected".
- **Inbox only, 20 newest.** The feed covers the Inbox (Primary-category
  behaviour depends on your Gmail settings) and lists at most the 20 most
  recent unread messages; the count (`fullcount`) can be higher.
- **Account indexes shift.** `/u/0`, `/u/1`, … follow sign-in order and
  change when you sign out of an account. Pigeonhole keys settings by email
  address, so labels and colors survive reordering.
- **Same browser profile only.** It sees only accounts signed in to this
  Chrome profile.
- **Quick-method actions are unofficial** and could not be tested against a
  live account while writing them; Automatic mode verifies each action and
  falls back to the Gmail API.
- Reading full messages and replying need the Gmail API connection.
  HTML emails are shown as plain text (never rendered) for safety.
- Snooze has no API, so it is not available.
- Third-party-cookie or tracking-protection settings that block cookies for
  extension requests to `mail.google.com` will make every account look
  signed out.

## Design notes: why two action methods

Both realistic ways to act on mail have costs:

| Approach | Pros | Cons |
| --- | --- | --- |
| Gmail API + OAuth (`chrome.identity`) | Official, stable, precise, supports labels/categories | Needs a Google Cloud project and OAuth client, the restricted `gmail.modify` scope, Google's verification/security assessment for public distribution, and the `identity` permission; per-account consent |
| Replaying Gmail web-UI requests | No OAuth setup | Undocumented, breaks without warning, needs per-session tokens scraped from Gmail pages and broader permissions; high maintenance and security risk |

## Future work

Label/category selection (API), attachments in the reader, per-account
notification sounds, a Firefox port.

## Development

No build step and no runtime dependencies. The code is plain ES modules with
JSDoc types.

```sh
npm test            # node:test unit tests (parser, discovery, detection, themes, …)
sh scripts/pack.sh  # dist/pigeonhole-v<version>.zip for a release
```

Layout:

```
extension/            ← load this folder in Chrome
  manifest.json
  _locales/{en,fa}/   ← all UI strings
  icons/              ← PNG icons + SVG sources
  src/background.js   ← service worker
  src/lib/            ← pure logic (tested): atom, accounts, detect, poll, settings, themes, format, tabs
  src/popup/, src/options/, src/shared/
test/                 ← node:test suites and hand-written fixtures (example.com data only)
scripts/pack.sh
.github/workflows/release.yml  ← builds the zip on a v* tag
```

Extension ID: `manifest.json` contains a public `key`, so every unpacked
copy gets the same ID (`plcmjlfgdnbjeholilecojpfmfkkhpde`) and therefore the
same OAuth redirect URI (`https://plcmjlfgdnbjeholilecojpfmfkkhpde.chromiumapp.org/`).
This is a public key, not a secret; the matching private key was not kept,
because it is only needed to sign `.crx` files, which this project does not use.

Releasing: bump `version` in `extension/manifest.json`, update
`CHANGELOG.md`, commit, then `git tag v1.2.3 && git push --tags`. The
workflow runs the tests, checks the tag matches the manifest and attaches the
zip to a GitHub Release.

## License

[MIT](LICENSE)
