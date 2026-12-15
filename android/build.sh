#!/bin/zsh
# Build the Modern and Legacy test APKs. Signing is the standard Android debug key.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
CLIENT_ROOT="${MESH_CLIENT_ROOT:-"$ROOT/../macOS/Resources/Server"}"
DST="$ROOT/app/src/main/assets/nodejs-project"
GRADLE="${GRADLE:-gradle}"

: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17 installation}"
ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${ANDROID_HOME:?Set ANDROID_HOME to Android SDK 34}"
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if [[ ! -x "$JAVA_HOME/bin/java" ]]; then
  echo "JAVA_HOME does not point to a working JDK: $JAVA_HOME" >&2
  exit 2
fi

if [[ ! -f "$CLIENT_ROOT/server.js" || ! -f "$CLIENT_ROOT/app.js" ]]; then
  echo "Embedded MESH+ client sources not found at: $CLIENT_ROOT" >&2
  exit 2
fi

if ! command -v "$GRADLE" >/dev/null 2>&1 && [[ ! -x "$GRADLE" ]]; then
  echo "Gradle 8.7 was not found. Set GRADLE to its executable path." >&2
  exit 2
fi

export JAVA_HOME
echo "sdk.dir=$ANDROID_HOME" > "$ROOT/local.properties"

# Sync the current embedded client. Keep env.txt as the safe template shipped
# with the Android source; never copy a developer's .env into the APK.
cp "$CLIENT_ROOT/index.html" "$CLIENT_ROOT/app.js" "$CLIENT_ROOT/styles.css" "$DST/"

# Transpile the Node backend for nodejs-mobile's Node 12 runtime.
npx --yes esbuild@0.21.5 "$CLIENT_ROOT/server.js" --target=node12 --platform=node \
  --outfile="$DST/server.js" --log-level=warning

cd "$ROOT"
"$GRADLE" assembleModernDebug assembleLegacyDebug --no-daemon

echo ""
echo "Modern (Android 8+): $ROOT/app/build/outputs/apk/modern/debug/app-modern-debug.apk"
echo "Legacy (Android 5+): $ROOT/app/build/outputs/apk/legacy/debug/app-legacy-debug.apk"
