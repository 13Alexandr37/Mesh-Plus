# Key Concepts

Concepts a developer should understand before modifying MESH+. Evidence labels refer to repository code; where behavior is inferred it is marked.

## 1. Local-first bridge architecture

MESH+ is not a website with a hosted backend. Each installed app ships a local Node.js server that binds **only** `127.0.0.1` and serves both the SPA and a JSON API that proxies the Moscow Electronic School (МЭШ) services. The browser/WebView is just a UI shell for that local process. The server rejects requests whose socket address is not loopback with 403 and exposes no CORS/auth layer for LAN clients (`server.js:163-176`); static serving is restricted to the app directory with a blocklist for backend/config/session files (`server.js:3841-3849`). The browser is considered trusted because it is local; the boundary that matters is loopback + the local machine user.

**Consequence:** "API routes" are designed for a single local user, not multi-tenant or multi-user concurrency. Global variables like `qrLogin`, `pending`, `session`, and caches are process-wide ("single-user singleton" model, confirmed by code).

## 2. Data directory and secrets (`MESH_DATA_DIR`)

- On desktop/Linux, wrappers set `MESH_DATA_DIR` to a per-user private directory (macOS: `~/Library/Application Support/MESH+/`; Linux: `${XDG_CONFIG_HOME:-~/.config}/mesh-plus`), created `0700`. On Android it defaults to `__dirname` of the extracted `nodejs-project` in app-internal storage.
- `.env` is loaded from `MESH_DATA_DIR/.env` by a tiny in-file parser that only sets variables not already present in `process.env` (`server.js:30-54`). On Android, `main.js` copies bundled `env.txt` to `.env` when missing (`android/.../main.js:10-16`).
- `.mesh-session.json` stores the whole `session` object plus `savedAt`, written with mode `0600`; it is deleted when `session.meshToken` is empty (`server.js:119-132`). It is the only durable auth state, despite UI text claiming memory-only.
- Blocked from static serving: dotfiles and explicitly `server.js`, `package.json`, `.env*`, `.mesh-session.json`, `.oauth-client.json` (`server.js:3841-3849`).

## 3. Session model

`session` is a flat mutable object holding:
- MESH side: `meshToken`, `meshRefreshToken`, `profileId`, `studentId`, `personId`, `contingentGuid`, `classUnitId`, `classUid`, `profile`, `children`, `qrCookies` (optional), `updatedAt`.
- mos.ru OAuth side: `mosAccessToken`, `mosRefreshToken`, `mosExpiresAt`.

Auth is "connected" when `session.meshToken && session.profile` (per `publicState()` at `server.js:2983-3001`). The SPA never stores tokens; it relies on same-origin calls to the local server (`app.js:358-376`). Logout (`/api/auth/logout`, `server.js:3306-3329`) clears session fields, caches, and the session file; it does not call provider revocation endpoints.

## 4. Three authentication paths, one outcome

All successful paths converge on `session.meshToken` + `session.profile` → `persistSession()`:
1. **Headless QR login** (`/api/auth/qr/start|poll|email|cancel`, `server.js:293-583`, `3056-3181`): scrapes `login.mos.ru` login/QR HTML pages with a cookie jar, polls every 2.2 s from the SPA, handles device trust and email code, extracts `aupd_token`, then calls `loadProfile` and `loadAllData(true)`.
2. **Official OAuth 2.0 PKCE** (`/api/auth/start`, `/oauth/callback`, `/api/auth/complete`, `server.js:3006-3029`, `3183-3275`): exchanges code for mos.ru token, then `exchangeMosForMesh` to get a MESH JWT; native shells bridge `dnevnik-mes://oauth2redirect` callbacks by POSTing the URL to `/api/auth/complete`.
3. **Manual JWT import** (`/api/auth/token`, `server.js:3277-3304`): pastes a raw JWT (must have 3 dot-separated parts), sets `session.meshToken`, loads profile/data, persists.

Only QR login establishes `session.qrCookies`, which CDZ export/session scraping may rely on (`cdzEnsureSession`), so CDZ failures often advise re-login via QR.

## 5. `pending` vs `qrLogin` vs `authState`

- `pending`: single in-memory OAuth authorization attempt (`state`, PKCE `verifier`, client credentials, `redirectUri`, `createdAt`), valid 10 minutes, single-use (cleared before token exchange; `server.js:3183-3218`).
- `qrLogin`: single in-memory QR login session (`jar`, `link`, `pageUrl`, `completing`, `trustDone`, `emailHtml`, `emailPageUrl`), expires after 5 minutes (`server.js:3102-3111`).
- `authState`: `{status, message}` status shown by `/api/auth/status` / UI.
All three are process-global and non-persistent: restarting the server drops in-progress logins.

## 6. `meshRequest` — the МЭШ gateway

`meshRequest(path, options)` (`server.js:815-869`):
- Prefixes `MESH_API_BASE` (default `https://school.mos.ru`) and optionally rewrites paths through `MESH_COLLEGE` (`server.js:807-813`).
- Sends `Authorization: Bearer`, `Profile-Id`, `x-mes-subsystem` (default `familymp`), `client-type` (default `diary-mobile`), `Accept-Language: ru`, and `x-row-limit` computed from profile/student IDs.
- Uses `fetchWithTimeout` with `REQUEST_TIMEOUT_MS` (default 20 000 ms, clamped ≥ 5000 ms).
- On HTTP 401 with `retry: true`, calls `refreshSession()` and retries once. Caller-supplied `timeout` is destructured nowhere — per-call timeouts such as `loadGifts`'s `12000` are ineffective (INFERRED from `server.js:816-825`, `855`).
- Always resolves to `{ok, status, data, text}` unless a non-HTTP error is thrown; callers usually check `ok` defensively.

`refreshSession()` (`server.js:731-801`) is deduplicated via `refreshPromise`, first refreshes MESH token, then falls back to mos.ru refresh token → `exchangeMosForMesh`; on failure clears refresh tokens as described in Flow 5.

## 7. Normalization and defensive parsing

МЭШ endpoints are treated as loosely typed. Core helpers (`server.js:155-291`, `2564-2977`) repeatedly use:
- `collectArray(value, keys)` to accept arrays at multiple nesting levels or single objects.
- `value(index)` wrappers converting `Promise.allSettled` rejections into `{ok:false, data:null}`.
- Field fallbacks (`??`, `||`, nested optional checks) across many candidate key names.
- `safeError(error)` (`server.js:259-277`) to replace low-level errors (DNS/TLS/OAuth/network) with user-friendly Russian messages, hiding diagnostics.

**Consequence:** Upstream failures often become empty sections with HTTP 200; there is no structured per-section error payload. Debugging requires logs (Android logcat) or reproducing calls manually. The `Promise.allSettled` fan-out in `loadAllData` (`server.js:2584-2646`) silently degrades missing schedule/rating/avatar/gamification when `contingentGuid` is absent.

## 8. Caching model

In-memory caches with TTLs (no persistence, no background refresh):
- `dataCache` / `dataCacheAt`: TTL `DATA_TTL_MS` (env `MESH_DATA_TTL_SECONDS`, default 45 s, min 5 s), bypassed by `/api/data?force=1` or `/api/refresh`.
- `ratingCache` keyed by `${today}|${subjectId}`: 2 min TTL; `personNameCache` resolves teacher/person names; response may carry `namesPending: true` causing client retry after 1600 ms (`app.js:978-1024`).
- `giftCache`, `mealsCache` (keyed by `contingentGuid`): 2 min TTL.
- `portfolioCache`: 3 min TTL (reference in code around `server.js:2449-2540`).
- `moskvenokQrCache`, `cdzSessionCache` keyed by session/token/person data to avoid regenerating QR or re-authenticating with `uchebnik.mos.ru` each time.
- Client mirrors some caches in `state` with per-page loading flags; `loadEverything(true)` clears extras that are not automatically refetched.

`loadAllData(force)` accepts `force` but does not use it internally (INFERRED: parameter is unused in body); cache bypass is decided by the route.

## 9. Feature loaders and the `{available, error}` pattern

Extra domains (rating, gifts, portfolio, meals, card, «Москвёнок») each have a loader that talks to one or more upstream endpoints, returns a normalized object, and commonly represents unavailability as `{available: false, error: '...'}` rather than throwing (e.g., `/api/moskvenok` returns HTTP 200 with `available:false` on some errors; `/api/meals` requires `contingentGuid` else `{available:false, error}`). Client `ensureX()` functions store either the data or a fallback object and guard with `loadingExtra` flags. This keeps optional modules non-fatal but makes failures easy to miss.

## 10. «Москвёнок» (school card), Moskvenok QR, and payment link

`loadMoskvenok` (`server.js:2244-2447`) uses `id.mos.ru` / moskvenok services with a session derived from the user's МЭШ context and may need a QR-based «enable» flow (`/api/moskvenok/enable`, `/api/moskvenok` routes `3724-3767`; client `openMoskvenokQr` at `app.js:1105-1127`). Payment top-up opens external `moskvenok.mos.ru/payment/`. Details of the external id.mos.ru flow are not fully traced. `/api/card` and `/api/card/qr` (`server.js:3684-3712`) serve the student card and QR; `moskvenokQrCache` avoids repeated QR generation.

## 11. Homework and ЦДЗ (digital tests)

- Homework items carry one or more materials; digital materials have `material_id` used to resolve a launch URL via `resolveHomeworkLaunch` (`server.js:1673-1902`), which may hit МЭШ and `uchebnik.mos.ru`.
- `homeworkCdzStrip` in the UI shows "Открыть" (`hw-launch`) and "Вопросы для ИИ" (`hw-cdz`) for the first digital material (`app.js:1987-1997`).
- CDZ export (`/api/homework/:id/cdz`, `/api/cdz/export/:id`) scrapes task JSON from internal `uchebnik.mos.ru` endpoints, normalizes questions, and returns a `prompt` plus `json` for the user to copy or send to `chatgpt.com/?q=...` in a new tab. It does **not** submit answers; the last-resort probe may create a real attempt (`attemptStarted: true`), which the modal warns about.
- Attachments are proxied via `/api/homework/:id/attachment/:fileId` (not on the traced path).

## 12. Platform wrapper contract

Every wrapper must:
1. Locate (or embed) Node and `server.js`.
2. Provide a writable private `MESH_DATA_DIR` (mode 0700) where `.env` and `.mesh-session.json` live.
3. Choose a `127.0.0.1` port: macOS prefers `18787` then ephemeral via socket bind; Linux asks Node for a free port; Android hardcodes `8787` (must match server default).
4. Start the server and poll readiness (`/api/auth/status` on macOS/Linux; raw TCP connect on Android) before showing UI.
5. Open the local URL in WebView/browser and route external links out.
6. Bridge `dnevnik-mes://oauth2redirect` callbacks by POSTing the raw URL to `/api/auth/complete` (native platforms), or let `/oauth/callback` handle localhost redirects in browser contexts.
7. Keep/stop the Node process consistent with app lifecycle (macOS terminates child; Android ties Node to app process; Linux detaches with `nohup` and has no stop command).

Android specifics: Node 12 runtime from nodejs-mobile (`libnode.so`), `server.js` transpiled by esbuild, `main.js` polyfills `fetch`/`AbortController` and sets CA certs to bundled `cacert.pem`, assets copied to internal files on APK update, WebView debug/cleartext enabled, `nodeStarted` static flag per process.

## 13. Client state management and conventions

- Single `state` object in `app.js` with `data`, `status`, `page`, `ui`, `rating`, `gifts`, `portfolio`, `meals`, `moskvenok`, `card`, `loadingExtra`, `error`, etc. No reactivity: mutations are followed by explicit render calls.
- Rendering returns HTML strings with inline handlers as `data-action` attributes; `bindGlobalEvents` delegates clicks/inputs/keydown on `document` (`app.js:4174-4220`). Dynamic user/МЭШ text is interpolated into templates; escaping behavior of each renderer is not centrally enforced (UNKNOWN security review needed).
- Page list: dashboard, grades, schedule, homework, moskvenok, analytics, rating, tests, attendance, portfolio, hidden `gifts`, notifications, profile, settings (`app.js:18-33`); dock shows subset (`app.js:36`).
- `localStorage` key `mesh-plus-settings-v3` stores theme/layout/accent/snow/motion/wallpaper/goal (`app.js:65`).
- `safeUrl()` in client allows only `http:`, `https:`, `data:image/`, and `/`-relative URLs for opened tabs (`app.js:214-220`).
- UI copy is Russian; currency/date helpers format Russian dates/months.

## 14. External service map

| Service | Used for | Where |
|---|---|---|
| `login.mos.ru` | OAuth authorize/token, headless QR pages (`/sps/login/methods/headless/...`) | `server.js:293-583`, `589-699` |
| `school.mos.ru` | МЭШ family/mobile API, profile/marks/schedule/homework/rating/attendance/notifications/periods/avatar/gamification/food/portfolio/card, token exchange/refresh | `server.js:712-949`, `1115-2977`, `3352-3822` |
| `uchebnik.mos.ru` | ЦДЗ challenge metadata/attempts and session bootstrap; launched tests | `server.js:1218-1671`, `1673-1902` |
| `id.mos.ru` / moskvenok services | «Москвёнок» card and QR | `server.js:2244-2447` |
| `moskvenok.mos.ru/payment/` | External top-up URL | client render |
| `chatgpt.com` | External link for CDZ prompt | `app.js:2890`-region |
| `fonts.googleapis.com` | Manrope/DM Sans web fonts | `index.html` |

## 15. Build-time synchronization (single source of truth)

`macOS/Resources/Server/` is the canonical server/client payload:
- Android build copies `app.js`, `styles.css`, `index.html` into assets and transpiles `server.js` to Node 12 (`android/build.sh:34-43`).
- Linux build copies desktop server files and installs production npm deps (`linux/scripts/build-linux.sh`).
- macOS build copies desktop server files, host Node binary, installs prod deps, compiles Swift, and excludes `.env`/`.mesh-session.json` via `COPYFILE_DISABLE`/find rules (`macOS/build-macos-app.sh`).
Changing the canonical directory layout or Node syntax compatibility affects all three platforms.

## Follow one real request

```
User clicks «Войти по QR-коду» on the auth screen
→ app.js handleAuthAction (app.js:814-840)
→ POST /api/auth/qr/start
→ server.js route /api/auth/qr/start (server.js:3056-3094)
→ qrOpenAuth(jar) → login.mos.ru /sps/oauth/ae, follow redirects, cookie jar (server.js:297-443)
→ qrPull → one-time link → qrDataUrl (qrcode.toDataURL) (server.js:544-551)
→ response {status:"waiting", link, qr}
→ browser startQrPoll every 2200 ms (app.js:900-903)
→ GET /api/auth/qr/poll (server.js:3102-3150)
→ qrPull → command askForConfirm/needComplete/... → user confirms in МЭШ app
→ POST /sps/login/methods/qrCode/complete (server.js:507-520)
→ qrProcessResponse: follow up to 40 redirects, detect email/trust, extract aupd_token cookie (server.js:457-505)
→ finishQrLogin(token, jar) (server.js:553-583)
→ loadProfile() → meshRequest /api/family/mobile/v1/profile (server.js:884-949)
→ loadAllData(true) → 11 meshRequest calls to school.mos.ru (server.js:2564-2977)
→ persistSession() writes ${MESH_DATA_DIR}/.mesh-session.json mode 0600 (server.js:119-132)
→ publicState() with qrStatus:"connected" (server.js:2983-3001)
→ pollQr sees connected → onLoggedIn() (app.js:941-949)
→ loadEverything(true) → GET /api/data → renderPage() dashboard (app.js:953-976, 3764-3818)
```
