# Flow 1 — QR Login

Archetype strategy: full-stack end-to-end request trace (visible action in the SPA → local Express route → external МЭШ login pages → session persistence → UI refresh). Diagram: [qr-login.mmd](./qr-login.mmd)

```mermaid
sequenceDiagram
    actor User
    participant UI as app.js SPA
    participant API as server.js Express
    participant Login as login.mos.ru
    participant School as school.mos.ru
    participant Store as .mesh-session.json

    User->>UI: Click "Войти по QR-коду"
    UI->>API: POST /api/auth/qr/start
    API->>Login: GET /sps/oauth/ae (client dnevnik.mos.ru, scope QR_SCOPE)
    Login-->>API: redirects to school.mos.ru (up to 10 hops)
    API->>Login: GET /sps/login/methods/headless/qrCode/pull
    Login-->>API: one-time link
    API-->>UI: {status:"waiting", link, qr: dataURL, message}
    loop every 2200 ms in browser
        UI->>API: GET /api/auth/qr/poll
        API->>Login: GET .../qrCode/pull
        Login-->>API: command showQRCode / askForConfirm / needRefresh / needComplete
        API-->>UI: status waiting / confirm / email / connected
    end
    User->>API: (implicit) confirms in MESH app or mos.ru
    API->>Login: POST /sps/login/methods/qrCode/complete
    API->>School: follow redirects (up to 40 hops), Set-Cookie aupd_token
    API->>API: finishQrLogin(token, jar)
    API->>School: loadProfile via meshRequest
    API->>School: loadAllData(true) (errors swallowed)
    API->>Store: persistSession() mode 0600
    API-->>UI: publicState + qrStatus connected
    UI->>UI: onLoggedIn -> loadEverything(true)
```

## Trigger

- User click on the auth screen action `data-action="qr-start"` or `qr-restart` (`data-action="qr-email"` for email-code branch) handled in `handleAuthAction` (`macOS/Resources/Server/app.js:814-861`).
- Also triggered programmatically by `startQrLoginFromProfile()` when the «Москвёнок» card page asks to reconnect via QR (`app.js:895-898`, `4081-4083`).
- Server polling is driven by browser `setInterval(pollQr, 2200)` started in `startQrPoll` (`app.js:900-903`).
- QR state can also complete immediately inside `POST /api/auth/qr/start` if login already set an `aupd_token` cookie (`server.js:3073-3079`).

## Path — CONFIRMED

1. **Client starts QR flow.** `handleAuthAction` resets poll timer and UI state, calls `api('/api/auth/qr/start', { method: 'POST' })`, stores `qr`, `link`, and `message` in `authUI`, renders the auth panel, and starts polling; if the response already has `connected`/`qrStatus === 'connected'` it calls `onLoggedIn()` (`macOS/Resources/Server/app.js:814-840`).
2. **Server creates single global QR state.** `POST /api/auth/qr/start` replaces module-level `qrLogin` with `{ jar: new Map(), createdAt, link, pageUrl, completing: false, trustDone: false, emailHtml: '', emailPageUrl: '' }`, sets `authState` to authenticating (`server.js:3056-3068`).
3. **Open login page and follow redirects.** `qrOpenAuth(jar)` requests `https://login.mos.ru/sps/oauth/ae` with `client_id=dnevnik.mos.ru`, `response_type=code`, `access_type=offline`, `scope` from `QR_SCOPE`, and `redirect_uri=https://school.mos.ru/v3/auth/sudir/callback`; it follows up to 10 redirects with `fetch(..., redirect: 'manual')`, storing cookies from `Set-Cookie` (`server.js:74-81`, `297-344`, `391-427`). `qrRequest` has a default timeout via `fetchWithTimeout` (`REQUEST_TIMEOUT_MS`, default 20000 ms, min 5000 ms) (`server.js:90-91`, `279-287`).
4. **Extract one-time link.** `qrPull(jar, pageUrl)` calls `GET ${QR_LOGIN_BASE}/sps/login/methods/headless/qrCode/pull` with `X-Requested-With: XMLHttpRequest` and parses JSON; `qrOpenAuth` returns a page URL or early `aupd_token` is checked first (`server.js:429-443`, `3070-3079`). If no `link` is found, start throws and route cleans `qrLogin` (`server.js:3081-3085`, `3095-3099`).
5. **Encode QR and respond.** `qrDataUrl(link)` uses `qrcode.toDataURL` with `margin: 1`, `width: 300`, `errorCorrectionLevel: 'M'` (`server.js:544-551`). Route responds `{ status: 'waiting', link, qr, message }` (`server.js:3087-3094`).
6. **Client polls.** `pollQr` runs every 2200 ms with a re-entrancy guard `authUI.polling`, calls `GET /api/auth/qr/poll`; if response contains `qr`/`link`/`message` it updates UI; on `status: 'email'` it stops polling and renders code entry; on HTTP 409/410 it stops polling and shows the error; other errors are swallowed (`app.js:900-939`).
7. **Server poll state machine.** `GET /api/auth/qr/poll`:
   - returns `409` if no `qrLogin`, `410` if older than `5 * 60 * 1000` ms (clears `qrLogin`), `{status:'completing'}` if a completion is in flight (`server.js:3102-3111`);
   - calls `qrPull`, reads `pull.command` (`server.js:3113-3115`);
   - `showQRCode`: updates/redraws QR if link changed, returns waiting (`server.js:3117-3130`);
   - `askForConfirm`: returns `{status:'confirm', message}` (`server.js:3132-3135`);
   - `needRefresh`: POSTs `/sps/login/methods/headless/qrCode/refresh` and returns waiting (`server.js:3137-3140`, `445-455`);
   - `needComplete`: sets `qrLogin.completing = true`, POSTs `/sps/login/methods/qrCode/complete`, then calls `answerQrResult` (`server.js:3142-3146`, `507-520`);
   - unknown command returns waiting with a hint truncated to 80 chars (`server.js:3148-3150`).
8. **Process login response and cookies.** `qrProcessResponse(jar, initial, state)` loops up to 40 hops; it returns `{ok:true}` as soon as `jar.get('aupd_token')` exists; follows redirects; detects email verification HTML (`verifyDiv` or `email-code`) and stores `state.emailHtml`/`emailPageUrl` returning `{ok:false, needsEmail:true}`; auto-submits the device-trust form `action=trust` once (`state.trustDone`); when reaching `school.mos.ru` follows it and checks `aupd_token`; otherwise returns an error (`server.js:457-505`). Cookie parsing supports `headers.getSetCookie()` and a fallback split on `set-cookie` (`server.js:297-315`).
9. **Email-code branch.** If `answerQrResult` receives `result.needsEmail`, it resets `qrLogin.completing = false`, sets `authState`, and responds `{status:'email', message}` (`server.js:3033-3038`). Client submits the code via `POST /api/auth/qr/email` (`app.js:842-860`); server validates non-empty code, sets `completing = true`, calls `qrSubmitEmail(jar, state, code)` which posts `email-code` to the action extracted from the verification form, clears stored email HTML/page, and re-runs `qrProcessResponse` (`server.js:522-542`, `3158-3173`).
10. **Finalize token.** On success `answerQrResult` reads `qrLogin.jar.get('aupd_token')`, clears global `qrLogin`, and calls `finishQrLogin(token, jar)`; on failure it resets `completing = false`, sets error state, responds `400`; exceptions in `finishQrLogin` become `401` (`server.js:3039-3053`).
11. **Establish session.** `finishQrLogin` validates `rawToken(token)` (non-empty), resets session tokens/profile fields, stores `qrCookies` from the jar, calls `loadProfile()` and then `loadAllData(true).catch(() => null)`, sets `authState.connected`, calls `persistSession()`, and returns `publicState()` with `qrStatus: 'connected'`; on error it clears `meshToken`/`profile`/`qrCookies`, persists (removing file if no token), and rethrows (`server.js:553-583`).
12. **Persist session.** `persistSession()` deletes `MESH_DATA_DIR/.mesh-session.json` if `session.meshToken` is empty, else writes the whole `session` plus `savedAt` with mode `0600` and best-effort `chmodSync` (`server.js:119-132`).
13. **Client enters app.** On polling `connected`/`qrStatus === 'connected'`, client stops polling and calls `onLoggedIn()`: hides auth screen, clears cached extras (`meals`, `card`, `moskvenok`), shows toast, and awaits `loadEverything(true)` (`app.js:905-913`, `941-949`).

## Data touched

| Value | Where stored | Which flow writes it |
|---|---|---|
| QR login state (`jar`, `link`, `pageUrl`, `completing`, `trustDone`, `emailHtml`, `emailPageUrl`) | In-memory module variable `qrLogin` in `server.js` | QR login routes/helpers |
| Auth status/message | In-memory `authState` | QR start/poll/email/answer handlers |
| `session.meshToken` and identity fields (`profileId`, `studentId`, `personId`, `contingentGuid`, `classUnitId`, `classUid`, `profile`, `children`, `qrCookies`) | In-memory `session` object | `finishQrLogin`, `loadProfile`, `discoverProfileId` |
| `dataCache`, `dataCacheAt`, `session.updatedAt` | In-memory | `loadAllData(true)` during login |
| Persisted session JSON (`session` + `savedAt`) | `${MESH_DATA_DIR}/.mesh-session.json`, mode 0600 | `persistSession` called from `finishQrLogin` |
| Client auth UI state (`mode`, `qr`, `link`, `message`, `email`, `polling`) | Browser memory (`authUI`) | `handleAuthAction`, `pollQr` |
| Loaded diary state (`state.data`, `state.status`, extras) | Browser memory | `onLoggedIn` → `loadEverything(true)` |

## Failure modes — CONFIRMED from code, not observed

| Failure | What the code does | What the user sees |
|---|---|---|
| Opening login page, pulling QR, or redirect loop fails | `qr/start` catches, sets `qrLogin = null`, `authState.error`, responds `503` with `safeError(message)` | Error text in auth panel; polling not started |
| Login page returns no one-time link | Throws `МЭШ не выдал QR-ссылку...`; route returns `503` | Error in auth panel |
| QR expires (> 5 min) | Poll route clears `qrLogin`, sets `authState.error`, responds `410`; client stops polling on 410 (`app.js:930-934`) | «QR-код истёк. Начни вход заново.» |
| Poll called without active QR | Responds `409`; client stops polling | «QR-вход не запущен...» |
| Network/server error during polling | Poll route returns `503`; client `pollQr` only handles 409/410 and otherwise leaves UI unchanged | Silent: spinner/QR stay, next 2200 ms tick retries |
| Completion already in progress | Poll returns `{status:'completing'}` without calling upstream | UI keeps current state; no explicit completing render branch in `pollQr` |
| МЭШ requires email confirmation | `qrProcessResponse` returns `needsEmail`, `qrLogin.completing=false`, poll returns `{status:'email'}` | Poll stops and code-entry UI is shown (`app.js:914-919`) |
| Wrong email code | `qrSubmitEmail` returns not-ok/needsEmail; handler responds 400 or email status; client shows `Код не подошёл` | Error under code field; can retry |
| Device-trust page rejected | Second trust page returns `Браузер отклонил доверие устройству.` | Error text; login fails |
| Unexpected page after QR confirm | `qrProcessResponse` returns «Неожиданная страница МЭШ: <url>» | Error returned via poll/email response |
| `school.mos.ru` follow-up yields no `aupd_token` | Returns `school.mos.ru не выдал токен.` | Error text |
| Redirect loop exceeds hop limits (10/25/40) | Loop ends; for login process returns «Не удалось завершить QR-вход.» or unresolved page | Error text or stuck waiting on unknown command |
| `finishQrLogin` cannot load profile | Clears `meshToken`, `profile`, `qrCookies`, persists session, rethrows; `answerQrResult` responds `401` | Error in auth panel |
| `loadAllData(true)` fails after profile loaded | Caught with `.catch(() => null)` inside `finishQrLogin`; login still succeeds and persists token | Silent: connected, then client `loadEverything(true)` triggers a fresh `/api/data` request |
| `persistSession` write fails | Entire function swallowed by `try/catch` (best effort) | Silent: session works only until process restart |
| Client poll gets connected after `onLoggedIn` | `stopQrPoll` clears interval; `hideAuthScreen` removes auth overlay after 200 ms | Normal transition to dashboard |

## What is NOT in this flow

- No password/credential collection: `app.js:726` explicitly says password is not requested; only QR, OAuth redirect, manual link/token paths exist.
- No multi-account selector: `loadProfile` reads `body.profile` and `body.children[0]` only (`server.js:906-947`).
- No refresh token from the QR flow: `finishQrLogin` explicitly clears `meshRefreshToken` and mos.ru tokens (`server.js:556-560`); token renewal relies on `aupd_token` cookie/JWT lifetime or re-login.
- No automated tests for the QR cookie/scraping state machine are present in the repository.
- No CAPTCHA/browser UI fallback inside the headless QR flow; it depends on fixed HTML markers (`verifyDiv`, `email-code`, `askToTrust`, `id="decision"`).
- `session.qrCookies` is stored in memory/session file but no other backend code in the inspected `server.js` reads it for regular API calls (`meshRequest` uses `Authorization` header only, `server.js:837-847`).

## Observations — INFERRED, not verified at runtime

- Because `qrLogin` is a single module-level variable (`server.js:3056-3067`), two concurrent QR login attempts overwrite each other; all clients share one local server by design, so this is acceptable single-user behavior but not concurrent-safe.
- The QR polling cadence is fixed at 2200 ms in the client (`app.js:902`); the server itself does not rate-limit `/api/auth/qr/poll`.
- `finishQrLogin` swallows `loadAllData` failures (`server.js:572`), so a successful login can return `connected: true` before meaningful data is available; the client immediately calls `/api/data` separately.
- The client ignores non-409/410 poll errors (`app.js:929-935`), so a persistent server outage gives no visible error until the QR expiry 410 eventually occurs when the server is reachable again.
- `qrProcessResponse` auto-trusts a device by POSTing `action=trust` once when it sees a trust page (`server.js:480-496`); this is behavior derived from the observed HTML protocol and may break if МЭШ changes markup.

## Where the trace stops

- Inside `login.mos.ru` and `school.mos.ru`: the exact QR command protocol, cookie attributes (`aupd_token` issuing rules), device trust, and email verification delivery are external server behavior; the repository only contains the HTTP scraping client.
- At the external call `loadProfile` → `meshRequest` → `https://school.mos.ru` (see Flow 2 for the continuation of data loading).
- At browser UI rendering details after `onLoggedIn` (handled by ordinary page renderers).
