# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Search filters the unread list as you type (Enter still works); "Search
  all mail in Gmail" stays one click away.

## [1.2.0] - 2026-12-09

### Added

- Write new mail inside the extension (popup and side panel): From any
  signed-in account, To / Cc / Bcc, subject and text, with an automatically
  kept draft (session memory only). Sends through the Gmail API; without
  it, "Continue in Gmail" opens Gmail's composer prefilled. Recipients are
  validated, only bare addresses reach the headers (tested against header
  injection), max 50 recipients.
- Sending happens in the background: the composer shrinks away, the
  compose button spins while the message is on its way, flashes green when
  it is sent and returns to normal. If sending fails, the composer comes
  back with the draft and Google's reason. With the popup closed, the result
  shows as a notification.
- Search now looks through your unread messages right in the popup (press
  Enter); results and the "nothing found" view both offer "Search all mail
  in Gmail". Case-, accent- and Persian/Arabic-letter-insensitive.
- One-time codes: when an unread message's subject or preview contains a
  verification code (English or Persian, including Persian digits), the
  list shows it as a chip; one click copies it without opening the mail.

### Fixed

- Error messages for failed Gmail API calls now include Google's reason.
- The "Message sent" confirmation is no longer shown in the error color.

## [1.1.0] - 2026-12-08

### Added

- Side panel mode: the same UI docked beside the page (Settings → toolbar
  icon opens *Side panel*, or the new button in the popup header).
- README banner, badges and step-by-step install pictures;
  `scripts/screenshots.mjs` regenerates every image from sample data.
- CI workflow (tests on every push/PR), contributing guide, security policy,
  issue and pull-request templates.

### Fixed

- Elements marked `hidden` could stay visible when a component set its own
  `display` (the side-panel button showed inside the side panel).
- The header no longer overlaps in narrow side panels.

## [1.0.0] - 2026-12-07

First public release.

### Added

- Multi-account unread counter for Gmail using the browser's existing
  session and the Gmail Atom feed: automatic discovery of `/u/0` … `/u/9`,
  dedupe by address, retry of transient errors, and one failing account
  never blocks the others.
- Toolbar badge with the total unread across enabled accounts (999+ cap),
  red on errors, grey when signed out.
- Desktop notifications with a silent first-run baseline, grouping above
  three new messages, and Mark as read / Archive buttons; clicks reuse an
  open Gmail tab for the right account. Do Not Disturb (1 hour / until
  tomorrow).
- Popup (fixed 460×600): one-row scrolling account switcher with colors,
  short names (part before `@`) and counts; unread list with avatars;
  in-popup message view that marks messages as read on open, with Mark as
  unread and Open in Gmail; per-message read / archive / spam / delete;
  Mark all as read per account; search and compose.
- Two action methods: a no-setup quick method (Gmail's own web requests,
  verified against the feed) and the official Gmail API with the user's own
  OAuth client ID (full message text, quick reply, mark all read for the
  whole inbox). Automatic mode tries the quick method, then the API.
- Optional Gmail API sign-in per account: implicit flow with state check,
  token verified against the account, memory-only tokens, silent renewal,
  automatic reconnection of previously approved accounts.
- Options: accounts (enable, name, color, connect), actions, appearance,
  checking interval (1–15 min), notifications, settings export/import,
  and a check log of the last 30 checks.
- Glass design with 6 themes plus "match system" and 6 accent colors; a
  Glass effects switch and `prefers-reduced-transparency` support for slow
  machines; `prefers-reduced-motion` respected.
- English and Persian localization with right-to-left layout and
  locale-aware dates.
- Unit tests (node:test) for the feed parser, discovery, new-mail
  detection, poll merging, theme contrast on composited colors, settings,
  OAuth parsing, Gmail API calls, reply building and the quick-method
  request builder.
- Release packaging script and GitHub Actions workflow.

[Unreleased]: https://github.com/hoseininjast/mailglass/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/hoseininjast/mailglass/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/hoseininjast/mailglass/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/hoseininjast/mailglass/releases/tag/v1.0.0
