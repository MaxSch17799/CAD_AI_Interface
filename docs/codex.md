# Codex provider setup

Install the official Codex CLI separately and sign in using `codex login`. The desktop provider launches the installed executable as `codex app-server --listen stdio://`, uses its managed authentication, and does not read authentication files. If Codex is not on PATH, set the exact executable path in Settings. A VS Code extension binary can be selected explicitly where its distribution supports the App Server.

Run **Check connections** to fetch sanitized auth state and actual model/reasoning choices. No model is hardcoded; blank selection uses the account default. The live development probe used Codex `0.162.0-alpha.17.2`; schema generation confirmed experimental dynamic-tool shapes. Real model streaming and one local tool round trip passed. This does not prove a CAD model was created.

Before a cloud turn, explicitly enable cloud processing in the project. Its prompt, conversation context and tool results are then sent through Codex to its configured provider. The app defaults each project to disabled. A connected provider may have its own underlying network services/configuration; the app does not inspect private tokens.

Codex runs with read-only filesystem policy and the application declines command/file-change approvals. CAD writes go through the separate permission-enforcing broker. Unknown server requests fail closed. This is not an OS sandbox for the whole desktop/CAD process. App Server dynamic tools are experimental: regenerate local schemas after upgrading and rerun protocol tests.

`npm run test:codex:live` performs a small model turn with a clearly labelled local connection-check tool. It may consume the user's Codex quota. It never uses user engineering files or claims geometry validation.

Thread IDs and neutral context are stored per project. In-memory provider signature checks allow safe resume during the current app run; after restart the app starts a fresh thread with neutral handover context rather than trusting unknown persisted tool metadata. Full cross-run conversation restoration is future work.

Official reference: [Codex App Server](https://developers.openai.com/codex/app-server/).
