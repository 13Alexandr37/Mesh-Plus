# Flow 5 — Official OAuth and Native Callback

Archetype strategy: full-stack end-to-end trace with platform deep-link handoff (SPA initiates OAuth → mos.ru authorize → native scheme returns into wrapper → wrapper POSTs callback to local server → token exchange and session persistence). Diagram: [oauth-native-callback.mmd](./oauth-native-callback.mmd)

```mermaid
sequenceDiagram
    actor User
    participant UI as app.js auth panel
    participant API as server.js Express
    participant Mos as login.mos.ru OAuth
    participant School as school.mos.ru
    participant Shell as macOS SwiftUI or Android MainActivity
    participant Store as .mesh-session.json

    User->>UI: Click OAuth action (oauth-start)
    UI->>API: GET /api/auth/start
    API->>API: registerClient() (env client or software statement)
    API-->>UI: {authorizationUrl, mode, redirectUri}
    UI->>Mos: window.open(authorizationUrl, _blank, noopener)
    User->>Mos: Authenticate / consent
    alt localhost callback mode
        Mos-->>API: GET /oauth/callback?code&state
        API->>API: completeLogin(code, state)
        API-->>User: callbackPage HTML + postMessage + close after 900 ms
    else native scheme dnevnik-mes://oauth2redirect
        Mos-->>Shell: Redirect to dnevnik-mes://oauth2redirect?code&state
        Shell->>API: POST /api/auth/complete {url}
        API->>API: completeLogin(code, state)
        API-->>Shell: 200 publicState or 400 error
        Shell->>Shell: macOS reload WKWebView / Android webView.reload()
    end
    API->>Mos: exchangeCodeForMosToken(code, verifier, clientId, secret, redirectUri)
    API->>School: exchangeMosForMesh(mosAccessToken)
    API->>School: loadProfile()
    API->>School: loadAllData(true) (errors swallowed)
    API->>Store: persistSession()
```

## Trigger

- User clicks OAuth button in the auth panel: action `data-action="oauth-start"` handled by `handleAuthAction` → `GET /api/auth/start` → opens returned `authorizationUrl` in a new window (`macOS/Resources/Server/app.js:782-799`).
- Completion can arrive by:
  - **Localhost redirect:** browser hits `GET /oauth/callback?code=...&state=...` (`server.js:3220-3238`), or user pastes the post-login link via `oauth-complete`/`link-login` action → `POST /api/auth/complete` (`app.js:800-813`, `876-892`).
  - **macOS native scheme:** `Info.plist` registers `dnevnik-mes`; SwiftUI `.onOpenURL` or WKWebView navigation to `dnevnik-mes://...` triggers `completeOAuthCallback` (`macOS/Info.plist`, `MESHPlusMacApp.swift:353-357`, `404-408`, `453-456`, `568-574`).
  - **Android native scheme:** manifest intent-filter for `dnevnik-mes://oauth2redirect` with `singleTask`; `onNewIntent`/`handleDeepLink` detects scheme and calls `completeAuth` (`AndroidManifest.xml`, `MainActivity.java:254-293`).
- `POST /api/auth/auth/token` manual JWT import is a parallel alternative that skips OAuth exchange entirely (`server.js:3277-3304`).

## Path — CONFIRMED

1. **Start OAuth and create pending authorization.** `GET /api/auth/start` calls `registerClient()` (cached client or env-configured client; details at `server.js:589+` not expanded here), generates `state = base64Url(randomBytes(32))`, creates PKCE pair via `createPkce()`, stores `pending = { state, verifier, clientId, clientSecret, redirectUri, createdAt: Date.now() }`, sets `authState` authenticating, and returns `{ authorizationUrl: buildAuthorizeUrl(...), mode, redirectUri }`; on failure sets error and returns 503 with `safeError` (`server.js:3006-3029`).
2. **Browser opens mos.ru authorization page.** Client stores `authorizationUrl` and calls `window.open(result.authorizationUrl, '_blank', 'noopener')` (`app.js:782-792`). What happens inside mos.ru login is external.
3. **Return to localhost callback (if used).** `GET /oauth/callback` reads `code`, `state`, `error` from query. If `error` present sets `authState.error` and returns 400 HTML. Otherwise awaits `completeLogin(code, state)` and sends `callbackPage(true, ...)` or on error `callbackPage(false, ...)` with 400 (`server.js:3220-3238`). `callbackPage(ok, message)` HTML-escapes message, includes close button, `postMessage({type:'mesh-oauth', ok}, '*')` if opened by opener, and auto-closes after 900 ms on success (`server.js:3889-3898`).
4. **Native/manual callback to API.** `POST /api/auth/complete` accepts `url` or `callbackUrl`, requires non-empty (400 otherwise), parses `URL(raw)` or fallback by prefixing `dnevnik-mes://oauth2redirect?` to query-like input, extracts `code/state/error`; error or missing code returns 400 with appropriate message; on success calls `completeLogin(code, state)` and returns publicState JSON; errors set authState error and return 400 (`server.js:3242-3275`).
5. **macOS deep-link handling.** `WKNavigationDelegate` intercepts scheme `dnevnik-mes` and calls `onOAuthCallback(destination)` then cancels navigation; popup webviews similarly handle `dnevnik-mes`; SwiftUI `.onOpenURL` also calls `handleOAuthCallback` (`MESHPlusMacApp.swift:353-357`, `404-408`, `453-456`). `handleOAuthCallback` calls `server.completeOAuthCallback(url)`; if successful reloads browser (`MESHPlusMacApp.swift:568-574`). `completeOAuthCallback` checks scheme lowercased equals `dnevnik-mes`, returns false otherwise; if `baseURL` not ready stores `pendingOAuthURL` and returns true; else `postOAuthCallback` POSTs `{"url": absoluteString}` to `/api/auth/complete` with JSON content type, expects 2xx, sets status message on failure (`MESHPlusMacApp.swift:52-59`, `162-181`). Pending URL is flushed once server becomes ready (`MESHPlusMacApp.swift:116-122`).
6. **Android deep-link handling.** Manifest intent filter catches `dnevnik-mes://oauth2redirect`; `onNewIntent` updates intent and calls `handleDeepLink`; if scheme is `dnevnik-mes`, calls `completeAuth(data.toString())`; `completeAuth` opens `HttpURLConnection` POST to `http://127.0.0.1:8787/api/auth/complete` with 15 s connect / 90 s read timeout, JSON body built by `jsonString` escaping quotes/backslash/control chars, logs HTTP code, and always reloads WebView on UI thread (`MainActivity.java:254-324`). Initial `loadApp()` also handles deep link from the launch intent after loading the page (`MainActivity.java:247-252`).
7. **Validate pending and exchange code.** `completeLogin(code, state)` rejects if `!pending`, pending older than `10 * 60 * 1000` ms, `state !== pending.state`, or `!code` with «Неверный или устаревший OAuth callback. Начни вход заново.»; takes `current = pending`, clears global `pending = null` (single-use), then:
   - `exchangeCodeForMosToken(code, verifier, clientId, clientSecret, redirectUri)` → mos.ru access/refresh tokens and `expiresIn`;
   - stores `session.mosAccessToken`, `session.mosRefreshToken`, `session.mosExpiresAt = Date.now() + expiresIn*1000`;
   - `exchangeMosForMesh(mosAccessToken)` POSTs `{ user_authentication_for_mobile_request: { mos_access_token } }` to `MESH_AUTH_URL` (default `https://school.mos.ru/v3/auth/sudir/auth`), parses token/refresh/profileId via `parseMeshAuth` (nested response keys or top-level), throws on non-OK or missing token (`server.js:712-729`, `700-710`);
   - stores `session.meshToken`, `session.meshRefreshToken`, optional `session.profileId`;
   - awaits `loadProfile()`, then `loadAllData(true).catch(() => null)`;
   - sets `authState.connected`, calls `persistSession()`, returns `publicState()` (`server.js:3183-3208`).
8. **Failure cleanup.** Any error in `completeLogin` resets `session` to empty fields (tokens, profileId/studentId/personId, `contingentGuid`, `classUnitId`, `classUid`, profile, children, updatedAt), calls `persistSession()` (removes session file), rethrows (`server.js:3209-3218`). Since `pending` was nulled before exchange, the authorization attempt cannot be retried without restarting OAuth.
9. **Client shows result.** For browser open window, callback page posts `mesh-oauth` message / closes; `app.js` listens for OAuth completion? Search shows no `mesh-oauth` listener in the inspected app.js snippets; the user can re-focus/reload; for pasted link actions, `onLoggedIn()` hides auth screen and loads data (`app.js:800-813`, `876-892`, `941-949`). On native platforms wrapper reloads WebView after POST; SPA boot then sees `connected: true` via `/api/auth/status`.
10. **Subsequent refresh path.** `refreshSession()` first tries `MESH_REFRESH_URL` with `meshRefreshToken` (form-urlencoded `refresh_token`); on 400/401/403 clears `meshRefreshToken`; if not available tries mos.ru `TOKEN_ENDPOINT` with `grant_type=refresh_token` and Basic auth when client secret exists, then `exchangeMosForMesh`; deduplicates concurrent calls via shared `refreshPromise`; on mos.ru refresh error clears `mosRefreshToken` and throws (`server.js:731-801`).
11. **Server-side session persistence.** Same `persistSession()` as Flow 1 writes all session fields to `DATA_DIR/.mesh-session.json` with mode 0600 (`server.js:119-132`).

## Data touched

| Value | Where stored | Which flow writes it |
|---|---|---|
| `pending` (`state`, PKCE `verifier`, client id/secret, redirectUri, createdAt) | In-memory module variable | `/api/auth/start`; consumed in `completeLogin` |
| `clientCache` | In-memory (plus `.oauth-client.json` referenced in blocklist; persistence not traced) | `registerClient` (not expanded) |
| `session.mosAccessToken`, `mosRefreshToken`, `mosExpiresAt` | In-memory + persisted file | `completeLogin`, `refreshSession` |
| `session.meshToken`, `meshRefreshToken`, `profileId`, `profile`, `studentId`, `personId`, `contingentGuid`, `classUnitId`, `classUid`, `children` | In-memory + persisted file | `completeLogin` via exchange/`loadProfile`; reset on failure |
| Session JSON including mos/mesh tokens | `DATA_DIR/.mesh-session.json` mode 0600 | `persistSession` |
| `dataCache` | In-memory | `loadAllData(true)` |
| Native shell state (`pendingOAuthURL`, `statusMessage` on macOS; HTTP intent body on Android) | Platform memory/thread | Wrapper handlers |

## Failure modes — CONFIRMED from code, not observed

| Failure | What the code does | What the user sees |
|---|---|---|
| `registerClient`/start failure | `/api/auth/start` catches, sets error, returns 503 with `safeError` | Error in auth panel |
| OAuth provider returns `error` query param | `/oauth/callback` sets authState error, returns 400 HTML; `/api/auth/complete` sets error, returns 400 JSON | Callback page «Не удалось войти» or error in UI |
| Callback missing `code` | `/api/auth/complete`: 400 «В ссылке нет параметра code...» (callback page also fails via `completeLogin`) | Error message |
| Expired/unknown/mismatched `state` or pending older than 10 min | `completeLogin` throws before clearing? It checks first and throws without clearing pending; route maps error to 400 | «Неверный или устаревший OAuth callback...» |
| Token exchange (mos.ru or МЭШ) fails | `completeLogin` catch resets entire session, removes session file, rethrows | 400 HTML/JSON with `safeError` message |
| `loadProfile` fails after tokens exchanged | Same catch resets tokens/session and persists removal | Login failure; tokens discarded |
| `loadAllData(true)` fails after profile loaded | Swallowed by `.catch(() => null)`; `connected` still set | Silent: login succeeds, later SPA data load may fail visibly |
| macOS callback arrives before server ready | `completeOAuthCallback` stores in `pendingOAuthURL` and returns true; flushed when `.ready` reached; if server fails to start, pending callback is lost in memory | No completion; user sees startup failure |
| macOS POST `/api/auth/complete` non-2xx or network error | `postOAuthCallback` reads payload error or generic message into `statusMessage`, returns false; `handleOAuthCallback` does not reload | Status pill at bottom of window; WKWebView unchanged |
| Android POST `/api/auth/complete` error | Exception caught and logged; always `webView.reload()` | WebView reloads still logged out; only logcat has error |
| Android callback arrives before Node listening | POST connection fails (15 s connect timeout), logged, WebView reloads | Likely auth screen remains; user must retry login |
| Browser popup blocked for authorizationUrl | `window.open` may return null / be blocked | User cannot reach OAuth page; no explicit error shown |
| Browser callback `postMessage` not handled | Callback page sends `mesh-oauth` postMessage and closes; no matching listener found in inspected `app.js` sections; user must refocus/reload | Window closes; app may not auto-refresh in browser/Linux |
| Manual token import with non-JWT | `/api/auth/token` returns 400 «Вставь JWT токен МЭШ...» | Error in auth panel |
| `refreshSession` MESH refresh returns 400/401/403 | Clears `meshRefreshToken` and falls through to mos.ru refresh if present; otherwise returns false | Original 401 propagates to route; session may appear expired |
| `refreshSession` mos.ru refresh fails | Clears `mosRefreshToken`, throws; `meshRequest` catches refresh failure as false and returns original 401 | Session expired error / partial data |

## What is NOT in this flow

- No client secret handling in the browser: all token exchange and secrets stay in the local Node process; SPA only sees authorization URL and public state.
- No PKCE verifier persistence across server restarts: `pending` is memory-only, so a server restart during login invalidates the callback.
- No logout token revocation call: `/api/auth/logout` clears local session/caches and deletes session file, but does not call mos.ru or МЭШ revocation endpoints (`server.js:3306-3329`).
- No automatic retry of failed OAuth callback; `pending` is cleared before exchange so a transient exchange failure requires starting over.
- No CSRF check beyond OAuth `state` equality; localhost `/oauth/callback` relies on `state` matching the single pending object.
- No popup completion listener evidence in inspected `app.js` portions; native wrappers instead reload after POST.

## Observations — INFERRED, not verified at runtime

- `completeLogin` resets `pending = null` before token exchange (`server.js:3188-3189`); a temporary network failure during `exchangeCodeForMosToken`/`exchangeMosForMesh` discards the authorization code and forces a new login.
- On failure `completeLogin` resets the entire `session` to logged-out, even if a previous valid MESH session existed before the failed OAuth attempt. A failed relogin logs the user out.
- Embedded `INITIAL_ACCESS_TOKEN` and `SOFTWARE_STATEMENT` constants in `server.js:93-99` are used when `MOS_OAUTH_CLIENT_ID` is absent. They are committed in plaintext in the public repository and mirror official client bootstrap data; this is an important security/privacy review item, regardless of whether they are considered public client identifiers.
- `safeError` rewrites many OAuth/network errors into user-friendly Russian messages (`server.js:259-277`), which can hide exact upstream diagnostics from the user.
- macOS stores pending OAuth URL only in memory; if the app quits before server ready it is not persisted.
- `oauth-complete` flow in `app.js` calls `onLoggedIn()` immediately after `/api/auth/complete` returns; server already performed profile/data load, so this duplicates `/api/data?force=1` from client.

## Where the trace stops

- Inside `registerClient()`, `buildAuthorizeUrl()`, and `exchangeCodeForMosToken()` (referenced at their call sites; their full bodies at `server.js:589-699` were not expanded in this trace).
- Inside `login.mos.ru` and `school.mos.ru` OAuth/token endpoints; client registration/software statement semantics are external.
- At OS URL-scheme dispatch (macOS LaunchServices, Android intent resolution) and WKWebView navigation delegate internals.
