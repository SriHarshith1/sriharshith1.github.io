#!/bin/sh
# Sync one project from a local checkout into the site, then commit and push the site.
# The project's git hook runs this (see scripts/install-hook.sh). Uses this Mac's own git login, no token.
#   scripts/sync-local.sh <project> <path to the project checkout>
set -e
SITE="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$1"; SRC="$2"
cd "$SITE"
git pull --quiet --rebase --autostash origin main
node scripts/sync-projects.mjs --only "$PROJECT" --src "$PROJECT=$SRC"
# Stage only the files this project writes, never other work in the site folder.
FILES=$(node -e 'const p=require("./projects.json").projects.find(x=>x.name===process.argv[1]);console.log([...(p.copy??[]),...(p.inject??[])].map(f=>f.to).join("\n"))' "$PROJECT")
echo "$FILES" | xargs git add --
if echo "$FILES" | xargs git diff --cached --quiet --; then echo "site: nothing changed"; exit 0; fi
# Commit only these paths, so other staged work in the site stays out of this commit.
echo "$FILES" | xargs git commit --quiet -m "Sync $PROJECT from its repo" --
git push --quiet origin main
echo "site: pushed $(git log --oneline -1)"
