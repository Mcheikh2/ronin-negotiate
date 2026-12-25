# Contributing to Ronin Negotiate

Thank you for considering a contribution. This is a small research library; the most useful
contributions are bug reports with a seed that reproduces them, new strategies or opponent models
with a test, and corrections to the documentation or the citations.

## Ground rules

- Be kind and specific; the [code of conduct](CODE_OF_CONDUCT.md) applies everywhere.
- **Never invent a number.** Every result in the documentation comes from a command that anyone
  can re-run. If you change an experiment or a default, re-run `npm run experiments` and commit the
  regenerated `results/`, `docs/figures/` and the generated blocks of `docs/RESULTS.md`, and update
  the prose around them if the numbers changed what it says.
- **Keep the library deterministic.** No `Math.random`, no clock, no iteration order that can change
  between runs. Draw every random choice from a stream made with `createRng(deriveSeed(...))`.
- **No runtime dependencies** in `src/`. Development dependencies need a good reason and a licence
  entry in `THIRD_PARTY_NOTICES.md`.
- Servers bind to 127.0.0.1 only.

## Setting up

```sh
npm install
npm run typecheck
npm test
npm start          # builds and serves the demo on http://127.0.0.1:47390/
```

Node.js 24 runs the TypeScript sources directly; `npm run build` is only needed for the demo and the
package.

## Making a change

1. Open an issue first for anything larger than a fix, so that the approach can be agreed.
2. Add or update tests in `tests/` (`node:test`). A new strategy needs at least: it never offers or
   accepts below its reservation value, and it is deterministic for a fixed seed.
3. Run `npm run typecheck` and `npm test`; both must pass.
4. If the change touches the demo, run it and check it in a browser; if it changes what the demo
   looks like, update the screenshots as described in `docs/screenshots/README.md`.
5. Add a line to `CHANGELOG.md` under "Unreleased".
6. Open a pull request with the template filled in.

## Style

- TypeScript in strict mode with only erasable syntax (no enums, no namespaces, no parameter
  properties), because Node runs the sources by stripping types.
- Relative imports end in `.ts`.
- Short functions with comments that explain why, not what.
- Plain English in documentation: say what was measured, how, and what it does not show.

## Licence

By contributing you agree that your contribution is licensed under the Apache License 2.0, as the
rest of the project (see section 5 of the [LICENSE](LICENSE)).
