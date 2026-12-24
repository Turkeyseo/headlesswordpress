<div align="center">

# Headless WordPress → Next.js

**Turn any WordPress site into a fast, SEO-ready Next.js front end — without rewriting your content workflow.**

Keep WordPress as the editor your team already knows. Serve it as a modern React application with server rendering, incremental regeneration and structured data built in.

[![CI](https://github.com/Turkeyseo/headlesswordpress/actions/workflows/ci.yml/badge.svg)](https://github.com/Turkeyseo/headlesswordpress/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Turkeyseo/headlesswordpress/actions/workflows/codeql.yml/badge.svg)](https://github.com/Turkeyseo/headlesswordpress/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [Configuration](#configuration) · [Deployment](#deployment) · [SEO](#seo-what-you-get-out-of-the-box) · [Contributing](CONTRIBUTING.md)

</div>

---

## Why this exists

Going headless usually means giving up the admin experience: editors get a CMS
with no preview of the real site, and developers inherit a pile of glue code for
menus, SEO tags and theming.

This project keeps both halves. WordPress stays the content source over
WPGraphQL. Everything a site owner normally edits in a theme — menus, homepage
layout, colours, ad slots, interface strings — is editable from a built-in
dashboard, and the public site is a plain Next.js App Router application you can
read and extend.

| | WordPress theme | This project | Custom headless build |
| --- | --- | --- | --- |
| Editors keep WordPress | ✅ | ✅ | ✅ |
| React / Next.js front end | ❌ | ✅ | ✅ |
| No-code menus, theme, homepage | ✅ | ✅ | ❌ |
| Structured data + SEO wired up | plugin | ✅ built in | you write it |
| Time to first deploy | minutes | minutes | weeks |

---

## Features

**Content**
- Posts, pages, categories, tags and custom category/tag bases
- Gutenberg block rendering, galleries with lightbox, table of contents
- Locally authored pages that need no WordPress round-trip
- Comments and Contact Form 7 submissions, proxied through the server
- Advanced Custom Fields (ACF) and Yoast SEO field support

**Site management** (`/manager`)
- Homepage builder: hero, post grids, carousels, masonry, overlay, CTA, HTML
- Primary and footer menus with submenus
- Live theme editor — colours apply as CSS custom properties
- Ad slot manager (AdSense or any snippet)
- 80+ interface languages, with the interface strings editable from the manager
- Custom `<head>`/`<body>` code injection and GA4 measurement ID

**Engineering**
- Next.js 16 App Router, React 19, React Compiler, TypeScript strict mode
- Server components by default; client components only where needed
- Tailwind CSS v4 plus CSS Modules per component
- Incremental Static Regeneration, scoped image optimization
- Self-update from GitHub releases with automatic backup and rollback
- Zero-dependency test suite (`node --test`), CI on Node 20/22/24, CodeQL
- Measured on a production build: Performance, Accessibility, Best Practices and
  SEO all 100 on both the homepage and a post page, CLS 0 -- see
  [docs/PERFORMANCE.md](docs/PERFORMANCE.md)

---

## Quick start

### Prerequisites

| | Version | Notes |
| --- | --- | --- |
| Node.js | 20.9+ | 22.18+ to run the test suite |
| WordPress | 6.0+ | with [WPGraphQL](https://wordpress.org/plugins/wp-graphql/) active |

On the WordPress side:

1. Install and activate **WPGraphQL** — confirm `https://your-site.com/graphql` responds.
2. Set permalinks to **Post name** (Settings → Permalinks).
3. Optional: [Yoast SEO](https://wordpress.org/plugins/wordpress-seo/) +
   [WPGraphQL Yoast SEO](https://wordpress.org/plugins/add-wpgraphql-seo/) for
   per-post meta, and [ACF](https://wordpress.org/plugins/advanced-custom-fields/)
   with WPGraphQL support for custom fields.

### Install

```bash
git clone https://github.com/Turkeyseo/headlesswordpress.git
cd headlesswordpress
npm install
npm run dev
```

Open <http://localhost:3000/install> and follow the wizard. It connects to your
WordPress site, generates a starter homepage from your top categories, and
creates your admin account.

> **Create admin credentials during the wizard.** They are technically optional,
> and a site running without them cannot grant dashboard access at all — you
> would have to re-run `/install` to recover.

---

## Configuration

Copy [`.env.example`](.env.example) to `.env.local`. Everything is optional
locally; the wizard can configure the site instead.

### Required in production

| Variable | Purpose |
| --- | --- |
| `WORDPRESS_URL` | Your WordPress origin. WPGraphQL must answer at `<WORDPRESS_URL>/graphql`. Setting this marks the site installed and skips the wizard. |
| `NEXT_PUBLIC_SITE_URL` | The public origin of **this** app, no trailing slash. Drives canonical tags, `sitemap.xml`, RSS and Open Graph URLs. Without it these fall back to `http://localhost:3000` and your SEO metadata ships wrong. |

### Strongly recommended

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Signs manager session cookies. Required across multiple replicas so sessions stay valid. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `REVALIDATION_SECRET` | Enables `POST /api/revalidate`. The endpoint returns `503` until set, because an open cache-purge endpoint lets anyone force a full re-render. |

### Optional

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_IMAGE_HOSTS` | Extra image hosts for the Next.js optimizer, comma-separated. Your WordPress host, its subdomains and Gravatar are allowed automatically. |
| `SERVER_ACTION_ORIGINS` | Allowed Server Action origins. Omit to keep Next.js's secure same-origin default. Only needed behind a Host-rewriting proxy. |
| `WORDPRESS_TIMEOUT_MS` | Request timeout for WordPress calls. Default `15000`. |
| `GITHUB_TIMEOUT_MS` | Request timeout for the update check against the GitHub API. Default `15000`. |
| `ALLOW_PRIVATE_WORDPRESS_URL` | Development only — permits a `localhost`/private-IP WordPress. Ignored in production, where the SSRF guard always applies. |

### Revalidating on publish

Point a WordPress webhook at the app so edits appear without a redeploy:

```bash
curl -X POST https://your-site.com/api/revalidate \
  -H 'content-type: application/json' \
  -H "x-revalidate-secret: $REVALIDATION_SECRET" \
  -d '{"path":"/my-post-slug"}'
```

Omit `path` to revalidate the homepage and all post routes.

---

## Deployment

### Self-hosted (VPS, Node, Docker) — full functionality

```bash
npm run build
npm start
```

The dashboard can write `site-config.json`, so every setting is editable in
production and the self-updater works. This is the recommended target.

### Vercel, Netlify and other read-only platforms

Serverless platforms give you a **read-only filesystem**, and this project
stores site settings in `site-config.json` on disk. So:

- the install wizard cannot save, and
- dashboard changes do not persist across deploys.

Configure the site **locally first**, then deploy the result:

1. Run `npm run dev` locally and complete `/install`.
2. Customise theme, menus and homepage at `/manager`. This writes `site-config.json`.
3. **Remove the secrets before committing anything.** `site-config.json` holds
   your admin password hash and session signing secret, and it is gitignored for
   that reason. Either keep it out of the repo and configure through environment
   variables, or commit a copy with the `auth` object stripped:

   ```bash
   # writes site-config.public.json with credentials removed
   node -e "const c=require('./site-config.json');delete c.auth;require('fs').writeFileSync('site-config.public.json',JSON.stringify(c,null,2))"
   ```

   Commit that file as `site-config.json` only if you are comfortable with your
   site settings being public, and force-add it past `.gitignore`.
4. Set `WORDPRESS_URL`, `NEXT_PUBLIC_SITE_URL` and `SESSION_SECRET` in your
   platform's environment settings.
5. Deploy.

> Because `WORDPRESS_URL` marks the site installed, a platform-configured
> deployment has no admin account until you complete `/install`. The dashboard
> refuses access in that state rather than opening up — see [SECURITY.md](SECURITY.md).

---

## SEO: what you get out of the box

Search behaviour is a first-class concern here, not an afterthought:

- **Structured data (JSON-LD).** `Organization` + `WebSite` on every page,
  `BlogPosting` or `WebPage` on content, `BreadcrumbList` for the trail, and
  `CollectionPage` on archives — all cross-linked by `@id` so Google reads them
  as one graph. Validates against the Rich Results Test.
- **Correct HTTP status codes.** Missing posts and categories return a real
  404, not a 200 with "not found" text — Google indexes the latter as a soft 404.
- **Canonical URLs** on every route, with `metadataBase` so relative Open Graph
  and Twitter image URLs resolve absolutely.
- **A sitemap that stays current.** `sitemap.xml` revalidates hourly and covers
  posts, pages, categories and tags, tolerating partial upstream failures
  instead of emptying itself.
- **An RSS feed** at `/rss.xml` with properly escaped XML.
- **`robots.txt`** that keeps `/manager`, `/install`, `/api/` and search results
  out of the index.
- **Sitelinks search box** via a `SearchAction` pointing at a real `/search`
  route, so the markup matches reality.

Set `NEXT_PUBLIC_SITE_URL` before going live or all of the above points at
localhost.

**Set it for the build, not just for the process.** `NEXT_PUBLIC_*` values are
read when a page is prerendered, so pages built without it keep serving
`http://localhost:3000` in their canonical and Open Graph tags until each one
first revalidates -- measured here as 60 seconds for the homepage, 300 for a
post, and up to an hour for `sitemap.xml`. A crawler arriving in that window
records localhost. If you deploy with `npm ci && npm run build && npm start`,
the variable has to be in the environment of the `build` step too, not only in
the service definition that runs `start`.

### SEO plugin metadata

If Yoast or Rank Math is installed in WordPress together with its WPGraphQL
addon, the `seo` field it publishes is read for every post and preferred over the
post's own title and excerpt: the page title, the meta description and the Open
Graph title, description and image all come from the plugin when it supplies
them, and fall back to the post when it does not. Measured against a production
build with that field populated.

The manager's **SEO Provider Plugin** setting records which plugin you run. It
does not switch anything: the field is read the same way whichever addon
publishes it.

### Archive URLs

The manager's SEO settings carry a base for each archive type, used verbatim in
every archive URL, in `sitemap.xml` and in the links on posts:

| Setting | Default | Archives served from |
| --- | --- | --- |
| `categoryBase` | `category` | `/<categoryBase>/<slug>` |
| `tagBase` | `tag` | `/<tagBase>/<slug>` |

Two things are worth knowing before changing either, both measured against a
production build:

- **The category index stays at `/category`.** The base governs the archives
  themselves, not the page that lists them, so `/category` is the index whatever
  the base says and `/<categoryBase>` on its own is not a route.
- **Changing a base does not redirect the old URLs, except for categories.**
  `/category/<slug>` answers `308` to the configured base, because that route
  exists for the default. Tags have no such route -- they are served by the
  catch-all -- so old `/tag/<slug>` URLs answer `404` after a change. If you
  change `tagBase` on a site that has been crawled, add redirects at your proxy
  or CDN for the paths you are leaving behind.

---

## Architecture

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

Runtime state lives in two gitignored files: `site-config.json` (settings and
admin credentials) and `src/data/pages.json` (local pages). Both survive
updates.

---

## Security

The dashboard writes files and, when self-hosted, the updater runs `git` and
`npm`. Before exposing a deployment publicly, read **[SECURITY.md](SECURITY.md)** —
it covers the deployment checklist and how to report a vulnerability (please do
not use a public issue).

Already in place: salted scrypt password hashing, HMAC-signed expiring sessions,
server-side authorisation on every mutating action, login throttling, an SSRF
guard on all outbound WordPress requests, constant-time secret comparison, and
an image optimizer scoped to your WordPress host.

---

## Updating

**From the dashboard** — `/manager` → **Updates** → *Install Update*. Settings
and local pages are backed up first and can be rolled back; restart the app
afterwards.

**Manually:**

```bash
cp site-config.json site-config.backup.json
git fetch origin
git reset --hard origin/master
cp site-config.backup.json site-config.json
npm install
npm run build
```

---

## Development

```bash
npm run dev          # dev server
npm run verify       # lint + typecheck + test  (what CI runs)
npm run build        # production build
npm test             # Node test runner, needs Node 22.18+
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow, code style and
how to point the app at a local WordPress instance.

---

## Contributing

Contributions are genuinely welcome — bug reports, docs fixes and new homepage
section types all help. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and note
that participation is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).

Something not working? See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) --
it covers the image-optimizer 400s, whose error message points at the wrong
setting, and the environment variables that behave differently in production.

Maintaining a fork or this repository? See [docs/MAINTAINERS.md](docs/MAINTAINERS.md)
for the release checklist and repository metadata.

## Support

- 🐛 [Issues](https://github.com/Turkeyseo/headlesswordpress/issues) — bugs and feature requests
- 💬 [Discussions](https://github.com/Turkeyseo/headlesswordpress/discussions) — questions and ideas
- 🌐 [whspe.com](https://www.whspe.com)

## License

[MIT](LICENSE) — free for personal and commercial use.

<div align="center">
<br>
If this saved you time, a ⭐ helps other people find it.
<br><br>
Built and maintained by <a href="https://www.whspe.com">Whspe</a>
</div>
