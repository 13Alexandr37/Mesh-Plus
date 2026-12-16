# Flow 3 — Homework CDZ Launch and Export

Archetype strategy: full-stack request trace plus third-party session simulation (user opens a homework digital test or exports its questions → local route → МЭШ launch resolution → `uchebnik.mos.ru` session/task collection → JSON/prompt modal). Diagram: [homework-cdz-export.mmd](./homework-cdz-export.mmd)

```mermaid
sequenceDiagram
    actor User
    participant UI as app.js homework UI
    participant API as server.js Express
    participant School as school.mos.ru
    participant Uch as uchebnik.mos.ru
    participant Chat as chatgpt.com (external link)

    User->>UI: Click "Открыть" (hw-launch)
    UI->>API: GET /api/homework/:id/launch?material=...
    API->>API: loadHomeworkItem(id) from dataCache/loadAllData
    API->>School: resolveHomeworkLaunch(item, materialId) launch resolution
    API-->>UI: {ok, url, test, tests, homework}
    UI->>Uch: window.open(url) new tab with noopener

    User->>UI: Click "Вопросы для ИИ" (hw-cdz)
    UI->>API: POST /api/homework/:id/cdz {material_id}
    API->>API: loadHomeworkItem + resolveHomeworkLaunch
    API->>Uch: collectCdzExport(launch.url, title)
    API->>Uch: cdzEnsureSession(launchUrl) cookie/auth bootstrap
    API->>Uch: GET challenge info, assignments/my, context result, attempt result
    alt no task arrays found
        API->>Uch: POST challenge/:challenge/start-attempt
    end
    API->>API: cdzNormalizeTasks + buildCdzPayload (prompt + json)
    API-->>UI: {ok, title, challenge, source, attemptStarted, questions, json, prompt}
    UI->>UI: showCdzExport modal (prompt + JSON textareas)
    User->>UI: Copy prompt or click "Открыть ChatGPT"
    UI-->>Chat: prefilled chatgpt.com/?q=<encoded prompt>
```

## Trigger

- User clicks homework action `data-action="hw-launch"` (open digital test) or `data-action="hw-cdz"` (collect questions for AI) inside the homework page/detail (`macOS/Resources/Server/app.js:4044-4045`).
- Those buttons are rendered by `homeworkCdzStrip(item)` using the first digital material: `data-id` is `homework_entry_student_id || homework_entry_id || id`, `data-material` is `first.material_id` (`app.js:1987-1997`).
- Gift-works equivalents use separate actions `launch-work` (`app.js:4042`) and `cdz-export` (`app.js:4043`), backed by `/api/gifts/works/:id/launch`, `/api/gifts/works/:id/claim`, and `/api/cdz/export/:id` (`server.js:3595-3636`).

## Path — CONFIRMED

1. **Open digital test page.** `launchHomework(id, materialId)` synchronously opens `about:blank` (clearing `opener`), calls `GET /api/homework/:id/launch?material=<materialId>`, validates `result.url` through `safeUrl()` (allows `http:`, `https:`, `data:image/`, and `/`-relative), navigates the pre-opened tab to the URL, or opens a new `noopener` window if no blank tab; on error closes the tab and shows toast (`app.js:1999-2013`, `214-220`).
2. **Resolve homework launch URL.** `GET /api/homework/:id/launch` rejects without session (401), missing id (400), loads item via `loadHomeworkItem(id)`, returns 404 if absent, calls `resolveHomeworkLaunch(item, materialId)`, and responds `{ok:true, url: launch.url, test, tests, homework:{id, name}}`; catch returns 502 with `safeError` (`server.js:3638-3657`). `loadHomeworkItem` uses `dataCache || await loadAllData(false)` and matches id against `item.id`, `homework_entry_student_id`, or `homework_entry_id` (`server.js:1897-1902`).
3. **Export homework questions.** `exportHomeworkCdz(id, materialId, button)` disables the button, calls `POST /api/homework/:id/cdz` with `{ material_id }`, and passes the result to `showCdzExport(result)`; errors show toast and the button is re-enabled in `finally` (`app.js:2015-2028`).
4. **Select material and resolve launch on server.** `POST /api/homework/:id/cdz` checks session/id/item (401/400/404), picks material id from `req.body.material_id || materialId || item.digital_materials[0]?.material_id || item.materials[0]?.material_id || ''`, resolves launch via `resolveHomeworkLaunch(item, materialId)`, builds title as `${launch.test.title || item.subject_name || 'ЦДЗ'}${subject ? ' · ' + subject : ''}`, and awaits `collectCdzExport(launch.url, title)`; returns payload plus `test` and `tests` (`server.js:3659-3673`).
5. **CDZ export entry.** `collectCdzExport(launchUrl, title)` calls `cdzEnsureSession(launchUrl)` to get `{ jar, auth }`, then `cdzCollectTasks(launchUrl, jar, auth)` and wraps with `buildCdzPayload` (`server.js:1667-1671`).
6. **Collect tasks with fallback probes.** `cdzCollectTasks(startUrl, jar, auth)` derives a page URL and challenge ID from the launch URL; throws «В ссылке запуска нет задания ЦДЗ.» if no challenge. Then in order:
   - `GET /webtests/exam/rest/secure/challenge/<challenge>/info` and extracts task arrays (`source: 'info'`, caught errors ignored);
   - `GET /webtests/exam/rest/secure/challenge/<challenge>/assignments/my`; if `assignment_context_id > 0`, checks `GET .../assignment/context/<contextId>/result`; if that has tasks returns `source: 'result'`; otherwise scans `user_results[].attempts[]` for an attempt id and checks `GET .../challenge/<challenge>/attempt/<attemptId>/result`;
   - last resort posts to `challenge/<challenge>/start-attempt` with actor/registration/activity/context params and extracts tasks from the response, returning `started: true` (`server.js:1591-1640`). Errors in the first two probe stages are swallowed by `catch` comments (`server.js:1600`, `1621`).
7. **Normalize tasks.** `cdzFindTaskArrays` recursively collects arrays under keys `challenge_test_groups`, `results`, `challenge_tasks` (`server.js:1549-1558`). `cdzNormalizeTasks` iterates `challenge_tasks`, skips tasks with id <= 0, sorts by group/groupIndex/order, and maps each to `{number, type, question, images, options}` using `cdzBlockText`/`cdzBlockImages`/`cdzOptions` helpers (`server.js:1560-1588`).
8. **Build payload.** `buildCdzPayload(title, collected)` creates `questions` list, the stringified `json`, and `prompt` from `cdzPromptText(title, questions)`, which instructs an AI to solve the test and embeds the JSON (`server.js:1642-1665`). It returns `{ok:true, title, challenge, source, attemptStarted, questions, json, prompt}`.
9. **Show modal.** `showCdzExport(result)` stores `lastCdzExport`, builds `https://chatgpt.com/?q=<encodeURIComponent(result.prompt)>`, opens a wide modal with editable textareas `#cdzPrompt` and `#cdzJson`, an `Открыть ChatGPT` link, copy buttons (`data-action="copy-cdz-prompt|copy-cdz-json"`), and conditionally shows a note when `attemptStarted` is true that МЭШ opened a new attempt and answers were not sent (`app.js:2888-2914`). Copy actions call `copyText(lastCdzExport?.prompt || $('#cdzPrompt')?.value || '', ...)` (`app.js:4046-4051`).
10. **Error mapping.** CDZ routes catch errors; `/api/homework/:id/cdz` and `/api/cdz/export/:id` map `error.status === 401` to 401 else 502, and if message matches `/cookie|сесси/i` replace it with a hint to re-login by QR for a fresh cookie session (`server.js:3674-3681`, `3628-3635`). `safeError` normalizes network/OAuth-auth messages (`server.js:259-277`).

## Data touched

| Value | Where stored | Which flow writes it |
|---|---|---|
| `dataCache` / `session.profile` | In-memory `server.js` | Read by `loadHomeworkItem` (writes via `loadAllData` if cache absent) |
| `cdzSessionCache` (`cookies`, `auth`, `at`) | In-memory `server.js` | `cdzEnsureSession` through `collectCdzExport` |
| `session.meshToken` / `session.personId` / `session.studentId` / `session.profileId` | In-memory `session` | Used in launch headers and start-attempt actor (`server.js:1626-1627`) |
| CDZ task collection (`challenge`, `pageUrl`, `tasks`, `source`, `started`) | Transient local variables in `cdzCollectTasks` | `cdzCollectTasks` |
| Export payload (`questions`, `json`, `prompt`, `attemptStarted`) | HTTP response to browser; `lastCdzExport` in browser memory | `buildCdzPayload`, `showCdzExport` |
| Homework done state | МЭШ server + cache invalidation (`dataCache = null` after `/api/homework/:id/done|undone`) | Separate done/undone routes (`server.js:3811-3835`) |
| User clipboard | OS clipboard via client `copyText` | Copy prompt/JSON buttons |

## Failure modes — CONFIRMED from code, not observed

| Failure | What the code does | What the user sees |
|---|---|---|
| Launch/export without active session | Route returns 401 «Нет активной сессии.» | Toast/error message |
| Missing homework id | Launch route returns 400 «Не выбрано задание.»; cdz route 400 same | Toast |
| Homework item not in cache/МЭШ data | Route returns 404 «Домашнее задание не найдено.» | Toast |
| `resolveHomeworkLaunch` throws or upstream fails | Launch route returns 502 with `safeError` | Toast with normalized error |
| No valid launch URL returned | Client throws «МЭШ не вернул ссылку на ЦДЗ», closes pre-opened blank tab | Toast; no stray tab |
| Browser blocks popup after async resolution | Pre-opened `about:blank` is used; if null, fallback `window.open(url, '_blank', 'noopener')` may also be blocked | No tab may open; toast says opened |
| CDZ export upstream failure | Route catches: 401 if error.status 401 else 502; cookie/session message rewritten to «...нужна свежая cookie-сессия МЭШ. Войди через QR-код...» | Toast with hint |
| Challenge metadata endpoint returns 500 | Caught silently; continues to assignments/my and other probes (`server.js:1596-1600`) | Silent fallback to next source |
| Previous result endpoints fail | Caught silently; continues to last-resort attempt start (`server.js:1621`) | Silent fallback |
| Launch URL has no challenge id | Throws «В ссылке запуска нет задания ЦДЗ.» | Toast error |
| Task extraction finds no tasks anywhere | Start-attempt branch throws «В задании ЦДЗ не удалось найти вопросы.» | Toast error; outer catch maps to 502 |
| Start-attempt succeeds and creates a real attempt | Server returns `attemptStarted: true` and describes the side effect in modal; attempt is not closed/submitted in this code | Modal warning note «МЭШ открыл новую попытку. Ответы никуда не отправлялись...» |
| JSON/prompt copying fails | `copyText` behavior not traced; UI buttons indicate copy action | Unknown (see open questions) |
| Client export button double-click | Button disabled while request in-flight; re-enabled in finally | Prevents concurrent request from same button |
| Assignment marked done/undone fails | Separate route returns upstream status or 502; client reverts optimistic `item.is_done` on error (`app.js:3911-3927`) | Toast and reverted checkbox |

## What is NOT in this flow

- No answer submission or grading: the export flow only reads questions; comment states answers are never sent (`server.js:1623-1624`).
- No automatic closing/finishing of an attempt started by the last-resort probe: `started: true` is surfaced, but no cleanup/delete route exists.
- No official public API for CDZ in this repository; it simulates the web client session and parses internal endpoints (`/webtests/exam/rest/secure/...`).
- Attachment downloads are a separate route (`/api/homework/:id/attachment/:fileId`) not called in this flow (`server.js:3769-3797`).
- The client does not call an LLM directly; it only prepares prompt/JSON and opens ChatGPT in a new tab/link.
- No retry/backoff around `cdzCollectTasks` API calls beyond the internal fixed attempts for moskvenok (not part of CDZ) and no test coverage.

## Observations — INFERRED, not verified at runtime

- The comment above the last-resort probe says «The attempt is left untouched» (`server.js:1623-1624`), but the code POSTs `start-attempt` (`server.js:1628-1636`), which by endpoint semantics starts a new attempt. The response flags `attemptStarted` and modal warns the user, but there is a behavioral side effect on the МЭШ account that deserves review.
- `cdzEnsureSession` cookie/auth bootstrap (`server.js:1668`) is not expanded in this trace; its reliance on `session.qrCookies` or `meshToken` to obtain an `uchebnik.mos.ru` session is a likely failure point if QR cookie/session changes.
- `cdzCollectTasks` swallows probe errors broadly, so failures look like a fallback path rather than specific API errors; the `source` field in the payload (`info`, `result`, `attempt`) is the only indication of which branch succeeded.
- The export modal embeds the entire prompt in a URL query to `https://chatgpt.com/?q=...` (`app.js:2890`, `2911`); long tests could exceed URL length limits in some browsers/external handlers. Not verified.
- `launchHomework` and `launchGiftWork` pass `safeUrl()`-filtered URLs; `resolveHomeworkLaunch` returns absolute URLs built from internal resolution (not inspected in full), so cross-origin opening behavior depends on that resolver.

## Where the trace stops

- Inside `uchebnik.mos.ru` challenge/attempt APIs: question block structures (`question_elements`, answers) are parsed heuristically by `cdzBlockText`/`cdzBlockImages`/`cdzOptions` and may vary server-side.
- Inside `resolveHomeworkLaunch` / `resolveWorkLaunchUrl` / `cdzEnsureSession` implementations (called here but not expanded line-by-line).
- At `chatgpt.com` external site: the repository only opens a prefilled URL/link; what happens with the prompt there is outside the codebase.
