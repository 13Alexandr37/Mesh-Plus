#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MACOS_ROOT="$ROOT/macOS"
SERVER_SOURCE="$MACOS_ROOT/Resources/Server"
APP="${1:-"$MACOS_ROOT/build/MESH+.app"}"
APP="$(python3 -c 'import os,sys; print(os.path.abspath(sys.argv[1]))' "$APP")"
CONTENTS="$APP/Contents"
RESOURCES="$CONTENTS/Resources"
SERVER="$RESOURCES/Server"
SOURCE="$MACOS_ROOT/Sources/MESHPlusMacApp.swift"
NODE_BIN="$(command -v node || true)"

if [[ -e "$APP" ]]; then
  echo "Output already exists; choose a fresh destination or remove it manually:"
  echo "  $APP"
  exit 2
fi

if [[ -z "$NODE_BIN" ]]; then
  echo "Node.js is required only while building the app (Node 18+)."
  exit 2
fi

if ! command -v swiftc >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Install Xcode Command Line Tools and Node.js 18+ before building."
  exit 2
fi

mkdir -p "$CONTENTS/MacOS" "$SERVER"
cp "$MACOS_ROOT/Info.plist" "$CONTENTS/Info.plist"
cp "$NODE_BIN" "$RESOURCES/node"
chmod 755 "$RESOURCES/node"

# Build the M+ mark as the native app icon.
ICONSET="$RESOURCES/AppIcon.iconset"
swift "$MACOS_ROOT/Scripts/GenerateAppIcon.swift" "$ICONSET"
iconutil --convert icns --output "$RESOURCES/AppIcon.icns" "$ICONSET"
rm -r "$ICONSET"

# Copy only the app's embedded client payload.
# User .env and .mesh-session.json are intentionally excluded.
cp "$SERVER_SOURCE/server.js" "$SERVER_SOURCE/app.js" "$SERVER_SOURCE/styles.css" "$SERVER_SOURCE/index.html" "$SERVER/"
cp "$SERVER_SOURCE/package.json" "$SERVER_SOURCE/package-lock.json" "$RESOURCES/"
npm ci --omit=dev --ignore-scripts --prefix "$RESOURCES"

SDK_PATH="$(xcrun --show-sdk-path)"
ARCHS="${MESH_MAC_ARCHS:-arm64 x86_64}"
TEMP_BINARIES=()
for ARCH in $ARCHS; do
  BINARY="$CONTENTS/MacOS/MESHPlus-$ARCH"
  swiftc \
    -swift-version 5 \
    -parse-as-library \
    -target "$ARCH-apple-macosx13.0" \
    -sdk "$SDK_PATH" \
    -framework AppKit \
    -framework SwiftUI \
    -framework WebKit \
    -o "$BINARY" \
    "$SOURCE"
  TEMP_BINARIES+=("$BINARY")
done

if [[ "${#TEMP_BINARIES[@]}" -eq 1 ]]; then
  mv "${TEMP_BINARIES[0]}" "$CONTENTS/MacOS/MESHPlus"
else
  lipo -create "${TEMP_BINARIES[@]}" -output "$CONTENTS/MacOS/MESHPlus"
  for BINARY in "${TEMP_BINARIES[@]}"; do
    rm "$BINARY"
  done
fi
chmod 755 "$CONTENTS/MacOS/MESHPlus"

if command -v swift-stdlib-tool >/dev/null 2>&1; then
  mkdir -p "$CONTENTS/Frameworks"
  swift-stdlib-tool --copy --scan-executable "$CONTENTS/MacOS/MESHPlus" --destination "$CONTENTS/Frameworks"
fi

if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$APP"
fi

echo "Built MESH+ for macOS:"
echo "  $APP"
