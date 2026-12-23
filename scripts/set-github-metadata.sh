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

echo "==> Setting description and homepage"
gh api -X PATCH "repos/$REPO" \
  -f description='Turn any WordPress site into a fast, SEO-ready Next.js front end. Headless WordPress starter with WPGraphQL, an admin dashboard, homepage builder, live theming, JSON-LD structured data and 80+ languages.' \
  -f homepage='https://headless-wordpress-flax.vercel.app' \
  --silent || { echo '!! description/homepage not applied' >&2; failed=1; }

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
  -f 'names[]=wordpress-nextjs' \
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
