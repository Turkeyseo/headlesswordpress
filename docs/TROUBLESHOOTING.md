# Troubleshooting

Every entry here was reproduced against a production build (`next build` then
`next start`) before being written down. Each one gives the symptom you will
actually see, the cause, and the fix.

## Every image on the site is broken, with HTTP 400

Open one of the broken images directly and the optimizer answers:

```
GET /_next/image?url=https%3A%2F%2Fwp.example%2Fa.png&w=640&q=75
400  "url" parameter is not allowed
```

That message names the `url` parameter, which sends most people to
`images.remotePatterns` in `next.config.ts`. It is often not the cause. Next
returns the identical status and the identical message for two different
refusals, and the only way to tell them apart is the server's own log.

### Cause 1: the WordPress URL changed and the server has not restarted

`next start` evaluates `next.config.ts` once, at startup, and the image
optimizer enforces that host list for the life of the process. Change the
WordPress URL in the manager and the optimizer keeps enforcing the old host.

Since the fix in `src/lib/image-hosts.server.ts`, the app no longer breaks here:
the list the app renders against is frozen at startup too, so after a host
change `SafeImage` sees that the new host is not optimizable and emits a plain
`<img>`. The images still display, unoptimized.

**Fix:** restart the server. No rebuild is needed -- `next start` re-reads the
config at startup, so the new host is picked up and optimization resumes.

### Cause 2: WordPress is on a private or local IP

Check the server log. This refusal says so explicitly:

```
⨯ upstream image http://10.0.0.5/a.png hostname resolved to private IP ["10.0.0.5"]
  If this is expected and you understand SSRF risk, use
  images.dangerouslyAllowLocalIP = true to continue.
```

Next 16 refuses to fetch an upstream image whose hostname resolves to a private
address, as an SSRF defence, and reports it as the same 400 and the same
`"url" parameter is not allowed` body. Adding the host to `remotePatterns`
changes nothing, because the host already matched -- the refusal is downstream
of that check.

This is common in headless setups where WordPress sits on a LAN host, a
Docker-internal name, or a `.local` address.

**Fix, in order of preference:**

1. Serve WordPress on a publicly resolvable hostname. The optimizer fetches
   images server-side, so this costs nothing in page weight.
2. If the host must stay private and you accept the risk, set
   `images.dangerouslyAllowLocalIP = true` in `next.config.ts`. Read
   [SECURITY.md](../SECURITY.md) first: this app deliberately rejects private
   addresses elsewhere for the same reason, and turning the optimizer's guard
   off reopens one of them.
3. Leave it refused and serve the images unoptimized, by removing the host from
   the optimizable list (`NEXT_PUBLIC_IMAGE_HOSTS`) so `SafeImage` falls back to
   a plain `<img>`.

## An image is refused only at one size or quality

`images.qualities` in `next.config.ts` lists the only `quality` values the
optimizer will serve; Next 16 rejects any other with a 400 at request time, not
at build time. This app uses 75 and 90 (the post hero asks for 90), and
`tests/image-config.test.ts` fails if a component starts asking for a third
value without it being listed.

## `ALLOW_PRIVATE_WORDPRESS_URL=true` seems to be ignored

It is, in production, on purpose. The variable is a development escape hatch for
pointing the app at a WordPress on localhost, and it is honoured only when
`NODE_ENV !== 'production'`. `next start` sets production, so a loopback
WordPress URL is refused there even with the variable set. Use `next dev` for a
local WordPress, or give WordPress a resolvable hostname.

## I updated from the manager and my own edits to the code are gone

They are not gone. Before replacing the files the updater runs `git stash
--include-untracked`, so anything you had not committed is in the stash.

Prefer taking files back one at a time over `git stash pop`. That stash also
holds `site-config.json` and `src/data` as they were before the update, and the
updater has already put the current ones back, so a pop can collide with them:
in one measured run it was refused with "local changes would be overwritten by
merge" on `src/data/pages.json` and restored nothing, while in another it
went through. Which you get depends on whether what the update restored matches
what the stash holds, so do not rely on it either way.

Take your files back one at a time instead:

```bash
git stash list                                  # find it, usually stash@{0}
git stash show -p stash@{0}                     # see exactly what is in it
git checkout stash@{0} -- src/components/layout/Header.tsx
```

The same stash is why `git stash list` grows by one entry per update, and why
those entries keep an old `site-config.json` -- including the password hash and
session secret that were in it. `SECURITY.md` covers what that means if you
rotate them.

To avoid the whole situation, commit your customisations to your own branch
before updating.

## A page I wrote in the manager hides a WordPress post

If a locally authored page and a WordPress post share a slug, the local page
wins: both the metadata and the body are resolved from `src/data/pages.json`
first, so `/your-slug` serves the page you wrote here and the post becomes
unreachable at that URL.

That is the intended order -- a page you wrote in this manager is the more
specific thing -- but it has one visible edge: the footer's recent-posts list is
built from WordPress, so it can still show the post's title linking to a URL that
now serves your page. Measured with a deliberate collision: the `<h1>` and the
content were the local page's, the canonical was correct, the sitemap listed the
URL once, and the footer link still carried the post's title.

If that is not what you wanted, rename one of the two. The manager's Pages tab
does not currently warn about a collision with a WordPress slug, because it would
have to query WordPress for every keystroke to do it reliably.

## My sitemap.xml returns 500

This is deliberate, and only happens when every WordPress query fails -- the CMS
is unreachable, not merely empty.

Serving a successful sitemap in that state is worse than failing. The entries
that can be built without WordPress are the homepage and any locally authored
pages, so a site with hundreds of URLs would announce one or two, and Google
takes a 200 at face value: the URLs that disappeared leave its crawl queue. An
error makes it retry later and keep the last sitemap it read.

Before erroring, the route serves the last sitemap it built for this origin if
it has one, even an expired one -- stale timestamps on real URLs beat both a
false sitemap and an error. The 500 is what is left when a freshly started
process has nothing cached and WordPress is down.

So: if you see it, the fix is on the WordPress side. Check that
`NEXT_PUBLIC_SITE_URL`'s host can reach `wordpressUrl`, and look at the server
log for `Sitemap: WordPress unreachable`. `/rss.xml` answers 503 in the same
situation, and has always done so.

## My canonical tags say localhost even though `NEXT_PUBLIC_SITE_URL` is set

Check whether it was set when the app was **built**, not only when it was
started. `NEXT_PUBLIC_*` variables are read at prerender time, so a page built
without the variable keeps serving `http://localhost:3000` in its canonical and
`og:url` until that page revalidates for the first time.

Measured on this project: the homepage recovers after 60 seconds, a post after
300, and `sitemap.xml` after up to an hour. During that window `sitemap.xml`
and `robots.txt` can already be correct while the pages themselves are not,
because those routes are rendered per request while the pages are served from
the build.

Two ways out, either is fine:

- Put the variable in the environment of the build step as well, which is the
  one-line fix: `NEXT_PUBLIC_SITE_URL=https://example.com npm run build`.
- Or rebuild after setting it, and wait out one revalidation before checking.

To confirm which value a page is carrying:

```bash
curl -s https://example.com/ | grep -o 'rel="canonical" href="[^"]*"'
```

## My `NEXT_PUBLIC_SITE_URL` has a path and the path is missing from URLs

Only the scheme and host are used. The app has no `basePath`, so canonical
URLs, the sitemap, the feed and `robots.txt` are all built from the origin
alone; a path or query string in the variable is dropped. The server logs a
warning naming the value when it sees one, once per process.

**Fix:** set it to the origin only, e.g. `https://example.com`. If the site
genuinely lives under a sub-path, configure Next's `basePath` as well -- the
variable on its own will not do it.

## Manager settings save but the public site does not change

The public pages are statically rendered and revalidated on a timer: the
homepage every 60 seconds (`src/app/page.tsx`) and the feed every hour
(`src/app/rss.xml/route.ts`). A settings change takes effect on the next
revalidation, or immediately for a path the app revalidates explicitly after a
save -- see `revalidateSitePaths` in `src/lib/revalidate.ts` for which those
are. If a change has not appeared after a couple of minutes, that is worth
reporting; a change that has not appeared after ten seconds is working as
designed.

## Reporting something not listed here

Open an issue with the server log for the failing request, not only the browser
console: as the first entry shows, two unrelated refusals share one browser-side
message, and the log is what distinguishes them.
## I edited src/data/pages.json by hand and the page is still a 404

Use the manager's Pages tab instead when you can. Saving there calls
`revalidatePath` for both the catch-all route and the page's own URL, so the page
is live immediately -- measured: draft saved, URL 404 and absent from the
sitemap; switched to published, URL 200 with its content; deleted, URL 404 again.

Editing the file directly skips that. The catch-all route is served with
`revalidate = 300`, so a URL that was requested before your edit can keep its
previous answer for up to five minutes, and a URL that has never been requested
is rendered fresh and works at once. Measured both: a slug whose 404 had been
cached stayed a 404, while a never-requested published slug in the same file
served 200 immediately.

Two things worth knowing if you are waiting it out:

- In Next 16 the on-demand cache is under `.next/server/route-cache`, not
  `.next/cache`. Clearing the latter does nothing for this.
- `sitemap.xml` has its own ten-minute cache and reads the page file directly, so
  for a few minutes the sitemap and the route can legitimately disagree.

## My 404 page looks empty when I fetch it with curl

It is not empty; the content is in the streamed payload rather than the initial
HTML. `notFound()` is thrown part-way through rendering the catch-all route, so
the 404 interface arrives with the stream and is put on the page by React.
Measured on a production build: a real post serves one server-rendered `<h1>` in
its HTML, a missing URL serves none, and "Page Not Found" appears in the response
only inside the escaped payload -- while a browser shows the full page, heading,
explanation and both links, with no JavaScript errors.

What this does and does not affect:

- The HTTP status is 404 either way, which is what search engines act on. Google
  also runs JavaScript, so it sees the page as a visitor does.
- A visitor with JavaScript switched off sees the site name and little else.
- A 404 response also carries two robots values, `noindex` from Next and the
  site-wide `index, follow`. Crawlers resolve a conflict to the most restrictive,
  and the 404 status already settles it. The site-wide value is not removed
  because it carries `max-image-preview: large` and `max-snippet: -1`, which are
  worth having on every real page.

## An archive stops at twelve posts and there is no way to the rest

A category or tag listing fetches twelve posts and shows them. If the category
holds more, nothing on the page leads to the thirteenth: there is no next link,
no page numbers, and no load-more button. The homepage's latest-posts section
stops at ten the same way, and search at twenty.

This is not a setting you have missed. It is unfinished work, and the evidence is
in the code rather than a guess:

- `getPosts()` already takes an `after` cursor and already returns
  `pageInfo { hasNextPage, endCursor }`. The three archive routes
  (`/category/[slug]`, and the category and tag branches of `[...slug]`)
  destructure only `posts` and throw `pageInfo` away.
- `PostGrid` already renders a load-more button -- but only when given both
  `hasMore` and `onLoadMore`, and no caller anywhere passes either. The button
  cannot appear.
- Four pages nonetheless pass `loadMoreText` to it. Measured on a running build:
  the string `"loadMoreText":"Load More"` is in the page's serialised payload,
  the rendered page has no such button, and the only `<button>` on a category
  page is the header's mobile menu toggle.
- `?after=<cursor>` is accepted and answers 200, but the parameter is not read:
  the page serves the same twelve posts.

**What this does and does not cost you.** Search engines are unaffected: the
sitemap lists posts directly, up to 5,000 of them, so every post is reachable and
indexable whatever the archives show. The cost is to a human reading your site --
on a category with fifty posts, thirty-eight of them cannot be reached by
browsing, only by search or a direct link.

**If you need the archives to go deeper now,** raise the number each route asks
for. `first: 12` appears at `src/app/category/[slug]/page.tsx` and twice in
`src/app/[...slug]/page.tsx`; `first: 10` is the homepage's latest-posts section
in `src/app/page.tsx`. A larger number costs a larger WordPress query and a
slower page, which is the trade pagination exists to avoid, so treat it as a
stopgap.

Real pagination is a design decision -- crawlable next/previous links with the
cursor in the URL, numbered pages, or a load-more button that fetches as you
scroll -- and each shapes URLs and canonicals differently. It is deliberately
left to the project's maintainer rather than decided here.
