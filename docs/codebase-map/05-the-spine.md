# The Spine

If you have one hour to understand MESH+, read these files in this order. Each entry lists path, responsibility, why it matters, what it connects to, and what to understand first.

## 1. `README.md`

- **Responsibility:** Product-level description of MESH+, supported platforms, install/run instructions, screenshots list, and security notes.
- **Why it matters:** Fastest way to see the intended user experience and distribution model (Android/macOS/Linux, no hosted website, loopback-only server). It also contains claims that the code does not fully support (see [Open Questions](./09-open-questions.md)).
- **Connects to:** All platform directories; release/screenshot links.
- **Understand before reading:** Nothing.
- **Key sections:** feature overview, supported platforms, release/download names, security notes.

## 2. `macOS/Resources/Server/server.js`

- **Responsibility:** The entire backend: Express app, loopback-only middleware, config/env loading, session persistence, QR login scraper, OAuth PKCE login, manual JWT import, МЭШ API client (`meshRequest`, `refreshSession`), profile/data aggregation (`loadProfile`, `loadAllData`), feature loaders (rating, gifts/gamification, meals, portfolio, «Москвёнок», card, homework/ЦДЗ), static serving, and startup restore.
- **Why it matters:** It is the single source of truth for backend behavior and the canonical copy from which Android's transpiled server is generated. Almost every feature lives in this one 3898-line file.
- **Connects to:** External services `login.mos.ru`, `school.mos.ru`, `uchebnik.mos.ru`, `id.mos.ru`; local `.env` and `.mesh-session.json`; serves `app.js`, `styles.css`, `index.html`; spawned by macOS/Linux wrappers and by Android `main.js`. Also contains embedded `INITIAL_ACCESS_TOKEN`/`SOFTWARE_STATEMENT` constants at `server.js:93-99` (do not copy values).
- **Understand before reading:** Node.js HTTP/Express basics, OAuth PKCE, HTTP cookies/redirects, JWT Bearer auth. Skim Flow 1 and Flow 2 first to know which regions matter.
- **Suggested sub-reading order:** config/security (`server.js:25-182`) → session persistence (`119-153`) → helpers (`155-291`) → QR login helpers (`293-583`) → OAuth client/exchange/refresh (`589-801`) → `meshRequest`/`loadProfile` (`807-949`) → `loadAllData` (`2564-2977`) → routes (`3003-3898`). Feature loaders sit between `951` and `2563`; read on demand.

## 3. `macOS/Resources/Server/app.js`

- **Responsibility:** Single-page browser client (4346 lines, no framework, no build step): state, HTML-string renderers, page navigation, auth panel and QR polling, lazy loaders for extras, dashboard layout, homework/ЦДЗ actions, settings in `localStorage`, toast/modal helpers, boot.
- **Why it matters:** Shows every user-facing capability and which `/api/*` endpoint backs it. It also defines the client-side caching/freshness rules that interact with server TTL caches.
- **Connects to:** `server.js` via relative `fetch` (`api()` at `app.js:358-376`); `styles.css` classes; `index.html` root; browser `localStorage`.
- **Understand before reading:** Read `PAGES`, `DOCK_PAGES`, `DASHBOARD_MODULES`, and the `state` object near the top (`app.js:8-66`), then `api()`, `boot()`, `loadEverything()`, `navigate()`, `renderPage()`, `bindGlobalEvents()`. Everything else is page renderers.

## 4. `macOS/Resources/Server/index.html`, `styles.css`, `package.json`, `.env.example`

- **Responsibility:** Static shell, styling, backend dependency manifest (`express ^4.21.2`, `qrcode ^1.5.4`, `engines.node >=18`, scripts `start`/`check`), and documented configuration keys.
- **Why it matters:** `package.json` is the authoritative dependency list and Node version constraint for desktop/Linux builds; `.env.example` is the only in-repo list of backend tuning knobs (`PORT`, `MESH_DATA_DIR`, OAuth client settings, `MESH_COLLEGE`, `MESH_TOKEN`, etc.). `index.html` shows the external Google Fonts dependency and root mount structure.
- **Connects to:** `server.js` config loader (`server.js:30-110`); build scripts that copy these files into bundles.
- **Understand before reading:** Basic Express static serving.

## 5. `macOS/Sources/MESHPlusMacApp.swift`

- **Responsibility:** Native macOS shell: `LocalMeshServer` (~240 lines) resolves bundled Node/server, picks loopback port, spawns Node, health-checks `/api/auth/status`, captures OAuth deep link, and POSTs it to `/api/auth/complete`; `MESHWebView` wraps `WKWebView` with navigation policy for local vs external URLs and popup windows; `MainWindowView` switches starting/ready/failed states; `MESHPlusAppDelegate` terminates server on exit.
- **Why it matters:** Best-documented example of the wrapper contract every platform implements (env vars, port selection, readiness check, deep-link bridge). Shows the app works offline from the user's perspective but requires loopback HTTP.
- **Connects to:** `Resources/node`, `Resources/Server/server.js`, `Info.plist` URL scheme `dnevnik-mes`, `macOS/build-macos-app.sh` for bundle layout.
- **Understand before reading:** SwiftUI/AppKit basics, `Process`, `WKWebView`/`WKNavigationDelegate`, `URLScheme` handling.

## 6. `android/app/src/main/java/ru/meshplus/app/MainActivity.java`

- **Responsibility:** Android shell: static JNI init, WebView configuration and clients, splash/poll-until-ready on fixed `127.0.0.1:8787`, background extraction of bundled `nodejs-project` assets on APK update, native `startNodeWithArguments` call, external-link routing, deep-link (`dnevnik-mes://`) POST to `/api/auth/complete`, WebView version warning, lifecycle hooks.
- **Why it matters:** Shows why Android differs from desktop (embedded Node 12, fixed port, asset copy on update, `nodeStarted` static flag, debug WebView settings).
- **Connects to:** `native-lib.cpp` via JNI, `assets/nodejs-project/main.js` and generated `server.js`, `AndroidManifest.xml`, `build.gradle` flavors.
- **Understand before reading:** Android Activity lifecycle, WebView, JNI basics, nodejs-mobile concept.

## 7. `android/app/src/main/cpp/native-lib.cpp` and `android/app/CMakeLists.txt`

- **Responsibility:** Native bridge: redirects stdout/stderr to logcat through pipes and calls `node::Start(argument_count, argv)` from JNI method `Java_ru_meshplus_app_MainActivity_startNodeWithArguments`.
- **Why it matters:** Small but essential; explains how a full Node runtime runs inside the APK and where logs go (logcat).
- **Connects to:** `libnode.so` in `android/app/libnode/bin/<abi>/`, `MainActivity` native declarations.
- **Understand before reading:** Basic JNI and POSIX pipes/threads.

## 8. `android/app/src/main/assets/nodejs-project/main.js`

- **Responsibility:** JS bootstrap for embedded Node: sets `NODE_ENV=production`, points `NODE_EXTRA_CA_CERTS` at bundled `cacert.pem`, materializes `.env` from `env.txt` if `.env` is missing, installs `AbortController` and `node-fetch` as `global`, then requires `./server.js`.
- **Why it matters:** Explains how the same backend runs on Node 12 and where Android's configuration lives.
- **Connects to:** Generated `server.js` (esbuild output), `package.json` (Android has different deps: `node-fetch`, `abort-controller`), `cacert.pem`, `env.txt`.
- **Understand before reading:** Node module resolution and global polyfills.

## 9. `android/app/src/main/assets/nodejs-project/server.js` (generated)

- **Responsibility:** esbuild-transpiled copy of `macOS/Resources/Server/server.js` targeting Node 12, committed to the repository.
- **Why it matters:** It is what actually runs on Android. Never edit it by hand; regenerate via `android/build.sh`. Useful to know it exists because searching the repo can surface duplicate logic here.
- **Connects to:** `main.js`; source `macOS/Resources/Server/server.js`.
- **Understand before reading:** Read the desktop `server.js` first.

## 10. `linux/mesh-plus` and `linux/scripts/build-linux.sh`

- **Responsibility:** Bash launcher (locates bundled Node, creates XDG config dir `0700`, allocates free loopback port with Node, starts detached server, waits for HTTP readiness, opens browser) and build script (downloads Node `v22.24.0` x64/arm64 with SHA-256 verification, stages server + production `npm ci`, builds `.tar.gz`, `.deb`, `SHA256SUMS.txt`).
- **Why it matters:** Simplest and most transparent runtime wrapper; also the only build script that downloads and verifies an external runtime.
- **Connects to:** `macOS/Resources/Server/*` (payload source), `linux/install.sh`, `linux/uninstall.sh`, `linux/packaging/mesh-plus.desktop`, `linux/README.md`.
- **Understand before reading:** Bash, `nohup`, Node CLI, Debian packaging basics.

## 11. `android/build.sh` and `android/app/build.gradle`

- **Responsibility:** Android build pipeline: syncs `app.js`/`styles.css`/`index.html` from `macOS/Resources/Server`, transpiles `server.js` with esbuild `0.21.5` to Node 12, then invokes Gradle for `assembleModernDebug` and `assembleLegacyDebug`. Gradle defines flavors (modern minSdk 26 `ru.meshplus.app` arm64-v8a; legacy minSdk 21 `ru.meshplus.app.legacy` arm64-v8a + armeabi-v7a), compileSdk 34, and uses debug signing for release builds.
- **Why it matters:** Defines the Android compatibility envelope (Node 12 syntax, ABI list, two flavors) and the generated-asset workflow. Also reveals release signing uses debug config.
- **Connects to:** `macOS/Resources/Server`, `android/app/src/main/assets`, `android/app/libnode`, JDK 17/Android SDK 34/Gradle 8.7.
- **Understand before reading:** esbuild CLI, Gradle flavors, Android ABI splits.

## 12. `macOS/build-macos-app.sh` and `macOS/Info.plist`

- **Responsibility:** macOS packaging: copies host Node binary and server files, runs `npm ci --omit=dev --ignore-scripts`, compiles Swift for `arm64 x86_64`, lipo-combines, generates icon, excludes `.env`/`.mesh-session.json`, ad-hoc signs. `Info.plist` declares bundle identity, min macOS 13.0, `dnevnik-mes` URL scheme, and local networking permission.
- **Why it matters:** Explains bundle layout and why Node version on macOS is whatever the build host had (unlike Linux's pinned download and Android's embedded Node 12).
- **Connects to:** `MESHPlusMacApp.swift`, `Resources/Server`.
- **Understand before reading:** macOS app bundle structure, `lipo`, `codesign`, `swiftc`.

## 13. `SECURITY.md` and `.gitignore`

- **Responsibility:** Security reporting note and list of ignored secrets/build artifacts (`**/.env`, `**/.mesh-session.json`, `**/.oauth-client.json`, `**/local.properties`, keystores, `**/.gradle/`, `**/build/`, `/macOS/build/`, `/macOS/Resources/Server/node_modules/`, `/release-assets/`, `/linux/dist/`).
- **Why it matters:** Clarifies what is intentionally not committed and what generated/vendored directories exist locally. Note that Android's generated `server.js`, copied client files, its `node_modules/`, and `android/app/libnode/` are tracked despite being generated or vendored.
- **Connects to:** Build scripts and repository hygiene.
- **Understand before reading:** Nothing.

## 14. `releases/v1.0.0.md`, `macOS/README.md`, `android/README.md`, `linux/README.md`

- **Responsibility:** Platform-specific build/usage instructions and release notes.
- **Why it matters:** Cross-check documentation against code; several claims are stale/inconsistent (see Open Questions).
- **Connects to:** All build scripts.
- **Understand before reading:** Read after the code.
