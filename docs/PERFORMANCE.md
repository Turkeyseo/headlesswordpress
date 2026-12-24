# Measured performance

A baseline, so a regression is visible as a number rather than a feeling. Taken
against a **production build** (`next build` + `next start`), not `next dev`,
which serves unminified bundles and reports scores that mean nothing.

Measured 2026-12-24, Lighthouse 13.9.1, headless Chromium, on a post page backed
by a local mock WordPress. Every figure below comes from that one run, so they
can be read against each other. Re-measured after the accessibility work later
the same day (form labels, a skip link, control-border contrast, reduced-motion
handling and the carousel's `aria-hidden`/`inert`), and the homepage was measured
alongside it.

| Category | Post page | Homepage |
| --- | --- | --- |
| Performance | 100 | 100 |
| Accessibility | 100 | 100 |
| SEO | 100 | 100 |
| Best Practices | 100 | 100 |

Performance and Best Practices read 98 and 96 in the first run of the day, on
Lighthouse 12 and the post page alone. Both are 100 now, but the Lighthouse major
version changed between the two runs, so the difference cannot be put down to the
changes in between; what the second run establishes is that none of that work
cost anything measurable.

| Metric | Post page | Homepage |
| --- | --- | --- |
| First Contentful Paint | 0.9 s | 0.9 s |
| Largest Contentful Paint | 0.9 s | 0.9 s |
| Cumulative Layout Shift | 0 | 0 |
| Total Blocking Time | 60 ms | 80 ms |
| Speed Index | 0.9 s | 0.9 s |
| Total transfer | 280 KiB | 277 KiB |

## Reading these honestly

**The four Best Practices points are the harness, not the app.** The only failing
audit is `errors-in-console`, and all four entries are the same thing: a 400 from
the image optimizer. Next refuses to optimize an image whose host resolves to a
private address, and the mock WordPress binds to 192.0.2.2, so every
`/_next/image` request answers `"url" parameter is not allowed`. Confirmed
directly:

```
/_next/image?url=http%3A%2F%2F192.0.2.2%3A8099%2F...  400
"url" parameter is not allowed
```

Against a WordPress on a routable host there is no such refusal and nothing is
logged. Note also that `is-on-https` passes here, which an earlier version of
this file blamed for the lost points: the mock serves images over plain HTTP, but
those requests never leave the optimizer, so there is no insecure request left to
flag. Both facts move together, and both are about the mock.

**LCP is 0.9 s, well inside Google's 2.5 s threshold**, but it is still worth
watching rather than filing as solved: runs of this same page have measured 2.2 s
and 2.7 s, the second of them outside the threshold. The figure moves with the
run, so treat a single good number as weaker evidence than the shape below. Most of it is render delay rather than
network: the element is the hero `<h1>`, already in the server-rendered HTML, and
the server answered the root document in 200 ms. Lighthouse
applies 4x CPU throttling and simulated slow 4G, so this is the main thread
becoming free to paint under deliberate load, not a blocked resource --
`render-blocking-resources` and `font-display` both pass and the server
responds in 30 ms. Real-world LCP on real hardware is lower. A regression here
would show as render delay climbing further.

**CLS is 0** on both the homepage and a post, in Lighthouse and when measured
directly in a browser. An earlier run of the same pages reported 0.008, which is
run-to-run noise at the bottom of the scale rather than a regression; treat
anything above about 0.02 as one. Every image goes
through `SafeImage` or the Gutenberg converter, both of which carry explicit
dimensions, and every ad slot reserves the height its `size` field declares --
dropping a `width`/`height` pair, or an ad box that reserves less than the ad
takes, are the two usual ways a project loses this. A 300x250 ad in a box that
reserved a flat 90px measured CLS 0.0901 on its own.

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
