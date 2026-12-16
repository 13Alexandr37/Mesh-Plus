#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
LINUX="$ROOT/linux"
CLIENT="$ROOT/macOS/Resources/Server"
OUT="${1:-$ROOT/linux/dist}"
NODE_VERSION="${NODE_VERSION:-v22.24.0}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for tool in curl tar npm dpkg-deb sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing required build tool: $tool" >&2; exit 1; }
done

mkdir -p "$OUT"
CHECKSUMS="$TMP/SHASUMS256.txt"
curl -fsSL "https://nodejs.org/dist/${NODE_VERSION}/SHASUMS256.txt" -o "$CHECKSUMS"

for spec in "x64:amd64" "arm64:arm64"; do
  NODE_ARCH="${spec%%:*}"
  DEB_ARCH="${spec##*:}"
  NODE_TARBALL="node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
  NODE_URL="https://nodejs.org/dist/${NODE_VERSION}/${NODE_TARBALL}"
  EXPECTED="$(awk -v file="$NODE_TARBALL" '$2 == file { print $1; exit }' "$CHECKSUMS")"
  [[ -n "$EXPECTED" ]] || { echo "Node checksum not found for $NODE_TARBALL" >&2; exit 1; }

  curl -fsSL "$NODE_URL" -o "$TMP/$NODE_TARBALL"
  ACTUAL="$(sha256sum "$TMP/$NODE_TARBALL" | awk '{print $1}')"
  [[ "$ACTUAL" == "$EXPECTED" ]] || { echo "Checksum verification failed: $NODE_TARBALL" >&2; exit 1; }

  STAGE="$TMP/stage-$NODE_ARCH"
  mkdir -p "$STAGE/runtime/bin" "$STAGE/server" "$STAGE/docs"
  tar -xJf "$TMP/$NODE_TARBALL" -C "$TMP"
  NODE_EXTRACT="$TMP/node-${NODE_VERSION}-linux-${NODE_ARCH}"
  cp "$NODE_EXTRACT/bin/node" "$STAGE/runtime/bin/node"
  chmod 755 "$STAGE/runtime/bin/node"
  cp "$NODE_EXTRACT/LICENSE" "$STAGE/docs/Node.js-LICENSE.txt"
  cp "$CLIENT/server.js" "$CLIENT/app.js" "$CLIENT/styles.css" "$CLIENT/index.html" "$STAGE/server/"
  cp "$CLIENT/package.json" "$CLIENT/package-lock.json" "$STAGE/server/"
  (cd "$STAGE/server" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

  mkdir -p "$STAGE/packaging" "$STAGE/docs"
  cp "$LINUX/mesh-plus" "$LINUX/install.sh" "$LINUX/uninstall.sh" "$STAGE/"
  cp "$LINUX/packaging/mesh-plus.desktop" "$STAGE/packaging/"
  cp "$ROOT/assets/mesh-plus-linux.png" "$STAGE/packaging/mesh-plus.png"
  cp "$LINUX/README.md" "$STAGE/README.md"
  cp "$ROOT/LICENSE" "$STAGE/docs/LICENSE"
  chmod 755 "$STAGE/mesh-plus" "$STAGE/install.sh" "$STAGE/uninstall.sh"

  TAR_NAME="MESH-plus-Linux-${NODE_ARCH}-1.0.tar.gz"
  PORTABLE_ROOT="$TMP/MESH-plus-Linux-${NODE_ARCH}-1.0"
  mkdir -p "$PORTABLE_ROOT"
  cp -a "$STAGE/." "$PORTABLE_ROOT/"
  tar -czf "$OUT/$TAR_NAME" -C "$TMP" "MESH-plus-Linux-${NODE_ARCH}-1.0"

  PKG="$TMP/pkg-$DEB_ARCH"
  mkdir -p "$PKG/DEBIAN" "$PKG/usr/lib/mesh-plus" "$PKG/usr/bin" \
    "$PKG/usr/share/applications" "$PKG/usr/share/icons/hicolor/512x512/apps" \
    "$PKG/usr/share/doc/mesh-plus"
  cp -a "$STAGE/runtime" "$STAGE/server" "$PKG/usr/lib/mesh-plus/"
  install -m 755 "$LINUX/mesh-plus" "$PKG/usr/bin/mesh-plus"
  install -m 644 "$LINUX/packaging/mesh-plus.desktop" "$PKG/usr/share/applications/mesh-plus.desktop"
  install -m 644 "$ROOT/assets/mesh-plus-linux.png" "$PKG/usr/share/icons/hicolor/512x512/apps/mesh-plus.png"
  install -m 644 "$LINUX/README.md" "$PKG/usr/share/doc/mesh-plus/README.md"
  install -m 644 "$ROOT/LICENSE" "$PKG/usr/share/doc/mesh-plus/copyright"
  install -m 644 "$NODE_EXTRACT/LICENSE" "$PKG/usr/share/doc/mesh-plus/Node.js-LICENSE.txt"
  cat > "$PKG/DEBIAN/control" <<EOF
Package: mesh-plus
Version: 1.0.0
Section: education
Priority: optional
Architecture: $DEB_ARCH
Maintainer: MESH+ contributors
Description: MESH+ school diary for Linux
 Local MESH+ client for grades, timetable and homework.
EOF
  chmod 755 "$PKG/DEBIAN"
  chmod 644 "$PKG/DEBIAN/control"
  dpkg-deb --root-owner-group --build "$PKG" "$OUT/mesh-plus_1.0.0_${DEB_ARCH}.deb" >/dev/null
done

(cd "$OUT" && sha256sum ./*.deb ./*.tar.gz > SHA256SUMS.txt)
echo "Linux packages built in: $OUT"
