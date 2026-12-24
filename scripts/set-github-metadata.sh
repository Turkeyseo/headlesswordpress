#!/usr/bin/env bash
# Apply this repository's GitHub description, homepage and topics.
#
# Topics are the main way people discover a project through GitHub search and
# topic pages, so they are kept here in version control rather than only as
# clicked-in settings: this file is the record of what they should be.
#
# Requires repository admin rights. Run from anywhere:
#
#   gh auth login                      # once, if not already authenticated
#   bash scripts/set-github-metadata.sh
#
# Equivalent manual route: repository home -> the gear icon beside "About" ->
# fill in Description and Topics.
# Each step runs independently: if one is refused (rate limit, permissions),
# the other is still applied rather than silently skipped.
set -uo pipefail
failed=0

REPO="Turkeyseo/headlesswordpress"

DESCRIPTION='Turn any WordPress site into a fast, SEO-ready Next.js front end. Headless WordPress starter with WPGraphQL, an admin dashboard, homepage builder, live theming, JSON-LD structured data and 80+ languages.'

# The homepage field is opt-in, and deliberately has no default.
#
# An earlier version of this script hardcoded a demo URL that appears nowhere
# else in this project -- not the README, not a deployment config -- and that I
# could not reach to check. Setting it would have put a link in the repository's
# "About" panel that may well go nowhere, which is worse for a visitor than no
# link at all. Only the maintainer knows the live URL, so only the maintainer
# supplies it:
#
#   HOMEPAGE_URL=https://your-deployment.example bash scripts/set-github-metadata.sh
#
# Without it, the description is applied and the homepage is left untouched.
echo "==> Setting description"
if [ -n "${HOMEPAGE_URL:-}" ]; then
  gh api -X PATCH "repos/$REPO" \
    -f description="$DESCRIPTION" \
    -f homepage="$HOMEPAGE_URL" \
    --silent || { echo '!! description/homepage not applied' >&2; failed=1; }
  echo "    homepage set to $HOMEPAGE_URL"
else
  gh api -X PATCH "repos/$REPO" \
    -f description="$DESCRIPTION" \
    --silent || { echo '!! description not applied' >&2; failed=1; }
  echo '    homepage left as it is -- set HOMEPAGE_URL to change it'
fi

# GitHub caps a repository at 20 topics, so each one has to earn its slot.
# These were checked against the number of repositories carrying each topic
# (`gh api "search/repositories?q=topic:<t>&per_page=1" --jq .total_count`,
# measured 2026-12-23) rather than guessed:
#
#   react 638k  typescript 600k  nextjs 241k  tailwindcss 211k  blog 43k
#   wordpress 37k  graphql 35k  headless 21k  jamstack 20k  seo 19k
#   boilerplate 17k  cms 13k  starter 7.2k  headless-cms 2.3k  app-router 1.4k
#   website-builder 1.1k  nextjs-starter 706  react-server-components 328
#   headless-wordpress 250  wpgraphql 113
#
# The large ones rank this repository nowhere; they are how people filter, so
# they stay. The small ones are where someone looking for exactly this project
# will actually find it -- wpgraphql and headless-wordpress most of all.
#
# `wordpress-nextjs` was in this list and has zero repositories: a topic page
# nobody browses and a search nobody runs, holding a slot. Replaced with
# `headless`. Check a topic's count before adding one here.

echo "==> Setting topics"
gh api -X PUT "repos/$REPO/topics" \
  -H "Accept: application/vnd.github+json" \
  -f 'names[]=wordpress' \
  -f 'names[]=headless-wordpress' \
  -f 'names[]=headless-cms' \
  -f 'names[]=nextjs' \
  -f 'names[]=react' \
  -f 'names[]=typescript' \
  -f 'names[]=wpgraphql' \
  -f 'names[]=graphql' \
  -f 'names[]=jamstack' \
  -f 'names[]=tailwindcss' \
  -f 'names[]=seo' \
  -f 'names[]=cms' \
  -f 'names[]=blog' \
  -f 'names[]=starter' \
  -f 'names[]=boilerplate' \
  -f 'names[]=app-router' \
  -f 'names[]=react-server-components' \
  -f 'names[]=nextjs-starter' \
  -f 'names[]=headless' \
  -f 'names[]=website-builder' \
  --silent || { echo '!! topics not applied' >&2; failed=1; }

echo "==> Current state:"
gh api "repos/$REPO" --jq '{description, homepage, topics}'

if [ "$failed" -ne 0 ]; then
  echo
  echo 'One or more steps failed. Both can also be set by hand: repository home ->'
  echo 'the gear icon beside "About" -> Description and Topics.'
  exit 1
fi
echo '==> Done.'
