# Security policy

## Supported versions

Only the latest release (currently 0.1.0) receives fixes. This is an experimental research library;
there is no long-term support.

## Reporting a vulnerability

Please do not report security problems in a public issue. Open an issue that asks the maintainers
for a private channel, without any details, and wait for an answer before sharing them. Include the
version, your platform and Node.js version, and the steps to reproduce.

There is no bug bounty and no guaranteed response time; the maintainers will acknowledge reports as
soon as they can.

## Scope and threat model

- **The library** (`src/`) does no I/O. It trusts the agents it runs: an agent is code in the same
  process. The protocol catches exceptions and invalid actions, but it does not isolate agents from
  one another. Do not run agent code you do not trust.
- **The demo server** (`scripts/serve.ts`, `ronin-negotiate-demo`) is meant for local use. It binds
  to 127.0.0.1 only, answers GET and HEAD only, serves a fixed list of file types from one folder,
  refuses dotfiles and paths that leave the folder (also through symbolic links and junctions),
  refuses requests whose Host header is not `127.0.0.1:<port>` or `localhost:<port>` (DNS
  rebinding), and sends a strict Content-Security-Policy, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. These behaviours are covered by
  `tests/server.test.ts`. It is not designed to be exposed to a network.
- **The demo page** runs entirely in the browser, loads only its own files and sends no requests
  to other hosts.

Reports about any of these boundaries are in scope.
