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
