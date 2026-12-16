# Dependency Graph

## Modules and important dependencies

```mermaid
flowchart LR
    subgraph DesktopServer["macOS/Resources/Server (source of truth)"]
        ServerJS["server.js"]
        AppJS["app.js"]
        Styles["styles.css"]
        IndexHTML["index.html"]
        PkgJSON["package.json + package-lock.json"]
    end

    subgraph Platform["Platform wrappers"]
        MacSwift["macOS/Sources/MESHPlusMacApp.swift"]
        MacBuild["macOS/build-macos-app.sh"]
        LinuxLauncher["linux/mesh-plus"]
        LinuxBuild["linux/scripts/build-linux.sh"]
        AndroidJava["MainActivity.java"]
        AndroidJNI["native-lib.cpp"]
        AndroidMain["assets/nodejs-project/main.js"]
        AndroidBuild["android/build.sh"]
    end

    subgraph Generated["Generated / copied payloads"]
        AndroidServer["assets/nodejs-project/server.js (esbuild node12)"]
        AndroidSPA["assets/nodejs-project/app.js|styles.css|index.html"]
        MacBundle["macOS/build/MESH+.app bundle"]
        LinuxDist["linux/dist .deb + .tar.gz"]
    end

    subgraph ThirdParty["Third-party runtime"]
        Express(["express ^4.21.2"])
        QRCode(["qrcode ^1.5.4"])
        NodeFetch(["node-fetch ^2.7.0 (Android only)"])
        AbortC(["abort-controller ^3.0.0 (Android only)"])
        NodeBin(["Node.js runtime: host >=18 on macOS/Linux, bundled v22.24.0 on Linux, nodejs-mobile Node 12 on Android"])
    end

    MacBuild -->|copies| DesktopServer
    MacBuild -->|compiles| MacSwift
    MacBuild -->|npm ci --omit=dev| MacBundle
    LinuxBuild -->|copies| DesktopServer
    LinuxBuild -->|copies launcher/install| LinuxDist
    LinuxBuild -->|downloads Node v22.24.0| LinuxDist
    AndroidBuild -->|copies app.js/styles/index.html| AndroidSPA
    AndroidBuild -->|esbuild tarball| AndroidServer
    AndroidBuild -->|assembleModern/LegacyDebug| AndroidJava
    MacSwift -->|spawns Node server.js| ServerJS
    LinuxLauncher -->|spawns Node server.js| ServerJS
    AndroidMain --> AndroidServer
    AndroidJava -->|JNI node::Start| AndroidJNI
    AndroidJNI -->|loads libnode.so| AndroidMain
    ServerJS --> Express
    ServerJS --> QRCode
    AndroidServer --> Express
    AndroidServer --> QRCode
    AndroidMain --> NodeFetch
    AndroidMain --> AbortC
    AppJS -.->|calls /api/* and static routes| ServerJS
    ServerJS -->|express.static serves| AppJS
    ServerJS -->|express.static serves| Styles
    ServerJS -->|express.static serves| IndexHTML
    AndroidSPA -.->|identical content copied at build| DesktopServer
    LinuxDist --> LinuxLauncher
    MacBundle --> MacSwift
    PkgJSON --> NodeBin
```

## Key relationships

- **`server.js` is the central hub.** It imports only Node built-ins (`crypto`, `path`, `fs`) plus `express` and `qrcode` (`macOS/Resources/Server/server.js:25-29`). It has no local module imports; all domains are inline in one file.
- **`app.js` depends on `server.js` at runtime, not at build time.** It calls relative `/api/*` endpoints via `fetch` (`app.js:358-376`, e.g. `/api/data` at `app.js:958`, `/api/rating` at `app.js:1001`, `/api/gifts` at `app.js:1030`, `/api/homework/:id/launch` at `app.js:2003`, `/api/homework/:id/cdz` at `app.js:2018`, `/api/auth/*` at `app.js:788-909`, `/api/auth/logout` at `app.js:3942`).
- **macOS bundle layout:** `build-macos-app.sh` copies `server.js`, `app.js`, `styles.css`, `index.html` into `Contents/Resources/Server/` and `package.json`/`package-lock.json` into `Contents/Resources/`, then runs `npm ci --prefix Contents/Resources`, so `require('express')` from `Server/server.js` resolves in `Resources/node_modules` (`macOS/build-macos-app.sh:31-46`). The Swift binary expects `Resources/node` and `Resources/Server/server.js` (`MESHPlusMacApp.swift:63-77`).
- **Linux package layout:** `runtime/bin/node`, `server/{server.js,app.js,styles.css,index.html,package.json,package-lock.json,node_modules}`, launcher/install/uninstall, desktop file, icon, README, licenses. Either `mesh-plus` sits next to `runtime` (portable) or under `usr/bin` with app files under `../lib/mesh-plus` (`linux/mesh-plus:5-18`; `linux/scripts/build-linux.sh:32-80`).
- **Android build chain:** host web assets are copied verbatim, `server.js` is transpiled from the source of truth with esbuild to `--target=node12 --platform=node`, and JS dependencies come from `android/app/src/main/assets/nodejs-project/package.json` (`abort-controller`, `express`, `node-fetch`, `qrcode`) (`android/build.sh:34-43`; `android/app/src/main/assets/nodejs-project/main.js:18-20`). Native side links `native-lib` against `libnode.so` from `android/app/libnode/bin/${ANDROID_ABI}/` (`android/app/CMakeLists.txt`).
- **Build-script dependency on source tree:** both `android/build.sh` and `linux/scripts/build-linux.sh` read `macOS/Resources/Server/` as the canonical payload. Renaming/moving that directory breaks Android and Linux builds.

## Coupling, duplication, and unusual relationships

- **Monolithic server module:** auth, external API clients, data normalization, static serving, and startup share global mutable state in `server.js` (`session`, caches, `pending`, `qrLogin`, `authState`, `clientCache`). There are no module boundaries or dependency injection points.
- **Checked-in generated artifacts:**
  - `android/app/src/main/assets/nodejs-project/server.js` is a generated Node-12 bundle (3527 lines vs 3898 source lines) checked into git.
  - `android/app/src/main/assets/nodejs-project/{app.js,styles.css,index.html}` duplicate desktop assets; `android/build.sh` overwrites them on each build (`android/build.sh:36`).
  - `android/app/libnode/` contains vendored nodejs-mobile headers and `libnode.so` and is tracked in git; Android's `nodejs-project/node_modules/` is also committed. `macOS/build/`, `linux/dist/`, `release-assets/`, and desktop `node_modules` are ignored by `.gitignore`.
- **Shared hardcoded assumptions:** Android `MainActivity.PORT = 8787` must match default `PORT` in `server.js:57`; `server.js` exposes `GET /api/auth/status` used by macOS health check (`MESHPlusMacApp.swift:151-160`).
- **Circular/feedback relationships:** none at import level. Runtime loop is browser ↔ server via HTTP. `build.sh` scripts form a one-way dependency from platform packaging to desktop server source.
- **Duplicate auth state machines:** QR login (cookies + HTML/JSON polling) and OAuth PKCE (`pending` + redirect callback) are parallel implementations in `server.js` with separate token fields (`meshToken`/`meshRefreshToken` vs `mosAccessToken`/`mosRefreshToken`).
- **UI text vs persistence graph:** `app.js` assumes session is memory-only (`app.js:726`, `3671`, `3684`), while `server.js` writes session to disk (`server.js:119-153`, `574`, `3295`). This is a documentation/implementation mismatch, not a runtime dependency.
- **Android WebView debugging and cleartext settings** are hardcoded (`MainActivity.java:59`, `86`; manifest `usesCleartextTraffic="true"`), increasing review surface.
