# Contributing to pixel-serve-client

Thanks for your interest in improving `pixel-serve-client`. This document
captures the local development workflow, the coverage and code-style bar that
every PR is expected to meet, and the conventions the project follows for
issues and pull requests.

## Code of Conduct

Be respectful, assume good intent, and keep technical disagreements technical.
Personal attacks, harassment, and off-topic discussion are not welcome.
Maintainers may close issues and PRs that violate these expectations.

## Project Layout

```text
pixel-serve-client/
├── src/                    # Source (TypeScript + React, strict mode)
│   ├── components/         # Pixel, Skeleton
│   ├── assets/             # Fallback images (JPG and PNG become data URLs in the bundle)
│   ├── client.ts           # Exports the components, behind "use client"
│   ├── functions.ts        # buildPixelUrl, buildPixelSources, getMimeType
│   ├── index.ts            # Public entry point: the components and the helpers
│   └── types.ts            # PixelProps, PixelFormat, etc.
├── dist/                   # Build output (git-ignored)
├── coverage/               # Vitest coverage reports (git-ignored)
├── CHANGELOG.md            # Dated entries per release
├── README.md               # User-facing documentation
├── SECURITY.md             # Disclosure policy
└── CONTRIBUTING.md         # This file
```

## Local Development

### Prerequisites

- **Node.js 20.19+, 22.13+ or 24+** to run the lint and test tools (ESLint 10,
  Vite 8 and jsdom 29 need it). The published package supports Node.js 20 and
  newer.
- The bundled component itself runs in any browser that supports `<picture>`
  and the listed image formats. Node only matters for development and for
  server rendering.

### Setup

```bash
git clone https://github.com/Hiprax/pixel-serve-client.git
cd pixel-serve-client
npm install
```

### Daily Loop

```bash
npm run test:watch     # Vitest in watch mode (jsdom + Testing Library)
npm run lint           # ESLint
npm run format         # Prettier (check mode — use --write locally if needed)
npm run type-check     # tsc --noEmit
npm run build          # tsup → dist/ (data-URL bundled assets)
```

### Pre-Submit Checklist

Before opening a PR, run every check that CI runs. All must pass:

```bash
npm run verify         # build, check-types-pack, type-check, lint, format, test
```

`npm test` runs Vitest with coverage and enforces the thresholds below.

## Coverage Expectations

`vitest.config.mts` enforces hard thresholds on every `npm test`:

| Metric     | Threshold |
| ---------- | --------- |
| Lines      | 95%       |
| Functions  | 95%       |
| Statements | 95%       |
| Branches   | 90%       |

A PR that drops coverage below these thresholds will not pass CI. When you
add a code path, add at least one test that exercises it. The
`Pixel.test.tsx` suite covers rendering, native loading and fallback, SSR
safety, and edge cases like StrictMode double-mount — please keep that coverage
intact.

## Code Style

- **TypeScript strict mode** is mandatory. Do not introduce `any` without a
  comment explaining why; prefer `unknown` and narrow with type guards.
- **ESLint + Prettier** rule the day. Run `npm run lint` and
  `npx prettier --write src/` before committing.
- **No new runtime dependencies.** React is a peer dependency; the published
  bundle currently has zero `dependencies`. Adding any runtime dep needs a
  strong justification.
- **SSR safety.** Do not touch `window` or `document` during rendering; the
  package must import and render cleanly in a Node SSR environment.
- **`"use client"` belongs in `src/client.ts` only.** React server components need it
  on the components, and server code has to be able to call the helpers. The build
  therefore writes `client` and `index` as separate files (`tsup.config.ts`). It
  fails if `client` lost the directive, or if `index` has it or imports React.
- **Native loading.** The rendered `<img>` does the loading. Do not create
  `Image` objects: they download formats the browser would never request and
  defeat lazy loading.
- **React.memo on `Pixel`** is intentional. Don't reach into the
  implementation in a way that breaks referential stability of the rendered
  output.
- **Bundled images stay data-URL-encoded** — tsup converts the imports at
  build time. Don't reach for `fetch()` against the bundled assets at
  runtime.

## Commit Style

There is no strict Conventional Commits enforcement, but commits should be
self-contained and have a meaningful subject line. Prefer:

```
pixel: offer the next format when one fails

A failing AVIF ended in the placeholder although WebP and JPEG were fine. Drop
only the source that failed, so that the browser goes on to the next one.
```

over

```
fix bug
```

## Pull Request Guidelines

Before opening the PR, please confirm:

- [ ] `npm run verify` passes locally.
- [ ] Coverage thresholds are still met (Vitest will fail the run otherwise).
- [ ] `CHANGELOG.md` has a new entry under `[Unreleased]` summarising the
      change with affected file paths.
- [ ] `README.md` is updated for any user-facing change (new prop, new
      behavior, new helper).
- [ ] New tests cover both the happy path and at least one failure path.
- [ ] No new runtime dependencies, or a justification in the PR description.

A good PR description includes:

1. **What** changed (the diff in plain English).
2. **Why** the change is needed (linked issue, bug report, or design rationale).
3. **How** the change was verified (the tests added, edge cases considered).
4. **Risk** — what could break and what the rollback story is.

Reviews focus on correctness, accessibility (alt text, ARIA hints in
`Skeleton`), SSR safety, and clarity in roughly that order.

## Sign-off / DCO

This project does **not** currently require a Developer Certificate of Origin
(DCO) sign-off. Submitting a PR implies you have the right to contribute the
code under the project's MIT license. If the project later adopts DCO, this
section will be updated.

## Reporting Bugs

Open a GitHub issue at
[github.com/Hiprax/pixel-serve-client/issues](https://github.com/Hiprax/pixel-serve-client/issues)
with:

- Version of `pixel-serve-client`, React, and the bundler / dev server in use.
- A minimal reproduction (codesandbox, stackblitz, or a small repo).
- Browser and OS where the problem reproduces (when applicable).
- Stack trace or console output if applicable.

**Security issues should go through the disclosure channels in
[`SECURITY.md`](./SECURITY.md), not the public issue tracker.**

## Releasing (Maintainers Only)

1. Land all PRs targeting the release and confirm that `[Unreleased]` in
   `CHANGELOG.md` describes them.
2. Run `npm run sync`, then `npm run release:prepare -- patch|minor|major`. It
   runs every check, bumps `package.json`, dates the `[Unreleased]` section,
   commits on `release/vX.Y.Z` and pushes the branch. Do not run `npm version`
   or bump by hand first: the script needs a clean, pushed `main`, and it bumps
   again, which skips a version.
3. On that branch, set the package's own two `version` fields in
   `package-lock.json` to the new version and push the commit. The script does
   not update them.
4. Open the PR, wait for CI and merge it.
5. Run `npm run sync`, then `npm run release:tag`. The pushed `vX.Y.Z` tag starts
   the release workflow, which runs the checks again, publishes to npm and
   creates the GitHub release from the changelog.

## Thank You

Every issue triaged, test added, doc tightened, and PR reviewed pushes the
package forward. Welcome aboard.
