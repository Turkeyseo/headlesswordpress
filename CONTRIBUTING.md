# Contributing

Thanks for taking the time to contribute. This project is a Next.js front end
for WordPress, and contributions of every size are welcome — from a typo fix to
a new homepage section type.

## Quick start

```bash
git clone https://github.com/Turkeyseo/headlesswordpress.git
cd headlesswordpress
npm install
cp .env.example .env.local      # then edit it
npm run dev                     # http://localhost:3000
```

Open <http://localhost:3000/install> to connect a WordPress site, or set
`WORDPRESS_URL` in `.env.local` to skip the wizard.

### Requirements

| Tool | Version | Notes |
| ---- | ------- | ----- |
| Node.js | 20.9+ | to run the app |
| Node.js | 22.18+ | to run `npm test` — the suite uses Node's built-in test runner with native TypeScript stripping, so there is no build step and no test dependency |
| WordPress | 6.0+ | with [WPGraphQL](https://www.wpgraphql.com/) installed |

`.nvmrc` pins 22.18.0; `nvm use` picks it up.

### Pointing at a local WordPress

The SSRF guard refuses private and loopback hosts by default. For a local
WordPress, set both:

```bash
NODE_ENV=development
ALLOW_PRIVATE_WORDPRESS_URL=true
```

This is ignored in production builds — the guard always applies there.

## Before you open a pull request

Run the full check. CI runs exactly the same thing:

```bash
npm run verify     # lint + typecheck + test
npm run build      # make sure production build passes
```

Individually:

| Command | What it does |
| ------- | ------------ |
| `npm run lint` | ESLint (`eslint-config-next`, core-web-vitals + TypeScript) |
| `npm run lint:fix` | Autofix what can be fixed |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Node test runner over `tests/**/*.test.ts` |
| `npm run test:watch` | Same, in watch mode |

A pull request that fails `npm run verify` or `npm run build` will not be
merged, so please run both locally first.

## Writing tests

Tests live in `tests/` and use `node:test` with `node:assert/strict`. Imports
must carry an explicit `.ts` extension so Node can resolve them:

```ts
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions } from '../src/lib/updater.ts';
```

Because there is no bundler in the test path, modules under test should not
import `next/*` or use the `@/` alias if you want to cover them. Pure logic
belongs in `src/lib/` for exactly this reason. Please add a test for:

- any bug fix, demonstrating the bug (a comment naming the regression helps)
- any change to `src/lib/url-guard.ts`, `src/lib/seo.ts` or version comparison

## Code style

- **TypeScript, strict mode.** Avoid `any`; prefer `unknown` plus narrowing.
- **4-space indent** in `.ts`/`.tsx`, 2 in JSON/YAML/Markdown. `.editorconfig`
  has the details.
- **Server vs client.** Default to server components. Add `'use client'` only
  when you need state, effects or browser APIs.
- **`src/lib/config.ts` and `src/lib/auth.ts` are server-only** — they touch
  `fs` and `next/headers`. Never import them into a client component.
- **CSS Modules** per component (`Component.module.css`). Theme colours come
  from the CSS custom properties set by `ThemeInjector`; use `var(--accent)`
  rather than a hard-coded hex so custom themes keep working.
- **Comment the why, not the what.** Explain a non-obvious constraint or a
  rejected alternative; skip narration of the next line.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/):

```
feat(manager): add drag-and-drop ordering to homepage sections
fix(seo): emit a real 404 instead of a 200 for missing posts
docs(readme): document NEXT_PUBLIC_SITE_URL
```

Types in use: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`.

## Pull requests

1. Branch from `master`.
2. Keep it focused — one concern per PR. A large refactor mixed with a bug fix
   is hard to review and hard to revert.
3. Fill in the PR template: what changed, why, and how you verified it.
4. Include before/after screenshots for any visual change.
5. Note any breaking change explicitly, including config migrations.

## Reporting bugs

Use the [bug report template](https://github.com/Turkeyseo/headlesswordpress/issues/new?template=bug_report.yml).
The most useful reports include your Node version, deployment target, whether
WPGraphQL is installed, and the actual error text from the server console.

## Security

Do not report vulnerabilities in a public issue — see [SECURITY.md](SECURITY.md).

## Architecture in one minute

```
src/
├── app/                  # Next.js App Router
│   ├── [...slug]/        # posts, pages, custom category/tag bases
│   ├── category/[slug]/  # category archives
│   ├── search/           # search results (noindex; SearchAction target)
│   ├── manager/          # admin dashboard (auth-gated)
│   ├── install/          # first-run wizard
│   ├── api/              # health, search, revalidate, updates
│   ├── sitemap.ts        # hourly-revalidating sitemap
│   └── robots.ts
├── components/           # UI, grouped by role
├── lib/
│   ├── wordpress.ts      # WPGraphQL client + queries  (server)
│   ├── config.ts         # site-config.json read/write  (server)
│   ├── auth.ts           # hashing, sessions, guards    (server)
│   ├── url-guard.ts      # SSRF validation              (pure)
│   ├── seo.ts            # canonical URLs + JSON-LD     (pure)
│   └── updater.ts        # self-update via git          (server)
└── data/pages.json       # locally authored pages
```

State lives in two files written at runtime: `site-config.json` (site settings,
admin credentials) and `src/data/pages.json` (local pages). Both are preserved
across updates by `src/lib/updater.ts`. Neither is committed.

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).

## Checking contrast

`scripts/check-contrast.mjs` measures every rendered text node against the
WCAG AA thresholds -- 4.5:1, or 3:1 for large text -- using the nearest
ancestor that actually paints a background.

```bash
npm run build && npm start &
node scripts/check-contrast.mjs http://localhost:3000/install
```

It needs Playwright, which is deliberately **not** a dependency: the test suite
runs on `node --test` with nothing installed, and a browser does not belong in
that. The script tells you how to get one if it is missing, and exits non-zero
on any failure.

Run it rather than trusting a Lighthouse score. During the December 2026 review
Lighthouse scored the install wizard 91 and named three contrast failures; this
script found four more on the same page that axe had not reported.

