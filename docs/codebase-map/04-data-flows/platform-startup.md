# Flow 4 — Platform Startup (macOS, Linux, Android)

Archetype strategy: deployment/runtime startup trace across three wrapper implementations that all converge on the same local Express server and SPA. Diagram: [platform-startup.mmd](./platform-startup.mmd)

```mermaid
flowchart TB
    subgraph Mac["macOS (SwiftUI app)"]
        M1["MainWindowView.onAppear -> server.start()"] --> M2["LocalMeshServer.launchServer()"]
        M2 --> M3["Resolve Resources/node + Resources/Server/server.js"]
        M3 --> M4["Reserve port 18787 or ephemeral loopback"]
        M4 --> M5["Process env: PORT, MESH_DATA_DIR=~/Library/Application Support/MESH+, MESH_OAUTH_NATIVE_REDIRECT_URI"]
        M5 --> M6["Poll GET /api/auth/status: 80 x 200 ms, 1 s timeout"]
        M6 -->|200| M7["launchState .ready -> load WKWebView"]
        M6 -->|timeout/exit| M8["launchState .failed -> errorView"]
    end

    subgraph Linux["Linux (shell + browser)"]
        L1["User runs mesh-plus or .desktop"] --> L2["Resolve APP_ROOT and runtime/bin/node"]
        L2 --> L3["Create XDG_CONFIG_HOME/mesh-plus mode 700"]
        L3 --> L4["Node asks OS for free port on 127.0.0.1"]
        L4 --> L5["nohup node server.js >/dev/null 2>&1 &"]
        L5 --> L6["Wait up to 50 x 0.1 s for HTTP fetch success"]
        L6 --> L7["xdg-open URL or print URL"]
    end

    subgraph Android["Android (APK)"]
        A1["Launcher / MAIN intent -> MainActivity.onCreate"] --> A2["Load native-lib + node, set up WebView"]
        A2 --> A3{"nodeStarted static flag?"}
        A3 -->|false| A4["Thread: if APK updated copy assets -> getFilesDir()/nodejs-project"]
        A4 --> A5["JNI startNodeWithArguments node main.js"]
        A3 -->|true| A6["Skip start"]
        A5 --> A7["Poll TCP 127.0.0.1:8787 240 x 500 ms"]
        A7 -->|connected| A8["WebView.loadUrl http://127.0.0.1:8787/"]
        A7 -->|timeout| A9["Splash: Не удалось запустить сервер"]
    end

    M7 --> S["server.js listen 127.0.0.1:PORT"]
    L5 --> S
    A5 --> S
    S --> R["restoreSession() / SEED_TOKEN -> loadProfile + loadAllData"]
```

## Trigger

- **macOS:** app launch → `MESHPlusMacApp` WindowGroup → `MainWindowView.onAppear { server.start() }` (`macOS/Sources/MESHPlusMacApp.swift:602-617`, `453`).
- **Linux:** user executes `mesh-plus` from terminal or desktop entry from `linux/packaging/mesh-plus.desktop` (`Exec=mesh-plus`), or unpacked archive `./mesh-plus` (`linux/mesh-plus:1-56`).
- **Android:** launcher activity intent to `MainActivity` (`android/app/src/main/AndroidManifest.xml`), or `onNewIntent` when already running with `singleTask` (`MainActivity.java:254-259`).

## Path — CONFIRMED

### Common server boot

1. **Process starts `server.js`.** Node requires `express`, `crypto`, `path`, `fs`, `qrcode`; resolves `DATA_DIR` from `MESH_DATA_DIR` or `__dirname`, creates it `recursive` mode `0700`; loads optional `DATA_DIR/.env` without overriding existing env (`server.js:25-54`).
2. **Configure port/host.** `PORT = Number(process.env.PORT || 8787)`, `HOST = '127.0.0.1'` (`server.js:56-58`). `.env` config is loaded **after** constants? Module order: `DATA_DIR` at line 30, dotenv loader lines 37-54 runs before `PORT`/`HOST`/other env reads at lines 57+, so `.env` values available for subsequent config (`server.js:30-99`).
3. **Middleware and routes registered** (`server.js:164-176`, `3003-3849`).
4. **Restore session before listen.** `restoreSession()` reads `DATA_DIR/.mesh-session.json`; if valid `meshToken`, merges into `session` and sets authState connected/message based on `profile` (`server.js:119-153`, `3851`).
5. **Listen and optional eager load.** `app.listen(PORT, HOST, async ...)` logs UI URL; if session restored without profile it calls `loadProfile()` + `loadAllData(true).catch(() => null)`, sets connected, persists; if no restored session but `SEED_TOKEN` (`MESH_TOKEN` env) exists it sets token, loads profile/data, persists; errors clear token and set authState error (`server.js:3853-3887`).

### macOS path

6. **Resolve resources and data dir.** Requires `Bundle.main.resourceURL`, bundled `node` executable, `Resources/Server/server.js`; creates `Application Support/MESH+` with mode `0700` (`MESHPlusMacApp.swift:63-79`, `135-149`).
7. **Pick loopback port.** `reserveLoopbackPort()` tries `bindLoopbackPort(18_787)`, else `bindLoopbackPort(0)`; binds `127.0.0.1`, reads assigned port via `getsockname`, closes socket (`MESHPlusMacApp.swift:183-217`).
8. **Spawn child.** `Process` executable = bundled node, arguments = `[server.js path]`, working dir = `Resources/Server`, env = `HOME`, `PATH=/usr/bin:/bin:/usr/sbin:/sbin`, `PORT`, `MESH_DATA_DIR`, `MESH_OAUTH_NATIVE_REDIRECT_URI=dnevnik-mes://oauth2redirect`, `NODE_ENV=production`; stdout/stderr to null device (`MESHPlusMacApp.swift:83-96`).
9. **Wait for readiness.** Loop 80 iterations: if child stopped → throw `.serverStopped`; `serverResponds()` calls `GET /api/auth/status` with 1 s timeout and accepts HTTP 200; on success set `.ready(rootURL)` and flush pending OAuth callback; else sleep 200 ms (`MESHPlusMacApp.swift:112-126`, `151-160`). Timeout throws `.serverTimedOut`; catch terminates process and sets `.failed(error.localizedDescription)` (`MESHPlusMacApp.swift:127-132`).
10. **Display UI.** Window switches on `launchState`: `.starting` shows startup view, `.ready` mounts `MESHWebView`, `.failed` shows error view with retry button (`MESHPlusMacApp.swift:436-449`, `534-566`). WebView loads the local URL (`MESHPlusMacApp.swift:316`). App termination stops child (`MESHPlusMacApp.swift:589-600`).

### Linux path

11. **Locate app root and validate resources.** `SELF_DIR` = launcher dir; checks `$SELF_DIR/runtime/bin/node`, `../lib/mesh-plus/runtime/bin/node`, or `../opt/mesh-plus/runtime/bin/node`; exits 1 with message if none (`linux/mesh-plus:5-15`). Verifies `$SERVER_DIR/server.js` and `$SERVER_DIR/node_modules` else exits 1 (`linux/mesh-plus:23-26`).
12. **Prepare user data dir.** `DATA_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/mesh-plus"`, `mkdir -p`, `chmod 700` (`linux/mesh-plus:19-21`).
13. **Reserve ephemeral port.** Runs bundled Node one-liner: `net.createServer().listen(0, "127.0.0.1")` and prints `s.address().port`, then closes (`linux/mesh-plus:28-30`).
14. **Launch detached server.** Exports `PORT`, `MESH_DATA_DIR`, `NODE_ENV=production`; `nohup "$NODE" "$SERVER_DIR/server.js" </dev/null >/dev/null 2>&1 &`; disowns PID (`linux/mesh-plus:31-35`).
15. **Health wait and browser open.** Loop 50 times: if process died exit 1 with message; else Node `fetch(URL)` check exit 0 if `r.ok`, break; sleep 0.1 s (`linux/mesh-plus:37-47`). Then if `xdg-open` exists open URL in background, else print URL (`linux/mesh-plus:49-54`). Prints `MESH+ server is running at <URL>`.

### Android path

16. **Activity setup.** `MainActivity.onCreate` builds splash and invisible `WebView`, configures settings (JS, DOM storage, database, no file access, allow content access, wide viewport, mixed content always allow, multiple windows, JS popups), sets `WebViewClient`/`WebChromeClient` handling external URLs, popups, and file chooser (`MainActivity.java:56-161`, `204-213`).
17. **Start embedded Node once.** If static `nodeStarted` false, sets true and calls `startNodeAsync`; on background thread `nodejs-project` target under `getFilesDir()`; if `wasApkUpdated()` compares `PackageInfo.lastUpdateTime` with SharedPreferences `lastUpdateTime`, deletes old folder, copies all assets recursively, saves update time; then calls native `startNodeWithArguments(["node", main.js path])` (`MainActivity.java:163-166`, `215-230`, `359-445`).
18. **JNI starts nodejs-mobile.** `native-lib.cpp` converts Java string array to `argv`, starts stdout/stderr pipe redirect threads to logcat, calls `node::Start(argument_count, argv)` (`native-lib.cpp:56-89`). `main.js` sets production env and CA cert path, copies `env.txt` to `.env` if absent, polyfills `AbortController` and `fetch`, requires `./server.js` (`android/.../main.js:5-20`).
19. **Wait for TCP and load WebView.** Poller creates `Socket` connect to `127.0.0.1:8787` with 400 ms timeout up to 240 times, sleeping 500 ms; on success UI thread `loadApp()` hides splash, shows WebView, calls `webView.loadUrl(BASE + "/")`, and handles deep link from intent; after 240 failures updates splash text with error (`MainActivity.java:232-252`).
20. **WebView compatibility check.** Reads WebView UA `Chrome/(\d+)`; if < 80 shows AlertDialog offering to open Play Store for Android System WebView or continue (`MainActivity.java:171-202`).

## Data touched

| Value | Where stored | Which flow writes it |
|---|---|---|
| Local port | Process env `PORT`; macOS reserved socket; Linux ephemeral socket; Android constant 8787 | Wrappers |
| User data directory | macOS `~/Library/Application Support/MESH+`; Linux `${XDG_CONFIG_HOME:-$HOME/.config}/mesh-plus`; Android `getFilesDir()` (app internal) | Wrappers + `server.js:30-34` |
| `.env` file (macOS/Linux optional, Android created from `env.txt`) | `DATA_DIR/.env`; Android app files `nodejs-project/.env` | `loadDotEnv`/`main.js` |
| `.mesh-session.json` | `DATA_DIR/.mesh-session.json` mode 0600 | `restoreSession`/`persistSession` (and `SEED_TOKEN` boot) |
| WebView/UA splash state | Android UI objects | `MainActivity` |
| Extracted Android assets | `getFilesDir()/nodejs-project/` | `startNodeAsync` copy on APK update |
| Server in-memory `session`, caches | Process memory | Server startup restore/seed |

## Failure modes — CONFIRMED from code, not observed

| Failure | What the code does | What the user sees |
|---|---|---|
| macOS missing node/server resource or non-executable node | Throws `.missingResources`/`.nodeNotExecutable`; catch terminates child, sets `.failed` | Error view with message and «Попробовать ещё раз» |
| macOS can't bind/read loopback port | Throws `.cannotChoosePort` before spawn | Failed state error |
| macOS server exits before ready | Health loop sees `!child.isRunning` throws `.serverStopped`; termination handler also sets `.failed` if not stopping | «Локальный сервер завершился...» or startup error |
| macOS server doesn't answer within ~16 s | Throws `.serverTimedOut`, terminates process | «Локальный сервер не ответил вовремя.» |
| macOS child stdout/stderr | Discarded to null device | No logs visible to user |
| Linux runtime/resources missing | Launcher prints message to stderr and exits 1 | Terminal error; no GUI |
| Linux server dies during 5 s wait | Loop detects `kill -0` failure, exits 1 | «MESH+ server failed to start...» |
| Linux server stays alive but never becomes ready | Loop finishes after 50 tries without error check; launcher still opens/prints URL | Browser opens to unreachable local URL (silent failure) |
| Linux `xdg-open` missing or fails | Falls back to printing address only if `xdg-open` not found; if `xdg-open` exists but errors, output suppressed and user only gets printed URL | Terminal URL remains usable |
| Linux launcher process management | Server detached, no PID file/stop command; uninstall keeps user data | Server can keep running after launcher exits; must be killed manually |
| Android asset copy fails | Caught and logged (`Log.e`); Node still starts from possibly missing/old files | Server likely fails; splash eventually shows unable to start (unless old copy exists) |
| Android Node start/JS crash | No watchdog; wait loop times out after ~120 s | Splash text «Не удалось запустить сервер. Перезапусти приложение.» |
| Android port 8787 already in use | Node listen fails/crashes; wait loop may connect to other process only if it answers TCP on 8787 | Potential wrong service load or timeout; fixed port collision risk |
| Android `nodeStarted` already true after crash/restart of Activity | `onCreate` skips starting Node; wait loop still polls 8787 | If old Node died, times out; static flag never reset in code |
| Android WebView < Chrome 80 | Shows dialog; user can continue | Warning dialog with store link |
| Android process killed by OS | `nodejs-mobile` process dies with app; no persistent service | App restart reinitializes via static class reload |
| `MESH_TOKEN` seed invalid | Startup catches, sets `meshToken=null`, authState error, logs (console/logcat) | Auth screen/error state; server still listens |
| Restored session invalid | `restoreSession` returns true, listen callback `loadProfile` fails → authState error logged | Auth screen possibly or error status |
| `restoreSession` JSON corrupt/missing | Function catches and returns false (`server.js:134-153`) | Fresh session; auth screen |

## What is NOT in this flow

- No auto-update mechanism, code signing verification, or update channel checks in wrappers (Android debug-signed; macOS ad-hoc signed; Linux manual packages).
- No systemd/launchd/Windows service integration; macOS app stops server on terminate, Linux leaves detached process, Android ties Node lifetime to app process.
- No web server exposure: all binds are `127.0.0.1` (Android manifest allows cleartext but only loopback URLs are loaded by the app logic).
- No splash/startup UI on Linux; only terminal output or browser.
- No graceful shutdown endpoint or signal handler in `server.js`; session file is only written on auth changes, not on exit.
- No Linux log file: stdout/stderr redirected to `/dev/null` by launcher (`linux/mesh-plus:33`).

## Observations — INFERRED, not verified at runtime

- **Linux health loop does not fail if never healthy:** after the 50-iteration loop there is no `if !ready exit 1`; the script proceeds to `xdg-open` regardless (`linux/mesh-plus:38-54`). If the server is alive but hung (e.g., slow startup), the browser may open before the server is reachable.
- **Fixed Android port 8787** (`MainActivity.java:38-39`) differs from macOS preferred `18787`/ephemeral and Linux ephemeral. If another process already listens on 8787, Android's wait loop can connect and load the wrong service.
- **Android `.env` location:** `main.js` writes `.env` next to extracted `main.js` inside app files (`main.js:10-16`), and `server.js` reads `DATA_DIR` default `__dirname` because Android does not set `MESH_DATA_DIR`; consistent. On macOS/Linux `MESH_DATA_DIR` separates data from app resources.
- **macOS pending OAuth URL** is stored if callback arrives before server ready and replayed once ready (`MESHPlusMacApp.swift:52-59`, `118-121`).
- **Android WebView debugging enabled in release builds** (`MainActivity.java:59`) and mixed content allowed (`MainActivity.java:86`) are broad debug-friendly settings; likely intentional for compatibility but review-worthy.
- **Android legacy uses old nodejs-mobile Node 12**; build transpiles `server.js` with esbuild to Node 12 and `main.js` polyfills fetch/AbortController (`android/build.sh:38-40`, `main.js:18-20`). Any new syntax in server source must remain transpilable and runtime-compatible.

## Where the trace stops

- Inside `nodejs-mobile` `node::Start` (prebuilt `libnode.so`, not built in this repository) and Swift/Bash runtime internals.
- At OS-level browser/desktop environment behavior (`xdg-open`, macOS LaunchServices URL scheme routing, Android WebView/System WebView implementation).
- At physical packaging/signing steps (debug keystore, ad-hoc codesign, `.deb` installation hooks are absent; `dpkg-deb --build` produces no maintainer scripts in build script).
