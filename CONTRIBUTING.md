# Contributing to Mailglass

Thanks for helping! Mailglass is deliberately small and easy to audit, so a
few ground rules keep it that way.

## Ground rules

- **No build step, no runtime dependencies.** Plain ES modules + JSDoc
  types; the `extension/` folder must load as-is with *Load unpacked*.
- **No remote code, analytics or telemetry**, no external fonts or CDNs.
- **Minimal permissions.** A new permission needs a strong reason and a line
  in the README's permission table.
- **Privacy first.** Mail data never leaves the browser except to Google's
  own endpoints; never log message content, tokens or addresses.
- Mail text is always inserted as text (`textContent`), never as HTML.

## Getting started

```bash
git clone https://github.com/hoseininjast/mailglass.git
cd mailglass
npm test
```

Load `extension/` via `chrome://extensions` → Developer mode → Load
unpacked, and press **Reload** on the card after each change.

## Making a change

1. Put logic that can be tested in `extension/src/lib/` and add a
   `node:test` case under `test/` (fixtures use `example.com` addresses only).
2. Every UI string goes in **both** `extension/_locales/en/messages.json`
   and `extension/_locales/fa/messages.json`.
3. Colors live in `extension/src/lib/themes.js`; the contrast tests must
   keep passing for every theme × accent.
4. Check RTL (Persian) and keyboard use for UI changes.
5. If the UI changed, regenerate the images: `node scripts/screenshots.mjs`.
6. Run `npm test`, then open a pull request using the template.

## Commit messages

Short imperative subject (`Fix …`, `Add …`), a blank line, then *why*.

## Reporting bugs

Use the bug report form. Screenshots of Settings → *Check log* help a lot
with "new mail shows up late" reports. Never paste real email content,
tokens or your client secret.
