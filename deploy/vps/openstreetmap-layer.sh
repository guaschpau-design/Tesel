#!/usr/bin/env bash
# Builds one of the archives the server publishes from what OpenStreetMap maps in the area in
# TESEL_MAP_BBOX, asked of the Overpass API, with the notice their licence (ODbL) asks for in a
# .txt file next to it:
# - aid-points: defibrillators, fire hydrants, drinking water and emergency landing sites
#   (ADR-0165), at /maps/aid-points.pmtiles;
# - landmarks: power lines and towers, telecommunication masts, peaks and care homes (ADR-0170),
#   at /maps/landmarks.pmtiles.
#
#   openstreetmap-layer.sh aid-points|landmarks [DIRECTORY]
#
# The build runs in the server's own image (TESEL_IMAGE, set by update.sh once its signature is
# verified): apps/server/src/maps/build-<archive>.ts. As with the base map (maps.sh), the new
# file replaces the old one only once complete and not much smaller, so the layer never
# disappears or breaks, and any failure ends the script with an error, so the archive's service
# (tesel-aid-points, tesel-landmarks) fails and alerts. Run by install.sh the first time and by
# the service's timer every week after.

set -euo pipefail

ARCHIVE="${1:-}"
DIR="${2:-/opt/tesel/maps}"
# West, south, east, north: the base map's area.
BBOX="${TESEL_MAP_BBOX:--18.4,27.4,4.6,44.0}"
# The image's unprivileged user ("node"), which writes the archive.
BUILDER_USER="1000:1000"
# A new archive smaller than this share of the current one means a build went wrong.
MIN_SIZE_PERCENT=50

fail() {
  echo "$*" >&2
  exit 1
}

case "$ARCHIVE" in
  aid-points)
    CONTENTS="Defibrillators, fire hydrants, drinking water and emergency landing sites" ;;
  landmarks)
    CONTENTS="Power lines and towers, telecommunication masts, peaks and care homes" ;;
  *) fail "usage: openstreetmap-layer.sh aid-points|landmarks [DIRECTORY]" ;;
esac
[[ -n "${TESEL_IMAGE:-}" ]] || fail "TESEL_IMAGE is not set: update.sh sets it once the server runs."

install -m 0755 -d "$DIR"
exec 9> "$DIR/.$ARCHIVE.lock"
flock --nonblock 9 || fail "Another build of the $ARCHIVE is running."

current="$DIR/$ARCHIVE.pmtiles"
# Written by the image's unprivileged user, in a folder of its own.
build="$DIR/.$ARCHIVE-build"
rm -rf "$build"
install -m 0700 -o "${BUILDER_USER%:*}" -g "${BUILDER_USER#*:}" -d "$build"
trap 'rm -rf "$build"' EXIT

echo "Building the $ARCHIVE of $BBOX"
docker run --rm --user "$BUILDER_USER" --cap-drop ALL --security-opt no-new-privileges \
  --memory 1g --volume "$build:/maps" --entrypoint node "$TESEL_IMAGE" \
  "apps/server/src/maps/build-$ARCHIVE.ts" --bbox="$BBOX" --out="/maps/$ARCHIVE.pmtiles"
current_kb=0
[[ -f "$current" ]] && current_kb=$(($(stat -c %s "$current") / 1024))
new_kb=$(($(stat -c %s "$build/$ARCHIVE.pmtiles") / 1024))
((new_kb > 0 && new_kb * 100 >= current_kb * MIN_SIZE_PERCENT)) ||
  fail "The new $ARCHIVE ($new_kb KB) are much smaller than the current ones ($current_kb KB); keeping the current ones."

# Same file system, so the rename swaps the archives at once.
chown root:root "$build/$ARCHIVE.pmtiles"
chmod 0644 "$build/$ARCHIVE.pmtiles"
mv "$build/$ARCHIVE.pmtiles" "$current"
cat > "$DIR/$ARCHIVE.txt" <<NOTICE
$ARCHIVE.pmtiles

$CONTENTS from OpenStreetMap, © OpenStreetMap contributors, available under the Open Database
License (ODbL) 1.0: https://www.openstreetmap.org/copyright

Built for the area $BBOX (west, south, east, north) on $(date -u +%Y-%m-%d) by Tesel's
deploy/vps/openstreetmap-layer.sh.
NOTICE
chmod 0644 "$DIR/$ARCHIVE.txt"
echo "The $ARCHIVE are ready: ${new_kb} KB"
