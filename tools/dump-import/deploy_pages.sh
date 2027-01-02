#!/bin/zsh
# Build the GI frontend and publish ONLY the built site (no source, no dump) to GitHub Pages.
# Default target: org site https://gi-beta73.github.io/  (repo gi-beta73/gi-beta73.github.io, branch main)
# Usage: tools/dump-import/deploy_pages.sh [owner=gi-beta73] [repo=<owner>.github.io] [branch=main]
# Needs `gh auth login` once (account must be an owner of the org).
#
# A persistent local copy of the published site lives in ~/.cache/<repo>-site. New builds are
# copied on top WITHOUT deleting old content-hashed assets, so browsers that still have an older
# index.html cached can load their chunks; and only changed files are uploaded (fast deploys).
set -e
cd ${0:A:h}/../..
REPO_ROOT=$PWD
OWNER=${1:-gi-beta73}
REPO=${2:-$OWNER.github.io}
BRANCH=${3:-main}
SITE=$HOME/.cache/${REPO%.github.io}-site
eval "$(fnm env)" && fnm use 24 >/dev/null
gh auth setup-git

# every deploy is a release: the changelog's newest version must not be tagged yet (add one first:
# node tools/site/release.mjs draft > entry.json, edit it, release.mjs add entry.json, commit).
# REDEPLOY=1 publishes the same release again (say, after a failed Pages run).
VERSION=$(node -p "require('./libs/gi/ui/src/changelog/changelog.json')[0].version")
if git rev-parse -q --verify "refs/tags/v$VERSION" >/dev/null && [ "$REDEPLOY" != 1 ]; then
  echo "ABORT: v$VERSION is already released. Add the next release to the changelog first."; exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "ABORT: commit first (the release is tagged on HEAD)"; exit 1
fi
gh repo view $OWNER/$REPO >/dev/null 2>&1 || gh repo create $OWNER/$REPO --public --description "Genshin Optimizer (unofficial build)"

# what players see, checked in ~20 s (minutes on a Mac that saves power) before anything is built: every sheet label reads as English
# text, no sheet renames a stat for the others, the released build's sheets have every talent
if ! (cd libs/gi/sheets && npx vitest run --maxWorkers=4 --testTimeout=180000 --reporter=dot); then
  echo "ABORT: the sheet tests failed (labels, released sheets): fix them before deploying"; exit 1
fi

# images are converted to WebP at build time (apps/frontend/vite-plugin-webp.mts); without cwebp
# the site still works but ships ~4x larger PNGs
command -v cwebp >/dev/null || echo "WARNING: cwebp not found (brew install webp): images will ship as large PNGs"
rm -rf dist/apps/frontend   # vite does not empty an outDir outside the app root (stale bundles)
GO_SOURCEMAPS=1 NX_DAEMON=false yarn nx run frontend:build --parallel=1 --skip-nx-cache
# the source maps stay on this machine: the Errors page of the feedback viewer reads crashes with them
node tools/site/keep-source-maps.mjs dist/apps/frontend
# safety scan: abort if tracker/ad code or build-machine environment leaked into the bundle
if grep -rqlE "googletagmanager|gtag\(|googlesyndication|adsbygoogle|lootbar|CLAUDE_CODE|SSH_AUTH_SOCK|$USER" dist/apps/frontend; then
  echo "ABORT: tracker/ad/env leak found in bundle"; exit 1
fi
touch dist/apps/frontend/.nojekyll            # keep files starting with "_"

if [ ! -d $SITE/.git ]; then
  git clone -q --depth 1 --branch $BRANCH https://github.com/$OWNER/$REPO.git $SITE 2>/dev/null || {
    mkdir -p $SITE && git -C $SITE init -q -b $BRANCH && git -C $SITE remote add origin https://github.com/$OWNER/$REPO.git; }
fi
# copy the new build over the old one (no --delete: old hashed assets stay available)
rsync -a dist/apps/frontend/ $SITE/
cd $SITE
git add -A
# the assets of the new build and of the last 12 deploys stay (open tabs, and pages the browser
# kept, still load their chunks: there can be 8 deploys in a day);
# older ones go: GitHub Pages timed out publishing ~15.7K files. A failed prune doesn't stop the
# deploy.
python3 -I $REPO_ROOT/tools/site/prune_site.py $SITE $REPO_ROOT/dist/apps/frontend 12 --apply ||
  echo "WARNING: old builds not pruned (the deploy goes on)"
# tabs a browser brings back with the page of a build from before v2.0.1 load anew by themselves
node $REPO_ROOT/tools/site/old-starts.mjs $SITE beta && git add assets ||
  echo "WARNING: no start scripts for old tabs (the deploy goes on)"
git -c user.name="$OWNER" -c user.email="$OWNER@users.noreply.github.com" commit -q -m "Deploy v$VERSION $(date '+%F %T')" || echo "nothing changed"
git push -q origin $BRANCH
gh api -X POST repos/$OWNER/$REPO/pages -f "source[branch]=$BRANCH" -f "source[path]=/" >/dev/null 2>&1 || true
echo "Pushed $(git rev-parse --short HEAD). The Pages workflow deploys it (~30 s, longer with many new files): https://$REPO/"
# stellaroptimizer.com: the released-only build (no beta content: apps/frontend/beta-content.json)
# on Cloudflare Pages, the site search engines show (the GitHub site's pages are noindex or name
# it as canonical). Built while GitHub Pages deploys; any beta content (or tracker/env leak) in it
# stops the upload. Its deployed files are kept in ~/.cache/stellaroptimizer-site, which is what
# gets uploaded: the new build plus the last builds' hashed assets.
# Needs `npx wrangler@4 login` once.
CF_PROJECT=${CF_PAGES_PROJECT:-stellar-optimizer}
COM_SITE=$HOME/.cache/stellaroptimizer-site
COM_LIVE=
upload_com() {
  local try
  for try in 1 2 3; do
    npx --yes wrangler@4 pages deploy $COM_SITE --project-name $CF_PROJECT \
      --branch main --commit-hash $(git rev-parse HEAD) --commit-message "$1" --commit-dirty=true &&
      return 0
    [ $try = 3 ] || { echo "The upload to Cloudflare failed ($try of 3): again in 30 s"; sleep 30; }
  done
  return 1
}
cd $REPO_ROOT
rm -rf dist/apps/frontend-released
if ! GO_RELEASED=1 GO_SOURCEMAPS=1 NX_DAEMON=false yarn nx run frontend:build --parallel=1 --skip-nx-cache; then
  echo "WARNING: the released build failed: stellaroptimizer.com not updated"
elif ! node tools/site/keep-source-maps.mjs dist/apps/frontend-released; then
  echo "WARNING: the released build's source maps are still in it: stellaroptimizer.com not updated"
elif grep -rqlE "googletagmanager|gtag\(|googlesyndication|adsbygoogle|lootbar|CLAUDE_CODE|SSH_AUTH_SOCK|$USER" dist/apps/frontend-released; then
  echo "WARNING: tracker/ad/env leak in the released build: stellaroptimizer.com not updated"
elif ! node tools/site/beta-leak-scan.mjs dist/apps/frontend-released; then
  echo "WARNING: beta content in the released build: stellaroptimizer.com not updated"
else
  # sitemap <lastmod>: the deployed date for unchanged pages, today for changed ones; the changed
  # URLs are submitted to IndexNow once the upload is live
  node tools/site/seo-publish.mjs lastmod dist/apps/frontend-released $COM_SITE > /tmp/indexnow-urls.txt
  # the new scripts go up first, beside the pages that are live: for a minute or two after an upload
  # some of Cloudflare's locations have its pages but not its new files, and the app didn't load there
  if [ -f $COM_SITE/index.html ]; then
    cp -R dist/apps/frontend-released/assets/. $COM_SITE/assets/
    if upload_com "v$VERSION, its files"; then
      sleep 120
    else
      echo "WARNING: the new files did not go up ahead of the pages (the deploy goes on)"
    fi
  fi
  if ! node tools/site/keep-builds.mjs dist/apps/frontend-released $COM_SITE 12; then
    echo "WARNING: too many files to upload: stellaroptimizer.com not updated"
  else
    node tools/site/old-starts.mjs $COM_SITE released ||
      echo "WARNING: no start scripts for old tabs (the deploy goes on)"
    if upload_com "v$VERSION"; then
      COM_LIVE=1
    else
      echo "WARNING: the Cloudflare Pages upload failed: stellaroptimizer.com still serves the previous version"
    fi
  fi
fi
# tell Bing/Yandex/… about the changed pages (waits until the deploy serves them)
if [ -n "$COM_LIVE" ]; then
  node tools/site/seo-publish.mjs indexnow $COM_SITE < /tmp/indexnow-urls.txt || echo "IndexNow submission failed (not fatal)"
fi
# the release: tag v$VERSION on the source commit and publish its notes on GitHub
cd $REPO_ROOT && node tools/site/release.mjs publish
if [ -z "$COM_LIVE" ]; then
  echo "ERROR: stellaroptimizer.com still serves the previous version (the WARNING above says why)."
  echo "Once that is solved, publish v$VERSION again: REDEPLOY=1 tools/dump-import/deploy_pages.sh"
  exit 1
fi
