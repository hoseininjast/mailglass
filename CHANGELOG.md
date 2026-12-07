# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- New glass design: rounded translucent panels over a soft color wash,
  sticky blurred header and footer, sender avatars with account colors,
  pill account switcher, iOS-style switches, refreshed options page.
- The account name is shown on each row of the "All" list.
- Wider popup (460 px); accounts sit in one row that scrolls sideways
  (mouse wheel, trackpad, keyboard).
- Accounts are shown by the part before "@" unless you set a label; the
  full address is kept when two accounts share the same local part.

- The manifest now pins the extension ID with a public key, so the OAuth
  redirect URI is stable. Existing unpacked installs get a new ID: remove the
  old copy and load the folder again (settings start fresh).

- Popup has a fixed height (600 px), so it no longer jumps in size.
- "Mark all as read" per account (all unread inbox mail with the Gmail
  API; only the messages in the feed with the quick method), with a
  confirm click.
- "Rose" accent replaced by "Red" (existing settings migrate).
- Saving the client ID silently reconnects accounts you approved before;
  settings export/import for reinstalling. Action errors link to Settings.

### Fixed

- New mail could be missed until the popup was opened: a single transient
  feed error (network blip, rate limit) stopped the whole check, so later
  accounts were not updated. Errors are now retried once and a failing
  account no longer blocks the others. The popup also checks every time it
  opens, and Settings has a check log for diagnosing late mail.

- Keyboard focus is kept when a background check refreshes the popup.
- Contrast tests now check the actual composited colors of every surface.

### Added

- Actions on messages from the popup and from notifications: mark as read,
  archive, report spam, move to Trash. Two methods: a no-setup "quick
  method" (Gmail's own web requests, verified against the feed after each
  action) and the official Gmail API with your own OAuth client ID.
  Automatic mode (default) tries the quick method, then the API.
- With the Gmail API connected: read the full message (shown as plain text)
  and send a quick reply inside the popup.
- Search Gmail and compose from the popup footer.
- Messages open inside the popup and are marked as read on open (like
  Gmail), with "Mark as unread" and "Open in Gmail"; both behaviours have a
  setting. Actions keep working on a message after it left the unread list.
- New permissions: `cookies` (Gmail's anti-forgery token, mail.google.com
  only), `identity` and `https://gmail.googleapis.com/*` (optional API).

- "Glass effects" setting to turn blur and the color wash off on slow
  computers; the OS "reduce transparency" preference is respected too.

## [1.0.0] - 2026-12-07

### Added

- Multi-account unread counter for Gmail using the browser's existing session
  and the Gmail Atom feed (no OAuth, no server).
- Automatic account discovery across `/u/0` … `/u/9` with deduplication.
- Toolbar badge with total unread across enabled accounts (capped at 999+),
  red on errors.
- Popup with account switcher, per-account colors and counts, unread list,
  refresh, Do Not Disturb (1 hour / until tomorrow) and clear signed-out and
  error states.
- Desktop notifications with a silent first-run baseline and grouping above
  three new messages; clicks reuse an open Gmail tab for the right account.
- Options page: theme (system, light, paper, dark, AMOLED black, forest, high
  contrast), accent color, per-account enable/label/color, poll interval
  (1–15 min), notifications toggle, forget signed-out accounts.
- English and Persian localization with right-to-left layout and
  locale-aware dates.
- Unit tests for the feed parser, account discovery, new-mail detection,
  poll merging, date formatting and theme contrast.
- Release packaging script and GitHub Actions workflow.

[Unreleased]: https://github.com/OWNER/REPO/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/OWNER/REPO/releases/tag/v1.0.0
