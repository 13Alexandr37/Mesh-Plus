# MESH+ for macOS

The macOS build is a native SwiftUI/WebKit app. It packages the embedded MESH+
client payload, its Node.js API server, npm dependencies, and a universal Node
runtime. These resources are part of the macOS app and are not published as a
separate website.

At launch the app starts its server on loopback and opens the client in a native
window. The standard title bar is hidden; navigation and the M+ mark sit in a
compact draggable top strip. Closing the last window exits the app and stops
the server.

## Build

Requirements: macOS, Xcode Command Line Tools, and Node.js 18+ (build time only).

```bash
./macOS/build-macos-app.sh
open "macOS/build/MESH+.app"
```

The app itself does not require a separate Node.js installation. To build for a
single architecture, pass `MESH_MAC_ARCHS=arm64` or `MESH_MAC_ARCHS=x86_64`.
The default build includes both architectures.

The OAuth callback uses the `dnevnik-mes://` URL scheme and returns to the app
automatically. External login and payment pages open in the default browser;
the diary remains in the MESH+ window.

Session data and optional OAuth configuration are kept outside the app bundle
in `~/Library/Application Support/MESH+`. The build script deliberately does
not copy the development `.env` or `.mesh-session.json` into the app.
