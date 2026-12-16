#!/usr/bin/env bash
set -euo pipefail

DEST="${MESH_PLUS_PREFIX:-$HOME/.local}"
rm -f "$DEST/bin/mesh-plus" \
  "$DEST/share/applications/mesh-plus.desktop" \
  "$DEST/share/icons/hicolor/512x512/apps/mesh-plus.png"
rm -rf "$DEST/opt/mesh-plus"
echo "Removed MESH+ application files from $DEST (user data was kept)."
