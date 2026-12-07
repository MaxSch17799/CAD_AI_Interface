# Changelog

## 0.10.0 - 2026-12-07

- Added read-only native ray picking to lightweight SOLIDWORKS part previews. Exact persisted face references and face-only highlights no longer require a full per-face/edge load. Native snapshot/configuration/revision checks, ambiguity rejection and stable repeated picks protect targeting; native selection is unchanged.
- Added a right-click geometry menu, explicit reference attachment, normal-to-face and zoom-to-face actions, and access to the existing reviewed planar circle/rectangle feature editor. Navigation invalidates pending picks. Failed detailed loads retain a usable preview.
- Added frozen viewport markup with bounded freehand strokes, arrows, rectangles, literal text labels, undo/clear and written instructions. Validated PNGs retain immutable project/source/face/camera provenance. Previewable draft/history attachments send actual image inputs only on explicit consented Send; stale or foreign views are rejected with the draft retained.
- Fixed modal stacking over viewport banners and added small-window/zoom checks for annotation controls. Existing chat/composer, CAD approval and native geometry guards remain in force.

## 0.9.1 - 2026-12-07

- Fixed a reproduced missing-composer bug: tall workflow/review cards lived outside the scrolling message area, could push the prompt below the viewport, and left no usable page scroll. Messages, model content, activity and review cards now share a constrained scroll pane with a separate nonshrinking composer.
- Removed ancestor-moving `scrollIntoView` autoscroll, retained earlier reading positions during updates, and compacted the composer at short viewport heights. Tested long workflow histories, expanded commands, model focus, retained drafts, minimum sizes and 150%/200% zoom.
- Added a Windows voice typing button with prompt focus, editable draft retention, fixed Win+H helper, foreground/modifier guards, hidden execution, duplicate-launch throttling and a manual shortcut fallback. Windows owns recording/transcription/privacy; no audio or speech API key is collected by CAD Copilot.

## 0.9.0 - 2026-12-07

- Added bounded reviewed SOLIDWORKS part workflows: 2–8 stages, at most 12 features per stage/64 total, mandatory whole-part body/volume checks and optional axis-size checks, followed by native revision saves. Default pauses expose Continue for the next exact stage without another AI turn.
- Bound workflow approval to commands/checks/order/pause policy and initial target/revision. Continuation retains the exact owned document/model/configuration/revision. Delayed duplicate Continue cannot advance another milestone; changed targets/sessions require a new workflow.
- Recorded native write, checks and save separately. Failed checks/saves retain completed work and never replay writes; running stages become interrupted after restart. Added native configuration preconditions and consistent inspection snapshot guards.
- Fixed XLSX metadata round trips with trailing blank rows/cells while retaining source types and formula/literal intent. Visible edits and appended data invalidate stale metadata; cached Excel results remain untrusted.
- Added stage/recovery/UI regressions and a live Codex/controller/broker/SOLIDWORKS three-stage plate qualification, including stale-configuration rejection and preservation of existing native documents.

## 0.8.0 - 2026-12-07

- Added persistent question/option/change cards and official App Server user-input handling. One answer resumes one request; shutdown recovery retains pending questions without stale RPC IDs. CAD approval remains separate.
- Added a Pelican agreement adapter: full terms/hash/exact file, explicit acceptance, source recheck and one recorded download dispatch. Ordinary download/read tools reject its gated CAD URLs, including redirects. No generic login/challenge bypass.
- Added immediate project folders, immutable text document revisions, ZIP inventory/CRC/expansion/path guards, retained payload batches, idempotent reference indexing and archive provenance.
- Added bounded worker calculations, unit conversion, engineering table editing/dependencies/ranges/conditional functions, clear errors/staleness, explicit literals, and XLSX import/export with source preservation and formula intent metadata. Cached Excel results are discarded.
- Added SOLIDWORKS defaults/demand-driven startup, unique owned-model reconnection, and approved unstarted new-part continuation against a newly ready session. Existing native plans/picks remain revision/session bound.
- Persisted native write receipts before dispatch and blocked unknown outcomes across restart until inspection and engineer acknowledgement. Serialized diagnostics with CAD/project tasks to prevent concurrent-probe worker loss.
- Added a shared SOLIDWORKS helper mutex and parent-disconnect cancellation, plus explicit fresh-target recovery for interrupted new-part builds. Partial parts/unknown receipts are retained; old continuations are invalidated.
- Preserved unsaved workbench drafts across tab/project switches and restart; disabled settings during locked tasks and separated worker initialization from calculation/workbook processing deadlines. Development and tests prepare the same bundled math runtime as the release.
- Added usage snapshots, duplicate-call reuse, dynamic-call/repeated-failure/token budgets, twenty-minute active processing budget excluding tool/question waits, compact resume history and immutable vision reuse invalidated by compaction.
- Added lightweight whole-part previews, explicit detailed loading, body inventory and named-body guards. Trimmed-face and other-body mass/centroid checks reject unsafe features; collateral cuts invoke guarded feature rollback. Added between-feature outside-edit checks.
- Added service/protocol/security/state tests, real desktop workbench runners, live Codex workbench qualification and synthetic native body-scope acceptance. Retained desktop shortcuts and source-preserving upgrade workflow.

## 0.7.1 - 2026-12-06

- Distinguished local CAD inspection/execution from AI generation in chat/footer activity, attached progress to its current task and prevented local cancellation from interrupting the provider. Removed an accidental literal newline marker from activity history.
- Added bounded native geometry pages (default ten rows), revision/configuration checks, first-solid-body attribution and a Load more dimensions control. An unchanged document's dimension inventory is reused across pages instead of rereading its earlier features.
- Gave geometry inspection/validation the heavier native deadline and explicit timeout/worker-loss outcomes. A disconnected helper rejects further work until a successful connection probe; the UI marks the session unavailable and retains the original error. No native write is replayed.
- Added native preview body/face/edge progress, cooperative cancellation and a ninety-second read budget between COM calls. A preview-budget failure retains the helper and leaves dimensions available; progressive large-model viewing remains open.
- Corrected operation start/completion timing with monotonic duration; adapter exceptions after write dispatch now lock further writes as outcome unknown.
- Added a baseline reliability audit, expanded upstream/module investigation and a sequenced engineering workbench implementation plan. General question/agreement cards, ZIP/file tools, calculation tables and automatic CAD startup/rebinding remain planned.

## 0.7.0 - 2026-12-06

- Enabled official Codex live web search and project reference tools independently of CAD binding. The agent can find/read public sources, download supported images/PDF/STEP and inspect actual image or rendered drawing pages before asking the user to gather files.
- Added a persistent References library, local file attachment, source links, PDF page/text previews and expanded zoom view. Sources, hashes and immutable generated asset IDs remain project scoped.
- Delivered transient native App Server image content rather than base64 JSON text. Added PDF.js/Canvas, scanned-page rendering, bounded crops and decoded-pixel checks; cloud consent gates agent inspection.
- Added attributed known-scale orthographic pixel estimates with exact view/crop identity and explicit estimate status. Perspective measurements are rejected; printed dimensions and native measurements remain distinct.
- Added reviewed standalone single-solid STEP reference import to a new independent project-owned SLDPRT, with Interconnect preference restoration, native checks/save/checkpoint and original source preservation. Original parametric history and assembly editing are not reconstructed.
- Added live autonomous Peli research, blind Codex image perception, native STEP/addition/source-free reopen, failure restoration and real desktop reference acceptance runners; documented upstream research and remaining reconstruction limits.

## 0.6.0 - 2026-12-06

- Fixed disabled Send after desktop launch: resolve the installed native Codex executable without requiring VS Code's terminal PATH additions. Keep explicit executable overrides and unmodified managed authentication; show the resolved binary in Connections.
- Added shared prompt readiness rules, visible disabled reasons and Retry AI connection / Connection details / AI settings controls. Reprobe provider settings changes and reject stale provider probe results.
- Added local per-project unsent draft persistence and restore after a preflight submission error.
- Started engineering measurement interaction: select two exact planar part faces for native support-plane angle and parallel offset. Reject stale/curved/assembly references; distinguish plane offset from minimum face distance or inferred wall thickness.
- Added clean-PATH executable/readiness regression tests, native plane measurements and underside-cut qualification; retained native sketch/edge/assembly acceptance workflows.

## 0.5.0 - 2026-12-06

- Added an embedded SOLIDWORKS native 3D viewport with orbit/pan/zoom, fit/standard views, local body hide/isolate, face/edge highlights and native feature ownership labels. Model focus and conversation views share the same engineering project.
- Added exact revision/configuration-bound face/edge picks, verified selected-face context for Codex, and stale-pick rejection. Native display mesh buffers remain local and are excluded from persisted tool results and agent discovery.
- Added circle/rectangle sketch previews on planar faces, mouse drawing and numeric dimensions, and approved native blind add/cut features with constrained sketches, checkpoints and rebuild/integrity checks. Face features currently require a project-owned single-solid part.
- Added in-app driving-length edits and exact picked-edge fillet/chamfer review controls.
- Started the assembly workspace: native transformed component geometry, repeated instance identity, component/configuration/fixed-state tree and existing mate summaries. Viewing/inspection is read-only; assembly creation, movement, mates and dependency-aware recovery remain open.
- Added bounded mesh validation, GPU cleanup, lazy-loaded Three.js with MIT notices, real native/WebGL/AI-selected-face acceptance runners and assembly instance-transform checks.

## 0.4.0 - 2026-12-06

- Stored immutable CAD plans with Approve, Decline and Request changes controls. Approval executes the exact reviewed arguments once; typed approval also resolves a pending concrete plan. Existing-document plans capture a native geometry update stamp and reject changed geometry.
- Enter sends; Shift+Enter adds a line. Added animated/reduced-motion-aware working status, elapsed time, latest observable activity and retained activity history.
- Replaced the fixed ten-minute Codex wall timer with an inactivity/active-processing watchdog that excludes accepted CAD/approval waits. Cancellation waits for native outcomes; account usage limits remain distinct.
- Added project-scoped native asset identities, atomic manifests, immutable hashed revisions/checkpoints, saved working-file reopening and separate-copy recovery across worker/app restarts.
- Added independent editable import of saved SLDPRT files without external dependencies, explicit working-save/revision controls, native persistent edge capture and stale-selector rejection.
- Started broader modelling with bounded revolved profiles and simple parallel-section lofts; retained native features, dimensions, validation and native save/reopen acceptance. Added an assembly implementation plan; SLDASM creation is not exposed yet.

## 0.3.0 - 2026-12-05

- Added restricted native SOLIDWORKS feature plans, new-part creation, project-owned edits, checkpoints/restore, geometry inspection and native/STEP outputs through the broker. Preserved pinned upstream MIT source and notices.
- Replaced ambiguous CAD readiness cards with selectable applications, explicit request targets and capability descriptions. Blocked explicit SOLIDWORKS requests while FreeCAD is selected.
- Added project naming, renaming, archiving/restoration and main-process archived-state guards.
- Reworked Inspector as Model details, with measured geometry, native features, performed checks, selection and file/recovery actions. Connections has separate setup information.
- Added readable safe Markdown and paragraph separation between Codex message items; whole feature plans receive one concrete approval.
- Added ownership manifests, cooperative between-feature cancellation, same-worker request result caching and live native/UI acceptance runners. Extended feature-plan timeout after a 44-step real chat exposed the original limit.

## 0.2.0 — 2026-12-05

- Installed the app per user with desktop/Start Menu shortcuts; development startup now reports each readiness stage and failures.
- Added validated native CAD launch buttons and capability-aware document controls.
- Fixed SOLIDWORKS dispatch with the installed typed interop API; added a persistent STA inspection worker, explicit document handles, native feature/body/selection inspection and worker lifecycle/timeout tests.
- Passed live SOLIDWORKS synthetic sketch/extrusion, 5 to 6 mm depth edit, independent 40,000/48,000 mm³ volume reads and new native part save. This is separate from the pending full mounting-plate implementation.
- Connected and pushed the main branch to the owner's GitHub repository.

## 0.1.0 — 2026-12-05

- Initialized the local Git repository and preserved the complete project brief.
- Added modular Electron/React/TypeScript desktop app, validated isolated IPC, local SQLite projects, preferences and operation history.
- Added real Codex App Server discovery, streamed turns, experimental direct tools, cancellation and safe denial of unsupported approvals.
- Added canonical CAD broker, schemas, document binding, permissions and single-use approval UI; optional official MCP SDK server factory.
- Added authenticated GUI-thread FreeCAD bridge for the native parametric mounting-plate benchmark, numerical BRep checks, checkpoints, restore and verified STEP round-trip code. Live geometry pending FreeCAD availability.
- Added SOLIDWORKS installation/running/STA COM/document probe; modelling and Maker remain unverified.
- Added dark/light, compact and always-on-top workspace, inspector, diagnostics, direct benchmark controls and local bridge setup.
- Added automated protocol, persistence, permission, recovery-policy and real Electron smoke checks. Real Codex tool/stream smoke passed; native CAD benchmark explicitly skipped without a bridge.

### Live integration qualification

- Installed the hash-verified official FreeCAD 26.3 portable build with user approval.
- Passed direct and real Codex-driven native 100/120 mm mounting-plate benchmarks, constrained sketches, independent BRep measurements and STEP round trips.
- Passed live restore preserving the original 120 mm document and opening a distinct valid 100 mm copy; preserved editable native reference files.
- Installed the addon in the detected FreeCAD profile and validated real geometry through desktop IPC/controller/broker.
- Corrected new-document agent guidance and structured HTTP rejection handling.
- Added readable validation checklists and parameter measurements.
- Fixed a Chromium scrolling-Promise/React effect cleanup crash found by the full live chat test; added an offline streamed-message renderer regression check.
- Passed the complete desktop chat with Plan first write approvals, Codex, native FreeCAD modelling, follow-up, validation and STEP exports.
- Diagnosed SOLIDWORKS Student Edition COM attachment followed by a dispatch failure; modelling remains disabled.
