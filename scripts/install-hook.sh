#!/bin/sh
# Install a post-commit hook in a project checkout. After a commit on the branch named in
# projects.json, the hook syncs that project into the site and pushes the site.
#   scripts/install-hook.sh <project> <path to the project checkout>
set -e
SITE="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$1"; REPO="$(cd "$2" && pwd)"
BRANCH=$(node -e 'console.log(require(process.argv[1]).projects.find(x=>x.name===process.argv[2]).branch)' "$SITE/projects.json" "$PROJECT")
HOOK="$REPO/.git/hooks/post-commit"
cat > "$HOOK" <<HOOK
#!/bin/sh
# Installed by $SITE/scripts/install-hook.sh: keeps the portfolio site in step with this repo.
[ "\$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || exit 0
"$SITE/scripts/sync-local.sh" "$PROJECT" "$REPO" >> "$REPO/.git/site-sync.log" 2>&1 \\
  && tail -1 "$REPO/.git/site-sync.log" \\
  || echo "site sync failed, see .git/site-sync.log"
exit 0
HOOK
chmod +x "$HOOK"
echo "installed $HOOK (branch $BRANCH)"
