# Maintainer notes

Operational notes for whoever maintains this repository. Contributors should
read [CONTRIBUTING.md](../CONTRIBUTING.md) instead.

---

## Repository metadata

GitHub topics drive discovery through search and topic pages. They are recorded
in [`scripts/set-github-metadata.sh`](../scripts/set-github-metadata.sh) so the
intended values live in version control rather than only in clicked-in settings.

There are three ways to apply them, in order of convenience:

1. **Actions → Apply repository metadata → Run workflow.** Runs the script below
   on a GitHub runner, where `gh` is already installed. If the built-in token is
   refused, the run log says so and explains the fallback: a repository secret
   named `REPO_ADMIN_TOKEN` holding a fine-grained token with
   *Administration: read and write*.
2. Locally, with an authenticated `gh` and repository admin rights:

   ```bash
   bash scripts/set-github-metadata.sh
   ```

   The script sets the description and the topics. It does **not** set the
   homepage field unless you give it one:

   ```bash
   HOMEPAGE_URL=https://your-deployment.example bash scripts/set-github-metadata.sh
   ```

   There is no default on purpose. An earlier version of the script carried a
   demo URL that appeared nowhere else in this project and could not be checked
   from where it was written; a dead link in the "About" panel is worse for a
   visitor than an empty field. Only you know the live URL.

   As of this writing the repository already has a homepage set, so a plain run
   is the one you want: the script leaves the field alone unless `HOMEPAGE_URL`
   is given, and passing a value here would overwrite a working link.

3. By hand: repository home → the gear icon beside **About** → fill in
   Description and Topics, using the values below.

Each step in the script runs independently, so if one is refused the other is
still applied rather than silently skipped.

**Description**

> Turn any WordPress site into a fast, SEO-ready Next.js front end. Headless
> WordPress starter with WPGraphQL, an admin dashboard, homepage builder, live
> theming, JSON-LD structured data and 80+ languages.

**Topics** (20, GitHub's maximum)

`wordpress` `headless-wordpress` `headless-cms` `nextjs` `react` `typescript`
`wpgraphql` `graphql` `jamstack` `tailwindcss` `seo` `cms` `blog` `starter`
`boilerplate` `app-router` `react-server-components` `nextjs-starter`
`wordpress-nextjs` `website-builder`

Re-run the script after changing them so the file stays the source of truth.

---

## Directory listings

### awesome-nextjs — ready to submit

Run `bash scripts/submit-to-awesome-nextjs.sh`. It forks the list, inserts the
entry below into the Boilerplates section, shows you the diff and waits for
confirmation before pushing, then opens the pull request with the commit body
upstream requires. A Claude Code cloud session cannot do this itself: forking is
a GitHub write path that the session proxy refuses.


<https://github.com/unicodeveloper/awesome-nextjs> (~11k stars, active, no
minimum-stars requirement). Submit into the **Boilerplates** section, which
already carries headless-CMS starters but no WordPress entry.

Its `CONTRIBUTING.md` requires: one suggestion per pull request, title-case
name, entry formatted as `[Name](link) - Description.`, a description starting
with a capital and ending with a period, and **a link to the repository in the
commit message body**.

Entry line, matching that format:

```markdown
- [Headless WordPress Starter](https://github.com/Turkeyseo/headlesswordpress) - Next.js and React starter that reads WordPress content through WPGraphQL.
```

Pull request title:

```
Add Headless WordPress Starter
```

Commit message:

```
Add Headless WordPress Starter

https://github.com/Turkeyseo/headlesswordpress
```

**Verified against the live list on 2026-12-23**, so the script should apply
cleanly on the first try:

- The entry is not a duplicate. The Boilerplates section carries headless-CMS
  starters for Cosmic and ButterCMS, and **no WordPress entry at all**, so this
  fills a real gap in the list rather than repeating one.
- The script's insertion point is right. New entries go at the *end* of the
  Boilerplates section (the most recent, from upstream pull request #725, is the
  last line before `## Extensions`), and running the script's logic against the
  real README inserted exactly one line in exactly that place.
- The entry text passes each rule in their `CONTRIBUTING.md`: title-case name,
  `[Name](link) - Description.` shape, description opening with a capital and
  closing with a period.

Expect an unhurried review rather than a stalled one: the list merged roughly
one to two suggestions a month through late 2026, most recently on 2026-11-02.
If a maintainer asks for a change, edit the existing pull request — they ask
contributors not to open a replacement.

### awesome-headless-cms (awelist) — a genuine but much smaller fit

<https://github.com/awelist/awesome-headless-cms>. Its **CMS Framework Starters**
section holds exactly this kind of project (`Next.js + Strapi Starter`,
`Next.js + Sanity Starter`, `Gatsby + DatoCMS Starter`), so a Next.js + WordPress
starter belongs there rather than being squeezed into a platform list. No
WordPress entry exists in it yet.

Be clear-eyed about the value: at the time of checking the list had 13 stars, so
a listing there is worth far less than awesome-nextjs. Do that one first.

No script for this one, because its requirements have to be met by hand and it
closes submissions that miss them:

- The repository's **official pull request template is mandatory** — a missing
  template or an incomplete checklist is closed automatically.
- **One resource per pull request**, with a single canonical URL.
- Entries stay **alphabetically sorted** within their section.
- Contributors must **disclose their relationship** to the project.
- Descriptions must avoid promotional language and unsupported claims.

Unlike `sindresorhus/awesome`, it sets no licence requirement, so MIT is fine.

Entry line, matching the section's existing shape:

```markdown
- [Headless WordPress](https://github.com/Turkeyseo/headlesswordpress) – Next.js front end for WordPress over WPGraphQL, with an admin dashboard, homepage builder and JSON-LD structured data.
```

### Not viable

| List | Why not |
| --- | --- |
| `postlight/awesome-headless-cms` | Returns 404 — the repository is gone. |
| `sindresorhus/awesome` | Indexes *awesome lists*, not projects, so this repository is out of scope. It also requires a Creative Commons licence (MIT is explicitly rejected), a `main` default branch, and has pull requests temporarily closed. |
| `brandonhimpfen/awesome-headless-cms` | Unverified rather than ruled out: fetching it returned the awelist repository's page, so its own rules could not be read. Check it by hand before submitting. |

### Worth tracking

The `headless-wordpress` topic holds roughly 250 repositories. The established
projects in the same niche — `wpengine/faustjs`, `9d8dev/next-wp`,
`gregrickaby/nextjs-wordpress` — sit between a few hundred and ~1,600 stars.
A listing will not substitute for that; the differentiators worth leading with
are the no-code dashboard and the structured-data/SEO work, which the
alternatives leave to the developer.

---

## Release checklist

1. `npm run verify && npm run build` — both must pass.
2. Move the `Unreleased` section of [`CHANGELOG.md`](../CHANGELOG.md) under the
   new version with today's date, and add the comparison link at the bottom.
3. Bump `version` in `package.json` **and** `version.json` — the in-app updater
   reads `version.json`, so a mismatch makes it offer an update to the version
   already installed.
4. Tag as `vX.Y.Z` and publish a GitHub release. The updater resolves the latest
   release through the GitHub API, so a tag without a release is invisible to it.
5. Verify the updater sees it: `/manager` → **Updates**.

## Default branch

The default branch is `master`. Anything generated or documented that assumes
`main` (CI triggers, update instructions, third-party templates) needs adjusting
— this has been a recurring source of mistakes.
