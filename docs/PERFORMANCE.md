# Measured performance

A baseline, so a regression is visible as a number rather than a feeling. Taken
against a **production build** (`next build` + `next start`), not `next dev`,
which serves unminified bundles and reports scores that mean nothing.

Measured 2026-12-23, Lighthouse 12, headless Chromium, on a single post page
backed by a local mock WordPress.

| Category | Score |
| --- | --- |
| Performance | 98 |
| Accessibility | 100 |
| SEO | 100 |
| Best Practices | 100 |

| Metric | Value |
| --- | --- |
| First Contentful Paint | 0.9 s |
| Largest Contentful Paint | 2.7 s |
| Total Blocking Time | 80 ms |
| Cumulative Layout Shift | 0 |
| Speed Index | 0.9 s |
| Total transfer | 246 KiB |
| DOM | 209 elements, depth 13 |

## Reading these honestly

**Best Practices 82 is the harness, not the app.** The only failing audit is
`is-on-https`: the mock WordPress serves images over plain HTTP. Against a real
HTTPS origin this is 96, which is what `next dev` reported.

**LCP 2.7 s is above Google's 2.5 s threshold**, and worth watching rather than
dismissing. 83% of it is render delay, not network: TTFB is 459 ms and the
element is the hero `<h1>`, already in the server-rendered HTML. Lighthouse
applies 4x CPU throttling and simulated slow 4G, so this is the main thread
becoming free to paint under deliberate load, not a blocked resource --
`render-blocking-resources` and `font-display` both pass and the server
responds in 30 ms. Real-world LCP on real hardware is lower. A regression here
would show as render delay climbing further.

**CLS 0** is worth protecting. Every image goes through `SafeImage` or the
Gutenberg converter, both of which carry explicit dimensions; dropping a
`width`/`height` pair is the usual way a project loses this.

Fonts are set up correctly and need no attention: `next/font/google` declares
each Inter subset with its own `unicode-range` and preloads only latin (48 KiB),
so Turkish, Cyrillic and Greek text fetches its subset on demand instead of
either blocking or falling back. `display: swap` keeps text painting
immediately.

## Contrast

Accessibility scores 100 on public pages, the install wizard and the manager
login. That was not free: the wizard and the login screen had seven WCAG AA
failures between them, four of which Lighthouse did not report. Re-check with
`scripts/check-contrast.mjs` rather than the score alone -- see CONTRIBUTING.md.

## Reproducing

```bash
npm run build
WORDPRESS_URL=https://your-wordpress-site.com npm start

CHROME_PATH=/path/to/chromium npx lighthouse@12 http://127.0.0.1:3000/<a-post> \
  --only-categories=performance,seo,accessibility,best-practices \
  --chrome-flags="--headless --no-sandbox" --output=json --output-path=./lh.json
```

Compare against the table above. Scores move with the machine, so re-measure
the baseline on the same hardware before concluding that a change caused a
drop.


## What is cached, and what that cost before

Two page types carry almost all of a blog's traffic, and both were served
`private, no-cache, no-store, max-age=0, must-revalidate`: no browser cache, no
CDN cache, and no back/forward cache either. Lighthouse reported the last of
those as "Page prevented back/forward cache restoration", which is how the
problem surfaced.

| Route | Before | Now |
| --- | --- | --- |
| `/` | `no-store` | `s-maxage=60, stale-while-revalidate` |
| `/[...slug]` (posts and pages) | `no-store` | `s-maxage=300, stale-while-revalidate` |
| `/category` | already prerendered | unchanged |
| `/rss.xml` | `public, max-age=3600` | unchanged |

The homepage declared `dynamic = 'force-dynamic'` and `revalidate = 60` at the
same time. Those contradict each other, `force-dynamic` wins, and the 60 was
dead code that read as if caching were configured.

The catch-all route declared neither, and adding `revalidate` alone changed
nothing: without a `generateStaticParams` the route stays fully dynamic. It now
exports one that returns an empty list, which is the honest answer for this
project -- WordPress is configured by the installer, after the build, so there
are no slugs to know at build time. Paths render on first request and are
cached from then on.

### Does a change still appear immediately?

Yes, and this was measured rather than assumed, because stale content is the
risk the cache introduces:

1. Request a post: title A.
2. Change the title in WordPress: the page still serves A -- the cache is real.
3. `POST /api/revalidate` with the shared secret: `{"revalidated": true}`.
4. Request again: title B.

Publishing already purged these paths before this change: the revalidation
webhook and the manager both call `revalidatePath`. The windows above are the
fallback for an install that never wires the webhook up, not the main path.
