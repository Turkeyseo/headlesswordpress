#!/usr/bin/env bash
# Open the awesome-nextjs listing pull request for this repository.
#
# Claude cannot run this from a Claude Code cloud session: forking is a GitHub
# write path and the session proxy refuses it (HTTP 403), and the upstream
# repository is not readable from there either. Run it yourself:
#
#   gh auth login        # once, if not already authenticated
#   bash scripts/submit-to-awesome-nextjs.sh
#
# It stops and shows you the diff before anything is pushed.
#
# What upstream requires (from their CONTRIBUTING.md): one suggestion per pull
# request, a title-case name, an entry shaped `[Name](link) - Description.`, and
# a link to the repository in the COMMIT MESSAGE BODY. All of that is below.
set -uo pipefail

UPSTREAM="unicodeveloper/awesome-nextjs"
BRANCH="add-headless-wordpress-starter"
ENTRY='- [Headless WordPress Starter](https://github.com/Turkeyseo/headlesswordpress) - WordPress content over WPGraphQL on Next.js 16 and React 19, with an install wizard, JSON-LD and sitemaps. MIT licensed.'
WORKDIR="$(mktemp -d)"

command -v gh >/dev/null || { echo "gh CLI not found. See https://cli.github.com" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run 'gh auth login' first." >&2; exit 1; }

echo "==> Forking $UPSTREAM"
gh repo fork "$UPSTREAM" --clone=false --remote=false >/dev/null 2>&1 || true
ME="$(gh api user --jq .login)"

echo "==> Cloning $ME/awesome-nextjs"
gh repo clone "$ME/awesome-nextjs" "$WORKDIR/repo" -- --depth=1 >/dev/null 2>&1 || {
  echo "Clone failed. Does the fork exist at https://github.com/$ME/awesome-nextjs ?" >&2; exit 1; }
cd "$WORKDIR/repo"
git checkout -q -b "$BRANCH"

README="$(ls README.md readme.md 2>/dev/null | head -1)"
[ -n "$README" ] || { echo "No README found in the fork." >&2; exit 1; }

if grep -qiF 'Turkeyseo/headlesswordpress' "$README"; then
  echo "This repository is already listed. Nothing to do."; exit 0
fi

# Insert at the end of the Boilerplates section: after its heading, before the
# next heading.
python3 - "$README" "$ENTRY" <<'PY'
import re, sys
path, entry = sys.argv[1], sys.argv[2]
lines = open(path, encoding='utf-8').read().split('\n')
start = next((i for i, l in enumerate(lines)
              if re.match(r'^#{2,3}\s', l) and 'boilerplate' in l.lower()), None)
if start is None:
    sys.exit('Could not find a "Boilerplates" heading; add the entry by hand:\n' + entry)
end = next((i for i in range(start + 1, len(lines))
            if re.match(r'^#{2,3}\s', lines[i])), len(lines))
last = max((i for i in range(start + 1, end) if lines[i].strip().startswith('- ')), default=None)
if last is None:
    sys.exit('No list items under Boilerplates; add the entry by hand:\n' + entry)
lines.insert(last + 1, entry)
open(path, 'w', encoding='utf-8').write('\n'.join(lines))
print(f'Inserted after line {last + 1} of the Boilerplates section.')
PY
[ $? -eq 0 ] || exit 1

echo
echo "==> Proposed change:"
git --no-pager diff
echo
read -r -p "Push this and open the pull request? [y/N] " reply
[ "$reply" = "y" ] || [ "$reply" = "Y" ] || { echo "Stopped. Nothing pushed."; exit 0; }

git add "$README"
git commit -q -m "Add Headless WordPress Starter" -m "https://github.com/Turkeyseo/headlesswordpress"
git push -q -u origin "$BRANCH"
gh pr create --repo "$UPSTREAM" \
  --title "Add Headless WordPress Starter" \
  --body "Adds a Next.js + WordPress starter to the Boilerplates section.

- Repository: https://github.com/Turkeyseo/headlesswordpress
- License: MIT
- One suggestion in this pull request, entry formatted per CONTRIBUTING.md.

Thanks for maintaining this list."

echo
echo "Done. Nothing more is needed from you unless a maintainer asks for a"
echo "change, and when they do, they ask you to edit this pull request rather"
echo "than open a new one."
echo
echo "The list is maintained but unhurried. Check its recent merge activity"
echo "yourself if you want to know what to expect -- that pace was last looked"
echo "at in December 2026 and is not worth repeating here as though it were"
echo "still true."
