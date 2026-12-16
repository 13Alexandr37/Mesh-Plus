# Potentially AI-Assisted Code

This document identifies code that may deserve additional human review. It does **not** claim that any code was written by AI. It separates **evidence** (observable repository facts) from **speculation** (interpretations of those facts).

## 1. `macOS/Resources/Server/app.js` and `server.js` — very large single-file implementations

**Evidence:**
- `app.js` is 4346 lines and `server.js` is 3898 lines, both single files with no local module imports (`server.js:25-29` imports only Node built-ins and npm packages). All domains are inline.
- `app.js` contains many similarly structured render functions and repeated `ensureX()` loader patterns (`app.js:978-1088`), repeated cache/TTL blocks, and long HTML template strings.
- `server.js` contains repeated defensive field-fallback chains (`collectArray`/`value(...)` patterns throughout `loadAllData` at `server.js:2648-2950`, and feature loaders around `server.js:1115-2540`).
- Russian UI strings and error messages are extensive and consistently phrased across backend and frontend; comments in `server.js:6`, `server.js:1623-1624` and elsewhere are English while user-facing strings are Russian.

**Speculation:** The scale, repetitive structure, and consistent stylistic voice could result from iterative code generation with AI assistance, or simply from a solo developer writing a large vanilla-JS/Express monolith without modules. Neither the repository history (`git log` has only 3 commits: `d5c684c`, `9370120`, `a7dccfd`) nor file metadata distinguishes these possibilities.

**Review focus:** Correctness of defensive parsing (silent empty sections), the `Promise.allSettled` error swallowing in `loadAllData`, TTL constants, and UI string duplication. There are no tests (`package.json` only has `node --check`).

## 2. `android/app/src/main/assets/nodejs-project/server.js` — generated transpiled artifact

**Evidence:**
- 3527-line committed file with esbuild wrapper/transpilation artifacts (compact helpers, `__commonJS`-style scaffolding typical of bundlers). `android/build.sh:38-40` regenerates it from `macOS/Resources/Server/server.js` with `esbuild@0.21.5 --target=node12 --platform=node`.
- `android/app/src/main/assets/nodejs-project/{app.js,styles.css,index.html}` are copies of the desktop files, overwritten by `android/build.sh:36`.

**Speculation:** This is mechanically generated (build output) rather than AI-authored, but because it is checked into git, edits or reviews may mistakenly target the generated copy instead of the source of truth. Treat any diff here as suspicious unless `android/build.sh` was run.

**Review focus:** Ensure changes land in `macOS/Resources/Server/server.js` and are regenerated; verify Android-specific differences are only transpilation/polyfill effects.

## 3. Platform wrapper code — three parallel implementations from a shared conceptual template

**Evidence:**
- `macOS/Sources/MESHPlusMacApp.swift` (617 lines), `MainActivity.java` (446 lines), and `linux/mesh-plus` (56 lines) implement the same lifecycle (find server, pick port, start, poll readiness, open WebView/browser, bridge `dnevnik-mes://` callback) with very similar structure and error phrasing, despite three different languages.
- Constants like `PORT = 8787` (`MainActivity.java:37-41`), macOS preferred `18_787` / health-check 80×200 ms, Linux 50×0.1 s are aligned but tuned per platform.
- Comments are sparse and functional; error strings are user-friendly Russian/English mixes.

**Speculation:** The symmetry may indicate template-driven or AI-assisted porting across platforms. The macOS Swift file uses consistent naming (`LocalMeshServer`, `completeOAuthCallback`), while Android mixes Russian log strings and Java inner classes.

**Review focus:** Port readiness/race handling in Linux (loop continues after timeout without failing), fixed Android port collision, `nodeStarted` static flag never reset, Android debug signing for release, WebView debugging/cleartext flags.

## 4. CDZ scraping and export logic — protocol simulation with side effects

**Evidence:**
- `server.js:1218-1671` implements a multi-endpoint scraper against `uchebnik.mos.ru` (`cdzEnsureSession`, `cdzCollectTasks`, task extraction helpers at `1549-1588`, `collectCdzExport`, `buildCdzPayload`).
- Comment at `server.js:1623-1624` states the attempt is left untouched, while code immediately POSTs `start-attempt` (`server.js:1628-1636`) and the modal warns users that a new attempt was opened (`app.js:2888-2914`).
- Broad `catch` blocks swallow probe errors (`server.js:1600`, `1621`).

**Speculation:** The style (sequential fallback endpoint probing with comment-documented assumptions about undocumented internal APIs) is typical of reverse-engineered scripts, possibly written with AI assistance given the volume of parsing helpers. The comment/code mismatch is exactly the kind of thing human review catches.

**Review focus:** Verify `start-attempt` side effect is acceptable to users/school policy; confirm internal endpoint paths and payload shapes; add error surface so fallback failures are diagnosable.

## 5. QR login HTML scraping state machine

**Evidence:**
- `server.js:293-583` contains hand-rolled redirect/cookie/HTML-marker logic with hardcoded markers (`verifyDiv`, `email-code`, `askToTrust`, `id="decision"`), fixed command names, and English comments explaining observed responses.
- Automatically submits device-trust form once (`server.js:480-496`); stores `qrCookies` in session though other inspected code does not read them.

**Speculation:** Likely derived from observed browser/network behavior, potentially AI-assisted pattern extraction; brittle to upstream markup changes. No tests or recorded fixtures exist.

**Review focus:** Marker extraction robustness, logout/cleanup of `qrLogin`, single-user global state, cookie handling across Node versions (Node 12 Android vs Node 22 Linux).

## 6. Embedded OAuth client constants

**Evidence:**
- `server.js:93-99` contains plaintext `INITIAL_ACCESS_TOKEN` and `SOFTWARE_STATEMENT` constants attributed to official client bootstrap. These are committed to a public repository (values intentionally not reproduced here).
- `.env.example` and `android/.../env.txt` differ in `MOS_OAUTH_DEVICE_TYPE` (`android_phone` vs `web`).

**Speculation:** Such constants are often copied from captured client traffic or prior projects; whether they are safe to publish is a provenance/security question, not an AI question. Treat as review-worthy.

**Review focus:** Confirm licensing/ToS/security implications of public embedded credentials and whether they should move to environment configuration.

## 7. Build and packaging scripts — dense, assumption-heavy shell/Gradle

**Evidence:**
- `linux/scripts/build-linux.sh` is an 84-line script that downloads Node `v22.24.0`, verifies SHA-256 via `SHASUMS256.txt`, stages deps, builds `.tar.gz` and `.deb` (`dpkg-deb`), writes checksums.
- `android/build.sh` downloads/uses esbuild to transpile server to Node 12 and invokes Gradle flavors; `build.gradle` uses `signingConfigs.debug` for release.
- `macOS/build-macos-app.sh` copies host Node binary (unpinned version) and ad-hoc signs.

**Speculation:** The scripts look iteratively refined with platform-specific quirks (e.g., `npm ci --omit=dev --ignore-scripts`, `.env` exclusion). Review for reproducibility and supply-chain safety (downloaded Node checked with SHA-256; host Node on macOS not pinned).

**Review focus:** Pin/verify macOS Node source and version; remove debug signing/cleartext/debugging for production releases if intended; ensure guarantees about excluded secrets in bundles.

## 8. Documentation vs implementation mismatches — likely stale AI/doc-generated claims

**Evidence:**
- `README.md` mentions screenshots shown in built-in demo mode with fictional data (`README.md:21`), while `server.js:6` calls itself a «real (non-demo) client bridge» and no demo data generator was found in `server.js`/`app.js` via search.
- `app.js` auth/profile copy says the session is kept only in memory (`app.js:726`, `3671`, `3684`), while `server.js:119-153` persists `session` to `.mesh-session.json` (mode 0600) and `restoreSession()` reloads it at startup (`server.js:3851`).
- `.env.example` describes `MESH_TOKEN` as memory-only, while startup uses `process.env.MESH_TOKEN` as `SEED_TOKEN` and persists the resulting session to disk (`server.js:3853-3877`).

**Speculation:** These conflicts may stem from rapid feature iteration or generated documentation/screenshots; they should be resolved in favor of implementation or updated intentionally.

**Review focus:** Update user-facing statements about persistence and demo mode; verify screenshot generation workflow is not part of the public build.

## Overall assessment

**Evidence summary:** The repository shows characteristics commonly associated with heavily AI-assisted or generated code: two very large single-file implementations, parallel porting across three platforms, extensive defensive parsing, generated/transpiled artifacts checked into source control, and documentation/implementation mismatches, all with no automated tests.

**Speculation summary:** This does not prove AI authorship. The code is cohesive and purposeful, with domain-specific Russian/МЭШ knowledge that suggests human direction. Use this list to prioritize manual review, not to assign provenance.
