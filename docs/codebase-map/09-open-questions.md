# Open Questions

### Confirmed unknowns

1. **Demo mode / screenshots provenance.** `README.md:21` says screenshots show a built-in demo mode with fictional data, while `server.js:6` describes the backend as real (non-demo) and a search for demo/demo-data generators in `server.js`/`app.js` found nothing. It is unknown whether demo screenshots are produced by a separate private tool/script, by temporary local edits, or by an undocumented build flag; no such code exists in the repository.
2. **Screenshot generation workflow.** `screenshots/` and `assets/` contain images referenced by README, but no script in the repository generates them. How they are produced and kept free of real personal data is not documented in code.
3. **Embedded OAuth constants provenance and review status.** `server.js:93-99` embeds official-client values (`INITIAL_ACCESS_TOKEN`, `SOFTWARE_STATEMENT`); the repository does not state why these are public-safe or whether they require updates. Values are not reproduced in this map.
4. **`clientCache` / `.oauth-client.json` persistence.** The static blocklist covers `.oauth-client.json` (`server.js:3841-3849`), and `publicState` checks `clientCache`, but the full `registerClient()` body (`server.js:589+`) was not expanded in the traced flows; whether/when a client registration is persisted to disk and how it is refreshed is UNKNOWN from inspected snippets.
5. **Android configuration drift.** `android/.../env.txt` sets `MOS_OAUTH_DEVICE_TYPE=web` while desktop `.env.example` shows `android_phone`; no code comment explains the choice, and `main.js` copies it to `.env` only if absent. Whether this difference is intentional or stale is UNKNOWN.
6. **Android legacy runtime details.** The repository includes prebuilt `libnode.so`/headers under `android/app/libnode` (vendored and tracked in git) for nodejs-mobile Node 12; how those binaries were built/obtained and whether they carry security patches is not documented.
7. **`loadAllData` `force` parameter semantics.** The parameter is accepted (`server.js:2564`) but not referenced in the inspected body; whether callers rely on `force` having any effect beyond route-level cache bypass is UNKNOWN (INFERRED as unused).
8. **`resolveHomeworkLaunch` and `cdzEnsureSession` internals.** Both are called on the traced CDZ path but were not expanded line-by-line; exact request sequences, headers, and cookie flow between `session.qrCookies`/`meshToken` and `uchebnik.mos.ru` are UNKNOWN.
9. **Purpose of persisted `session.qrCookies`.** `finishQrLogin` stores cookies in `session`/file (`server.js:553-583`); inspected `meshRequest` uses only Authorization headers. Which exporter/scraper consumes `qrCookies` and whether it is required for CDZ is INFERRED but not fully verified.
10. **`session.meshRefreshToken` for QR logins.** `finishQrLogin` clears `meshRefreshToken` and mos tokens; it is UNKNOWN whether `aupd_token` alone yields a JWT that never needs refresh or whether QR sessions simply expire and require re-login.
11. **Popup OAuth completion in browser/Linux.** `/oauth/callback` sends `postMessage({type:'mesh-oauth'})` and auto-closes; inspected portions of `app.js` show no corresponding message listener. Whether the browser SPA auto-refreshes after localhost callback or requires manual reload is UNKNOWN (native wrappers reload explicitly).
12. **Exact data lifecycle on logout vs cache clear.** `/api/auth/logout` clears listed caches and session; whether every in-memory cache/Map (e.g., `personNameCache`, `cdzSessionCache`) is fully reset and whether browser `localStorage` settings persist is partly inspected only (`server.js:3306-3329`, `app.js:3941-3961`).
13. **Security review of HTML interpolation.** Many `app.js` renderers interpolate МЭШ/profile strings into template HTML. Whether all are escaped consistently is UNKNOWN; no escaping audit was performed.
14. **Timezone/date edge cases.** Academic year start, today/date ranges, and attendance fallback (day absence = 6 missed lessons, `server.js:2876`) are computed in local server timezone; behavior around midnight/timezone changes is UNKNOWN.
15. **Actual runtime behavior of all failure paths.** All failure-mode tables are derived from code reading; nothing was executed against live МЭШ services and no credentials were used.

### Questions for the developer

1. Is the built-in demo mode referenced in `README.md` intended to exist in shipped code, and if so where should it live? Should `server.js:6` comment or README be corrected?
2. Should session persistence (`.mesh-session.json`) be documented in UI copy (which currently says memory-only at `app.js:726`, `3671`, `3684`) and `.env.example` (`MESH_TOKEN` description), or is persistence meant to be removed?
3. What is the intended release-signing strategy for Android (`signingConfigs.debug` currently used for release) and macOS (ad-hoc signing)? Is `WebView.setWebContentsDebuggingEnabled(true)` in `MainActivity.java:59` acceptable in release APKs?
4. Should the embedded official-client OAuth constants remain in source, be moved to build-time configuration, or be removed?
5. Is the `start-attempt` last-resort probe in CDZ export an accepted trade-off? Should the export avoid creating attempts and instead fail with a clear message?
6. What is the intended process lifecycle on Linux? The launcher detaches the server and has no PID/stop mechanism; should there be a single-instance check or stop command?
7. Why does `Android` fix port 8787 while macOS/Linux use preferred/ephemeral ports? Should Android also allocate dynamically or validate port ownership before loading WebView?
8. Are multi-child profiles (`body.children`) intentionally unsupported (`children[0]` only), and if not, what should the child selection UX be?
9. Which endpoints/schemas for `school.mos.ru`, `uchebnik.mos.ru`, `id.mos.ru` are known-stable vs reverse-engineered? Are there internal docs/fixtures that should be added to the repo to test parsing?
10. Should `meshRequest` per-call `timeout` options (passed by `loadGifts`/`loadPortfolio`) work as intended, or were they intentionally dropped? Similarly, should `loadAllData(force)` be cleaned up?

## What was not explored

- **Vendored and generated libraries:** `macOS/Resources/Server/node_modules/`, `android/app/src/main/assets/nodejs-project/node_modules/`, and `android/app/libnode/` (headers and `libnode.so` binaries) were not inspected beyond confirming package names and layout.
- **Large static assets:** `macOS/Resources/Server/styles.css` (2115 lines) was not read line-by-line; `index.html` was reviewed structurally only; `cacert.pem`, icons, `screenshots/`, `assets/` were treated as opaque.
- **Build outputs and release binaries:** `macOS/build/`, `linux/dist/`, `release-assets/`, `android/app/build/`, `android/app/.cxx/` were not unpacked/inspected; verification relied on build scripts and summaries.
- **Untraced backend feature internals:** `loadGifts`/gamification details (`server.js:1115-1216`, `1914-2061`), `loadMeals` endpoint payloads (`2063-2242`), `loadPortfolio` (`2449-2540`), `loadMoskvenok`/`card` flows (`2244-2447`), `resolveHomeworkLaunch` (`1673-1902`), `cdzEnsureSession` full implementation, `/api/homework/:id/attachment/:fileId` streaming, and rating name resolution (`3352-3431`) were read only partially or at call-site level; they are summarized by convention, not traced step-by-step.
- **Client renderers:** Most page-specific render functions in `app.js` (grades, schedule, analytics, tests, attendance, portfolio, meals, moskvenok, gifts, notifications, profile, settings screens, modals/toasts) were not traced in detail; only structure, auth, boot, data loading, homework/CDZ actions, and event delegation were examined closely. `settings` persistence beyond the storage key name and `copyText` error behavior were not inspected.
- **OAuth registration helpers:** `registerClient`, `buildAuthorizeUrl`, `exchangeCodeForMosToken` (`server.js:589-699`) were referenced by call sites but their bodies were not documented in detail.
- **External services:** `login.mos.ru`, `school.mos.ru`, `uchebnik.mos.ru`, `id.mos.ru`, `moskvenok.mos.ru`, `chatgpt.com`, and Google Fonts were not exercised; their internal protocols, schemas, rate limits, and changes are outside repository evidence.
- **Platform/OS internals:** nodejs-mobile `node::Start`, macOS LaunchServices URL routing, Android WebView engine behavior, `xdg-open`/desktop environments, `.deb` installation/desktop integration, and code-signing/notarization behavior were not tested.
- **Runtime testing:** No builds were executed, no server was started, no login/API calls were made, and no tests exist in the repository (`package.json` only runs `node --check`). All findings are static analysis of source and scripts.
- **Git history depth:** Only three commits exist (`d5c684c`, `9370120`, `a7dccfd`); earlier development history or rationale is not available in the repository.
- **Documentation completeness:** `macOS/README.md`, `android/README.md`, `linux/README.md` were skimmed/read for build context; `releases/v1.0.0.md` was checked for asset list only.
