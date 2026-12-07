# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting:
**Security → Report a vulnerability** on
<https://github.com/hoseininjast/mailglass/security/advisories/new>.

Include what you found, how to reproduce it, and the impact. You should get
a first answer within a week. Please give us a reasonable time to fix it
before disclosing.

## Scope notes

- Mailglass talks only to `mail.google.com`, `accounts.google.com` and
  `gmail.googleapis.com`; anything that makes it contact another host, run
  remote code, render mail HTML, or leak tokens/addresses is in scope.
- The OAuth client ID is not a secret. The client secret is never used; if
  you ever see one committed, report it.
