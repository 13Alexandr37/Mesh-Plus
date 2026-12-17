#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
DEST="${MESH_PLUS_PREFIX:-$HOME/.local}"
APP_DIR="$DEST/opt/mesh-plus"

if [[ ! -x "$ROOT/runtime/bin/node" ]]; then
  echo "This archive does not include the Node runtime for this CPU architecture." >&2
  exit 1
fi

mkdir -p "$APP_DIR" "$DEST/bin" "$DEST/share/applications" "$DEST/share/icons/hicolor/512x512/apps"
cp -a "$ROOT/runtime" "$ROOT/server" "$ROOT/packaging" "$APP_DIR/"
install -m 755 "$ROOT/mesh-plus" "$DEST/bin/mesh-plus"
sed "s|^Exec=.*|Exec=$DEST/bin/mesh-plus %u|" "$ROOT/packaging/mesh-plus.desktop" \
  > "$DEST/share/applications/mesh-plus.desktop"
chmod 644 "$DEST/share/applications/mesh-plus.desktop"
install -m 644 "$ROOT/packaging/mesh-plus.png" "$DEST/share/icons/hicolor/512x512/apps/mesh-plus.png"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q "$DEST/share/applications" >/dev/null 2>&1 || true
fi
printf 'Installed MESH+ to %s\n' "$DEST"
if [[ "$DEST" == "$HOME/.local" && ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
  echo "Add \$HOME/.local/bin to PATH to run 'mesh-plus' from a terminal."
fi
echo "Launch MESH+ from your applications menu or run: $DEST/bin/mesh-plus"
