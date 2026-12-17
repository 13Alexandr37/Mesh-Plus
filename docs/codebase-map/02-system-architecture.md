# System Architecture

## High-level view

MESH+ has no remote application server of its own. Every platform package contains the same local Node.js/Express bridge and SPA assets. The wrapper starts Node on loopback; either an embedded WebView (macOS/Android) or the default browser (Linux) talks to `http://127.0.0.1:<port>`. The local server is the only component holding МЭШ credentials and talking to external services.

```mermaid
flowchart TB
    subgraph Clients["User-facing clients"]
        Browser["Default browser (Linux)"]
        MacWeb["WKWebView inside MESH+ macOS app"]
        AndroidWeb["Android WebView in MainActivity"]
    end

    subgraph Wrappers["Platform shells"]
        LinuxLauncher["linux/mesh-plus bash launcher"]
        MacApp["SwiftUI/AppKit app + LocalMeshServer"]
        AndroidApp["MainActivity.java + JNI native-lib.cpp + main.js"]
    end

    subgraph Local["Local process boundary 127.0.0.1"]
        Server["Express bridge server.js"]
        SPA["Static SPA index.html + app.js + styles.css"]
        SessionFile[(".mesh-session.json (0600)")]
        EnvFile[(".env config")]
        Memory["In-memory caches: data/gifts/portfolio/meals/rating/cdz"]
    end

    subgraph External["External services"]
        MosLogin(["login.mos.ru OAuth + QR"])
        SchoolAPI(["school.mos.ru MESH API"])
        Uchebnik(["uchebnik.mos.ru CDZ"])
        MosId(["id.mos.ru Moskvenok"])
        Fonts(["Google Fonts"])
    end

    LinuxLauncher -->|spawns Node ephemeral port| Server
    MacApp -->|spawns Node port 18787 or ephemeral| Server
    AndroidApp -->|nodejs-mobile JNI fixed port 8787| Server

    LinuxLauncher -->|xdg-open| Browser
    MacApp --> MacWeb
    AndroidApp --> AndroidWeb
    Browser -->|HTTP localhost| SPA
    MacWeb -->|HTTP localhost| SPA
    AndroidWeb -->|HTTP localhost| SPA
    SPA -->|/api/* fetch| Server
    Server -->|express.static| SPA
    Server --> SessionFile
    Server --> EnvFile
    Server --> Memory
    Server -->|HTTPS fetch| MosLogin
    Server -->|HTTPS fetch Bearer JWT| SchoolAPI
    Server -->|HTTPS scrape/API sessions| Uchebnik
    Server -->|HTTPS session/cookies| MosId
    SPA -.->|stylesheet request| Fonts
```

Key architectural facts, confirmed from code:

- `server.js` binds `HOST = '127.0.0.1'` (`macOS/Resources/Server/server.js:57-58`) and rejects any request whose `req.socket.remoteAddress` is not `127.0.0.1`, `::1`, or `::ffff:127.0.0.1` with HTTP 403 (`server.js:167-176`). It also disables `x-powered-by`, sets `nosniff`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` for all responses (`server.js:164-170`).
- Static files are served from `__dirname` with dotfiles ignored, after a blocklist middleware covering backend/config/session files (`server.js:3841-3849`).
- JSON request bodies are capped at `64kb` (`server.js:165`).
- `DATA_DIR` is `MESH_DATA_DIR` or `__dirname`; it is created with mode `0700`; `.env` is parsed by a minimal in-file loader without overriding existing `process.env` (`server.js:30-54`).
- The Android payload is a build-time derivative: `android/build.sh` copies `index.html`, `app.js`, `styles.css` into assets and runs esbuild `--target=node12 --platform=node` on `macOS/Resources/Server/server.js` (`android/build.sh:36-40`). `android/app/src/main/assets/nodejs-project/main.js` sets NODE_ENV, sets `NODE_EXTRA_CA_CERTS` to bundled `cacert.pem`, materializes `.env` from `env.txt`, installs `node-fetch`/`abort-controller`, then requires `./server.js` (`main.js:5-20`).

## Platform wrappers

### macOS

- `LocalMeshServer.launchServer()` locates bundled `node` and `Resources/Server/server.js`, resolves `~/Library/Application Support/MESH+` (mode 0700), reserves a loopback port (`18787` if available, otherwise port `0`), and starts Node with env `HOME`, `PATH`, `PORT`, `MESH_DATA_DIR`, `MESH_OAUTH_NATIVE_REDIRECT_URI=dnevnik-mes://oauth2redirect`, `NODE_ENV=production` (`MESHPlusMacApp.swift:61-110`, `135-149`, `183-217`).
- Health check polls `GET /api/auth/status` with a 1 s request timeout, up to 80 attempts every 200 ms (≈16 s), then transitions to `.ready` or `.failed` (`MESHPlusMacApp.swift:112-132`, `151-160`).
- Stdout/stderr are discarded (`FileHandle.nullDevice`); if the child exits unexpectedly the UI shows a failure state (`MESHPlusMacApp.swift:95-107`).
- `MESHWebView` loads the local URL in `WKWebView`, injects a `mesh-native-macos` root class, handles popups as separate `NSWindow`s, opens non-local `http/https` links externally, and routes `dnevnik-mes://` URLs to `LocalMeshServer.completeOAuthCallback` (`MESHPlusMacApp.swift:293-425`, `568-574`).
- `Info.plist` registers URL scheme `dnevnik-mes`, minimum macOS 13.0, and allows local networking (`macOS/Info.plist`).

### Android

- `MainActivity` loads `native-lib` and `node` shared libraries in a static initializer and declares native `startNodeWithArguments` (`MainActivity.java:43-54`).
- On create it builds a `FrameLayout` with splash + `WebView`; enables JS, DOM storage, database, mixed content, multiple windows (`MainActivity.java:56-161`). It calls `WebView.setWebContentsDebuggingEnabled(true)` unconditionally (`MainActivity.java:59`).
- Node starts once per process (static `nodeStarted`), on a background thread: if APK `lastUpdateTime` changed, it deletes and recopies `assets/nodejs-project` into `getFilesDir()/nodejs-project`, then calls JNI `node::Start` with `["node", <dir>/main.js]` (`MainActivity.java:215-230`, `359-445`; `native-lib.cpp:56-89`).
- `native-lib.cpp` duplicates stdout/stderr into logcat via pipes and pthreads (`native-lib.cpp:38-54`).
- A poller connects to `127.0.0.1:8787` up to 240 times with 400 ms connect timeout and 500 ms sleep (≈120 s), then loads `http://127.0.0.1:8787/` in the WebView (`MainActivity.java:37-41`, `232-252`).
- `handleUrl` keeps localhost/about/file URLs in WebView and sends everything else to an external `ACTION_VIEW` intent (`MainActivity.java:204-213`). `onNewIntent`/`handleDeepLink` handles `dnevnik-mes://` by POSTing the full URL to local `/api/auth/complete` and reloading WebView (`MainActivity.java:254-293`). Manifest declares `dnevnik-mes://oauth2redirect`, `launchMode=singleTask`, clears traffic allowed, and `INTERNET`/`ACCESS_NETWORK_STATE` permissions (`android/app/src/main/AndroidManifest.xml`).
- A warning dialog is shown when WebView reports Chrome major version < 80 (`MainActivity.java:171-202`).

### Linux

- `linux/mesh-plus` locates its app root for both `.deb` installs (`/usr/lib/mesh-plus`) and relocatable archives (`runtime/bin/node` next to launcher), requires `server/server.js` and `server/node_modules`, creates `${XDG_CONFIG_HOME:-$HOME/.config}/mesh-plus` with `chmod 700`, obtains a free port from Node `net.createServer().listen(0, '127.0.0.1')`, spawns Node with `PORT`, `MESH_DATA_DIR`, `NODE_ENV=production`, waits up to 50 × 0.1 s (≈5 s) for an HTTP `fetch` to succeed, then opens the URL with `xdg-open` or prints it (`linux/mesh-plus:1-56`).
- The server process is detached with `nohup`/`disown`; there is no stop command or PID tracking in the launcher.
- `linux/install.sh` copies runtime/server into `~/.local/opt/mesh-plus` (or `MESH_PLUS_PREFIX`), installs launcher to `$DEST/bin/mesh-plus`, rewrites `Exec=` in desktop file, and installs icon (`linux/install.sh:1-24`). `linux/uninstall.sh` removes app files and keeps user data (`linux/uninstall.sh:1-9`).

## Backend domains inside `server.js`

1. **Configuration & security middleware** (`server.js:30-176`).
2. **Auth**:
   - Headless QR flow: `qrOpenAuth`, `qrPull`, `qrRefreshCode`, `qrProcessResponse`, `qrComplete`, `qrSubmitEmail`, `qrDataUrl`, `finishQrLogin` (`server.js:293-583`), exposed via `/api/auth/qr/start|poll|email|cancel` (`server.js:3056-3181`).
   - Official OAuth 2.0 PKCE: `registerClient`, `buildAuthorizeUrl`, `exchangeCodeForMosToken`, `exchangeMosForMesh`, `refreshSession`, `completeLogin` (`server.js:589-801`, `3183-3218`), exposed via `/api/auth/start`, `/oauth/callback`, `/api/auth/complete`, `/api/auth/token` (`server.js:3006-3029`, `3220-3304`).
3. **МЭШ API client**: `meshRequest` adds `Authorization: Bearer`, `Profile-Id`, `x-mes-subsystem`, `client-type`, `Accept-Language`, and `x-row-limit`, retries once after `refreshSession` on HTTP 401 (`server.js:815-869`).
4. **Core diary aggregation**: `loadProfile` (`server.js:884-949`) and `loadAllData` (`server.js:2564-2977`).
5. **Feature loaders**: rating decoration/name resolution (`server.js:3352-3431`), gifts/gamification (`server.js:1115-1216`, `1914-2061`), meals (`server.js:2063-2242`), «Москвёнок» (`server.js:2244-2447`), portfolio (`server.js:2449-2540`).
6. **Homework/ЦДЗ**: normalization (`server.js:951-1020`), launch resolution (`server.js:1673-1902`), ЦДЗ scraping/export (`server.js:1218-1671`), routes (`server.js:3615-3682`, `3769-3835`).
7. **Static SPA server & startup** (`server.js:3837-3887`).

## Client architecture (`app.js`)

- Single IIFE with module-level `state`, `PAGES`, render functions returning HTML strings, and event delegation on `document` (`app.js:8-66`, `4174-4220`).
- Page set (`PAGES`, `app.js:18-33`): dashboard, grades, schedule, homework, moskvenok, analytics, rating, tests, attendance, portfolio, hidden gifts, notifications, profile, settings.
- `api()` is a thin `fetch` wrapper that JSON-encodes bodies and throws `Error` with `status`/`payload` on non-2xx (`app.js:358-376`).
- Startup `boot()` loads `/api/auth/status`; if not connected it renders the auth screen, otherwise calls `loadEverything()` (`app.js:4325-4346`).
- `loadEverything(force)` calls `/api/data`, sets `state.data`, renders, then fires `ensureRating(..., {force:true})` and `ensureGifts()` without awaiting (`app.js:953-976`).
- `navigate(page)` and `renderPage()` perform lazy fetches for page-specific extras (`portfolio`, `gifts`, `moskvenok`, `meals`, `rating`) (`app.js:1223-1237`, `3764-3818`).
- UI settings (theme, dashboard layout, accent, snow, motion, wallpaper, goal) live in `localStorage` under `mesh-plus-settings-v3` (`app.js:65`, `273-310`).
- The client never stores a МЭШ token; it relies on the local server's session and same-origin cookies/requests (`app.js:358-366`).

## Deployment & packaging

- **macOS** (`macOS/build-macos-app.sh`): copies host `node` binary, server files, package manifests, runs `npm ci --omit=dev --ignore-scripts --prefix Resources`, generates icon, compiles Swift for default `arm64 x86_64`, combines with `lipo`, ad-hoc signs. Output directory must not already exist (`build-macos-app.sh:15-19`).
- **Linux** (`linux/scripts/build-linux.sh`): downloads Node `v22.24.0` for `x64` and `arm64`, verifies SHA-256 against Node's `SHASUMS256.txt`, stages `runtime/bin/node`, server files, production npm deps with `npm ci --omit=dev`, builds `.tar.gz` and `.deb` via `dpkg-deb`, writes `SHA256SUMS.txt` (`build-linux.sh:4-84`). Requires `curl tar npm dpkg-deb sha256sum` (`build-linux.sh:12-14`).
- **Android** (`android/build.sh`, `android/app/build.gradle`): requires JDK 17, Android SDK 34, Gradle 8.7; syncs web assets, transpiles server to Node 12, builds `modern` (minSdk 26, `ru.meshplus.app`, arm64-v8a) and `legacy` (minSdk 21, `ru.meshplus.app.legacy`, arm64-v8a + armeabi-v7a) debug APKs. Release build type uses `signingConfigs.debug` (`android/app/build.gradle`).

## Notable boundaries

- No database, no message queue, no background worker process. Work happens on the single Express event loop and browser timers (QR poll every 2200 ms in `app.js:900-903`; rating name retry after 1600 ms in `app.js:1013-1021`).
- All persistent state is local files (`session` JSON, optional `.env`) plus browser `localStorage`. Diagnostics/logs are minimal: macOS discards server output; Android forwards to logcat; Linux discards output.

## MESH+ 2.0 additions

- **Windows shell** (`windows/MeshPlus.Windows/`): C#/.NET 8 WinForms + Microsoft Edge WebView2. `MeshServer.cs` picks a free loopback port and spawns `server/runtime/node.exe server.js` with `PORT` and `MESH_DATA_DIR=%LOCALAPPDATA%\MESH+\data`; `MainForm.cs` hosts WebView2, tray icon, autostart (`HKCU\...\Run`), `dnevnik-mes://` protocol registration and deep-link POST to `/api/auth/complete`, single-instance named pipe (`SingleInstance.cs`), WebMessage bridge (`copy`, `notify`, `print`, `openExternal`) and a hidden WebView2 print host. Built by `windows/scripts/build-windows.ps1`, packaged with Inno Setup (`windows/installer/MeshPlus.iss`), and built on `windows-latest` by `.github/workflows/windows.yml`.
- **Native CDZ solver** (`server.js` `/api/cdz/start`, `/api/cdz/answer`, `/api/cdz/finish`, `/api/cdz/image` + `app.js` hidden `cdz` page): starts an attempt, normalizes task types, saves answers via multipart, completes the attempt and reads the result. `cdzWithRetry` drops the cached EOM session and retries once after a 401; `cdzEnsureSession` refreshes non-expired JWT tokens proactively.
- **Prints and exports** (`app.js` `printDocument`, `openSchedulePrint`, `openGradesExport`, `exportGradesCsv`, `copyGradesTable`): build a standalone HTML document for the system print dialog / PDF; grades can be exported as CSV or copied as a text table.
- **Test reminders** (`app.js` `upcomingTests`, `renderHomeworkReminders`, `maybeNotifyTestReminders`): combines `data.tests` (and schedule control lessons) with homework deadlines; settings `testReminders`/`reminderDays`; notifications go through `chrome.webview.postMessage`, `window.__meshNotify`, or the browser Notification API.
- **Liquid Glass** (`app.js` `applyTheme` + `styles.css`): `glass-soft` / `glass-full` body classes, backdrop blobs and blurred translucent surfaces; auto-disabled for reduced transparency or low-core devices.
- **Clipboard** (`app.js` `copyText`): WebView2 bridge -> `window.__meshCopy` -> `navigator.clipboard` -> `execCommand` -> manual fallback panel. Android exposes the same bridges via `MainActivity.MeshBridge` (`MeshNative.copy/notify/saveFile/printHtml`).
