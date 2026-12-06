# Privacy policy — Pigeonhole

_Last updated: 2026-12-07_

**Short version: Pigeonhole collects no data. Nothing leaves your browser.**

## What the extension accesses

- **Your Gmail inbox feed.** The extension requests
  `https://mail.google.com/mail/u/<n>/feed/atom` directly from your browser.
  Chrome attaches the cookies it already holds for `mail.google.com`. The
  extension never reads, stores or transmits those cookies itself, and never
  sees your password.
- **Gmail tab addresses.** When you open a message, the extension looks for
  an already-open `mail.google.com` tab to reuse. It cannot see other tabs.

## What is stored, and where

All of the following is stored only in your browser profile, using
`chrome.storage.local` (and `chrome.storage.session` for notification click
targets, cleared when the browser closes):

- your settings (theme, accent, interval, notifications, Do Not Disturb);
- the email addresses of your signed-in accounts, with the display names and
  colors you choose;
- the latest unread messages from the feed (sender, subject, snippet, time,
  link) so the popup can show them;
- ids of messages already announced, so you are not notified twice.

`chrome.storage.sync` is not used, so nothing is uploaded to a browser sync
server. Removing the extension deletes all of it. "Forget account" in the
settings removes one account's stored data.

## What is never done

- No analytics, telemetry, crash reporting or usage tracking.
- No requests to any server other than `mail.google.com`.
- No remote code, external fonts, CDNs or third-party libraries.
- No selling, sharing or transferring of any data, to anyone.

## Questions

Open an issue in the project's repository.
