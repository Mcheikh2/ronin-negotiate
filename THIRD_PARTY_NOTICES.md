# Third-party notices

Ronin Negotiate itself is licensed under the Apache License 2.0 (see `LICENSE`).
Versions and licences below were read from each package's own `package.json` and licence file in
`node_modules` on 2026-12-25, not guessed.

## Runtime dependencies

None. The library (`src/`, built to `dist/lib/`) imports nothing outside itself.

## Bundled with the demo (`demo/fonts/`, copied to `dist/site/fonts/`)

| Asset | Version | Licence | Source |
|---|---|---|---|
| STIX Two Text, Latin, Greek and "extra" subsets, weights 400 and 600, roman and italic (12 WOFF2 files) | from `@fontsource/stix-two-text` 6.0.0 | SIL Open Font License 1.1 (`OFL-1.1`) | https://github.com/stipub/stixfonts via https://github.com/fontsource/font-files |

Copyright line from the font's licence file: "Copyright 2001-2021 The STIX Fonts Project Authors
(https://github.com/stipub/stixfonts), with Reserved Font Name "TM Math". STIX Fonts™ is a trademark of
The Institute of Electrical and Electronics Engineers, Inc." The full licence is in
`demo/fonts/OFL-STIX-Two-Text.txt` (`dist/site/fonts/OFL-STIX-Two-Text.txt` in the npm package). `demo/fonts.css` is generated from the package's CSS (font paths
rewritten, `font-display` changed to `block`).

## Development dependencies (not shipped)

| Package | Version | Licence | Used for |
|---|---|---|---|
| `typescript` | 7.1.2 | Apache-2.0 | type checking and compiling `src/`, `demo/` and the demo server |
| `@typescript/typescript-win32-x64` | 7.1.2 | Apache-2.0 | the compiler binary for Windows (platform package of `typescript`) |
| `@types/node` | 24.19.5 | MIT | Node.js type definitions for scripts and tests |
| `undici-types` | 7.24.6 | MIT | dependency of `@types/node` |
| `@fontsource/stix-two-text` | 6.0.0 | OFL-1.1 | source of the bundled font files |

## Tools used to make the screenshots (not part of this repository)

The studio's shared capture scripts (`tools/shot-web.mjs`, `tools/termshot.mjs`) drive the locally
installed Google Chrome through `playwright-core`. Neither is a dependency of Ronin Negotiate.

## Algorithms (no code copied)

* sfc32, the "small fast counting" generator by Chris Doty-Humphrey (PractRand), public domain.
* The 32-bit finaliser of MurmurHash3 by Austin Appleby, public domain.
* FNV-1a by Glenn Fowler, Landon Curt Noll and Kiem-Phong Vo, public domain.

The negotiation methods follow the papers cited in `README.md`; their descriptions and constants in
this code are this project's own unless the code comments say otherwise.
