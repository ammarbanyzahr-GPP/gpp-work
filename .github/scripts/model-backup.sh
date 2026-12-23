#!/bin/bash
# model-backup.sh [commit on main]
# Saves the app's model as a restore point: a GitHub release with a zip of the site, tagged on the commit it came from.
# Without a commit it saves the model that is live now, and does nothing if that model is already saved.
# The newest KEEP restore points stay. Older ones are removed, but only after the new one was read back and compared.
# Statuses, photos and reports are not part of the model and are not in here.
# A name holds the time (Baghdad) the model was published and its dataVersion: restore-2026-12-23-1842-v208
set -euo pipefail
KEEP=4
NAME='^restore-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}-v[0-9]+$'
MODEL=(data.enc bg.enc bg2.enc rpt.enc index.html m3d.js config.js)
SKIP=(':(exclude)drawings' ':(exclude)android' ':(exclude)import' ':(exclude)gpp-work.apk' ':(exclude).github')

saved() { gh release list --limit 200 --json tagName,isDraft --jq '.[] | select(.isDraft | not) | .tagName' | { grep -E "$NAME" || true; } | sort -r; }
when() { TZ=Asia/Baghdad git log -1 --format=%cd --date="format-local:$1" "$POINT"; }

if [ -n "${1:-}" ]; then
  POINT=$(git rev-parse --verify --quiet "$1^{commit}") || { echo "::error::There is no commit $1"; exit 1; }
  git merge-base --is-ancestor "$POINT" origin/main || { echo "::error::$1 was never on main"; exit 1; }
else
  POINT=$(git log --first-parent -1 --format=%H origin/main -- "${MODEL[@]}")
fi
VERSION=$(git show "$POINT:config.js" | grep -oP 'dataVersion:\s*\K[0-9]+')
TAG=restore-$(when %Y-%m-%d-%H%M)-v$VERSION
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

HAVE=$(saved)
if grep -qx "$TAG" <<<"$HAVE"; then
  echo "$TAG is already saved, the model has not changed since"
else
  git archive --format=zip -o "$TMP/$TAG.zip" "$POINT" -- . "${SKIP[@]}"
  PREV=$(awk -v t="$TAG" '$0 < t' <<<"$HAVE" | head -1)
  {
    echo "The GPP Work model as it was published on $(when '%d %b %Y at %H:%M') (Baghdad), version $VERSION, commit $POINT."
    echo "Statuses, photos and reports are not in this file, and going back to it does not change them."
    PREVC=$([ -z "$PREV" ] || gh api "repos/{owner}/{repo}/commits/$PREV" --jq .sha)
    if [ -n "$PREVC" ]; then
      printf '\nChanges since %s:\n' "$PREV"
      git log --first-parent --max-count=100 --format='- %s' "$PREVC..$POINT"
    fi
  } >"$TMP/notes.md"
  gh release create "$TAG" "$TMP/$TAG.zip" --target "$POINT" --latest=false \
    --title "Model of $(when '%d %b %Y, %H:%M') (version $VERSION)" --notes-file "$TMP/notes.md"
  echo "saved $TAG"
fi

# Read the restore point back: its tag has to be on the right commit and every model file has to be the same as in git.
[ "$(gh api "repos/{owner}/{repo}/commits/$TAG" --jq .sha)" = "$POINT" ] || { echo "::error::$TAG is not on commit $POINT"; exit 1; }
gh release download "$TAG" --pattern "$TAG.zip" --dir "$TMP/back"
unzip -q "$TMP/back/$TAG.zip" -d "$TMP/site"
for f in "${MODEL[@]}"; do
  if [ ! -s "$TMP/site/$f" ] || ! git show "$POINT:$f" | cmp - "$TMP/site/$f"; then
    echo "::error::$f in $TAG is not the published file"
    exit 1
  fi
done
echo "checked $TAG: all ${#MODEL[@]} model files are the same as the published ones"

saved | tail -n +$((KEEP + 1)) | while read -r OLD; do
  gh release delete "$OLD" --cleanup-tag --yes
  echo "removed $OLD, only the newest $KEEP are kept"
done
{ echo "Restore points:"; saved | sed 's/^/- /'; } | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
