# Flow 2 — Dashboard Data Load

Archetype strategy: full-stack end-to-end trace (SPA boot/dashboard request → local API → МЭШ fan-out → normalized cache → render). Diagram: [dashboard-data-load.mmd](./dashboard-data-load.mmd)

```mermaid
flowchart TB
    A["boot() in app.js"] -->|GET /api/auth/status| B["publicState()"]
    B --> C{"connected?"}
    C -->|no| D["renderAuthScreen()"]
    C -->|yes| E["loadEverything()"]
    E -->|GET /api/data?force optional| F["/api/data route"]
    F --> G{"dataCache fresh (< DATA_TTL_MS) and not force?"}
    G -->|yes| H["return dataCache"]
    G -->|no| I["loadAllData(force)"]
    I --> J{"session.profile?"}
    J -->|no| K["loadProfile(): discoverProfileId, /family/mobile/v1/profile, fallback /family/web/v1/profile"]
    J -->|yes| L["compute date ranges"]
    K --> L
    L --> M["Promise.allSettled 11 meshRequest calls"]
    M --> N0["subjects/marks/schedule/homework/rating/attendance/notifications/periods/avatar/gamification/quarters"]
    N0 --> O["normalize fields, merge marks fallback, attendance stats, tests from schedule"]
    O --> P["dataCache + session.updatedAt"]
    P --> Q["renderPage() dashboard"]
    E -->|fire-and-forget after render| R["ensureRating(force) GET /api/rating"]
    E -->|fire-and-forget| S["ensureGifts GET /api/gifts"]
    Q -->|dashboard layout classic/bento| T["ensurePortfolio() /api/portfolio and ensureMeals() /api/meals"]
```

## Trigger

- Initial browser load: `boot()` in `macOS/Resources/Server/app.js:4325-4346` calls `GET /api/auth/status`, then either renders auth screen or `loadEverything()`.
- Login completion: `onLoggedIn()` after any login method calls `loadEverything(true)` (`app.js:941-949`).
- Manual refresh: action `refresh-data` → `refreshAll()` clears extra state and calls `loadEverything(true)` (`app.js:3929-3939`, `3968`); focus/refresh buttons in various pages also call `ensureX(true)`.
- Opening pages that need extras: `navigate()`/`renderPage()` triggers `ensurePortfolio`, `ensureGifts`, `ensureMoskvenok`, `ensureMeals`, `ensureRating` when not cached (`app.js:1223-1237`, `3811-3817`).
- Server startup session restore: `restoreSession()` inside `server.js` and `app.listen` callback can also call `loadProfile()`/`loadAllData(true)` before any client request (`server.js:3851-3887`).
- `POST /api/refresh` also invalidates cache and calls `loadAllData(true)` (`server.js:3799-3809`).

## Path — CONFIRMED

1. **Client boot check.** `boot()` applies theme and events, sets `state.loading = true`, calls `GET /api/auth/status`; if `state.status.connected` is false it stops loading and shows auth screen; otherwise calls `await loadEverything()` (`app.js:4325-4343`).
2. **`loadEverything` requests data.** Sets loading/error state, renders skeleton/loading, calls `api('/api/data' + (force ? '?force=1' : ''))`; on success stores `state.data`, resets `state.ui.scheduleLesson`, resets stale `scheduleDay` to today, re-renders, and starts `ensureRating(state.ui.ratingSubject, { force: true })` and `ensureGifts()` without awaiting them (`app.js:953-976`). On error: HTTP 401 clears connection and renders auth screen; other errors store `state.error` and render the error view (`app.js:966-975`, `3764-3782`).
3. **Server gate and cache.** `GET /api/data` returns `401` when `!session.meshToken`; computes `force = query.force === '1' || 'true'`; returns `dataCache` immediately when `!force && dataCache && Date.now() - dataCacheAt < DATA_TTL_MS`; else calls `loadAllData(force)` and on catch returns `401` for session/token errors or `502` with `safeError` otherwise (`server.js:3331-3348`). `DATA_TTL_MS` defaults to `45 * 1000` and is clamped to minimum 5 s (`server.js:90`).
4. **`loadAllData` requires token and profile.** Throws error with `status = 401` if no `meshToken`; calls `loadProfile()` if `session.profile` is missing (`server.js:2564-2573`).
5. **Date ranges.** Uses `academicYearStart()` through `YYYY+1-08-31` for schedule/marks; homework from `today - 14` to `today + 30`; attendance from year start to today (`server.js:2575-2582`).
6. **Parallel upstream calls.** `Promise.allSettled` fires 11 `meshRequest` calls (`server.js:2584-2646`):
   0. `/api/family/mobile/v1/subject_marks/short?student_id=...`
   1. `/api/family/mobile/v1/marks?student_id=...&from=...&to=...`
   2. `/api/family/mobile/v1/homeworks/short?...`
   3. `/api/eventcalendar/v1/api/events?...&expand=homework,materials,marks` with `x-mes-role: student` (skipped as resolved failure if no `contingentGuid`)
   4. `/api/ej/rating/v1/rank/class?personId=...&classUnitId=...&date=today` (skipped if no contingentGuid/classUnitId)
   5. `/api/family/mobile/v1/attendance`
   6. `/api/family/mobile/v1/notifications/search`
   7. `/api/family/mobile/v1/periods_schedules`
   8. `/api/avatarmanagement/v1/<contingentGuid>`
   9. `/api/gamification/v1/profiles?personId=<contingentGuid>`
   10. `/api/ej/core/family/v1/periods_schedules?student_profile_id=...`
7. **`meshRequest` mechanics.** Builds URL from `MESH_API_BASE` (default `https://school.mos.ru`) with optional `MESH_COLLEGE` path rewrite; sends `Authorization: Bearer <meshToken>`, `Profile-Id`, `x-mes-subsystem` (default `familymp`), `client-type` (default `diary-mobile`), `Accept-Language: ru`, `x-row-limit` from `computeRowLimit(profileId, studentId)`. Uses `fetchWithTimeout` default `REQUEST_TIMEOUT_MS` (default 20000, min 5000). On HTTP 401 with `retry: true`, calls `refreshSession()` and if refreshed retries once with `retry: false`; always returns `{ok, status, data, text}` (`server.js:815-869`).
8. **Fulfilled/failed normalization.** `value(index)` converts rejected promises to `{ok:false, data:null}`; all sections derive arrays via `collectArray` with fallbacks (`server.js:2648-2659`).
9. **Marks.** Subjects/maps normalized from subjects response; detailed marks fallback fills empty subject groups from `/marks`; marks are filtered for empty grades, deduplicated by `id|grade|date`, sorted descending by date; `averageMarks` list built from numeric subject averages (`server.js:2661-2726`).
10. **Homework, schedule, tests.** Homework normalized via `normalizeHomework` and sorted undone first then by due date; schedule events mapped to activity objects (teacher, room, topic, control-work flag, missed flag, homework text, material counts, marks) and filtered by date+start time; control works derived from activities where `is_control_work && !is_cancelled` (`server.js:2728-2804`).
11. **Quarters, rating, attendance, notifications, periods, avatar, gamification.** Quarters flattened from response periods; rating items mapped from `rank` fields and `isMe` compared to `contingentGuid`; attendance visits mapped and stats computed by `attendanceStats()` including excused-reason ID set `[1,2,3,5,6,9]` and unusual fallback of 6 missed lessons for day-level absences; notifications capped at 60; periods filtered by date; avatar picks default/first item and prefixes relative URL with API base; gamification summary mapped when response ok (`server.js:2806-2950`).
12. **Cache and return.** Builds `data` with `updatedAt`, `source: 'MESH family API'`, `region`, profile, avatar, gamification, subjects, averageMarks, marks, homework, schedule, tests, quarters, rating, attendance, visits, notifications, periods; writes `dataCache`, `dataCacheAt`, `session.updatedAt`, returns data (`server.js:2952-2977`).
13. **Client renders dashboard.** `renderPage()` calls `renderChrome()`, then selects `renderDashboard` (or current page renderer) and renders HTML string; dashboard reads `state.data`, computes averages/place/attendance, renders modules for configured layout; when layout is `classic` or `bento` it triggers `ensurePortfolio()` and `ensureMeals()` if absent (`app.js:3764-3818`, `1402-1410`). The `moskvenok` dashboard module also calls `ensureMeals()` on render (`app.js:1352-1360`).
14. **Lazy extra fetches.** `ensureRating` calls `/api/rating` with optional `subjectId` and `force=1`, caches per subject key, protects responses with a monotonically increasing `requestId`, and if `namesPending` retries once after 1600 ms (`app.js:978-1024`). `ensureGifts` calls `/api/gifts`, failures swallowed (`app.js:1026-1034`). `ensurePortfolio` calls `/api/portfolio`, stores `{available:false,error}` on failure (`app.js:1036-1047`). `ensureMeals`/`ensureCard`/`ensureMoskvenok` follow the same pattern with distinct fallback error objects (`app.js:1049-1088`).
15. **Profile load details (if needed).** `loadProfile()` discovers profile ID via `/api/ej/acl/v1/mod-acl/users/profile_info` with `Auth-Token` and `Partner-Source-Id: MOBILE`, choosing first `type === 'student'` or first item; requests `/api/family/mobile/v1/profile`, falls back to `/api/family/web/v1/profile` with `subsystem: 'familyweb'`; maps school/class/student IDs into `session.profile` (`server.js:871-949`).

## Data touched

| Value | Where stored | Which flow writes it |
|---|---|---|
| `session.meshToken`, `session.profile`, `profileId`, `studentId`, `personId`, `contingentGuid`, `classUnitId`, `classUid` | In-memory `session` | `loadProfile()`, `refreshSession()` |
| `dataCache`, `dataCacheAt`, `session.updatedAt` | In-memory | `loadAllData()` |
| Normalized dashboard payload (`profile`, `subjects`, `marks`, `homework`, `schedule`, `tests`, `quarters`, `rating`, `attendance`, `visits`, `notifications`, `periods`) | `dataCache` + browser `state.data` | `loadAllData()` → `/api/data` → `loadEverything()` |
| Rating cache keyed by `${date}|${subjectId}` (2 min TTL) and `personNameCache` | In-memory `ratingCache`, `personNameCache` | `/api/rating`, `decorateRating`, background name resolver |
| Gift cache (2 min TTL) | In-memory `giftCache` | `/api/gifts` / `loadGifts` |
| Portfolio cache (3 min TTL), meals cache (2 min + person key) | In-memory `portfolioCache`, `mealsCache` | `/api/portfolio`, `/api/meals` |
| Client extra state (`state.ratingCache`, `state.gifts`, `state.portfolio`, `state.meals`, `state.moskvenok`, `state.card`, `loadingExtra`) | Browser memory | `ensure*` functions |
| UI preferences (theme/layout/accent/snow/motion/wallpaper/goal) | Browser `localStorage` key `mesh-plus-settings-v3` | Settings handlers (not this flow) |

## Failure modes — CONFIRMED from code, not observed

| Failure | What the code does | What the user sees |
|---|---|---|
| No active session token | `/api/data` returns `401`; client sets disconnected state and renders auth screen | Login screen |
| Session/token error thrown by `loadAllData` | `/api/data` matches `401` or `/токен/i` and responds `401` with «Сессия МЭШ истекла...» | Auth screen after client handles 401 |
| Other upstream failure / timeout / network | `/api/data` catches and responds `502` with `safeError`; client stores `state.error` and renders error card | «Не удалось загрузить данные» + retry/change account buttons |
| Individual `meshRequest` failure inside `Promise.allSettled` | Converted to `{ok:false, data:null}`; corresponding section becomes empty array/object; overall request still returns `200` | Silent partial empty data (e.g. no schedule/homework or zero ratings) |
| HTTP 401 from МЭШ | `meshRequest` calls `refreshSession()` once and retries with `retry:false`; if refresh fails, returns original 401 response object | May appear as partial/empty section if handled by `loadAllData`; `/api/data` may still return 200 unless `loadProfile` throws |
| `refreshSession` network error on mos.ru refresh path | Clears `session.mosRefreshToken` and throws; if no refresh tokens returns false (`server.js:731-801`) | Retry does not happen; upstream 401 surfaces as described |
| First profile endpoint fails or returns no children | Falls back to `/api/family/web/v1/profile`; if still not ok throws `Профиль МЭШ недоступен (HTTP ...)` | 401/502 from route; login finalization may fail |
| `session.contingentGuid` missing | Schedule, rating, avatar, gamification, quarters calls are skipped with resolved `{ok:false}`; attendance/periods still attempted | Empty schedule/rating/avatar/gifts; no explicit explanation |
| Rating request fails | `/api/rating` returns `502`; client sets `state.ratingError` and still renders page via finally | Rating panel error text, rest of dashboard unaffected |
| Portfolio/gifts/meals/card/moskvenok fetch fails | `ensure*` catches and stores fallback object; gifts failure is completely swallowed | Empty/optional modules; portfolio/meals/moskvenok show their own unavailable text |
| `loadAllData` cache expiration/force behavior | `force` bypasses cache; `POST /api/refresh` nulls cache before calling `loadAllData(true)` | Fresh upstream calls |
| `loadEverything` missing `.catch` on fire-and-forget calls | `ensureRating` and `ensureGifts` are invoked without await; their internals catch errors and manage `loadingExtra` | Dashboard renders before extras settle; extras pop in later |

## What is NOT in this flow

- No WebSocket/SSE push updates: all refresh is request/response and manual `refresh-data`, plus `window.focus` re-fetch of gifts only after a launched work (`app.js:4200-4205`).
- No server-side scheduled data refresh or background cron; cache refreshes lazily on requests.
- No per-child selection UI: `loadProfile` always picks `children[0]` for the session profile (`server.js:908`).
- No granular error payload per section: failed upstream endpoints become empty arrays without flags.
- No explicit demo-data path: `server.js:6` describes the backend as «real (non-demo)»; the repository has no demo dataset generator in `server.js`/`app.js`.
- No client-side caching of diary data across reloads beyond `localStorage` settings; `state.data` is memory only.

## Observations — INFERRED, not verified at runtime

- `meshRequest` accepts a `timeout` option from callers such as `loadGifts`/`loadPortfolio` (`server.js:1992`, `2458`), but the destructured options in `meshRequest` (`server.js:816-825`) do not include `timeout`, and `fetchWithTimeout` is called without a per-call timeout (`server.js:855`). Those per-call timeouts are therefore ineffective; all requests use global `REQUEST_TIMEOUT_MS`.
- `loadAllData` ignores `force` entirely in its body; freshness is controlled only by `/api/data` and `/api/refresh` cache checks (`server.js:2564-2977`, `3331-3348`). Passing `force` to `/api/data` still bypasses the route cache by condition, so semantics are effectively the same for direct `loadAllData` calls.
- `loadProfile` fallback overwrites `response` with the web response if the mobile profile is not `ok` or has no children, which may yield different payload shapes; normalization then trusts `body.profile`/`body.children` (`server.js:893-908`).
- Attendance fallback counts a day-level absence without lesson entries as 6 missed lessons (`server.js:2876`), an inferred school-day assumption not documented in the UI.
- Dashboard render triggers extra fetches during rendering for `moskvenok` module (`app.js:1352-1354`) and `renderPage` (`app.js:3811-3817`); repeated renders with missing data could produce multiple guarded requests because guards rely on `state.loadingExtra` flags.
- Background name resolution for rating uses an in-memory `Map` and `resolveNamesInBackground` (`server.js:155-161`, `1068`, `3397-3398`); after logout caches are cleared (`server.js:3316-3328`), so names must be re-fetched.

## Where the trace stops

- Inside `https://school.mos.ru` API implementations: response schemas are inferred from defensive parsing; the repository contains no OpenAPI/schema definitions.
- At `refreshSession` upstream endpoints (`MESH_REFRESH_URL`, `TOKEN_ENDPOINT`) for token lifetime details; this trace does not expand the OAuth refresh protocol beyond call sites.
- At client-side HTML/CSS rendering: `styles.css` and individual page renderers (grades/schedule/analytics) are not traced in detail here.
