# Codex provider setup

Install the official Codex CLI or official OpenAI VS Code extension separately and use its normal sign-in. The desktop provider launches the installed native executable as `codex app-server --listen stdio://`, uses managed authentication, and does not read authentication files. Version 0.6 fixes Windows desktop launch: the default `codex` setting automatically finds installed native CLI/official VS Code or Insiders binaries even when Explorer lacks the extension's terminal PATH. Known official npm native layouts are also checked. An explicit path overrides discovery; command wrappers are not run through a shell. Connections shows the resolved executable.

CAD and AI readiness are independent. If Send is disabled, read the explanation beneath the composer. After enabling project cloud consent, **Retry AI connection** retries discovery/handshake; **Connection details** shows the actual failure, and **AI settings** configures an explicit native executable if needed. Changing that setting reprobes it. The 0.5 failure was a desktop launch environment problem, not an unavailable SOLIDWORKS session or missing cloud consent. Tests launched from the development terminal initially hid the missing-PATH case; 0.6 adds minimal-PATH desktop regression coverage.

Run **Check connections** to fetch sanitized auth state and actual model/reasoning choices. No model is hardcoded; blank selection uses the account default. The live development probe used Codex `0.162.0-alpha.17.2`; schema generation confirmed experimental dynamic-tool shapes. Real model streaming and one local tool round trip passed. This does not prove a CAD model was created.

Before a cloud turn, explicitly enable cloud processing in the project. Its prompt, conversation context and tool results are then sent through Codex to its configured provider. The app defaults each project to disabled. A connected provider may have its own underlying network services/configuration; the app does not inspect private tokens.

Version 0.7 enables official live web search and adds project reference tools independently of CAD binding. Public pages/downloads and image/PDF inspection work through the main-process reference service. Inspected images or rendered pages are native App Server `inputImage/imageUrl` content, not base64 JSON text; they are excluded from app operation logs/history. Their cloud delivery is covered by the project's visible reference-inclusive consent. Shell/file-change/app/plugin/unrelated MCP execution remains disabled or denied. Read-only research needs no CAD plan approval; native STEP import/build/edit still uses the broker review flow. See [reference workflow](reference-workflow.md).

Codex runs with read-only filesystem policy and the application declines command/file-change approvals. CAD writes go through the separate permission-enforcing broker. Unknown server requests fail closed. This is not an OS sandbox for the whole desktop/CAD process. App Server dynamic tools are experimental: regenerate local schemas after upgrading and rerun protocol tests.

`npm run test:codex:live` performs a small model turn with a clearly labelled local connection-check tool. It may consume the user's Codex quota. It never uses user engineering files or claims geometry validation.

Thread IDs and neutral context are stored per project. In-memory provider signature checks allow safe resume during the current app run; after restart the app starts a fresh thread with neutral handover context rather than trusting unknown persisted tool metadata. Full cross-run conversation restoration is future work.

Official reference: [Codex App Server](https://developers.openai.com/codex/app-server/).

In Plan first/Advanced, `propose_cad_plan` stores exact validated commands and displays Approve / Decline / Request changes. The host pauses the provider turn, and approval executes the stored command without asking the model again. Direct write calls in those modes are also captured as proposals; prose-only legacy approval questions have a Prepare reviewable plan fallback.

The former fixed ten-minute wall timer caused the recorded Beetle body request to stop without a recorded body build. Version 0.4 excludes accepted CAD tools and approval waits from its ten-minute inactivity and sixty-minute active-processing budgets. Native SOLIDWORKS plans still have their separate fifteen-minute transport deadline. An account usage-limit error is returned by Codex and cannot be fixed by extending these timers. No timed-out request is replayed automatically.
