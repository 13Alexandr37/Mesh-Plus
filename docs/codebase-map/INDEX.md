# Codebase Map — MESH+

Persistent, evidence-based map of the MESH+ repository: a local-first school diary client for Moscow Electronic School (МЭШ), packaged for Android, macOS, and Linux.

- Generated: 2026-12-16
- Repository commit: `a7dccfd` (`Add universal Linux builds and demo screenshots`)
- Archetype: full-stack application (local Node.js backend + browser SPA) wrapped by three platform shells (macOS SwiftUI/WKWebView, Android WebView + nodejs-mobile, Linux shell launcher + browser).

## Start here

- [TL;DR](./01-tldr.md)
- [System Architecture](./02-system-architecture.md)
- [The Spine](./05-the-spine.md)
- [Recommended Reading Order](./06-recommended-reading-order.md)

## Architecture

- [System Architecture Diagram](./02-system-architecture.mmd)
- [Dependency Graph](./03-dependency-graph.md)
- [Dependency Graph Diagram](./03-dependency-graph.mmd)

## Data Flows

- [Flow 1 — QR Login](./04-data-flows/qr-login.md) ([diagram](./04-data-flows/qr-login.mmd))
- [Flow 2 — Dashboard Data Load](./04-data-flows/dashboard-data-load.md) ([diagram](./04-data-flows/dashboard-data-load.mmd))
- [Flow 3 — Homework CDZ Launch and Export](./04-data-flows/homework-cdz-export.md) ([diagram](./04-data-flows/homework-cdz-export.mmd))
- [Flow 4 — Platform Startup (macOS, Linux, Android)](./04-data-flows/platform-startup.md) ([diagram](./04-data-flows/platform-startup.mmd))
- [Flow 5 — Official OAuth and Native Callback](./04-data-flows/oauth-native-callback.md) ([diagram](./04-data-flows/oauth-native-callback.mmd))

## Understanding

- [Key Concepts](./08-key-concepts.md)
- [Potentially AI-Assisted Code](./07-potentially-ai-assisted-code.md)
- [Open Questions](./09-open-questions.md)

> **2.0.0 update:** the repository now also contains the Windows shell (`windows/`) and the 2.0 feature set (CDZ solver, print/export, test reminders, Liquid Glass, token auto-refresh); see the "MESH+ 2.0 additions" section in [System Architecture](./02-system-architecture.md).
