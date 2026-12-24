# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/), and the project follows
[Semantic Versioning](https://semver.org/).

Maintained by [Whspe](https://www.whspe.com) — free & open source.

## [Unreleased]

## [2.0.0] - 2026-12-24

### Fixed

- The category index declared a canonical URL that does not exist when
  `seo.categoryBase` is set. The index is served from `/category` whatever the
  base says, but its canonical and `og:url` were built from the base, so a site
  using `konu` told crawlers the index was a duplicate of `/konu` -- a path that
  is not a route and answers 404. Both now name `/category`, and the index is
  listed in the sitemap, where it was missing.


- The two GitHub requests in the updater had no timeout. They run inside the
  dashboard's `Promise.all` with three local checks, so an install whose egress
  is firewalled left the update panel spinning with the version, backup state and
  preflight results hidden behind it. Both now abort after
  `GITHUB_TIMEOUT_MS` (15s by default), the way the WordPress fetches already do.


- Rollback could report that it had completed while restoring nothing. Any entry
  in `.update-backup` counted as a backup, and a name starting with a letter
  sorts above an ISO timestamp, so a file left in that directory was taken as the
  newest backup; every lookup inside it missed and the restore returned success.
  A backup holding none of the preserved files now fails with a message naming
  the path, and only timestamped directories are treated as backups.


- The self-updater compared pre-release tags as text, so `rc.9` outranked
  `rc.11`. A site on rc.11 could be offered rc.9 as an update, and one on rc.9
  would never be offered rc.11. Pre-release identifiers are now compared the way
  the semver spec sets out, and the spec's own ordering example is a test.


- The revalidation webhook refused ordinary post paths that merely began with
  the letters of an excluded route: `/installing-wordpress` and
  `/manager-notlari` could never be purged, which on a site about running
  WordPress are likely titles. The exclusion now names the routes and anything
  under them. `/manager`, `/manager/login`, `/install` and the API stay
  excluded, and the allowlist moved into a tested module.


- Server bundles no longer carry the test suite and the documentation. The
  updater builds its paths at runtime from `process.cwd()`, which the build's
  static analysis cannot follow, so it traced the whole project into every server
  bundle: measured on `/api/updates`, 306 files, including all 45 test files, the
  scripts and the docs markdown. `outputFileTracingExcludes` now keeps
  development-only directories out; the same route traces 254 files, with the
  tests, scripts and docs categories gone entirely and `src` untouched. The
  build's 14 warnings remain, since they describe the dynamic access itself
  rather than what is bundled.


- The setup wizard says what actually went wrong. Its connection step discarded
  the server's message and always printed "Connection failed. Check URL and
  WPGraphQL plugin." -- so someone who typed a private address, an `ftp://` URL,
  or opened `/install` on a site that was already set up was sent to look at a
  plugin that was fine. The action had been distinguishing these all along. Now
  shown verbatim, measured in a browser: `Refusing to connect to "[::1]" (private,
  loopback or link-local address)`, `Unsupported protocol "ftp:". Use http:// or
  https://`, `Could not reach 192.0.2.2:8098...`, and for an installed site
  `This site is already set up. Sign in to the manager to change the WordPress
  URL.` -- that last one replacing a bare `Unauthorized`, which was accurate and
  told the reader nothing. The old sentence remains as the fallback for a thrown
  error, which carries nothing worth showing a site owner.


- Every page advertises the feed, not just the homepage. The root layout declared
  `alternates.types` with the RSS URL, but a page's own `alternates` replaces the
  parent's instead of merging, and seven routes set `alternates: { canonical }`
  and nothing else -- so posts, pages, category and tag archives all hid a feed
  that was being served the whole time. All eight declarations now go through one
  `withFeed()` helper. Measured on a running build: the feed link is present on
  the homepage, a post and a category archive, each keeping its own canonical.


- A call-to-action or pricing plan with no link no longer ends the build. Both
  passed a possibly-absent URL straight to `next/link`, which throws on an
  undefined `href` -- and the error it raises, "Cannot destructure property 'auth'
  of 'a' as it is undefined", names neither the section nor the field, so the
  cause was invisible. Six other buttons in the same file already guarded on
  `buttonText && buttonUrl`; these two now do too. A homepage carrying all 31
  section types with no fields filled in builds and serves clean, where before it
  failed outright.


- A missing optional text field no longer takes the whole site down. The section
  renderers hand configured HTML straight to `html-react-parser`, which throws
  "First argument must be a string" on anything else -- and because this happens
  during render, one absent key ends the page. Measured: a homepage carrying a
  `cta-split` section whose `content` key was absent failed the production build
  outright, naming neither the section nor the field. All five call sites, and the
  local-page body, now treat a non-string as empty. The manager cannot produce
  this -- every section type it creates is seeded with content -- so this guards a
  hand-edited, upgraded or restored `site-config.json`, which the docs invite.
- The newsletter section no longer collects addresses and throws them away. Its
  form called `preventDefault()` and did nothing else: no endpoint in the config,
  no handler in the app, so a visitor typed an address, pressed the button, and
  nothing happened and nothing was kept. Sections now take a **Subscribe
  Endpoint** -- a provider's form endpoint or a path on this site -- and post to
  it; with none set the form is not rendered at all, which is better than asking
  for an address that goes nowhere. `javascript:`, `data:` and protocol-relative
  values are refused.
- The newsletter email field had a placeholder and no label, like the comment
  fields before it; it now carries a visually hidden one (WCAG 3.3.2).


- Slides that are not showing are hidden from everyone, not just from the eye.
  They were faded out with opacity alone, so they stayed in the accessibility
  tree and in the tab order: measured before the fix, Tab walked into the buttons
  of slides that were off screen and focus simply vanished. Inactive slides now
  carry `aria-hidden` and `inert`, and the accessibility tree holds only the slide
  on screen, following along as the slide changes.
- The slider's dot controls had no accessible name -- the tree read "button,
  button, button" with nothing to say where each led. They now read "Go to slide
  N", mark the current one with `aria-current`, and the label is editable from the
  manager.


- Motion can be stopped. The hero slider advanced itself every few seconds with
  no way to halt it and the hero video looped on its own, which WCAG 2.2.2 asks
  for a pause, stop or hide mechanism for. The slider now holds still while the
  pointer is on it or focus is inside it, and neither it nor the video starts at
  all for a reader whose system asks for less motion; a global
  `prefers-reduced-motion` rule shortens every other transition and animation to
  nothing. Measured in a browser: with the preference set the slider never leaves
  the first slide, without it the slider cycles all three, and hovering stops it
  where it is and withdrawing resumes it.


- Form fields are visible to a low-vision reader. Inputs, textareas and selects
  drew their boundary with `--border`, a hairline meant for dividers that measures
  1.27:1 against the default background -- and since a field's fill matches the
  page, that border is the only thing showing where the field is, which is what
  WCAG 1.4.11 asks 3:1 for. Controls now use a `--control-border` derived from the
  operator's own palette rather than a hard-coded grey, so it holds under any
  theme: measured 4.42:1 on the light default, 6.07:1 on a dark palette and 3.84:1
  on a mid grey one, and confirmed in a browser at 4.40:1. Dividers keep the
  hairline. A plain value precedes the `color-mix()` as a fallback.


- The comment form's three fields had no labels, only placeholders. A placeholder
  disappears as soon as someone types, a screen reader may never announce it, and
  voice control cannot target a field that has no name. Each field now has a
  visually hidden `<label>` tied to it, so the form looks unchanged and the fields
  have accessible names. Measured on a built site: three unlabelled fields before,
  none after.
- Every public page now starts with a "Skip to content" link, the first thing a
  Tab reaches, visible once focused and pointing at the page's `<main>`. Without
  it a keyboard user tabbed the whole navigation on every page before reaching the
  content (WCAG 2.4.1). It lives in `Header` rather than the layout, because the
  layout also wraps the manager, where the target does not exist.
- The comment form's submit button, its submitting state and its success and
  error messages were English whatever the site's language, as was the new skip
  link. All six now read from `uiStrings`.


- Comment replies are shown under the comment they answer. The query has always
  asked WordPress for `parentId` -- it is in the fragment, the type and the payload
  of every post page -- but nothing read it, so comments rendered as one flat list
  in date order. Measured in a browser on a post with two top-level comments and
  three replies: the second reply to the first comment appeared below the *second*
  comment, reading as though it answered that one, and the reply-to-a-reply
  trailed at the end detached from both. Replies now nest, indented by depth (to a
  cap of four), and each names the comment it answers so the thread survives for a
  reader who cannot see the indent. A reply whose parent is missing from the first
  100 comments is still shown rather than dropped, and a looping parent chain
  cannot hang the render.
- The comment count heading ("5 Comments") was English whatever the site's
  language. It now reads from `uiStrings` like the rest of the interface.


- Custom code pasted into the manager's head/body boxes now runs even when the
  snippet wraps its `<script>` in another element. Only top-level scripts were
  re-created, so `<div><script>...</script></div>` was inserted into the page and
  sat there inert -- with no error and no console message, because the markup
  itself did appear. Scripts are now revived at any depth; verified in a browser
  for one- and two-level wrappers, with `<noscript>` left intact and no duplicates
  after client-side navigation.


- The video section embedded whatever a link's text contained. It decided the
  provider with `videoUrl.includes('youtube.com')`, so
  `https://evil.example/?youtube.com` was treated as a YouTube link and placed in
  an `<iframe>` with autoplay, clipboard-write and sensor permissions. The new
  `parseVideoEmbed()` matches the hostname exactly and rebuilds the embed URL from
  the extracted id, which also fixes `watch?v=ABC&t=30` -- the old string
  replacement produced `embed/ABC&t=30`, running the id into the query string.
  A link that is neither embeddable nor an http(s) media URL now renders nothing
  instead of a `<video>` pointing at a `data:` document.


- **The administrator's password hash was served in the HTML of every public
  page.** `Header` is a client component and received the whole site
  configuration, so Next.js serialised `auth.passwordHash` -- and
  `auth.sessionSecret` where one was set -- into the RSC payload of the homepage,
  every post, every category and tag, search and the 404. Configurations now
  reach client components only through `toPublicConfig()`, whose type makes a
  config that still carries `auth` fail to compile; `getConfig()` in actions.ts
  uses the same function. Measured before and after on a production build with
  both fields set.
- The reading-time label was English on every listing page. `PostCard` has taken
  a translatable label all along and the related-posts list passes one, but
  `PostGrid` never accepted it, so every card rendered through a grid showed the
  English default. Threaded through all six grid call sites, with a new
  `readStory` key for the overlay card's link.


- A homepage served more than one `<h1>`. Every hero type rendered one
  unconditionally, and the hero slider rendered one per slide -- all of them in
  the document at once, since inactive slides are hidden with CSS rather than
  removed. A hero plus a three-slide slider measured four. The page's single
  `<h1>` now belongs to the first hero section the operator placed, and in a
  slider to its first slide; the rest render `<h2>` with the same styling, so
  nothing looks different. Measured: four became one, and a homepage whose only
  section is a slider still has exactly one.
- The footer's two widget headings were `<h4>` directly after the page's `<h2>`
  sections, skipping a level, and one of them ("Top Categories") was hardcoded
  English. Both are `<h3>` now, and the heading reads from the new
  `topCategories` key.


- Four strings on public pages were English in the markup whatever language the
  site was set to, while the translation system they belong to was working around
  them: the comment form's heading and its "no comments yet" line, and the empty
  state of a category, which existed twice -- once in `CategoryTemplate` and once
  in the `/category/[slug]` route, where `strings` was already in scope and in use
  one line above. `commentFormTitle` and `commentsEmpty` are new keys, editable
  from the manager like the rest; the category states use the `noPostsFound` and
  `noPostsInCategory` keys that already existed. Measured with Turkish strings
  configured: all four render in Turkish with no English left on either page, and
  with `uiStrings` removed they fall back to the English defaults.


- A contact form submission was relayed to WordPress with no bound on its size
  or field count. `submitCF7Action` needs no credentials, and neither it nor
  `submitContactForm7` limited anything: measured against a mock that logs what
  it receives, a body carrying one 2 MiB field and 200 invented fields was
  forwarded in full -- 2,136,713 bytes -- and reported success, making the site a
  relay for pushing volume at the operator's own WordPress. The action now checks
  a total size, a field count and a per-field size first, and says which limit
  was reached. Contact Form 7 still decides what the form's own fields mean,
  since only the operator knows that; an attachment is allowed past the per-field
  ceiling because the total is what bounds it. Measured after: an ordinary
  submission relays 376 bytes and succeeds, the payload above is refused.


- Every ad slot reserved 90px of space regardless of the size it declared, so an
  ad taller than that pushed the page down as it filled. `AdSlot` has carried a
  `size` field ("728x90", "300x250") all along; `AdUnit` ignored it. Measured in
  a browser with a 300x250 unit in the header and before the post content:
  cumulative layout shift 0.0901 on the homepage and 0.0927 on a post, one shift
  each, against 0 with no ads -- just inside Google's 0.1 threshold for a single
  ad, and outside it for anything taller or a second slot on the same screen. The
  box now reserves the slot's own height: same ads, CLS 0 on both pages. A slot
  whose size is "Responsive" has no height to reserve and keeps the 90px
  fallback, and an inactive slot still renders nothing at all.


- The menu editor accepted link targets that cannot work. A `javascript:` or
  `data:` URL typed into a menu item was stored and rendered in the header as an
  ordinary link; measured on a running build, React rewrote the first into a
  throwing stub and the browser refused the second outright, so neither is a way
  in -- but both leave a normal-looking navigation link that does nothing, saved
  without a word. `updateSettings` now refuses a menu whose items cannot be
  followed, naming each one, and the stored menu is left as it was. Relative
  paths, anchors, queries, schemeless words and http/https/mailto/tel are all
  accepted, matching the policy already used for links in comments.


- The admin login page and the setup wizard asked search engines to index them.
  `manager/page.tsx` carried `robots: { index: false }`, but
  `manager/login/page.tsx` is a client component and cannot export metadata, and
  `install/page.tsx` had none, so both inherited the site-wide default and served
  `<meta name="robots" content="index, follow">`. robots.txt disallows both
  paths, which stops a well-behaved crawler fetching them, but a disallowed URL
  can still be indexed from an external link. A new `app/manager/layout.tsx`
  declares the rule once for everything under /manager, login included, and the
  install route declares its own. Measured after: /manager, /manager/login and
  /install all `noindex, nofollow`; /search unchanged at `noindex, follow`; posts
  and the homepage unchanged at `index, follow`.


- Writing a page in the manager and pressing the obvious save button stored
  nothing. The Pages tab renders its own "Save Page" button, but the global
  "Save Changes" bar -- which saves the site config and knows nothing about
  locally authored pages -- was rendered underneath it at the same time. Pressing
  the config one reported "Settings saved" and silently discarded the page;
  measured with the page file still holding zero records afterwards. The save bar
  is no longer rendered on that tab, as it already was not on Dashboard, Updates,
  Help and Security.


- The manager was unusable while WordPress was unreachable -- which is when an
  operator most needs it, since the WordPress URL is edited there. `loadConfig`
  awaited `analyzeWPSite` before clearing its loading flag, and that flag gates
  the entire interface, so a wedged WordPress meant a bare spinner with no text
  on the page at all. Measured in a browser: nothing visible at 2s or 8s, the
  interface appearing only once the 15s request timeout expired. The config
  itself comes off local disk, so the interface now paints immediately and the
  stats panel fetches separately, with its own state: measured at 377 characters
  of visible interface 2s after load. The three counts also say what they are
  doing rather than sitting silently at zero -- *Reading counts from
  WordPress...* while it is tried, and an explanation naming the General tab if
  it never answers.


- Every push to the repository recorded a failed check. The
  "Apply repository metadata" workflow asked for `administration: write`, which
  is not a permission `GITHUB_TOKEN` can be granted, so Actions rejected the file
  before it could start -- and that rejection is recorded against the pushed
  commit, even though the workflow is dispatch-only and never ran. CI and CodeQL
  were green beside it the whole time. The invalid scope is gone, and the job now
  requires `REPO_ADMIN_TOKEN` explicitly instead of falling back to a built-in
  token that cannot change repository settings at all.


- Comment submission had no server-side validation or size limit. `postCommentAction`
  is a server action, so it is a public endpoint any visitor can call directly --
  the form's `required` and `type="email"` constrain nothing there -- and it
  forwarded content, author, email, url, postId and parentId straight to
  WordPress whatever their size or shape. Submissions are now checked and
  trimmed first: a comment is at most 10,000 characters, a name 100, an email
  254 and in a shape that can be an address, a website must be http(s), the post
  id must be a positive integer, and empty or whitespace-only content is
  refused. The form carries the same limits so a visitor sees the cap rather
  than a rejection. WordPress still applies its own rules afterwards.


- **A damaged `site-config.json` opened the installer.** A parse failure was
  logged and then ignored, leaving the defaults -- which carry
  `installed: false` -- so a half-written config looked like a site that had
  never been installed. Measured by truncating the file: every page answered 200
  with the not-configured screen and `/install` offered *Set up your site*, which
  would have written a new administrator account over the live configuration.
  The re-install guard read the same false `installed` flag and so never fired.
  A parse failure is now recorded and distinguished from an absent file: the
  install action refuses, the install page explains instead of offering the
  wizard, and a later successful read clears the state without a restart.
- Config and local-page writes are now atomic (temp file, fsync, rename), so an
  interrupted save cannot leave the truncated file that made the above
  reachable. `fs.writeFileSync` truncates before it fills.


- Renaming the category base produced a second URL for every archive instead of
  moving it. `/category/[slug]` is a dedicated route and ignored
  `seo.categoryBase`, so with the base set to `konu` both `/konu/architecture`
  and `/category/architecture` answered 200 and each declared *itself* canonical
  -- competing rather than consolidating, with only the first in the sitemap.
  The built-in path now answers a permanent redirect to the configured base, so
  links published under the old base keep working and the content has one URL.
  With the default base, or none, the route still serves directly: measured at
  200 with zero redirects in both cases.
- The automatic menu, built from the top categories when no menu is configured,
  hardcoded `/category/`. On a site with a renamed base every one of its links
  pointed at the duplicate; it now uses the configured base.


- A relative image URL from WordPress was resolved against the front end instead
  of WordPress. WPGraphQL does not promise an absolute `sourceUrl`, and a
  root-relative one is valid for `next/image` -- which is the trap, because it
  resolves against this app's origin. Measured with a mock returning
  `/wp-content/uploads/goreli.jpg`: the page requested
  `/_next/image?url=%2Fwp-content%2Fuploads%2Fgoreli.jpg` and got 404, while the
  same path on the WordPress origin answered 200. The same value reached
  `og:image` and the JSON-LD `image`, so crawlers and social previews were given
  a URL that does not exist. Featured images are now resolved against the
  WordPress origin in `normalisePost`/`normalisePage`, so every consumer gets an
  absolute URL.


- An unreachable WordPress made `sitemap.xml` tell Google the site had shrunk to
  its homepage. Every content type is fetched with `Promise.allSettled`, so a
  total outage was logged four times and then served as HTTP 200 with a single
  URL -- and a successful sitemap is taken at face value, so the missing URLs
  leave the crawl queue. Measured against a WordPress that accepts connections
  and never answers: 200, one URL, after the 15s timeout. The route now serves
  the last sitemap it built for the origin if it has one (stale timestamps on
  real URLs beat both), and otherwise fails, so crawlers retry and keep the
  previous copy. `/rss.xml` already answered 503 in this situation.


- **Stored XSS through comments.** Comment content, which is written by
  visitors, was injected with `dangerouslySetInnerHTML`. It arrives in the
  server-rendered document rather than through client-side innerHTML, so a
  `<script>` tag in it executed; measured in a browser, both `<script>` and
  `<img onerror>` ran. WordPress normally sanitises comments on the way in, but
  the front end no longer depends on the CMS for whether code runs on its own
  origin -- the origin the manager's session belongs to. Comment HTML is now
  parsed and rebuilt against an allowlist of tags and attributes, with
  `javascript:` and `data:` links removed and surviving links marked
  `nofollow ugc noopener noreferrer`. Post and page content is unaffected: it is
  written by the site's own editors. See SECURITY.md.


- `uiStrings.share` was editable and labelled nothing: `getShareUrls` was
  written, complete and exported, and no component used it, so posts had no
  share links. A post now carries a share row built from that helper -- X,
  Facebook, LinkedIn and WhatsApp as plain links, no JavaScript, each with
  `rel="noopener noreferrer nofollow"` and an accessible name. This was the
  last of the dead config keys found by the sweep.


- Post cards linked to a 404 on any WordPress whose permalinks are not plain
  post names. `PostCard` preferred WordPress's own `uri`, which on a dated
  structure is `/2026/03/04/a-post/` -- a path this app does not serve. The
  menu editor's page picker offered the same URLs for operators to put in
  menus. Both now use `/<slug>`, which is what the route, the sitemap and the
  canonical have always used, and `tests/link-targets.test.ts` fails if a link
  is built from `uri` again.
- The top bar's link label and URL were editable in the manager and the bar
  rendered neither, so what an operator typed went nowhere. The bar now shows
  the link when both are set.
- `uiStrings.readMore` was offered and never rendered: the whole post card is a
  link, so there is no read-more element to label. The string is gone rather
  than offered and ignored. `SiteConfig.uiStrings` also repeated the key list a
  third time; it now refers to the one in `ui-strings.ts`.


- Every post was served at unlimited URLs. The catch-all route resolves a post
  by the last path segment, so `/blog/a-post`, `/2026/03/04/a-post` and
  `/a/b/c/d/e/a-post` all returned 200 with the post's content. The canonical
  tag pointed at the clean URL, so Google would consolidate them, but each was
  still a 200 spending crawl budget, and anyone could mint indexable URLs for a
  site by linking them. The route now serves only the shapes it supports -- one
  segment for a post or page, two for an archive under the configured category
  or tag base -- and returns 404 for the rest. Verified: the post, the category
  and the tag archive answer 200, every URL in sitemap.xml answers 200, and
  each prefixed form answers 404.
- The SEO tab's permalink-structure radios offered WordPress's "Post name",
  "Day and name" and "Month and name" structures and changed nothing; with the
  fix above, a dated structure would promise URLs that correctly 404. The
  control, the `seo.urlStructure` field and its default are gone, replaced by a
  note saying posts are served at `/<slug>`. `categoryBase` and `tagBase` are
  honoured and stay.


- The homepage's contact section rendered a form that was wired to nothing. A
  visitor could fill in their name, email and message, press Send Message, and
  no request was made, no error shown and nothing acknowledged -- the message
  was silently discarded. The code said as much: "Placeholder form since we
  don't have backend logic for it yet". Contact Form 7 was already integrated,
  the server action already existed and `ContactForm7` already worked; the
  section just never used them. It now renders the real form when the section
  carries a form ID, and no form at all without one, so nothing invites a
  visitor to type into a dead field. The ID is editable in the section editor.


- A site set to another language still showed visitors English. The comment
  form's placeholders, the empty-state text in the footer and category tabs,
  and the header's accessibility labels were all hardcoded in their components
  rather than read from `uiStrings`. Eight strings were added and wired, so the
  public site reads in the configured language throughout.
- The manager's Languages tab edited twelve strings while the site read
  thirteen, because the tab listed its fields by hand. It now derives them from
  `UI_STRING_DEFAULTS` through a label map typed against those defaults, so the
  two cannot drift: the tab shows twenty-one fields, 128 lines of repeated
  markup are gone, and a string added to the defaults is editable immediately.


- The manager's update said only "Update completed successfully!" after setting
  the operator's uncommitted work aside with `git stash`, so customised code
  looked lost. The message now says where it went and how to take a file back,
  and the pre-flight warning no longer claims those changes "may be lost" when
  they are stashed. Verified by running a real update against a local origin:
  the upstream commit arrived, site-config.json and src/data survived, and the
  edit came back with `git checkout stash@{0} -- <file>`.


- A homepage section whose config was missing a field crashed the entire page,
  and with it the production build. Four separate instances: `section.categories
  .map()` in `page.tsx`, `section.categories[0]` and a second `.map` in the
  category-tabs renderer, `section.alignment.charAt()` in the hero, and
  `section.videoUrl.includes()` plus `section.aspectRatio.replace()` in the
  video section. Measured: with all 31 section types configured, `npm run build`
  exited non-zero with `Error occurred prerendering page "/"`. Every array and
  string a section reads is now guarded, `tests/section-guards.test.ts` fails if
  the pattern returns, and the same config now builds clean and renders all 31.
  A wrong type was the same story: a field given a string where a list belongs
  survived the `?? []` guard and threw `.map is not a function`, so the guards
  now go through `asArray`, which keeps only an actual array.


- A site built with this project shipped someone else's social profiles. The
  default `socialLinks` were `https://twitter.com`, `https://facebook.com` and
  `https://instagram.com` -- the bare sites, not anybody's profile. The header
  linked visitors to them, and `buildOrganizationSchema` published them as the
  organisation's `sameAs`, which tells Google the brand is also those three
  domains. The default is now empty, so no icons render and `sameAs` is omitted
  until the operator adds their own.
- The homepage's primary button linked to `/contact`, which a fresh install
  does not have: a 404 as the site's main call to action. The default URL is
  empty and the header renders the button only when there is somewhere to go.
- The top bar announced "New features available! Explore now." on every new
  site, from both the config default and a hardcoded fallback. Both are empty
  now, and the bar renders only when there is status text or a social link to
  show.


- The contact form showed visitors WordPress's internals in the same way. With
  the Contact Form 7 route missing, a visitor read "No route was found matching
  the URL and request method"; with WordPress returning an error page, they read
  "Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON". Neither is
  something a visitor can act on. Contact Form 7's own messages still reach
  them, identified by the status field the plugin always sends; anything else
  becomes one sentence and the detail is logged. The response status was never
  checked at all, so a 404 from the REST router was treated as the plugin
  answering.


- `npm test` could exit 0 while a suite had failed. When the error is thrown
  inside a `describe` callback rather than inside a test, Node's runner reports
  `not ok ... type: 'suite'` but counts `# fail 0` and exits 0, and the tests
  registered in that callback never run. CI runs `npm test` and trusts its exit
  code, so a contributor could push a file like that and watch the checks go
  green. The suite now runs through a wrapper that fails when the runner
  reports a failure it did not count. An ordinary failing assertion and a file
  that throws while loading already exited 1 and still do.


- The comment form showed visitors the inside of the WordPress install when a
  submission failed. `createComment` returned `error.message` as the message,
  and `graphql-request` puts the whole exchange there. Measured against a
  WordPress returning 500: any visitor who submitted a comment was shown the
  mutation name and its variables (`commentOn`, `authorEmail`), the response
  body, the server path `/var/www/wp-content/plugins/...`, the plugin's name
  and a PHP line number. WordPress's own validation text, such as "Duplicate
  comment detected", still reaches the visitor -- the form would be useless
  otherwise -- but anything carrying a query, a response body or a path is
  replaced with a sentence, and the detail is logged for the operator.


- The two buttons on the installer's final screen navigated with `router.push`
  instead of being links, so neither could be opened in a new tab or middle
  clicked, and a screen reader announced them as buttons. "View Site" also
  carried an external-link icon while navigating in place; it is now a real
  link that opens a new tab, matching the icon, and "Open Manager" is a `Link`.


- Eight controls in the manager had no accessible name, all of them in rows
  that only exist after the operator adds something: the Label and URL fields
  of a menu item (primary, footer and sub-items), and the four plugin toggles
  on Integrations, whose wrapping label holds only a slider and no text. A
  screen reader announced them as bare text boxes and check boxes. The earlier
  sweep of the manager's labels measured only the fields visible at the time,
  so it never saw these.


- Publishing a page from the manager left it 404 at its own URL, and restarting
  the server did not clear it. Three `revalidatePath` calls passed `'/[slug]'`,
  a route this app does not have -- the route file is `src/app/[...slug]`. Next
  reads that argument as the route path inside `app`, and a path matching no
  route does nothing at all: no error, no warning. Saving and deleting a local
  page and the WordPress revalidation webhook were all affected. A test now
  checks that every route-scoped `revalidatePath` names a directory that
  exists.


- The admin password could not be changed from the manager at all. `getConfig`
  strips `auth` before returning -- correctly, since it carries the password
  hash and the session signing secret -- but the credentials form read the
  current username from `cfg.auth?.username`, which is therefore always
  undefined. The field it fills is `required`, so the form failed browser
  validation on every submit: no request, no message, nothing. Both halves came
  in the same commit, so the feature never worked. A narrow `getAdminUsername`
  action, behind the manager session and returning only the username, replaces
  that read.
- `updateAdminCredentials` wrote an empty username as-is, which would lock the
  operator out of their own manager with no way back but editing the config by
  hand. It is refused before anything is written.


- The Security tab rendered the credential form twice. `<SecurityTab />` was
  mounted in two places with the same condition, one of them outside the tab
  content container, so opening it showed two "ADMIN CREDENTIALS" headings, two
  username fields and two Update Credentials buttons -- two component instances
  with separate state, where filling in one and submitting the other does
  nothing. Only the Security tab was affected; Languages and Help also have
  several conditions but render distinct sections.


- A failed save in the manager reported success. `updateSettings` signals a
  refusal by returning `{ success: false }` rather than throwing, and the
  handler discarded the result and showed the success toast either way. Proved
  it by making the config file unwritable: the manager answered "Changes saved
  successfully!" and logged nothing. The same shape was in three more places --
  clearing the cache, saving a local page, and syncing with WordPress, which
  showed nothing at all on failure. Saving a page matters most: `saveLocalPage`
  returns "Unauthorized" when the session has expired, so an operator who left
  the tab open lost the page they had just written while being told it was
  stored. All four now report what happened, errors stay on screen until the
  next attempt, and the page editor stays open when the save is refused.
- `analyzeWPSite` swallowed both of its failures, so the Sync button answered an
  unreachable WordPress by stopping its spinner. It returns the same
  one-sentence classification the installer shows.


- `npm test` printed 44 lines of `MODULE_TYPELESS_PACKAGE_JSON` warnings, one
  per test file, telling the reader to add `"type": "module"` -- which a Next
  project cannot do lightly. The test scripts now silence that one warning by
  name, leaving every other warning visible. Zero warning lines now.


- The updater built two git commands by string interpolation and ran them
  through a shell. One of the values is read out of the backup directory on
  disk, so a truncated or hand-edited `git-commit.txt` became part of a command
  rather than failing the restore. Both calls use `execFileSync` with an
  argument list now -- no shell at all -- and the commit id is checked against
  `isCommitId` first, which is exported and tested.


- The homepage and every post and page were served `no-store`, so nothing --
  browser, CDN or back/forward cache -- could keep a copy of the two page types
  a blog serves most. The homepage declared `force-dynamic` and `revalidate = 60`
  together, which contradict each other, and the catch-all route declared
  neither. They now answer `s-maxage=60` and `s-maxage=300` with
  `stale-while-revalidate`, and publishing still updates them at once through
  the existing revalidation webhook, which was tested end to end.


- The installer and the manager login rendered no landmark elements at all --
  no `main`, no `header`, no `footer` -- because they sit outside the site
  layout. Lighthouse reported "Document does not have a main landmark" on the
  login, and a screen-reader user had nothing to jump to on the first page a new
  operator ever sees. Both wrap their content in `main` now and score 100.
- Removed an unused `listBackups` import in `src/lib/actions.ts`, the one lint
  warning in the project. The function itself stays part of the updater's API.


- The manager's settings tabs could not be reached with a keyboard at all. The
  navigation was a list of `<li>` elements carrying an `onClick`, with no
  `tabindex` and no role, so 25 presses of Tab cycled through the whole manager
  without ever landing on General, Security or any other tab: an operator who
  cannot use a mouse could change nothing outside the landing tab. They are
  buttons now, and the open one carries `aria-current`.
- 134 labels in the manager's own forms were plain text beside their field
  rather than bound to it, so no field could be reached by its label and
  clicking a label did nothing. Each is now paired through `useId`, which keeps
  the ids unique in the lists that repeat; the theme colour rows, where a swatch
  and a hex field share one label, name each control separately. Measured across
  eight tabs afterwards: 74 visible fields, none unlabelled, no duplicate ids.


- No form field in the installer or the manager login had an `id`, a `name` or a
  label associated with it. The visible "Username" and "Password" text was plain
  text beside the field, so the accessibility tree named each field by its
  placeholder -- which is the last resort in the name computation and disappears
  as soon as the operator types -- `getByLabel("Password")` matched nothing, and
  clicking a label did not focus its field. Without `name` and `autocomplete`, a
  password manager could not reliably fill or save the manager login either.
  Both forms now pair `htmlFor` with `id` and carry `name` and `autocomplete`.


- Comment dates were formatted with `toLocaleDateString()` and no locale, so
  the browser's own locale decided: the same comment read 06.01.2026 in Turkish,
  1/6/2026 in US English and 6.1.2026 in German, on a page whose post date said
  "January 5, 2026" to everyone. They go through `formatDate` now, like every
  other date on the site, and an unparseable one is blank rather than the words
  "Invalid Date".
- `formatDate(null)` returned "January 1, 1970", because `new Date(null)` is the
  epoch rather than an invalid date. Posts are normalised before they reach it,
  but comment dates are not, and a comment with no date is an ordinary case.
- A comment whose content is null -- WPGraphQL types it as nullable -- rendered
  as an empty bubble with an author and a date above it. It renders nothing now.


- Theme colours were interpolated into a `<style>` element with no validation,
  so a palette value could close the element, open a `<script>` and run it --
  measured, with the flag read back out of `window`. Only an authenticated
  manager writes the palette and an administrator can already inject code
  deliberately, so this is not an escalation; it matters because any other way
  a value arrives (an imported theme, a restored backup, a stolen session) became
  script running for every visitor. Values are now validated by `safeCssColor`,
  and one that is not a colour is dropped so the stylesheet's default applies.


- `/api/search`, which is public and unauthenticated, returned the upstream
  error message to the caller. Against a WordPress with no WPGraphQL that was
  around 1,900 characters containing the upstream status, WordPress's own HTML
  body and the complete GraphQL query -- the shape of the backend schema, handed
  to anyone who asked; a PHP fatal error upstream would have added filesystem
  paths. It now answers a fixed sentence and 503, with the actionable detail in
  the server log. `/api/revalidate` answers generically too, though its caller
  holds the shared secret.


- The installer reported connection failures by handing `graphql-request`'s
  own message to the UI, which contains the response status, headers, body and
  the full query. Against four broken WordPress sites that was 342, 533, 55 and
  306 characters, and in three of the four the cause never appeared at all: a
  WordPress without WPGraphQL reported a JSON dump containing its own 404 page,
  with the words "WPGraphQL" and "plugin" nowhere in it. An unreachable host --
  the commonest failure of all -- said only "fetch failed", because Node's
  fetch hides the reason on `error.cause`.
- A throw inside `generateMetadata` is not caught by `error.tsx`; Next renders
  its own error shell. The catch-all route made four remote calls there, so a
  WordPress that was down produced an unbranded screen whatever the error page
  looked like. Metadata degrades to a `noindex` stub now and lets the page
  component be the one that throws.


- A post with a null or missing `content` answered HTTP 500. WPGraphQL declares
  `title`, `content`, `excerpt` and `date` as nullable Strings and returns null
  for them in practice, while `WPPost` and `WPPage` declare them as `string` and
  the fetchers cast the response to those types -- so `addHeadingIds` was handed
  null and threw during render, taking the whole public URL with it. The fetch
  boundary normalises those fields now, which makes the declared types true for
  every consumer at once instead of teaching each one to re-check.
- An unparseable or empty post date rendered as the literal text
  "Invalid Date", on the post page and in every card on the homepage.
  `formatDate` returns an empty string for a date it cannot parse.
- A post with an empty title produced the browser tab title "| Site Name" --
  the root layout's `%s | <site>` template applied to nothing. Such a page is
  now titled with the site name alone.


- Changing the WordPress URL in the manager broke every image on the site until
  someone restarted the server. `next start` evaluates `next.config.ts` once, at
  startup, and the optimizer enforces that host list for the life of the
  process, while the root layout re-read the list on every request -- so the app
  rendered `next/image` for a host the optimizer still refused, and each request
  came back 400. The server-side list is frozen at module load now, matching
  what the optimizer actually enforces: after a host change the images render
  unoptimized rather than breaking, and a restart resumes optimization.
- Relative imports inside `src/lib` now carry their `.ts` extension, all 21 of
  them. `tsc` and the bundler resolve the extensionless form, but Node's native
  type stripping does not, so any module reached from one of them could not be
  loaded by a test -- which is how `image-hosts.server.ts` had gone untested.


- Unreadable text in the manager. Six hint paragraphs rendered near-black on
  the near-black panel (1.07:1) because the module rule meant for them was
  `.formGroup .hint`, which CSS Modules hashes on both names while the markup
  writes the global class `hint` -- so the rule matched nothing and the
  paragraphs fell through to the public theme's light-mode colour. The Help
  tab's navigation and step badges were pure black on pure black (1.00:1)
  because they referenced `--manager-text`, `--manager-bg-alt` and
  `--manager-desc`, none of which are defined; an undefined `var()` makes the
  declaration invalid. Every manager token is now defined and used.
- Accent-coloured text in the manager measured 4.35:1 on cards and 4.15:1 on
  section headers. The one token had to serve both accent text and button
  backgrounds, and no single value passes AA in both directions, so accent text
  now has its own token at 6.13:1.
- Two links in the manager pointed at `github.com/Turkeyseo/headless-wordpress`,
  which does not exist -- the repository has no hyphen -- so both answered 404.
- `scripts/check-contrast.mjs` ignored alpha, reading
  `rgba(0, 212, 123, 0.1)` as opaque and reporting 1.00:1 on a badge that is
  bright green on near-black. Translucent layers are composited now, for both
  background and text.


- The manager's uppercase labels were cased by the site's language. The
  document language comes from the site config, so on a Turkish site the
  browser applied Turkish casing to the manager's hardcoded English chrome and
  `text-transform: uppercase` produced "CATEGORİES" and "ACTİONS". The manager
  root is now marked `lang="en"`, which covers all twenty-seven labels and any
  added later. Uppercase labels on the public site are unaffected and should not
  be: those are category names and operator-authored headings, which belong in
  the site's own language.


- Three settings the site honours had no field in any screen: `footerText`,
  which the footer renders, and `homeTemplate` and `homeCategory`, which decide
  how the homepage is laid out and which category it draws from. The type
  declared them and the server action allowed them, so the only way to change
  them was to hand-edit `site-config.json` -- the file the docs tell operators
  to keep out of version control. They are on the General tab now.


- `robots.txt` emitted a malformed `Host` directive. Next writes that field
  verbatim, and the directive takes a bare hostname, so the app published
  `Host: https://example.com`. Google has never documented it and Yandex's
  current robots.txt documentation no longer lists it, so the line is gone
  rather than corrected.
- A `NEXT_PUBLIC_SITE_URL` with a path was silently reduced to its origin. The
  app sets no `basePath`, so a site configured at `https://example.com/blog`
  built every canonical tag, sitemap entry and feed link from
  `https://example.com` without saying so. It now logs a warning once, and
  `.env.example` states the behaviour.


- One `&` in a slug made the whole sitemap invalid. Next writes sitemap entries
  with no escaping -- `content += `<loc>${item.url}</loc>`` in
  `resolve-route-data.js` -- so a post slugged `kahve-&-cay` produced a document
  an XML parser rejects, and a crawler that rejects a sitemap rejects every URL
  in it. Slugs and the category/tag bases are now percent-encoded, which is what
  the RSS feed has always done with the same values. Measured against the
  running production server before and after.


- One stray control character killed the whole RSS feed. XML 1.0 forbids most
  control characters anywhere in a document, CDATA included, so a post carrying
  a U+0000 or U+0008 -- what content pasted from a word processor or migrated
  out of an old database tends to hold -- made the feed not well-formed and a
  reader rejected every item in it, not just that post. Verified against a real
  XML parser before and after. Lone surrogates are dropped for the same reason.


- Text containing a bare `<` lost content. The HTML-to-text scanner treated
  every `<` as a tag start, so `Fiyat 5 < 10 ve 3 > 1` came out as
  `Fiyat 5 1`, and with no `>` after the `<` the entire remainder of the
  document was dropped -- one stray angle bracket emptied an excerpt, a meta
  description and a reading time together. A `<` now opens a tag only when a
  name, a solidus or a markup declaration follows it, as in the HTML tokenizer.
- CDATA sections leaked their contents, which the scanner's own comment said
  they did not.


- Meta descriptions could contain script source. `toPlainText` in
  `src/lib/seo.ts` stripped tags with a `<[^>]*>` regex, so a post carrying an
  inline `<script>` or `<style>` had that body placed in
  `<meta name="description">` -- the text a search engine shows. It now uses
  the `stripHtml` scanner, which does not decode entities, so the single-pass
  decode after it still runs exactly once.


- Reading time counted markup as prose. `calculateReadingTime` stripped tags
  with a regex, so the body of a `<script>` or `<style>` block was words: a
  200-word post carrying an embed reported 9 minutes. It now uses the
  `stripHtml` scanner already in the same file.
- Reading time was one minute over on whole multiples of the rate. Splitting on
  whitespace without filtering counted the empty string after a trailing space,
  and WordPress content has newlines between blocks, so a 200-word post read
  "2 min". Empty content reported one minute and now reports none.
- The reading-time label was hardcoded in two places and configurable in a
  third: `PostCard` printed English "min", the post template printed Turkish
  "dk okuma", and only the third site used `strings.readingTime`. All three now
  use the configured string.


- `processContentForGalleries` was not idempotent. Its double-wrap guard tested
  whether the *match* contained the wrapper class, but the pattern matches the
  run of paragraphs and the wrapper sits outside it, so the check could never
  fire and re-processing nested one gallery inside another. A negative
  lookbehind now does the job the guard was written for.


- Seven WCAG AA contrast failures on the install wizard and the manager login
  screen -- the first two pages an operator sees, and the two never audited.
  Hint text at 3.4:1, the page footer at 2.8:1, the wizard's step indicator at
  3.0:1 and its labels at 3.4:1, and the login screen's back link at 3.3:1, all
  against a 4.5:1 requirement. The WPGraphQL link in the hint text was also
  distinguishable from the paragraph around it by colour alone, at 1.3:1, and is
  now underlined.


- Twelve class names were referenced from components with no rule behind them,
  so `styles.x` was `undefined` and the elements rendered unstyled. The manager
  carried the standard toggle-switch markup at two places with no CSS for it, so
  the control appeared as a bare checkbox beside an empty span; public sections
  lost their subtitle, contact heading and no-photo member placeholder styling,
  and the `<hr>` divider kept the browser's default border on all four sides.
  Each new rule is derived from its established sibling in the same stylesheet.
  Three further references were dead rather than missing -- a grid child and two
  fully inline-styled elements -- and were removed instead of invented for.


- The SSRF guard refused public addresses. The reserved-range check tested
  `a === 192 && b === 0`, which is `192.0.0.0/16` -- 65,536 addresses -- while
  its comment, and the intent, named `192.0.0.0/24`. Everything in `192.0.x.x`
  outside the two reserved `/24`s is public, routable space, so a WordPress
  site hosted there was rejected as if it sat on a private network. The check
  now compares the third octet as well.


- Tag archives told search engines not to index them. The catch-all route
  serves `/<tagBase>/<slug>` and rendered the posts correctly, but
  `generateMetadata` had no branch for it, so the page reported the
  `Not Found` title, `noindex, nofollow` and a canonical pointing at the site
  root -- while `sitemap.xml` advertised the very same URLs. Archive metadata
  is now resolved first, mirroring the renderer, for both the tag base and a
  custom category base. (The default `/category/<slug>` was unaffected; it has
  its own route with its own metadata.)
- An unknown tag or category under those bases answered HTTP 200 with a
  "not found" body -- a soft 404, which Search Console records as such. Both
  branches now call `notFound()`, as the dedicated category route already did.


- Config merging refuses `__proto__`, `constructor` and `prototype` as keys.
  `JSON.parse` creates a real own property for `__proto__`, so an update parsed
  from a request body could carry one, and assigning it with bracket notation
  retargets the merged object's prototype instead of storing a value -- on the
  object that is then written to `site-config.json`.


- The public search endpoint put no bound on its page size. `GET /api/search`
  read `limit` with a bare `parseInt` and handed the result to WordPress, so
  `?limit=99999` asked the origin to assemble 99999 posts for one anonymous
  request, and a non-numeric or negative value reached the GraphQL query as
  `null` or a negative number. The page size is now clamped to 50, junk falls
  back to 10, and a query longer than 200 characters is refused with 400.


- The WordPress revalidation webhook was broken for its only intended caller.
  `POST /api/revalidate` verified the shared secret and then called the
  `revalidateContent` server action, which requires a manager session -- so a
  request carrying the correct secret was answered with HTTP 500
  `{"error":"Unauthorized"}`, and a headless site never refreshed when its
  content changed. The revalidation work now lives in `src/lib/revalidate.ts`
  with no authorisation of its own, and each entry point applies the check that
  suits it: a manager session for the dashboard action, the shared secret for
  the webhook.


- Locally authored pages were served with `noindex, nofollow` and the title
  "Not Found". `generateMetadata` resolved posts and WordPress pages but never
  local ones, so every page written in the manager fell through to the
  not-found fallback: search engines were told explicitly not to index it, the
  description was the generic site blurb, and the canonical URL pointed at the
  site root rather than the page. The page's own `seo.title` and
  `seo.description` were ignored entirely. Local pages are now resolved first,
  matching the precedence the renderer already used, so a local page sharing a
  slug with a post is described from the same source it is rendered from.
- Published local pages are now listed in `sitemap.xml`. They are served by
  this app rather than WordPress, so nothing else announced them. Drafts stay
  out, since listing a URL that answers 404 is worse than omitting it.


- Pages saved as drafts were served to the public. The slug lookup in the
  catch-all route matched on `slug` alone and never read `status`, so a page
  saved as a draft in the manager was reachable at its URL and rendered in
  full. Only published pages are served now; a draft slug 404s.
- `getLocalPages` was an unguarded server action that returned every local
  page, drafts included. Everything exported from `src/lib/actions.ts` carries
  `'use server'`, which makes it callable by anyone who posts to its endpoint,
  not only by the manager screen that imports it. The reader now lives in
  `src/lib/local-pages.ts` for server-side callers, and the action requires a
  manager session like the actions that write pages.

  Pages stored before `status` existed are treated as published, so upgrading
  does not hide content that was already live.


- Images are no longer refused by the optimizer. `next.config.ts` never declared
  `images.qualities`, so Next 16 allowed only its default of `[75]` and rejected
  the post hero's `quality={90}` with HTTP 400 on every render. Both values the
  app uses are now declared, and a test fails if a `quality` appears in the
  source without being configured.
- The post page, post cards and comment avatars now use `SafeImage` like the
  rest of the app. They were still calling `next/image` directly, so an image on
  a host outside `images.remotePatterns` came back as a broken image instead of
  falling back to a plain `<img>`.
- `SafeImage`'s fallback now reproduces the layout `next/image` applies for
  `fill`, and carries `sizes` and `priority` through. A `fill` image that fell
  back was previously laid out at its intrinsic size, which broke the post hero
  and the card thumbnails.
- The table-of-contents heading was the hardcoded Turkish string
  "İçindekiler". It is now an interface string with an English default,
  editable from the manager like the others.
- `.tocTitle` was referenced by the table of contents but never defined in its
  stylesheet, so the heading rendered unstyled beside its styled sibling.

### Changed

- The RSS feed's escaping helpers moved to `src/lib/xml.ts`. A Next route
  module may only export its handlers, so nothing in the route could be tested
  directly.


- Password hashing and session tokens moved from `src/lib/auth.ts` into
  `src/lib/auth-crypto.ts`, which imports no Next.js modules. `auth.ts` imports
  `next/headers` for its cookie helpers, so the test runner could not import it
  and the security-critical half of auth had no tests at all. `auth.ts`
  re-exports everything, so no caller changes. Twelve tests now cover salting,
  legacy-hash upgrade, signature tampering, payload forgery, expiry and
  cross-secret rejection.


- `updateSettings` now copies an explicit list of settable keys out of its
  argument instead of rest-spreading everything that is not `auth` or
  `installed`. It is a server action, so the argument is caller-supplied JSON;
  the shape is checked at that boundary rather than trusted downstream.


- `updateSiteConfig` now deep-merges the update instead of spreading it over
  the stored config, while still treating an explicit `undefined` as "remove
  this key". The shallow spread replaced a nested object wholesale, so an
  update carrying only part of one (`{ uiStrings: { readMore: 'x' } }`) dropped
  every other key in it -- permanently, for the objects that have no entry in
  the defaults to restore them. The function takes a `Partial<SiteConfig>`, so
  a partial write is exactly what it advertises; nothing in the app sends one
  today.
- `src/lib/config.ts` re-exported `./config-types` without a file extension.
  The bundler resolves that, Node's ESM loader does not, which made the whole
  config module -- and the merge rules in it -- impossible to load from the
  test runner.


- Removed three leftover scaffolding comments from the manager dashboard
  ("... (diğer state'ler aynı kalıyor)" and friends) that described an editing
  session rather than the code.


- `stripHtml` and the heading-text helper no longer strip tags with regexes.
  Both now share a left-to-right scanner, which fixes cases no `<[^>]*>` variant
  handles: a tag carrying angle brackets inside a quoted attribute
  (`a <b c="<script>"> d` used to leak `"> d` into the text), markup where
  removing one construct splices a new one out of the halves either side
  (`<scr<script>x</script>ipt>`), an unterminated tag with no closing bracket,
  and the contents of `noscript` and `template` alongside `script` and `style`.
  Both helpers produce plain text for a JSX text child, which escapes, so
  nothing was exploitable through the existing call sites — all of which were
  checked; the scanner makes correctness a property of the helpers rather than
  of their callers. Comparison signs written as entities (`5 &lt; 10`) still
  decode to text, because the decode deliberately runs after the strip.


### Security
- **Manager access could be fully open.** A site marked installed without an
  admin account granted unrestricted dashboard access. Because `WORDPRESS_URL`
  in the environment marks the site installed, and admin credentials are
  optional in the wizard, env-configured deployments could ship with a
  world-writable dashboard. Access is now classified and the "live but
  unprotected" state is refused, redirecting to the wizard instead.
- **Server-side request forgery.** The install-wizard probe actions
  (`testWPConnection`, `analyzeWPSite`) are reachable before authentication by
  design and made the server fetch an arbitrary URL, reaching cloud metadata
  endpoints (`169.254.169.254`), loopback services and private networks. A new
  `lib/url-guard` validates every outbound WordPress target, including
  IPv4-mapped IPv6 forms, and the probes now require a session once the site is
  protected.
- **Unauthenticated cache purging.** `POST /api/revalidate` accepted anyone when
  `REVALIDATION_SECRET` was unset, making a full-site re-render a free
  origin-load amplifier. It now fails closed, compares the secret in constant
  time, accepts it via header, and validates the requested path.
- **Deployment fingerprinting.** `GET /api/health` disclosed the upstream
  WordPress URL and install state, and `GET /api/updates` the exact running
  version, to anonymous callers. Both now require a manager session;
  `/api/health` keeps a public liveness response.
- Manager logins are throttled (5 failures, then a 15-minute lockout per client).
- The SSRF guard now also resolves the hostname on pre-authentication paths and
  refuses any name whose addresses are private, closing the DNS-rebinding case
  that hostname-only validation misses.
- Outbound WordPress requests have timeouts, so a black-holed origin can no
  longer pin a server worker indefinitely.

### Fixed
- **`npm audit` reported 25 vulnerabilities on a clean install**, two of them
  critical, on a project that presents itself as security-conscious. Now down to
  one low-severity advisory: Next upgraded 16.1.1 to 16.5.3 (the critical one,
  which also cleared `postcss` and `sharp`), `html-react-parser` to 6.1.13 (four
  high advisories in `htmlparser2`/`domutils` about deeply nested documents
  exhausting resources — this parser processes post content, so the class is
  relevant), and the safe transitive upgrades applied.
- Removed `next-intl`, which was declared as a dependency, imported nowhere in
  the repository, and carried an open-redirect advisory.
- The newer `eslint-config-next` flagged two pre-existing patterns, both real:
  `useCallback(debounce(...))` in the header built a fresh debouncer on every
  render and memoised the result afterwards, defeating the debounce it was meant
  to preserve (now `useMemo`), and the dashboard set a loading flag that already
  started `true`.
- **The manager's Languages tab was a dead editor.** Twelve interface strings
  could be edited and saved to `uiStrings`, and nothing on the public site ever
  read them — every string was hardcoded in the component that displayed it. The
  tab reported success and changed nothing, which is worse than not offering it,
  since the project advertises editable interface strings. Seven of the twelve
  now reach the pages that display them (`latestPosts`, `relatedPosts`,
  `readingTime`, `search`, `searchPlaceholder`, `noResults`, `loadMore`),
  verified end to end with Turkish values. The other five (`readMore`,
  `categories`, `tags`, `share`, `author`) have no place in the current UI that
  shows a label at all; they are left in the editor rather than wired to
  invented markup.
- **The sitemap silently omitted most of the site.** `getPages` asked for
  `first: 100` with no pagination at all, so a site with more pages than that
  could never have them indexed; the sitemap also called `getPosts` once and
  ignored the `pageInfo` cursor it returns, asking for 1000 in a single
  connection — which is a request, not a guarantee, since WPGraphQL caps how many
  nodes one connection returns. Measured against a server offering 250 posts and
  180 pages, the sitemap contained 100 of each. Both now follow the cursor:
  250 and 180. The manager's page picker had the same 100-page ceiling, where a
  missing page simply cannot be linked in a menu.
- **Setting a logo hosted anywhere unlisted took the whole site down.** The
  header passed `config.logoUrl` straight to `next/image`, which throws during
  render on a host missing from `images.remotePatterns` — and the header is in
  the root layout, so every page returned HTTP 500: homepage, posts and search
  alike. Pasting a logo URL in the manager is ordinary, and nothing in the UI
  warned about it. The same applied to the homepage section images
  (`imageUrl`, `coverImage` and friends). These now go through a `SafeImage`
  component that degrades to a plain `<img>` for anything the optimizer would
  reject, while still optimizing images on the configured host.
- Every post containing a YouTube or Vimeo embed logged two React errors in the
  browser console. WordPress embeds carry HTML-cased attributes (`frameborder`,
  `allowfullscreen`) and these were spread into the iframe unchanged, which React
  rejects as invalid DOM properties. Converted with `attributesToProps`; the
  attributes still reach the DOM, so fullscreen is unaffected.
- An image in a **gallery** block with a src `next/image` cannot take still
  returned HTTP 500 for the whole page: the earlier fix covered the single-image
  branch only. The check now sits in `ImageWithLightbox`, where `next/image` is
  actually reached from, so every caller is covered.
- An image from a host that is not in `images.remotePatterns` also returned
  HTTP 500 for the whole page, rather than a broken thumbnail — `next/image`
  throws on an unlisted host during render. Content pasted from another domain,
  an old site or a third-party CDN is ordinary editorial behaviour, so such
  images now render as a plain `<img>` and the page keeps working.
- The list of optimizable image hosts lived only in `next.config.ts`, which is
  evaluated at build time. It now lives in `src/lib/image-hosts.ts` and both the
  config and the content renderer read it, so the render-time decision cannot
  drift from what the optimizer will accept.
- Heading anchors were unusable in most of the languages this project ships.
  `generateSlug()` stripped everything outside `[a-z0-9\s-]`, so a Russian or
  Chinese heading slugged to an empty string and an Arabic one to `-`; several
  such headings then shared a single `id`, and every table-of-contents link led
  to the same place or nowhere. Unicode letters are now kept, and Latin
  diacritics fold to ASCII where that is lossless (Turkish `Başlık Örneği` now
  gives `baslik-ornegi` rather than `balk-rnei`).
- Headings containing inline markup — `<h2>A <strong>bold</strong> word</h2>`,
  ordinary in WordPress — were skipped entirely: no `id` was added and they never
  appeared in the table of contents.
- A heading that arrived from WordPress with its own `id` kept it, but the table
  of contents linked to a freshly computed slug instead, so the anchor pointed at
  an element that did not exist. The contents list is now read back out of the
  processed markup.
- Heading ids are now unique within a document, with a fallback for a heading
  whose text yields no slug at all.
- Right-to-left languages rendered left-to-right. An `isRTL()` helper existed
  but nothing ever called it, so choosing Arabic, Hebrew, Persian or Urdu set
  `<html lang>` and left `dir` unset. The document direction now follows the
  configured language. `isRTL` also no longer flags `ku`: this list offers
  Kurdish as Latin-script Kurmanji, which reads left-to-right.
- `performAppUpdate` and `rollbackAppUpdate` were gated on
  `isManagerAuthenticated()`, which deliberately also returns true for a
  brand-new instance with nothing configured so that the install wizard stays
  reachable. Updating runs `git reset --hard` and `npm install`, so every
  freshly deployed instance could be driven into running install scripts from an
  anonymous request for as long as it sat unconfigured. Both now require a real
  session.
- `revalidateContent` was an unauthenticated Server Action taking an arbitrary
  path — a second, unguarded door to the cache purge that
  `POST /api/revalidate` protects with a shared secret. It now requires
  authentication; webhooks should use the route.
- `getAppVersion` and `checkForAppUpdates` disclosed the running version to
  anonymous callers, the same disclosure that `GET /api/updates` was closed
  against. Both are now gated the same way.
- The public comment and contact-form actions returned raw exception text to
  anonymous callers. A thrown GraphQL error carries the upstream message, the
  full response body and the query, so a failure could disclose internal
  hostnames and schema detail to any visitor. They now log server-side and
  return a generic message; ordinary validation feedback is unaffected.
- Any `<img>` in post content whose `src` was not an absolute http(s) URL or a
  root-relative path returned HTTP 500 for the entire page. `next/image` throws
  on those rather than degrading, and relative paths like `images/photo.jpg` are
  common in hand-written and imported WordPress content. Such images now render
  as a plain `<img>`.
- Post pages had no `<main>` landmark, so assistive technology had nothing to
  skip to: the only `<main>` sat in the "not configured" branch, while the real
  render path used a bare `<article>`.
- Two footer greys (`#71717a` on the footer's always-black background) measured
  4.34:1, under the 4.5:1 WCAG AA requires for body text. The rest of the file
  already used `#a1a1aa` (8.19:1) on that background.
- The default accent was indigo-500 (`#6366f1`), which gives white text 4.47:1 —
  a hair under AA, failing on post-card category chips. Now indigo-600.
- The image allowlist derived a sibling-subdomain wildcard from the WordPress
  host without checking whether it was an IP address, so a site on `127.0.0.1`
  produced the meaningless pattern `**.0.1`.
- The image optimizer accepted `hostname: '**'` whenever the WordPress host was
  unknown at build time — which is the normal case for a deployment configured
  through the install wizard, since `next.config.ts` runs at build time and
  `site-config.json` is gitignored. Every such deployment shipped an open image
  proxy: `/_next/image?url=…` would fetch and serve any remote URL on the site's
  own domain and bandwidth. The optimizer is now switched off when the hosts are
  unknown, so images still render but nothing is proxied.
- Media served from a host outside the allowlist returned HTTP 500 for the whole
  page, because `next/image` raises instead of degrading. Jetpack's image CDN
  (`i0`-`i3.wp.com`, `*.files.wordpress.com`) is allowed by default.
- Breadcrumb `name` values were emitted HTML-encoded, so a post titled
  `Tom &amp; Jerry` showed the entity in Google's breadcrumb trail.
- `toPlainText()` decoded HTML entities with chained replacements, so
  `&amp;lt;` was unescaped twice and emerged as a literal `<`. Entities are now
  decoded in a single pass.
- `getSiteConfig()` assigned the shared default config by reference and then
  mutated it, so the first environment-configured request permanently poisoned
  module state for the rest of the process.
- Site config is now deep-merged with its defaults. A saved config containing
  only one colour previously wiped the rest of the theme.
- `compareVersions()` ran `Number()` over raw version segments, so `1.2.0-beta`
  parsed as `[1, 2, NaN]` and compared equal to everything — installs on a
  tagged pre-release never saw any update. Replaced with semver-correct
  precedence handling.
- The GA4 measurement ID and custom `<head>`/`<body>` code injection were
  editable in the manager and saved, but never rendered, so both settings
  silently did nothing. Injected `<script>` elements are now re-created so they
  actually execute.
- The RSS feed interpolated category names, author names and the site title
  without escaping, so a single `&` produced malformed XML and readers rejected
  the whole feed.
- Missing posts and categories rendered a "not found" page with HTTP 200.
  Google indexes those as soft 404s; both now return a real 404.
- `sitemap.xml` was prerendered once at build time and then frozen, so posts
  published afterwards never appeared in it.
- `robots.txt` and `sitemap.xml` captured `NEXT_PUBLIC_SITE_URL` at build time,
  so a deployment that supplies the origin only at runtime (containers, plain
  Node hosts) served a `robots.txt` advertising a localhost sitemap and a
  sitemap full of localhost URLs. Both now resolve the origin per request.

### Added

- Normalisation tests for upstream fields that arrive with the wrong type, not
  just null or absent. `str` returning `String(value)` would put
  `[object Object]` in a page title and meta description without failing any
  earlier test; two tests now catch that.


- Tests for `scripts/set-github-metadata.sh`, which runs in a maintainer's
  terminal where a mistake surfaces after the session that wrote it has ended.
  They check the twenty topics and the description against GitHub's documented
  limits, since the topics endpoint applies none of them when one is rejected.


- A test pins the `next/link` guard that two sections were missing, so the
  build-ending shape cannot come back unnoticed. It reads the source the way the
  neighbouring section guards do, and was checked by removing the guard again:
  the suite fails, and passes once it is restored.


- Archives paginate. Category archives at `/category/<slug>` carry the cursor in a
  query string; tag archives, and categories under a custom base, carry it in a
  path segment (`/tag/nextjs/after/<token>`) because their route is ISR-cached and
  reading a search parameter would opt every post page out of static rendering.
  Both offer **Older posts** and, past the first page, **Back to the start**; both
  are plain links a crawler can follow, and both labels are editable from the
  manager. Paginated pages keep the archive's own canonical. The fourth path
  segment is accepted only in that exact shape, so the route still cannot be used
  to mint indexable URLs.


- Tests for the backup and restore round trip, the one path in the project that
  can destroy an operator's work. They run for real -- `createBackup` and
  `restoreFromBackup` inside a throwaway git repository, in a child process, so
  nothing touches the checkout -- and check that the config and locally authored
  pages survive a hard reset that would otherwise return `src/data/pages.json` to
  the empty array the repository commits. Also that a missing backup and a
  non-existent backup path are reported rather than thrown, that a dirty tree is
  a warning naming `git stash` rather than a refusal, that a clean tree raises no
  such warning, and that an unparseable config is reported before an update
  begins. All pass against the current code: the path was sound, and is now
  covered against a change to the preserved-file lists.


- `tests/api-error-leaks.test.ts`, which reads every API route and fails if one
  with no session or secret check hands an upstream error message to the caller.


- A category index at `/category`, which `not-found.tsx` has always linked to
  with its "Browse Categories" button and which had no route -- so the 404
  page's own escape hatch led to another 404. The stylesheet for the
  single-category route already carried `.categoriesGrid`, `.categoryCard`,
  `.categoryCardName` and `.categoryCardCount`, used by nothing: the page had
  been designed and never built. Links honour a custom `seo.categoryBase`.
- `error.tsx` and `global-error.tsx`. A visitor who navigates to a post while
  WordPress is unreachable now gets a page in the site's own design with a
  working "Try again", rather than Next's bare "Application error" screen.
- `describeWordPressError`, which turns a failed request into one sentence the
  operator can act on, and which the installer's connection test now reports.


- `docs/TROUBLESHOOTING.md`, covering the failures that are hard to diagnose
  from the browser alone -- chiefly that Next returns one identical 400 and one
  identical message for two unrelated image refusals, so the browser cannot tell
  a missing `remotePatterns` entry from the private-IP SSRF guard and only the
  server log can.

- **Structured data (JSON-LD)** across the site: `Organization` + `WebSite`
  site-wide, `BlogPosting`/`WebPage` on content, `BreadcrumbList` for the trail,
  and `CollectionPage` on archives, cross-linked by `@id`.
- `metadataBase`, canonical URLs, and complete Open Graph and Twitter Card
  metadata on every route. Page titles are now bare so the site name is
  appended once instead of being duplicated.
- A `/search` results page (noindex, follow), which the `SearchAction` schema
  targets — the markup now matches a route that exists.
- Tags are included in the sitemap, which also tolerates partial upstream
  failures and de-duplicates URLs.
- A test suite using Node's built-in runner with native TypeScript stripping —
  no new dependencies. Covers the SSRF guard, semver precedence and
  structured-data output.
- Project infrastructure: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`, `.env.example`, `.editorconfig`, `.nvmrc`, issue and pull
  request templates, GitHub Actions CI (lint, typecheck, test, build across
  Node 20/22/24), CodeQL scanning and Dependabot.
- `npm run typecheck`, `npm test`, `npm run test:watch` and `npm run verify`
  scripts.
- `WORDPRESS_TIMEOUT_MS` and `ALLOW_PRIVATE_WORDPRESS_URL` environment
  variables.

### Changed
- `README.md` rewritten: accurate environment variable reference, deployment
  guidance per platform, and an SEO overview.
- The previous Vercel instructions told readers to commit `site-config.json`,
  which contains the admin password hash and session signing secret and is
  gitignored for that reason. The README now explains how to publish site
  settings without the credentials.
- Manual update instructions referenced `origin/main`; the default branch is
  `master`.

### Removed

- The load-more button is gone from `PostGrid`, along with its `hasMore`,
  `onLoadMore` and `loadMoreText` props, its dead stylesheet rules and its
  `loadMore` manager string. It rendered only when a caller passed both `hasMore`
  and `onLoadMore`, and no caller anywhere passed either, so it could never
  appear -- while three pages still handed it a label and the manager offered an
  editable "Load More" field for a control that did not exist. Archives page with
  plain links now, which a crawler can follow and a button cannot.
- A contract test pins the interface strings: every string the site renders has a
  manager label (without one it is invisible there and cannot be translated),
  every label has a default behind it, none is blank, and none is defined without
  being rendered anywhere -- which is what `loadMore` had become.


- `isExternalUrl` from `src/lib/utils.ts`. It compared against
  `window.location.hostname` in a module four server components import, with no
  `'use client'`, so on the server it threw, its own `catch` swallowed that, and
  it reported every URL as internal. Unused, so it never misled anything.
- `cn` from `src/lib/utils.ts`, and with it the `clsx` dependency, which nothing
  else used.
- `requireManagerAuth` from `src/lib/auth.ts`. Unused, and it threw where the
  codebase returns a refusal -- the shape that made `POST /api/revalidate`
  answer correct-secret requests with `500 Unauthorized` earlier in this branch.
- `isInstalled` from `src/lib/config.ts`, duplicating a check made elsewhere.


- Five unused Server Actions: `checkSession`, `updateMenu`, `syncCategories`,
  `checkInstallation` and `getUpdateBackups`. Every export of a `'use server'`
  file is a callable endpoint, so these were reachable over HTTP with no caller
  in the codebase. `checkSession` and `checkInstallation` had no authentication
  at all; the latter disclosed whether the site was installed, which is the
  fingerprinting already closed on `/api/health`.
- `src/lib/themes.ts`, a second unused theme system: three preset palettes, a
  CSS-variable generator and its own `ThemeColors`, none of it imported. Live
  theming runs through `config-types.ts` and `ThemeInjector.tsx`.
- `stripHtmlTags` and `truncateText` from `src/lib/content-processor.ts`,
  unreferenced duplicates of `stripHtml` and `truncate` in `src/lib/utils.ts`.
  The regex stripper leaked `<script>` bodies, comment contents and attribute
  fragments into the text it returned.


## [1.2.0] - 2026-06-08

### Security
- Manager sessions now use HMAC-signed, expiring tokens instead of a presence-only cookie check.
- Every mutating admin server action and the update endpoint enforce authentication on the server.
- Passwords are hashed with salted **scrypt**; existing SHA-256 hashes upgrade automatically on the next login.
- Re-running the installer is blocked once an admin account exists.
- The Next.js image optimizer is scoped to your WordPress host instead of accepting any domain.
- New optional environment variables: `SESSION_SECRET`, `REVALIDATION_SECRET`, `SERVER_ACTION_ORIGINS`, `NEXT_PUBLIC_IMAGE_HOSTS`.

### Fixed
- Corrected the auto-updater repository URL — update checks previously pointed at a non-existent repo and failed.
- The login form now reports invalid credentials instead of always navigating to the dashboard.
- The page-transition progress bar now animates on every navigation (previously only on first load).
- Removed a potential race condition when switching tabs in the Pages manager.

### Changed
- Resolved all ESLint errors and warnings and replaced loose `any` types with concrete types across the codebase.

[Unreleased]: https://github.com/Turkeyseo/headlesswordpress/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/Turkeyseo/headlesswordpress/compare/v1.2.0...v2.0.0
[1.2.0]: https://github.com/Turkeyseo/headlesswordpress/releases/tag/v1.2.0
