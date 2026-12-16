# TL;DR

MESH+ is an unofficial local client for the Moscow Electronic School diary (МЭШ). It shows grades, schedule, homework, tests, class rating, attendance, portfolio, gifts/gamification, meals, and the «Москвёнок» school card. It is distributed as desktop/mobile apps for **Android, macOS, and Linux**; there is no publicly hosted website.

## Architectural style

- **Local-first full-stack monolith.** A single Express server (`macOS/Resources/Server/server.js`, 3898 lines) binds only to `127.0.0.1`, serves a static single-page client (`index.html`, `app.js` 4346 lines, `styles.css`), and acts as an authenticated bridge to `login.mos.ru`, `school.mos.ru`, `uchebnik.mos.ru`, and `id.mos.ru`.
- **Same web payload, three wrappers.**
  - macOS: SwiftUI/AppKit + `WKWebView` shell (`macOS/Sources/MESHPlusMacApp.swift`) spawns bundled Node on a loopback port in `18787` or an ephemeral port.
  - Android: Java `Activity` + `WebView` + JNI (`android/app/src/main/cpp/native-lib.cpp`) starts nodejs-mobile inside the APK on fixed `127.0.0.1:8787`.
  - Linux: Bash launcher (`linux/mesh-plus`) starts bundled Node on an ephemeral loopback port and opens the default browser.
- **Backend is transpiled for Android.** `android/build.sh` copies `app.js`/`styles.css`/`index.html` from `macOS/Resources/Server/` and transpiles `server.js` with esbuild to Node 12; `main.js` adds `node-fetch` and `abort-controller` polyfills.
- **Session state is process memory plus a local file.** `session` is mirrored to `MESH_DATA_DIR/.mesh-session.json` with mode `0600`; configuration is loaded from `MESH_DATA_DIR/.env`.

## Major domains

| Domain | Primary locations |
|---|---|
| Auth (QR, OAuth PKCE, manual token) | `macOS/Resources/Server/server.js` (QR helpers, `registerClient`, `completeLogin`, `/api/auth/*`, `/oauth/callback`) |
| Profile and core diary data | `loadProfile`, `loadAllData`, `/api/data`, `/api/refresh` |
| Extra data | `/api/rating`, `/api/portfolio`, `/api/gifts*`, `/api/meals`, `/api/moskvenok*`, `/api/card*` |
| Homework and digital tests (ЦДЗ) | `loadHomeworkItem`, `resolveHomeworkLaunch`, `collectCdzExport`, `/api/homework/:id/*`, `/api/cdz/export/:id` |
| Web client SPA | `macOS/Resources/Server/app.js`, `styles.css`, `index.html` |
| Platform shells | `macOS/Sources/MESHPlusMacApp.swift`, `android/app/src/main/java/ru/meshplus/app/MainActivity.java`, `android/app/src/main/cpp/native-lib.cpp`, `android/app/src/main/assets/nodejs-project/main.js`, `linux/mesh-plus` |
| Build/packaging | `macOS/build-macos-app.sh`, `android/build.sh`, `linux/scripts/build-linux.sh`, `linux/install.sh` |

## Main entry points

- Backend: `node macOS/Resources/Server/server.js`; on Android `main.js` then `server.js`.
- macOS GUI: `MESHPlusMacApp` (`macOS/Sources/MESHPlusMacApp.swift:602-617`).
- Android GUI: `MainActivity.onCreate` (`android/app/src/main/java/ru/meshplus/app/MainActivity.java:56-169`).
- Linux CLI/desktop: `linux/mesh-plus`.
- Browser SPA boot: `boot()` in `macOS/Resources/Server/app.js:4325-4346`.

## Primary data stores

- In-memory `session`, `dataCache`, `giftCache`, `portfolioCache`, `mealsCache`, `moskvenokQrCache`, `ratingCache`, `cdzSessionCache`, `personNameCache` in `server.js`.
- `MESH_DATA_DIR/.mesh-session.json` (persisted session, mode 0600).
- `MESH_DATA_DIR/.env` (optional OAuth/tuning config).
- Browser `localStorage` for UI settings (`mesh-plus-settings-v3`).
- Android app-internal files directory for the extracted `nodejs-project` assets and `.mesh-session.json`.

## Important external services

- `login.mos.ru` — OAuth 2.0 PKCE and headless QR login pages.
- `school.mos.ru` — МЭШ family/mobile API, rating, event calendar, gamification, food, portfolio, student card, and token refresh.
- `uchebnik.mos.ru` — ЦДЗ (digital test) web/API scraping for question export.
- `id.mos.ru` / `moskvenok` — «Москвёнок» card session and QR generation.
- `moskvenok.mos.ru/payment/` — external top-up link rendered in the UI.
- `chatgpt.com` — external link opened from the ЦДЗ export modal (prompt prepared locally).
- Google Fonts CDN — `index.html` loads Manrope/DM Sans from `fonts.googleapis.com`.

## Important architectural observations

- **Strict loopback gate:** middleware rejects non-loopback remote addresses with `403` (`server.js:167-176`), and static serving blocks `server.js`, `package.json`, `.env*`, `.mesh-session.json`, `.oauth-client.json`, and dotfiles (`server.js:3841-3849`).
- **Real-data bridge with speculative endpoint handling:** many МЭШ responses are normalized through defensive `collectArray`/field fallbacks; `Promise.allSettled` in `loadAllData` makes partial upstream failure largely silent.
- **No automated tests, no TypeScript, no bundler for desktop/Linux.** Validation is `node --check server.js && node --check app.js` in `package.json` only.
- **Generated and vendored code is partly committed to the tree:** Android's transpiled `server.js`, copied SPA assets, its `node_modules`, and vendored `android/app/libnode/` are tracked in git, while desktop `node_modules`, `macOS/build/`, `linux/dist/`, and `release-assets/` are ignored.
- **Documentation/implementation conflicts exist** around демо-режим screenshots, session persistence in settings copy, and `MESH_TOKEN` being described as memory-only. See [Open Questions](./09-open-questions.md).

## If you remember only 5 things

1. `macOS/Resources/Server/server.js` is the single source of truth for backend logic; Android's `server.js` is an esbuild-transpiled copy.
2. All traffic is local-only: the server listens on `127.0.0.1` and rejects non-loopback requests; wrappers pick a port (fixed `8787` on Android, `18787`/ephemeral on macOS, ephemeral on Linux).
3. Core data loading is one `loadAllData()` fan-out of 11 `meshRequest` calls with `Promise.allSettled`, cached for `MESH_DATA_TTL_SECONDS` (default 45 s).
4. Auth supports three paths — headless QR login, official OAuth PKCE with `dnevnik-mes://` native callback, and manual JWT import — all converging on `session.meshToken` + `loadProfile()` + `loadAllData(true)`.
5. The repo has no test suite and no in-repo demo mode despite README screenshot wording; treat screenshot/demo claims and UI session copy as potentially stale.
