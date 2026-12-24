# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.2.x   | ✅ Active  |
| < 1.2   | ❌ Please upgrade |

Only the latest minor release receives security fixes. Upgrading is handled by
the built-in updater (Manager → Updates) or `git pull && npm install`.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately through GitHub's
[private vulnerability reporting](https://github.com/Turkeyseo/headlesswordpress/security/advisories/new).
If that is unavailable to you, open a regular issue containing only the words
"security report — please contact me" and nothing else, and a maintainer will
reach out with a private channel.

Please include:

- what an attacker can achieve, and the access they need to start
- affected version or commit
- reproduction steps, ideally a minimal request or snippet
- deployment shape, if relevant (Vercel, Node server, container)

You can expect an acknowledgement within 7 days, an initial assessment within
14 days, and credit in the release notes unless you prefer otherwise.

## Deploying this project safely

This app has an admin surface, writes files, and (self-hosted) can run `git` and
`npm` from the updater. Please read this before exposing it publicly.

### 1. Always create admin credentials

Admin credentials are optional in the install wizard. A site that is live
without them cannot grant manager access — the app refuses it and redirects to
the wizard — but you should set them during install rather than relying on that
guard.

Setting `WORDPRESS_URL` in the environment marks the site installed and skips
the wizard. Complete `/install` to create credentials afterwards.

### 2. Set `SESSION_SECRET`

Manager sessions are stateless HMAC-signed tokens. Without an explicit secret,
one is generated per install and stored in `site-config.json`; across multiple
replicas each would sign differently and sessions would not survive a restart.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Keep `site-config.json` out of version control

It holds the admin password hash and the session signing secret. It is listed
in `.gitignore` — keep it that way, and ensure backups of it are private.

### 4. Set `REVALIDATION_SECRET` before using the webhook

`POST /api/revalidate` returns `503` until this is set. An open cache-purge
endpoint lets anyone force a full re-render of every page.

### 5. Restrict the updater

`POST /api/updates` runs `git fetch`, `git reset --hard` and `npm install` in
the deployment directory. It requires a manager session, but if you do not need
in-place updates, block `/api/updates` at your reverse proxy and update via
your normal deployment pipeline instead.

### 6. Terminate TLS

Session cookies are marked `Secure` only when `NODE_ENV=production`. Serve the
app over HTTPS so the cookie is never sent in clear text.

### 7. Rate-limit the login route at the edge

The app throttles failed manager logins in-process (5 attempts, then a 15
minute lockout), keyed on the client address from `x-forwarded-for` or
`x-real-ip`. That state is per-instance and resets on restart, so put a rate
limit on `/manager/login` at your proxy or CDN if you run several replicas.

Note what the key depends on: unless a proxy you control overwrites
`x-forwarded-for`, a caller can vary that header per request and get a fresh
bucket each time, which defeats the lockout. A rate limit at the edge, keyed on
the real connection, is the thing that actually holds.

## What this front end trusts

**Post and page HTML from WordPress is rendered as-is**, which means a
`<script>` tag inside post content runs on the front end. That is deliberate —
embeds, widgets and analytics snippets placed in content are expected to work —
but it makes WordPress a trust boundary: anyone who can publish unfiltered HTML
there can run JavaScript on your site. WordPress restricts unfiltered HTML to
administrators by default; keep it that way, and treat your WordPress user list
as the list of people who can execute code on the front end.

Verified behaviour, so you know where the line sits: `<script>` tags in content
execute, while inline handlers such as `onerror=` and `javascript:` URLs do not
— those arrive as React props and are never attached as handlers. Post titles,
excerpts and author names are escaped everywhere they are written into
attributes, JSON-LD and the RSS feed.

## Security measures already in place

- Salted scrypt password hashing, with transparent upgrade from legacy hashes.
- HMAC-signed, expiring session cookies (`httpOnly`, `sameSite=lax`).
- The image optimizer is never opened to arbitrary hosts. `next.config.ts` is
  evaluated at build time, but this project is pointed at WordPress at run time
  through the install wizard, so a build without `WORDPRESS_URL` cannot know
  which image hosts are legitimate. In that case the optimizer is switched off
  rather than opened up: `/_next/image` is disabled and images are served from
  their original URLs. Set `WORDPRESS_URL` at build time to scope the optimizer
  to your hosts and get resizing back.

- SSRF guard on every outbound WordPress request: loopback, private, CGNAT,
  link-local and cloud-metadata addresses are refused, including IPv4-mapped
  IPv6 forms. On paths reachable before authentication (the install wizard's
  probes) the hostname is also resolved and its addresses checked, so a public
  name pointing at a private address is refused.

  Two limits are worth knowing. The resolved-address check has a
  time-of-check/time-of-use window, because the HTTP client resolves the name
  again when it connects; closing it needs connection pinning, which Node's
  core `fetch` does not expose. And a failed lookup is not treated as hostile —
  deployments behind an egress proxy often cannot resolve names locally at all,
  so the request is allowed to fail on its own instead. If you need a hard
  guarantee, restrict egress at the network layer.
- Server actions that mutate state verify the session server-side.
- Constant-time comparison for passwords, session signatures and the
  revalidation secret.
- The image optimizer is scoped to the configured WordPress host rather than
  proxying arbitrary origins.
- `/api/health` and `/api/updates` withhold deployment detail from anonymous
  callers.

### What CodeQL reports on this branch, alert by alert

The run on the current head reports nine alerts. They are not one kind of thing,
and a maintainer deciding what to do with them needs them separated:

**Fixed in code, not dismissed:**

- `src/components/sections/SectionRenderer.tsx` -- incomplete URL substring
  sanitization, twice. The video section decided what a link was with
  `videoUrl.includes('youtube.com')`, which `https://evil.example/?youtube.com`
  satisfies, and then put the link in an `<iframe>` carrying autoplay,
  clipboard-write and sensor permissions. Replaced with `parseVideoEmbed()`,
  which matches the hostname exactly and rebuilds the URL from the extracted
  video id. See `src/lib/video-embed.ts`.
- `tests/updater-backup.test.ts` -- insecure temporary file. The probe script
  used a predictable name in the shared temp directory, which another local user
  can pre-create as a symlink. It gets its own `mkdtemp` directory now. The alert
  was in a test rather than shipped code and was still worth fixing, which is why
  the tests are not excluded from analysis.

**False positives, for a maintainer to dismiss as such:**

- `tests/image-hosts-server.test.ts`, twice -- `hosts.includes('secure.gravatar.com')`
  is `Array.prototype.includes` on a list of hostnames, an exact membership test,
  not substring matching on a URL.
- `tests/share-urls.test.ts`, twice -- `decoded.includes(URL_)` asserts that a
  share link carries the page URL. That is what the test is for.

**Standing, with their own sections below:**

- `src/lib/wordpress.ts` -- server-side request forgery.
- `src/lib/auth-crypto.ts` -- insufficient password hash.

The summary line says "alerts not introduced by this pull request might have been
detected because the code changes were too large", which is the case here: the
branch carries many commits and the last two in that list predate all of them.

**Update.** The four alerts in test files were not dismissed; the assertions were
rewritten so the pattern is gone, and the tests are stronger for it. They had
asked `decoded.includes(pageUrl)` and `hosts.includes('secure.gravatar.com')` --
substring questions where the test meant exact ones. The share-link test now
parses each link and compares whole tokens, so a near-miss like
`https://example.com/a-post-evil` no longer satisfies "carries our page" (it did
before), and the host test compares list entries whole, so
`secure.gravatar.com.evil.test` could not satisfy it either. Two guard tests pin
both. Alerts that come back on these files would therefore be about something new.

The two remaining alerts stand as described above: the SHA-256 branch is a
self-removing upgrade path that cannot be deleted without locking out existing
installs, and the request in wordpress.ts runs behind getSafeWordPressBaseUrl on
every path.

### About the open CodeQL alerts

The pull request carries seventeen code-scanning comments. Thirteen are anchored
to code that has since been replaced -- most of them to a `<[^>]*>` tag-stripping
regex in `src/lib/utils.ts`, which is now the character scanner `textFromMarkup`,
written precisely because no regex variant of that filter is correct. They stay
visible because a code-scanning comment closes when its alert closes, not when
the line changes, and these are the history of a long branch rather than open
findings.

Four describe code that is still here. Each was checked against the current
source, and in two cases against a running build, before being called benign.
None is a reason to hold the branch, and each needs a maintainer's dismissal
rather than a code change:

- **`js/insufficient-password-hash` in `src/lib/auth-crypto.ts`** -- the flagged
  `createHash('sha256')` is not how passwords are stored. `hashPassword` uses
  `scryptSync` and is the only path that writes a hash. The SHA-256 digest exists
  so a password stored by an older version can still be verified, and
  `verifyPassword` returns `needsUpgrade` when it matches, which
  `actions.ts:290` acts on by re-hashing with scrypt and persisting. A legacy
  hash is therefore replaced at the owner's next sign-in. Removing the branch
  would lock those installs out rather than make them safer.

- **`js/remote-property-injection` in `src/lib/config.ts`, twice** -- `deepMerge`
  writes `result[key]` from parsed JSON, but refuses `__proto__`, `constructor`
  and `prototype` first, through `FORBIDDEN_KEYS`. Measured, not assumed: a
  `site-config.json` carrying both `"__proto__": {"zehirli": "EVET"}` and a
  nested `constructor.prototype` payload leaves `Object.prototype` untouched and
  the rest of the config readable. CodeQL does not model a `Set.has` check as a
  sanitiser.

- **`js/request-forgery` in `src/lib/wordpress.ts`** -- described in full below.

CodeQL reports `js/request-forgery` on the REST helper in `src/lib/wordpress.ts`,
where a configured site URL reaches `fetch`. The flow is real and the report is
accurate as far as static analysis can see: the guard is a project function, and
CodeQL has no way to recognise it as a sanitiser.

What the guard does, and does not, cover is described above. The residual risk is
the time-of-check/time-of-use window, and closing it properly means pinning the
resolved address at connect time — which needs either an HTTP agent with a custom
DNS lookup (a new runtime dependency) or an egress proxy. Both are deployment
decisions rather than code fixes, so the alert is left standing rather than
silenced with a repository-wide query filter, which would also hide a genuine
server-side request forgery introduced later.

A narrower route was considered and rejected: CodeQL's models-as-data gained
`barrierModel` and `barrierGuardModel` support for JavaScript in 2.25.2, so the
guard could be declared a sanitiser in a model pack rather than filtered out
repository-wide. That is more precise than a query filter, but it makes the same
claim -- that anything leaving this helper is clean -- which is exactly the claim
the time-of-check/time-of-use window makes untrue, and it would suppress a future
genuine finding that reaches `fetch` through the same helper.

The alert should therefore be resolved in one of two ways, not by configuration:

- A maintainer dismisses the alert (the alert, not the rule) in **Security ->
  Code scanning**, citing this section. The dismissal and its reason stay on
  record, and the rule keeps running against new code.
- Or someone closes the window properly, by pinning the resolved address at
  connect time with a custom DNS lookup agent. That adds a runtime dependency
  and only helps deployments that resolve names locally, so it is a deployment
  decision rather than a drive-by fix.

### The one dependency advisory, and why it stays

`npm audit` reports one vulnerability, low severity:

> Quill is vulnerable to XSS via HTML export feature
> GHSA-v3m3-f69x-jf25, CVSS 6.1, affected range `=2.0.3`

npm says a fix is available. It is not, and a maintainer should not spend time
chasing it: 2.0.3 is the newest version of quill published, so there is nothing
to move to. Running `npm audit fix` was tried on a clean checkout and changed
nothing -- same version, no lockfile diff, same advisory afterwards.

Where it sits: `react-quill-new` pulls quill in, and the only thing that
imports it is the page editor in the manager (`PagesManager.tsx`), loaded
dynamically and client-side only. Reaching it requires a manager session, and an
administrator can already put arbitrary HTML in a page through that editor on
purpose -- it is a rich text editor. So the advisory does not widen what someone
with that session can do.

Worth knowing: the project carries a second, hand-written editor
(`src/components/editor/RichEditor.tsx`) used by the section builder, which does
not depend on quill. Replacing the one quill use with it would drop the
dependency and the advisory altogether, at the cost of whatever quill's toolbar
does that the other does not. That is a product decision rather than a
vulnerability fix, so it is noted here rather than made.

CI fails the build on `high` and above, so this low one does not block, and it
is visible in every `npm install`.

## A damaged config is not a fresh install

The whole site lives in one file, `site-config.json`: the WordPress endpoint, the
administrator's password hash, the session signing secret. Two things about that
file turned out to be wrong together.

`getSiteConfig` caught a parse failure, logged it, and carried on with the
defaults -- which carry `installed: false`. So a file that exists but cannot be
read looked exactly like a site that has never been installed. Measured by
truncating the file to 120 bytes: every page answered 200 with the
not-configured screen, and `/install` offered **Set up your site**. Completing
that wizard would have written a new administrator account over a live site's
configuration. The re-install guard in `completeInstallation` did not help: it
reads `existing.installed`, which was false for exactly the same reason.

And `fs.writeFileSync` truncates the target before filling it, so getting into
that state needed nothing more than a save interrupted by a crash, a container
reclaimed mid-write, or a disk whose allowance had run out.

Both halves are fixed:

- A parse failure is recorded (`isConfigUnreadable`). `completeInstallation`
  refuses outright in that state -- there is nothing to authenticate against --
  and `/install` says so rather than showing the wizard. A later successful read
  clears it, so restoring the file restores the wizard without a restart.
- `site-config.json` and `src/data/pages.json` are written to a temporary
  file in the same directory, flushed, and renamed over the target. On POSIX a
  reader sees either the old file or the new one, never half of either.

If you do see **Configuration unreadable**, restore the file from `backups/`
rather than deleting it: it is the only copy of the session secret, and removing
it signs every manager session out and opens the installer legitimately.

## A comment is not the editor's content

WordPress content arrives as HTML and is rendered as HTML, which is the point of
a headless front end: an editor who writes a table, an embed or a shortcode's
markup expects to see it. Comments are different. They are written by visitors,
and they used to be rendered the same way, with `dangerouslySetInnerHTML`.

That is worse here than the usual intuition suggests. `innerHTML` does not run
`<script>` tags, so raw HTML injected on the client is often assumed inert -- but
a comment arrives inside the **server-rendered** HTML document, where a script
tag executes like any other. Measured in a browser, a comment containing
`<script>` and `<img onerror>` ran both.

An ordinary WordPress sanitises comments with `kses` before storing them, so it
would not normally serve that. The front end does not rely on it. A plugin that
stores raw content, an author with `unfiltered_html`, or a compromised WordPress
all defeat that assumption, and what runs here runs on *this* origin -- the one
the manager's session cookie belongs to. The cookie is `httpOnly`, so script
cannot read it, but script on the origin can act as a signed-in administrator.

Comment HTML is therefore parsed and rebuilt against an allowlist
(`src/lib/sanitize-comment-policy.ts`):

- ordinary formatting is kept: `p`, `a`, `em`, `strong`, `code`, `pre`,
  `blockquote`, lists and a few more;
- `script`, `style`, `iframe`, `object`, `embed`, `svg` and friends are dropped
  with their children;
- any other tag is unwrapped -- its text stays, the tag goes;
- every attribute is dropped except a short per-tag list, so `on*` handlers and
  `style` cannot survive;
- `href` and `cite` must be `http:`, `https:`, `mailto:` or relative, so
  `javascript:` and `data:` are removed;
- a link that survives gets `rel="nofollow ugc noopener noreferrer"` and opens in
  a new tab, so visitor content passes on neither authority nor a referrer.

Verified against a built site with a hostile comment: nothing executed, the
surviving tags were `p`, `strong`, `a`, `code`, `blockquote`, `ul`, `li`, no
element carried `style` or an `on*` attribute, the `javascript:` and `data:`
links had no `href` at all, and the comment still read normally.

Post and page content is deliberately not filtered this way. The distinction is
who wrote it, not where it renders.

## Theme colours are written into a stylesheet

`ThemeInjector` publishes the palette as CSS custom properties inside a
`<style>` element, so every value is written into CSS verbatim. Interpolated
without validation, a colour of

```
red; } </style><script>...</script><style> .x {
```

closes the style element and opens a script element, and the browser runs it.
That was measured on a production build, not inferred: the flag the injected
script set was read back out of `window`, and the `<script>` was in the DOM.

This is not an escalation of what an administrator may do -- the palette is
written by an authenticated manager, and the code-injection feature exists
precisely so an administrator can add scripts on purpose. It matters because it
turns every other way a value can arrive into script that runs for every
visitor and keeps running until someone edits the config: an imported theme, a
restored backup, a stolen session, a future settings path that forgets to
check.

`safeCssColor` in `src/lib/css-color.ts` is the gate. It accepts hex, the
colour functions including the modern `oklch()` and slash syntax, and a list of
keywords; it rejects anything containing a character that could end a
declaration, a rule, a comment or the element, and anything over 64 characters.
A value that does not pass is omitted rather than repaired, so the
stylesheet's own default for that property stays in effect. Validating where
the value is rendered rather than where it is saved covers every writer at
once, whoever wrote the file.

Note that the palette also appears in Next's RSC payload inside a `<script>`.
That is data, not code: React escapes `<` to `\u003c` there, which was checked
on the same page.

## An error message is an output surface too

`graphql-request` puts the entire exchange into `error.message`: the upstream
status, its headers, its response body and the full GraphQL query. Returning
that to a caller is a disclosure, and it was being returned from
`/api/search`, which is public and unauthenticated because it powers the
header's search box. Measured against a WordPress with no WPGraphQL, the
response was around 1,900 characters containing WordPress's own HTML and every
field the app queries; a PHP fatal error upstream would have added absolute
filesystem paths.

The rule is per endpoint, by who can reach it:

| Endpoint | Reachable by | What the caller gets on failure |
| --- | --- | --- |
| `/api/search` | anyone | a fixed sentence and 503; detail goes to the server log |
| `/api/revalidate` | holder of `REVALIDATION_SECRET` | a fixed sentence; detail to the log |
| `/api/health` | detail only with a manager session | status and timestamp when unauthenticated |
| `/api/updates` | manager session | 401 without one |
| Installer actions | anyone, until a site is installed | the classified message, which names a host but no internals |

`describeWordPressError` in `src/lib/wordpress.ts` is what turns a thrown
request into one actionable sentence. It is safe for the operator and for the
installer, because it names a host the operator typed in; it is still not for a
public endpoint, which gets the fixed sentence instead.

`tests/api-error-leaks.test.ts` reads every file under `src/app/api/*/route.ts`
and fails if one that has no session or secret check passes an upstream message
to the caller. It found `/api/revalidate` on its first run, which a manual read
of the same four files had passed over.

## Who escapes what, on each output surface

Five surfaces carry post content out of this app, and they do not share an
escaping mechanism. Each was checked against the running production server with
a mock WordPress serving `tirnak " ve tek ' ile 5 < 10 ve 3 > 1 ve A &amp; B`.

| Surface | Escaped by | What the check showed |
| --- | --- | --- |
| JSX text children | React | `&`, `<`, `>` and quotes all escaped |
| `<meta>` via Next `metadata` | React | `&quot;` `&#x27;` `&lt;` `&gt;` `&amp;` in the attribute |
| JSON-LD | `src/components/JsonLd.tsx` | `<` served as a `\u003c` escape, parses back to `<` |
| RSS | `src/lib/xml.ts` | CDATA, terminator split, forbidden control characters dropped |
| Sitemap | **this app**, in `src/app/sitemap.ts` | slugs percent-encoded |

The last row is the trap. Next does not escape sitemap entries: its serialiser
appends the URL into `<loc>` with no escaping at all, so a slug containing `&`
produces a document an XML parser rejects -- and a crawler that rejects a
sitemap drops every URL in it, not the one post. Anything added to the sitemap
has to be encoded in that file.

### Server actions are endpoints, so an unused one is still reachable

Everything exported from a `'use server'` file is a callable HTTP endpoint, not
just an import for the screen that uses it. An exported action with no caller
in the codebase is therefore not dead code: it is an endpoint nobody
maintains, nobody tests, and nobody notices when it drifts.

Five such actions were removed in December 2026. Three were properly guarded
and simply unused. Two were not guarded at all: `checkSession`, which let any
caller test whether their own cookie was valid, and `checkInstallation`, which
returned whether the site was installed and configured to anyone who asked --
the same deployment-fingerprinting class already closed on `/api/health` and
`/api/updates`, missed there because it was an action rather than a route.

When adding an action, check that it has a caller and a guard. When removing a
screen, remove the actions it used.

### The legacy password hash CodeQL reports

`js/insufficient-password-hash` is reported against the SHA-256 call in
`verifyPassword`, and the query is right about what it sees: a single
unsalted round of SHA-256 is not a password hash.

It is not what any password gets. New passwords are hashed with scrypt and a
random 16-byte salt. That line exists only so an installation created before
the scrypt format can sign in once: when a legacy digest matches,
`verifyPassword` returns `needsUpgrade: true`, and the login action re-hashes
the password with scrypt and persists it immediately. The branch is dead for
that install from then on. Removing it instead would lock those owners out of
their own dashboards with no way back in.

The line is also now only reached for a value shaped like that digest
(64 hex characters), so a malformed config value no longer causes a hash to be
derived for a comparison that cannot succeed.

Worth knowing how this alert appeared: the code is unchanged and predates it.
It used to live in `auth.ts`, which imports `next/headers`; CodeQL reported
nothing there. Moving it to `auth-crypto.ts` -- a module with no Next.js
imports, so that the test runner could reach it -- is what made it visible.
Making the security core testable made it analysable at the same time, which is
an argument for both.

Dismiss the single alert with a pointer here, not the rule.

### The configuration is stripped before it reaches a browser

`site-config.json` holds the manager's password hash and the secret used to sign
its session tokens. Neither may reach a visitor, and the manager's own path never
let them: `getConfig()` in `src/lib/actions.ts` has stripped `auth` from the
moment it was written, and `config-types.ts` documents the field as "never sent
to the client (stripped by getConfig())".

The public pages never went through it. They read the configuration with
`getSiteConfig()` and passed it whole to `<Header config={config} />`, and
`Header` is a client component. Next.js serialises a client component's props
into the RSC payload that ships inside the HTML, so the scrypt hash of the
administrator's password was in the source of every page on the site --
homepage, posts, categories, tags, search and the 404 -- for anyone who pressed
Ctrl+U. A hash is not a password, but it is an offline guessing target that
needs no further contact with the site, and `sessionSecret` sitting beside it is
worse: with that, a manager session cookie can be forged without guessing
anything.

`toPublicConfig()` in `src/lib/public-config.ts` is now the only way a
configuration reaches a client component, and `getConfig()` uses it too, so the
public pages and the manager share one definition of what counts as a secret.

The type is what enforces it. `PublicSiteConfig` declares `auth?: never` rather
than simply omitting the field, because a full `SiteConfig` is structurally
assignable to `Omit<SiteConfig, 'auth'>` -- the compiler would have accepted
`config={config}` and the next client component would have reopened the hole.
With `auth?: never` it does not compile, which is how every call site was found:
changing the one prop type listed all ten at once.

What the tests check is not "auth is gone" but that nothing a browser receives is
*named* like a secret, recursively: `passwordHash`, `sessionSecret`, `secret`,
`apiKey`, `token`. An API token added later under some new integration block
fails the suite rather than quietly shipping in every page.

Measured against a running production build with both fields set: before, the
hash appeared in the HTML of the homepage, a category page and a post; after,
neither the hash nor the signing secret appears on any page, the 404 included.


### Old secrets left behind by in-app updates

Updating from the dashboard runs `git stash --include-untracked` before it
resets the working tree. The stash is never popped: it does not need to be,
because `site-config.json` and the `.env*` files are restored from memory and
`src/data` from the backup once the reset completes.

The side effect is that every update leaves a stash entry in `.git`, and each
one holds the untracked files as they were at that moment -- including
`site-config.json`, which carries the admin password hash and the session
signing secret. Rotating either does not remove the old value from those
entries, so anyone who can read the repository directory can recover
superseded credentials.

This matters where the deployment directory is shared or backed up to somewhere
less trusted than the host itself. After confirming an update, `git stash clear`
removes them. Dropping the stash automatically is not done because the update
would have to tell its own stash from one the operator had already created.

### About the open npm advisory

`npm audit` reports one low-severity advisory: GHSA-v3m3-f69x-jf25, cross-site
scripting in Quill's HTML export, reached through `react-quill-new`. There is no
patched release to upgrade to -- `npm audit fix` resolves to no change.

The editor is loaded in one place, `src/components/manager/PagesManager.tsx`,
behind the manager authentication gate. Reaching it requires the manager role,
which can already publish arbitrary page content and trigger application
updates, so the advisory does not cross a trust boundary that role does not
already sit on. It is accepted rather than fixed, and should be revisited if the
editor is ever exposed to a less privileged role.

If you dismiss it in **Security → Code scanning**, dismiss that one alert with a
note pointing here, not the rule.

## A link in the navigation is checked where it is typed

Menu items are written by someone who has already signed in to the manager, so
this is not a boundary against an outsider. It is about not storing a link that
cannot work.

Two hostile URLs were measured in a menu on a running build. A `javascript:` item
was rewritten by React into a stub that throws when followed, and a
`data:text/html` item was refused by the browser, which logged "Not allowed to
navigate top frame to data URL" and left the page where it was. Nothing executed
in either case; the platform holds this line without our help.

What was left was worse as a product than as a risk: the editor saved both
without comment and the header rendered them as ordinary links, so the site
carried navigation that silently did nothing. `updateSettings` now rejects such a
menu and names the offending items, and `src/lib/menu-url.ts` states the policy
once -- the same one `isSafeCommentHref` applies to links in comments, so the
answer does not depend on which screen produced the link.

## A contact form is bounded, not interpreted

`submitCF7Action` is a server action, so any visitor can invoke it, and its whole
job is to forward a submission to the operator's WordPress. Measured against a
mock that logged what arrived: a body carrying one 2 MiB field and 200 invented
fields went through untouched, 2,136,713 bytes of it, and came back a success.
Nothing in this project bounded it, and Contact Form 7 was never asked.

The submission is now checked against three limits before it travels -- a total
size, a field count, and a per-field size -- and a submission that exceeds one is
refused with the limit named. An uploaded file is exempt from the per-field
ceiling, because an attachment is meant to be large and the total already bounds
it.

What this deliberately does not do is validate the fields. A Contact Form 7 form
is defined by the operator in WordPress, so this code cannot know which fields
belong to it; Contact Form 7's own validation answers that, and its messages and
`invalid_fields` reach the visitor through the normal return path. The limits are
about how much travels, not about what it means.

