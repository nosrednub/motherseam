#!/bin/bash
# Publish the game to github.com/nosrednub/motherseam as its own repo.
#
#   motherseam/scripts/publish.sh "What changed"
#
# This workspace holds other games and a history made with another identity, so it is never pushed.
# Instead the committed game (motherseam/ + shared/engine) is copied over a fresh clone of the public
# repo and committed there with the personal account and its no-reply address. The playable page,
# https://nosrednub.github.io/motherseam/, is then rebuilt from the same commit (branch gh-pages).
set -euo pipefail

OWNER=nosrednub
REPO="$OWNER/motherseam"
EMAIL="295714+nosrednub@users.noreply.github.com"
MSG="${1:?usage: publish.sh \"What changed\"}"

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$ROOT"
if [ -n "$(git status --porcelain -- motherseam shared tsconfig.base.json .gitignore)" ]; then
  echo "Commit your changes first: only committed work is published." >&2; exit 1
fi

GH_TOKEN="$(gh auth token --user "$OWNER")"; export GH_TOKEN
# the empty helper drops the globally configured one (another identity) for these commands only
pgit() {
  git -c credential.helper= -c 'credential.helper=!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f' \
    -c user.name="$OWNER" -c user.email="$EMAIL" -c commit.gpgsign=false -c core.hooksPath=/dev/null "$@"
}

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
pgit clone -q "https://github.com/$REPO.git" "$TMP/repo"
cd "$TMP/repo"
git symbolic-ref HEAD refs/heads/main
git ls-files -z | xargs -0 rm -f
git -C "$ROOT" archive HEAD motherseam shared tsconfig.base.json .gitignore | tar -x

# the front page is the game's README, with its paths pointed into the folder
sed -e 's#(docs/#(motherseam/docs/#g' -e 's#`src/#`motherseam/src/#g' -e 's#`test`#`motherseam/test`#' motherseam/README.md > README.md
rm motherseam/README.md
node -e '
  const p = JSON.parse(require("fs").readFileSync(process.argv[1] + "/package.json"));
  p.name = "motherseam-workspace";
  p.workspaces = ["shared/*", "motherseam"];
  for (const k of Object.keys(p.scripts)) if (k.includes("hollowmoon")) delete p.scripts[k];
  require("fs").writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
' "$ROOT"
cp "$ROOT/package-lock.json" .
npm install --package-lock-only --silent --no-audit --no-fund

# nothing private goes out
DOMAIN="$(git -C "$ROOT" config user.email | sed 's/.*@//; s/\./\\./g')"
if grep -rIlE --exclude-dir=.git "@${DOMAIN:-none}|$HOME" .; then
  echo "Private details found in the files above; nothing was pushed." >&2; exit 1
fi

pgit add -A
if pgit diff --cached --quiet; then
  echo "Code already up to date."
else
  pgit commit -q -m "$MSG" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
  pgit push -q origin main
  echo "Published $(git rev-parse --short HEAD) to https://github.com/$REPO"
fi

# the playable page: the whole game in one file, on a branch that only ever holds the latest build
npm ci --silent --no-audit --no-fund
npm run build:artifact -w motherseam --silent > /dev/null
mkdir "$TMP/page"
cp motherseam/dist-artifact/motherseam.html "$TMP/page/index.html"
touch "$TMP/page/.nojekyll"
SRC="$(git rev-parse --short HEAD)"
cd "$TMP/page"
pgit init -q -b gh-pages
pgit add -A
pgit commit -q -m "Playable build of $SRC"
pgit push -q --force "https://github.com/$REPO.git" gh-pages
echo "Playable at https://$OWNER.github.io/${REPO#*/}/ (live in a minute or so)"
