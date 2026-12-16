# Recommended Reading Order

A practical sequence that minimizes random browsing. Read the map documents in parallel where noted.

## Stage 1 — Orientation (15 min)

1. **`README.md`**
   - **What:** Product overview, supported platforms, security posture, release assets, screenshot notes.
   - **Why:** Gives the mental model of a local-first МЭШ diary client packaged for three platforms with no hosted website.
   - **Concept:** Product scope and distribution model.

2. **`docs/codebase-map/01-tldr.md`** and **`docs/codebase-map/02-system-architecture.md`**
   - **What:** Condensed architecture, domains, runtime topology, wrapper differences.
   - **Why:** Anchors file names to roles before diving into 3898-line and 4346-line monoliths.
   - **Concept:** Local Express bridge + SPA + embedded runtime per platform.

3. **`SECURITY.md`, `.gitignore`, `macOS/Resources/Server/package.json`, `macOS/Resources/Server/.env.example`**
   - **What:** Security reporting, ignored artifacts/secrets, backend dependencies and env knobs.
   - **Why:** Establishes what is runtime dependency vs vendored/generated, and which config exists.
   - **Concept:** Trust boundary and configuration surface.

## Stage 2 — Backend core (25 min)

4. **`macOS/Resources/Server/server.js` — configuration, middleware, session persistence** (`server.js:25-182`)
   - **What:** `DATA_DIR`, minimal `.env` loader, `PORT`/`HOST=127.0.0.1`, env constants, `session` shape, `persistSession`/`restoreSession`, loopback gate and security headers.
   - **Why:** Every request passes through this middleware; session persistence semantics affect all auth flows.
   - **Concept:** Loopback-only single-user server, 0600 session file.

5. **`server.js` — HTTP helpers and МЭШ API client** (`server.js:155-291`, `807-949`)
   - **What:** `fetchWithTimeout`, `meshRequest` with headers and 401 refresh-retry, `rewriteCollegePath`, `discoverProfileId`, `loadProfile`.
   - **Why:** This is the sole gateway to `school.mos.ru`; understanding its retry and error shape explains most feature loaders.
   - **Concept:** Bearer JWT bridging, defensive response parsing, fallback profile endpoint.

6. **`server.js` — core diary aggregation** (`server.js:2564-2977`)
   - **What:** `loadAllData` fan-out of 11 `meshRequest` calls, `Promise.allSettled`, normalization of marks/homework/schedule/tests/rating/attendance/notifications/quarters/avatar/gamification, cache write.
   - **Why:** Carries the product's core value (diary data). Shows how partial upstream failures become silent empty sections.
   - **Concept:** Fan-out aggregation, permissive normalization, TTL cache.

7. **`docs/codebase-map/04-data-flows/dashboard-data-load.md`** plus a quick skim of routes `server.js:3331-3403` (`/api/data`, `/api/rating`) and `3799-3835` (`/api/refresh`, done/undone)
   - **What:** End-to-end trace of SPA boot → `/api/data` → render → lazy extras.
   - **Why:** Connects backend aggregation to concrete client behavior.
   - **Concept:** Cache freshness contract (`DATA_TTL_MS` default 45 s) and fire-and-forget extras.

## Stage 3 — Authentication (20 min)

8. **`server.js` — QR login helpers and routes** (`server.js:293-583`, `3003-3181`)
   - **What:** Headless login page redirect loop, QR pull/refresh/complete, cookie jar parsing, email verification branch, device-trust auto-submit, `finishQrLogin`.
   - **Why:** QR is the most distinctive and brittle part of the project (HTML scraping markers and fixed commands). Read alongside **`docs/codebase-map/04-data-flows/qr-login.md`**.
   - **Concept:** Cookie-jar scraping state machine with global singleton `qrLogin`.

9. **`server.js` — OAuth PKCE, callbacks, token import, refresh** (`server.js:589-805`, `3183-3329`)
   - **What:** Client registration/cache, PKCE pending state, token exchange mos.ru → МЭШ, `/oauth/callback`, `/api/auth/complete`, `/api/auth/token`, logout, `refreshSession`.
   - **Why:** Second parallel auth path; needed to understand native deep-link behavior and session reset-on-failure.
   - **Concept:** Single-use pending authorization, native URL-scheme callback bridge, dual refresh tokens.
   - **Pair with:** `docs/codebase-map/04-data-flows/oauth-native-callback.md`.

## Stage 4 — Client SPA (20 min)

10. **`macOS/Resources/Server/app.js` — top-level structure and boot** (`app.js:8-120`, `358-388`, `711-760`, `1223-1237`, `3764-3835`, `4174-4230`, `4325-4346`)
    - **What:** State object, page list, helpers, `api()`, auth screen structure, navigation/render dispatch, event delegation, `boot()`.
    - **Why:** Gives the skeleton of the client without reading all 4346 lines; every feature page is a render function in the same pattern.
    - **Concept:** Vanilla JS SPA with string templates and delegated events.

11. **`app.js` — auth actions, QR polling, data loading, extra loaders** (`app.js:759-1127`, `953-1088`)
    - **What:** `handleAuthAction`, `startQrPoll`/`pollQr`, `onLoggedIn`, `loadEverything`, `ensureRating`/`ensureGifts`/`ensurePortfolio`/`ensureCard`/`ensureMeals`/`ensureMoskvenok`, `enableMoskvenok`/`openMoskvenokQr`.
    - **Why:** Core interaction loops and client-side cache guards.
    - **Concept:** Lazy per-page loading with loading flags and fallback error objects.

12. **`app.js` — homework/ЦДЗ UI and settings** (`app.js:1987-2028`, `2888-2914`, `3911-3961`, `4042-4051`)
    - **What:** `homeworkCdzStrip`, `launchHomework`, `exportHomeworkCdz`, `showCdzExport`, `toggleHomework`, `refreshAll`, `logout`, action dispatch for CDZ/copy.
    - **Why:** Represents the most involved feature workflow and third-party session usage.
    - **Concept:** Popup-safe async launch, prompt export to ChatGPT.
    - **Pair with:** `docs/codebase-map/04-data-flows/homework-cdz-export.md`.

## Stage 5 — Platform wrappers and packaging (20 min)

13. **`macOS/Sources/MESHPlusMacApp.swift`** (entire file, 617 lines)
    - **What:** `LocalMeshServer`, `WebBrowserController`, `MESHWebView`, `MainWindowView`, app delegate, OAuth callback handling.
    - **Why:** Canonical wrapper contract and the cleanest code in the repo.
    - **Concept:** Bundled runtime, port reservation, readiness polling, deep-link bridge.
    - **Pair with:** `docs/codebase-map/04-data-flows/platform-startup.md`.

14. **`android/app/src/main/java/ru/meshplus/app/MainActivity.java`**, **`android/app/src/main/cpp/native-lib.cpp`**, **`android/app/src/main/assets/nodejs-project/main.js`**
    - **What:** WebView setup, static Node start, asset extraction, JNI `node::Start`, logcat piping, HTTP deep-link POST, Node polyfills.
    - **Why:** Shows the extra constraints of running Node inside Android and the fixed-port design.
    - **Concept:** nodejs-mobile embedding, Node 12 transpilation, native callback via HTTP POST.

15. **`linux/mesh-plus`** and **`linux/install.sh`**
    - **What:** Shell launcher and local installer.
    - **Why:** Quick read that reveals the XDG data dir, ephemeral port allocation, detached process lifecycle, and readiness loop caveat.
    - **Concept:** Browser-based Linux wrapper with no GUI toolkit.

16. **`android/build.sh`**, **`android/app/build.gradle`**, **`android/app/src/main/AndroidManifest.xml`**, **`macOS/build-macos-app.sh`**, **`linux/scripts/build-linux.sh`**
    - **What:** All packaging pipelines and platform manifests.
    - **Why:** Explain how the single payload becomes three deliverables and what runtime/signing assumptions are baked in (Node 12 on Android, host Node on macOS, pinned Node v22.24.0 on Linux; debug/ad-hoc signing).
    - **Concept:** Build-time payload synchronization and platform compatibility limits.

## Stage 6 — Feature breadth (on demand)

17. **Backend feature loaders and routes in `server.js`**
    - Rating: `server.js:3352-3431`, `1068`-region name resolution.
    - Gifts/gamification: `server.js:1115-1216`, `1914-2061`, routes `/api/gifts` (`3442`), `/api/gifts/claim` (`3451`), `/api/gifts/send` (`3489`), `/api/gifts/works/:id/claim` (`3553`), `/api/gifts/works/:id/launch` (`3595`), `/api/cdz/export/:id` (`3615`).
    - Meals: `server.js:2063-2242`, route `3714-3722`.
    - «Москвёнок»/card: `server.js:2244-2447`, routes `3684-3767`.
    - Portfolio: `server.js:2449-2540`.
    - Homework attachment & CDZ: `server.js:1218-1671`, `1673-1902`, routes `3615-3682`, `3769-3797`, `3811-3835`.
    - **Why:** Read only when changing that feature; each follows the same pattern (cache → `meshRequest` calls → normalize → route wrapper).
    - **Concept:** Repeated loader/cache/route conventions.

18. **`docs/codebase-map/08-key-concepts.md`**, **`07-potentially-ai-assisted-code.md`**, **`09-open-questions.md`**
    - **What:** Cross-cutting concepts, review-worthy code areas, uncertainties and gaps.
    - **Why:** Prevents re-discovering the same caveats.
    - **Concept:** Repository conventions and known limits.

## If you only have 20 minutes

Read `README.md`, `docs/codebase-map/01-tldr.md`, `macOS/Sources/MESHPlusMacApp.swift`, `server.js:25-182`, `server.js:807-949`, `server.js:2564-2977` (skim), and `app.js:4325-4346` + `app.js:953-976`. That covers the runtime topology, security gate, upstream gateway, core data fan-out, and boot path.
