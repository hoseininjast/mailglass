<p align="center">
  <img src="docs/banner.png" alt="Mailglass: every Gmail account, one glassy inbox on your toolbar" width="100%">
</p>

<p align="center">
  <a href="https://github.com/hoseininjast/mailglass/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/hoseininjast/mailglass?style=flat-square&color=4338ca&label=release"></a>
  <a href="https://github.com/hoseininjast/mailglass/actions/workflows/ci.yml"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/hoseininjast/mailglass/ci.yml?branch=main&style=flat-square&label=tests"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/hoseininjast/mailglass?style=flat-square&color=0891b2"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-V3-0e7490?style=flat-square">
  <img alt="Chrome 116+" src="https://img.shields.io/badge/chrome-116%2B-2563eb?style=flat-square">
  <img alt="No tracking" src="https://img.shields.io/badge/tracking-none-15803d?style=flat-square">
  <img alt="No build step" src="https://img.shields.io/badge/build%20step-none-6d28d9?style=flat-square">
  <img alt="English and Persian" src="https://img.shields.io/badge/i18n-English%20%7C%20%D9%81%D8%A7%D8%B1%D8%B3%DB%8C-a21caf?style=flat-square">
  <a href="https://github.com/hoseininjast/mailglass/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/hoseininjast/mailglass/total?style=flat-square&color=475569"></a>
</p>

<p align="center">
  <a href="https://github.com/hoseininjast/mailglass/releases/latest"><b>Download</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#optional-gmail-api-setup">Gmail API setup</a> ·
  <a href="README.fa.md">فارسی</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

# Mailglass

**Mailglass** is a free, open-source Chrome extension that watches **all** of
your Gmail accounts at once: an unread counter on the toolbar, a popup (or
side panel) to read and triage mail, and desktop notifications for new
messages. Unlimited accounts, every theme, no paywall, no tracking.

It was written as a free replacement for notifiers whose extra accounts and
themes moved behind a subscription. Everything here is MIT-licensed and
stays free.

> Mailglass is an independent project. It is not made, endorsed or
> supported by Google. Gmail is a trademark of Google LLC.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/popup-light.png" width="300" alt="Popup, light theme"><br><sub>Popup</sub></td>
    <td align="center"><img src="docs/screenshots/popup-reader.png" width="300" alt="Reading a message inside the popup"><br><sub>Read inside the extension</sub></td>
    <td align="center"><img src="docs/screenshots/compose.png" width="300" alt="Writing a new message inside the extension"><br><sub>Write new mail</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="3"><img src="docs/screenshots/side-panel.png" width="260" alt="Side panel mode"><br><sub>Side panel</sub></td>
  </tr>
</table>

## Contents

- [Features](#features)
- [Install](#install)
- [First run](#first-run)
- [Using Mailglass](#using-mailglass)
- [Actions: two ways to act on mail](#actions-two-ways-to-act-on-mail)
- [Optional: Gmail API setup](#optional-gmail-api-setup)
- [Settings reference](#settings-reference)
- [How it works](#how-it-works)
- [Privacy](#privacy)
- [Permissions](#permissions)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)
- [Development](#development)
- [Releasing](#releasing)
- [Manual test checklist](#manual-test-checklist)
- [Future work](#future-work)
- [License](#license)

## Features

**Checking and notifications**

- Finds every Gmail account signed in to this Chrome profile automatically
  (`/u/0` … `/u/9`). No passwords, no setup.
- Toolbar badge with the total unread count across enabled accounts
  (capped at `999+`); red on errors, grey `?` when signed out.
- Checks every 1–15 minutes (you choose), and every time the popup opens.
- Desktop notifications for new mail. The first check after install is a
  silent baseline, so you never get a flood. More than three new messages
  in one check become one summary notification.
- Notification buttons: **Mark as read** and **Archive**. Clicking the
  notification opens the message in an existing Gmail tab for that account,
  or a new tab.
- Do Not Disturb: 1 hour or until tomorrow.

**Popup**

- Account switcher in one scrolling row: *All* plus each account with its
  own color and unread count. Accounts are shown by the part before `@`
  (e.g. `ali.rezaei`) unless you give them a name.
- Unread list with sender avatar, subject, snippet and time.
- Open a message **inside the popup**; it is marked as read (like Gmail),
  with *Mark as unread* and *Open in Gmail* one click away.
- Per-message actions: **mark as read, archive, report spam, delete**.
- **Mark all as read** for an account (with a confirm click).
- With the optional Gmail API connection: **full message text** and
  **quick reply** inside the popup.
- **Write new mail inside the extension:** From (any of your accounts), To,
  Cc/Bcc, subject and text, with an automatically kept draft. Sends through
  the Gmail API; without it, *Continue in Gmail* opens Gmail's composer with
  everything filled in.
- **Search** your unread mail from the footer as you type; one click runs the same search over all mail in Gmail.
- **Side panel mode:** the same UI docked beside the page, staying open
  while you browse (Settings, or the side-panel button in the popup).
- Fixed size (460×600) popup, keyboard friendly, English and Persian, full RTL.

**Looks**

- Glass design: translucent rounded panels over a soft color wash, blurred
  sticky header and footer.
- 6 themes plus *Match system*: Light, Paper, Dark, AMOLED black, Forest,
  High contrast. 6 accent colors: blue, teal, green, orange, red, violet.
- Light on old hardware: the color wash is a single static layer, blur is
  only on the two small sticky bars, and a **Glass effects** switch (plus
  the OS *reduce transparency* setting) makes everything solid.
- WCAG AA contrast is verified by unit tests for every theme × accent, on
  the actual composited colors.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/popup-dark.png" width="200" alt="Dark theme"><br><sub>Dark</sub></td>
    <td align="center"><img src="docs/screenshots/theme-amoled.png" width="200" alt="AMOLED black theme"><br><sub>AMOLED black</sub></td>
    <td align="center"><img src="docs/screenshots/theme-paper.png" width="200" alt="Paper theme"><br><sub>Paper</sub></td>
    <td align="center"><img src="docs/screenshots/theme-forest.png" width="200" alt="Forest theme"><br><sub>Forest</sub></td>
    <td align="center"><img src="docs/screenshots/theme-contrast.png" width="200" alt="High-contrast theme"><br><sub>High contrast</sub></td>
  </tr>
</table>

## Install

Mailglass is not on the Chrome Web Store; you load it yourself. It works in
Chrome 116+ and other Chromium browsers (Edge, Brave, Vivaldi, Arc).

**From a release (recommended)**

1. Download `mailglass-vX.Y.Z.zip` from the
   [latest release](https://github.com/hoseininjast/mailglass/releases/latest)
   and unzip it into a folder you will keep (Chrome loads it from there).
2. Open `chrome://extensions` and switch on **Developer mode** (top right).

   <img src="docs/screenshots/install-1-developer-mode.png" width="680" alt="chrome://extensions with the Developer mode switch highlighted">

3. Click **Load unpacked** and select the unzipped folder (the one that
   contains `manifest.json`).

   <img src="docs/screenshots/install-2-load-unpacked.png" width="680" alt="The Load unpacked button highlighted">

4. Mailglass appears in the list. Keep it switched on.

   <img src="docs/screenshots/install-3-loaded.png" width="680" alt="The Mailglass card in chrome://extensions">

5. Pin it: click the puzzle-piece icon in Chrome's toolbar, then the pin
   next to **Mailglass**.

**From source**

```bash
git clone https://github.com/hoseininjast/mailglass.git
```

Then do steps 2–4 above and select the **`extension`** folder.

**Updating:** replace the files (or `git pull`) and press the **Reload**
button on the Mailglass card in `chrome://extensions`. Do not remove and
re-add it: removing an extension deletes its data (see
[Settings reference](#settings-reference) → Backup).

## First run

1. Make sure you are signed in to Gmail in this Chrome profile. Sign in to
   every account you want to watch (Gmail's own *Add another account*).
2. Click the Mailglass icon. Your accounts appear within a few seconds.
3. Optional: open **Settings** (gear icon) to pick a theme, name and color
   your accounts, or set up the Gmail API (below).

Counting, notifications and the quick actions need no setup.

## Using Mailglass

| Where | What you can do |
| --- | --- |
| Toolbar badge | Total unread of enabled accounts. Hover for details. |
| Popup header | Do Not Disturb, check now, open in side panel, settings. |
| Account row | Click an account to filter; *All* shows everything. Scroll sideways with the mouse wheel. |
| Message row | Click to open it in the popup. Hover (or Tab to it) for mark as read / archive / spam / delete. |
| Message view | *Mark as unread*, archive, spam, delete, *Open in Gmail*; with the API also the full text and a reply box. |
| List header (one account) | **Mark all as read** (click twice). |
| Footer | Search unread mail (as you type; then "Search all mail in Gmail"), write a new message (pencil; it spins while sending in the background), open Gmail. |
| New message | Pick the From account, add To / Cc / Bcc, subject and text; *Send* (Gmail API) or *Continue in Gmail*. The draft is kept until you send or discard it. |
| Notifications | Click to open; buttons for *Mark as read* and *Archive*. |

Keyboard: `Tab` moves between controls; `←`/`→` (mirrored in RTL), `Home`
and `End` switch accounts; `↑`/`↓` move through messages; `Enter` opens;
`Esc` closes a message.

## Actions: two ways to act on mail

| | Quick method (default, no setup) | Gmail API (optional) |
| --- | --- | --- |
| How | Sends the same kind of request Gmail's own page sends, with your existing session | Google's official API, with your own OAuth client ID |
| Setup | None | One-time Google Cloud setup (~5 min) |
| Mark as read / unread, archive, spam, delete | Yes | Yes |
| Mark all as read | Only the messages in the feed (max 20) | Every unread message in the inbox |
| Full message text and reply in the popup | No (you see Gmail's preview text) | Yes |
| Send new mail from the extension | No (*Continue in Gmail*, prefilled) | Yes |
| Reliability | **Unofficial.** It can stop working whenever Gmail changes, and it may already not work on your account | Stable and documented |

**Automatic mode** (default) tries the quick method first and **verifies**
it by re-reading the inbox feed. If the message did not change, it does the
same thing through the Gmail API for accounts you connected; otherwise it
tells you to connect. After a failed quick attempt it goes straight to the
API for six hours. You can force either method in Settings.

Actions always apply to the whole conversation, like Gmail. **Delete moves
it to Trash** (recoverable for 30 days); permanent deletion is not offered.

> Honest status: in the author's own testing the quick method did **not**
> work against current Gmail. If you want dependable actions, set up the
> Gmail API.

## Optional: Gmail API setup

You create your own free OAuth client in Google Cloud; Mailglass never ships
one. This keeps the project free of Google's paid security review, and only
you can use your client.

1. **Create a project:** <https://console.cloud.google.com/projectcreate> →
   name it `Mailglass` → *Create*. Make sure it is selected at the top.
2. **Enable the Gmail API:**
   [Gmail API page](https://console.cloud.google.com/apis/library/gmail.googleapis.com) → *Enable*.
3. **Consent screen:** [Google Auth Platform](https://console.cloud.google.com/auth/overview)
   → *Get started*:
   - app name `Mailglass` (do not use "Gmail" or "Google" in the name);
   - support email and developer contact: your email;
   - audience: **External**; accept Google's user-data policy;
   - leave the **logo empty** (uploading one forces Google's review).
4. **Scope:** [Data Access](https://console.cloud.google.com/auth/scopes) →
   *Add or remove scopes* → add manually
   `https://www.googleapis.com/auth/gmail.modify` → *Update* → *Save*.
   This one scope covers reading, labels, Trash and sending replies.
5. **Audience:** [Audience](https://console.cloud.google.com/auth/audience), choose one:
   - **Testing** (simplest): add your Gmail addresses under *Test users*.
     Google then asks you to re-approve every 7 days.
   - **In production** (no weekly re-approval): Branding needs public links,
     e.g. this repo's GitHub Pages site: home page
     `https://<you>.github.io/mailglass/`, privacy policy
     `https://<you>.github.io/mailglass/PRIVACY`, authorized domain
     `<you>.github.io`. Press *Publish*. Google will say the app *requires
     verification*: **do not submit it**; for personal use (under 100 users)
     an unverified app works. Each account sees an "unverified app" screen
     once: *Advanced → Go to Mailglass*.
6. **Client:** [Clients](https://console.cloud.google.com/auth/clients) →
   *Create client* → type **Web application** → *Authorized redirect URIs*:

   ```
   https://plcmjlfgdnbjeholilecojpfmfkkhpde.chromiumapp.org/
   ```

   (Settings shows it with a Copy button.) *Create*, then copy the
   **Client ID** (ends with `.apps.googleusercontent.com`). The client
   secret is not used; do not share it.
7. **In Mailglass:** Settings → *Actions* → paste the Client ID → *Save*.
   Accounts you approved before reconnect automatically; for the others
   press **Connect for actions** (in *Accounts*) and approve on Google's screen.

   <img src="docs/screenshots/setup-client-id.png" width="640" alt="The Actions section of Mailglass settings with the client ID field and the redirect URI">

To remove access later: *Disconnect* in Settings, and revoke it at
<https://myaccount.google.com/connections>.

## Settings reference

<img src="docs/screenshots/settings.png" width="560" alt="Mailglass settings page">

| Section | Setting | Default |
| --- | --- | --- |
| Accounts | On/off per account (off = hidden from badge, popup, notifications) | On |
| | Display name, color | Part before `@`, auto color |
| | Connect / Disconnect for the Gmail API; *Forget account* when signed out | — |
| Actions | Open messages inside Mailglass | On |
| | Mark as read when opened | On |
| | How actions are carried out: Automatic / Quick method only / Gmail API only | Automatic |
| | OAuth client ID, redirect URI (copy) | — |
| Appearance | Theme, accent color, toolbar icon opens popup or side panel, Glass effects | Match system, blue, popup, on |
| Checking | Interval (1–15 min), desktop notifications | 1 min, on |
| Backup | Export / import all settings as a JSON file | — |
| Check log | Last 30 checks: time, trigger, accounts, unread, duration, errors | — |

Removing the extension deletes all its data (on purpose). Before removing,
**export** your settings. After reinstalling, import them, or just paste the
Client ID again: accounts you approved before reconnect automatically.

## How it works

Counting needs no OAuth, and there is no server.

1. Every *N* minutes (`chrome.alarms`) the service worker requests
   `https://mail.google.com/mail/u/<i>/feed/atom` for `i = 0, 1, 2, …` with
   your browser's cookies (`credentials: "include"`, redirects not followed).
2. Each response is classified: a valid Atom feed → account found; a
   redirect, 401/403 or an HTML login page → no account at that index;
   network errors, timeouts, 429/5xx or unreadable XML → temporary error.
3. Probing stops at the first index that is signed out or repeats an address
   already seen (Google maps unused indexes back onto existing accounts).
   Temporary errors are retried once; an account that still fails is marked
   with an error but does not stop the accounts after it.
4. The feed's `<title>` gives the account address, `<fullcount>` the unread
   total, and each `<entry>` a message (title, summary, author, link, time, id).
5. New mail is detected by remembering the entry ids already seen per
   account (first check = silent baseline).

**Why a hand-written XML parser?** MV3 service workers have no `DOMParser`.
An offscreen document would work but needs the extra `offscreen` permission
and a second page lifecycle. The Gmail feed is a small, flat format, so
[`atom.js`](extension/src/lib/atom.js) is a tolerant scanner: it refuses
DTDs/entity declarations, caps input size, entry count and field length,
decodes only standard character references, and is unit-tested in Node.

**Service-worker restarts.** All state lives in `chrome.storage.local`
(settings, accounts, seen ids, check log) and `chrome.storage.session`
(tokens, notification targets, recently acted-on messages; memory only).
The only module-level variable is the in-flight check promise used to merge
concurrent refreshes, which is safe to lose.

**Account states**

| State | Meaning | What you see |
| --- | --- | --- |
| ok | Feed read successfully | Count and messages |
| signed-out | No longer signed in | "Signed out" in the switcher, sign-in button |
| error | Gmail unreachable or returned something unexpected | Red badge and a message in the popup; last known messages stay visible. Never an error notification. |

**Security design**

- Strict CSP on all extension pages: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://mail.google.com https://gmail.googleapis.com`.
- No `eval`, no inline scripts, no remote code, no `innerHTML` with mail
  data: all mail text is inserted as text. HTML emails are converted to
  plain text through an inert `DOMParser` document and never rendered.
- Only `https://mail.google.com` URLs can ever be opened from feed data.
- The popup never sends URLs or ids to the worker; the worker looks messages
  up in its own state.
- Reply headers are single-line (CR/LF stripped, tested against header
  injection); non-ASCII subjects are RFC 2047 encoded.
- OAuth: implicit flow with a random `state`; the token is accepted only
  after the Gmail API confirms it belongs to the expected address; tokens
  live in memory only and are renewed silently (`prompt=none`).

## Privacy

Nothing leaves your browser except requests to Google's own servers:
`mail.google.com` (feed and quick actions) and, only if you connect the
optional API, `accounts.google.com` and `gmail.googleapis.com`. No
analytics, no telemetry, no external fonts or CDNs. `chrome.storage.sync`
is not used. Full policy: [PRIVACY.md](PRIVACY.md).

## Permissions

| Permission | Why |
| --- | --- |
| `alarms` | Wake the service worker every 1–15 minutes to check mail. |
| `notifications` | Desktop notifications for new messages. |
| `storage` | Keep settings, accounts, messages, seen ids and the check log on this device. |
| `cookies` | Quick method only: read Gmail's `GMAIL_AT` anti-forgery token. Chrome limits this to hosts the extension can access (mail.google.com). |
| `sidePanel` | Optional side panel mode (the same UI docked beside the page). |
| `identity` | Optional Gmail API sign-in (`chrome.identity.launchWebAuthFlow`). Unused until you add a client ID and connect. |
| host `https://mail.google.com/*` | Read the feed with your session, quick actions, reuse an open Gmail tab. |
| host `https://gmail.googleapis.com/*` | Optional Gmail API calls (actions, full text, reply). |

Not requested: `tabs`, `<all_urls>`, `offscreen`, `scripting`, content
scripts. The manifest contains a public `key` so every copy has the same ID
(`plcmjlfgdnbjeholilecojpfmfkkhpde`) and the same OAuth redirect URI; it is
a public key, not a secret.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| No accounts / grey `?` badge | Sign in to Gmail in this Chrome profile. Blocking third-party cookies for `mail.google.com` makes every account look signed out. |
| New mail shows up late | Settings → *Check log*: checks should appear every interval. Errors there (e.g. `rate-limited`) mean Gmail answered with an error; a longer interval helps. Gmail's feed itself can lag a minute or two. |
| "The quick method didn't work" | Set up the [Gmail API](#optional-gmail-api-setup) and connect the account, or switch Actions to *Gmail API only*. |
| "Sign-in expired" | Settings → Actions → press *Connect for actions* again. In Testing mode Google requires this every 7 days. |
| "This app is blocked" / unverified warning | Unverified: *Advanced → Go to Mailglass*. Blocked: keep the consent screen in *Testing* and add your address as a test user. |
| "You signed in as a different account" | On Google's screen pick the same address as the account you are connecting. |
| Settings gone after reinstall | Import your exported settings file, or paste the Client ID again. Use *Reload*, not remove, to update. |

## Limitations

- The Gmail Atom feed is an **unofficial endpoint**. Google could change or
  remove it at any time.
- The feed covers the **Inbox** and lists at most the **20 newest** unread
  conversations; the count can be higher. Gmail counts conversations, so
  several messages in one thread count once.
- `/u/N` indexes follow sign-in order and shift when you sign out of an
  account; settings are keyed by address, so names and colors survive.
- Only accounts in the same Chrome profile are seen.
- Quick-method actions are unofficial (see above).
- Full text and reply need the Gmail API connection; HTML is shown as text.
  Attachments are not shown. Snooze has no API, so it is not available.

## Development

No build step and no runtime dependencies: plain ES modules with JSDoc
types, loadable as-is.

```bash
npm test
```

```bash
sh scripts/pack.sh
```

`npm test` runs the `node:test` suites (Node 20+): feed parser (empty inbox,
20 entries, special characters/emoji/RTL, login-redirect HTML, malformed
XML, DTDs), account discovery and retries, new-mail detection, poll merging,
themes and contrast, settings, OAuth parsing, Gmail API calls, reply
building and the quick-method request builder. `scripts/pack.sh` writes
`dist/mailglass-v<version>.zip`. `node scripts/screenshots.mjs` regenerates
every image in `docs/` from sample data in a throwaway headless Chrome
profile (your own profile is never touched).

```
extension/                 ← load this folder in Chrome
  manifest.json
  _locales/{en,fa}/        ← all UI strings
  icons/                   ← PNG icons + SVG sources
  src/background.js        ← service worker
  src/lib/                 ← logic: atom, accounts, detect, poll, settings,
                             themes, format, tabs, actions, gauth, gmailapi, gmailweb
  src/popup/, src/options/, src/shared/
test/                      ← node:test suites + hand-written fixtures (example.com only)
docs/                      ← README images, banner source (banner.html)
scripts/pack.sh, scripts/screenshots.mjs
.github/                   ← CI, release workflow, issue/PR templates
```

## Releasing

1. Bump `version` in `extension/manifest.json` and update `CHANGELOG.md`.
2. Commit, then tag and push:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

The [release workflow](.github/workflows/release.yml) runs the tests,
checks that the tag matches the manifest version, builds the zip and
attaches it to a GitHub Release. It uses only first-party GitHub actions.

## Manual test checklist

Things unit tests cannot cover; check them in a real browser:

- [ ] **Multi-account:** 2–3 signed-in accounts appear with correct counts, colors and the *All* tab.
- [ ] **New mail:** send yourself a message; badge and notification update within the interval. Send 4 at once → one summary notification.
- [ ] **Sign-out:** sign out of one account → it shows *Signed out*; *Forget account* removes it.
- [ ] **Offline:** disconnect the network → red badge and a clear message, no error notifications; reconnect → recovers.
- [ ] **Service-worker restart:** `chrome://extensions` → service worker → *Stop*; checks continue, no duplicate notifications.
- [ ] **Actions:** read / unread / archive / spam / delete from the popup and from a notification; *Mark all as read*.
- [ ] **Gmail API:** connect, open a message (full text), reply, disconnect; reconnect after re-adding the client ID.
- [ ] **RTL:** set Chrome's language to Persian; layout mirrors, Persian digits and Solar Hijri dates.
- [ ] **Each theme** and Glass effects on/off; keyboard-only use of popup and settings.

## Future work

Labels and category tabs (Promotions, Social…), attachments in the message
view, per-account notification sounds, a Firefox port.

**Why two action methods:** the Gmail API is official and precise but
needs a Google Cloud project, the restricted `gmail.modify` scope and
per-account consent; Google's paid security review applies to apps published
for many users, which is why every user brings their own client. Replaying
Gmail's web requests needs no setup but is undocumented and fragile.

## Contributing

Bug reports, ideas and pull requests are welcome: see
[CONTRIBUTING.md](CONTRIBUTING.md). Security issues: please follow
[SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

[MIT](LICENSE).
