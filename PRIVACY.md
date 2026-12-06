# Privacy policy — Pigeonhole

_Last updated: 2026-12-07 (actions)_

**Short version: Pigeonhole collects no data. Nothing leaves your browser.**

## What the extension accesses

- **Your Gmail inbox feed.** The extension requests
  `https://mail.google.com/mail/u/<n>/feed/atom` directly from your browser.
  Chrome attaches the cookies it already holds for `mail.google.com`. The
  extension never sees your password. Apart from the one token below, it
  does not read cookies, and it never stores or sends them anywhere else.
- **Gmail tab addresses.** When you open a message, the extension looks for
  an already-open `mail.google.com` tab to reuse. It cannot see other tabs.
- **Quick-method actions** (mark as read, archive, spam, Trash) read Gmail's
  `GMAIL_AT` cookie and a page id from `mail.google.com`, and send the
  action to `mail.google.com`, exactly like Gmail's own page.
- **Optional Gmail API.** Only if you add your own OAuth client ID and
  connect an account: the extension gets a short-lived access token from
  Google (kept in memory only, never on disk) and calls
  `gmail.googleapis.com` to act on, read or reply to messages you choose.
  You can revoke it any time at <https://myaccount.google.com/connections>.

## What is stored, and where

All of the following is stored only in your browser profile, using
`chrome.storage.local` (and `chrome.storage.session` for notification click
targets, cleared when the browser closes):

- your settings (theme, accent, interval, notifications, Do Not Disturb);
- the email addresses of your signed-in accounts, with the display names and
  colors you choose;
- the latest unread messages from the feed (sender, subject, snippet, time,
  link) so the popup can show them;
- ids of messages already announced, so you are not notified twice;
- your OAuth client ID, if you add one (it is not a secret);
- in memory only (`chrome.storage.session`, cleared when the browser
  closes): Gmail API access tokens and the quick-method session values.

`chrome.storage.sync` is not used, so nothing is uploaded to a browser sync
server. Removing the extension deletes all of it. "Forget account" in the
settings removes one account's stored data.

## What is never done

- No analytics, telemetry, crash reporting or usage tracking.
- No requests to any server other than Google's own: `mail.google.com`,
  and only if you connect the optional API, `accounts.google.com` (sign-in)
  and `gmail.googleapis.com`.
- No remote code, external fonts, CDNs or third-party libraries.
- No selling, sharing or transferring of any data, to anyone.

## Questions

Open an issue in the project's repository.
