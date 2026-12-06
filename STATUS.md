# Project status - 6 December 2026

Version 0.7.1 starts the reliability work from the [engineering workbench plan](docs/engineering-workbench-plan.md): task-attributed AI versus local CAD activity, actual native operation timing, bounded revision-bound geometry pages, cached dimension continuation/Load more, explicit helper timeout/reconnect state and conservative unknown-write locking. The [baseline audit](docs/reliability-audit-2026-12-06.md) explains the observed Peli/inspection failures. This patch does not implement generic questions/agreements, ZIPs, calculations/spreadsheets or automatic native startup/target recovery; those are the next planned increments. The 0.7 reference capabilities below remain available.

Live read-only case inspection and desktop dimension pagination passed with zero AI prompts/geometry writes. The case's full preview remains too slow: it now reports native progress and a bounded preview limitation while leaving the helper available for dimensions. Progressive large-model loading is a priority, not a completed capability. See [0.7.1 validation](docs/validation-0.7.1-2026-12-06.md).

Installed 0.7.1 upgrade/startup and packaged activity/review checks passed. All five current project payloads and saved preferences matched the pre-upgrade backup hashes exactly; installed native helper hashes matched source. Existing target bindings were preserved without automatic rebinding or modelling replay.

Version 0.7.0 adds autonomous public reference research/downloads, actual image/PDF-page vision, a persistent source-preserving reference library with previews/zoom, calibrated orthographic estimates and reviewed native standalone STEP import. The existing Send/draft/native 3D/face-sketch/assembly inspection workspace is retained. This is a working development increment, not the complete universal engineering platform in PROJECT_BRIEF.txt. See docs/reference-workflow.md and docs/reference-research-2026-12-06.md.

## Implemented

- Official Codex live web search; target-independent typed public page/download/list/image/PDF inspection tools; project-scoped immutable references with hashes and provenance; local attachments, PDF page/text preview and expanded zoom.
- Actual App Server `inputImage` delivery verified with a blind image, and rendered PDF/scanned-page inspection. Images remain transient in application tool output; cloud consent gates agent turns.
- Known-scale orthographic image estimates tied to source/page/crop/view identity and attributed calibration. Perspective measurement is rejected; native, printed and estimated dimensions are distinguished.
- Reviewed new-part import of standalone single-product/single-solid STEP into an independent SLDPRT, native validation/save/checkpoint, preference restoration and source preservation. Original feature history is not recovered; native additions are supported.

- Electron/React/TypeScript desktop app, secure preload/validated IPC, local SQLite projects, explicit cloud consent, official Codex sign-in, model/effort choices, streaming, themes, compact/always-on-top and persisted window bounds.
- Project create/name/rename/archive/restore, retained history/context/files/consent, and main-process archived-state guards. Switching projects/targets is blocked during a task.
- Clickable CAD applications, capability descriptions and an explicit application/document target. Model details reads native features/measurements/checks; Connections handles setup.
- Strict broker schemas, immutable task/session/document binding, Ask only/Plan first/Automatic permissions, serial CAD execution, cancellation and uncertain-outcome write locks.
- Persisted exact CAD plans with Approve / Decline / Request changes. Approval executes once without another model turn; typed approval resolves an existing concrete plan. Existing SOLIDWORKS plans reject geometry changed since review.
- Enter sends, Shift+Enter newline, IME handling, busy draft preservation, animated/reduced-motion-aware working pulse, elapsed time, latest observable activity and activity history.
- Official Codex App Server dynamic tools and managed authentication. A monotonic inactivity/active-processing watchdog excludes accepted CAD/approval waits. Account usage-limit errors remain distinct. Private reasoning is not displayed.
- FreeCAD: authenticated GUI-thread dispatch; constrained spreadsheet-driven mounting plate, Pad/Pocket/Fillet, length edit, independent BRep validation, native snapshots, separate-copy restore and STEP round trips.
- SOLIDWORKS: private Python/pywin32 STA worker using pinned MIT source and real local COM calls. Bounded plans for boxes/cylinders/discs/extruded and revolved profiles/simple parallel lofts/holes/pockets/fillets/chamfers/shells/dimensions/linear patterns. No upstream full tool table or arbitrary code is exposed.
- Native inspection, solid integrity/volume/extreme-point bounds, feature errors, sketch constraints, checkpoint-before-edit, automatic new-build native save, STEP/native-copy output and between-feature cancellation.
- Stable project model/asset IDs, atomic manifests, hashed immutable revisions/checkpoints, saved working-file reopening and separate-copy restore across restarts. Explicit working save retains a native revision.
- Independent editable import of saved standalone SLDPRT files, including current unsaved state, with source fingerprint preservation. Parts with external file dependencies are rejected.
- Native GetPersistReference3 edge capture and exact fillet/chamfer selection. Tokens bind to document identity/update stamp and reject stale reuse.
- Embedded Three.js native display meshes, orbit/pan/zoom, fit/standard views, local body hide/isolate, face/edge highlighting and native feature ownership labels. Model focus and conversation views share the same project.
- Native configuration/revision-bound face/edge picks, verified selected-face context for chat, mouse/numeric circle/rectangle previews and approved constrained blind add/cut on planar faces of project-owned single-solid parts. Picked-edge finishing and positive native driving-length edits are available in the view.
- Read-only native assembly display with transformed repeated component instances, component/configuration/fixed-state tree and existing mate summaries. No assembly creation/movement/mate editing is exposed.
- Bounded and validated local mesh data, GPU cleanup and lazy-loaded viewer. Mesh buffers are excluded from persisted tool results/logs and agent discovery.
- Per-user installer with desktop/Start Menu shortcuts, CAD launch buttons and GitHub origin/main.
- Windows Codex native executable discovery independent of terminal PATH, visible resolved binary, separate AI/CAD readiness, explicit Send blockers and retry/settings actions. Explicit executable overrides are retained.
- Local per-project draft persistence, restoration after submission preflight errors, and provider reprobe after executable changes.
- Read-only native acute support-plane angle and parallel offset measurements between two exact planar part faces. No minimum face-distance or wall-thickness inference; curved/assembly picks remain unsupported.

## Verification

| Check                               | Result and scope                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript / production build       | Passed                                                                                                                                                                                                 |
| TypeScript tests                    | 51 passed across thirteen files, including local-inspection/no-AI activity, timing, unknown-write exceptions, slow inspection/worker recovery and retained reference/workflow checks |
| Python tests                        | 20 SOLIDWORKS reference/asset/plane/paged-inspection/read-budget tests and 12 FreeCAD policy/HTTP tests passed |
| Desktop UI                          | Real Electron startup/security/theme/stream, project lifecycle/safe Markdown and review/keyboard/activity fixtures passed                                                                              |
| Real Codex + desktop + SOLIDWORKS   | Stored proposal without writes, request changes, one approval, exactly one revised 30 x 20 x 10 mm R1 block build and saved-parts library passed                                                       |
| Native project lifecycle            | Unsaved 25 mm checkpoint, 30 mm save/revision, worker restart/open, persistent restore/original preservation, stale-plan rejection and independently imported 35 mm edit passed                        |
| Actual disk reopen / selection      | Clean synthetic part closed/reopened, saved dimensions measured, captured native edge filleted and stale selector rejected without volume change                                                       |
| Broader native shapes               | Solid cylinder/ring revolves and circle/polygon lofts passed volume/bounds/native checks and save/close/reopen. Loft relative volume tolerance 0.01%; revolves 0.0001%                                 |
| Native recovery boundaries          | Replay cache, ownership after restart, cross-project/stale-session guards, cancellation before next feature and distinct restore passed                                                                |
| Native viewport/face editing        | Real per-face cube mesh/units/bounds; exact top-face cut, opposite-oriented side boss, native validation, stale pick rejection and exact viewport-edge fillet passed                                   |
| Real desktop + native + Codex pick  | Actual WebGL canvas face click, mouse-drawn/numeric circle, review before write, native pocket/auto-refresh/dimensions; Codex used selected face for an approved native boss                           |
| Assembly workspace                  | Two instances of one native part, one fixed and one rotated/translated; render bounds matched independent native bounds; desktop view/tree passed with no modelling writes                             |
| Prior qualified reference workflows | Real FreeCAD 100/120 mm plates with STEP round trips; real SOLIDWORKS 44-step cylindrical-pip dice with native checks. Not rerun in full for 0.5                                                       |
| Packaging                           | 0.7 NSIS upgrade exited zero; packaged PDF/image preview/zoom, approved STEP import/native 3D view and restart passed; minimal-PATH installed startup and existing-project PDF preview passed          |

The actual Beetle body turn stopped at the former app-level ten-minute wall limit; no body build was recorded and no request was replayed. A later test separately hit the account usage limit. The corrected review flow passed after quota returned. Simulated twenty-minute CAD/approval waits verify watchdog behavior; this is not a twenty-minute real model run. See docs/validation-2026-12-06.md and the prior validation report.

All three existing project database records and saved preferences matched the pre-0.5 backup exactly after installed startup and diagnostics. The complete 0.4 project lifecycle/recovery/shape qualifications above are retained evidence; the new 0.5 native view/face/assembly workflows were tested directly and in the packaged desktop. See docs/validation-0.5-2026-12-06.md.

The 0.6 upgrade preserved all four current project rows/preferences exactly before restoring the selected target. The actual desktop-launched app then showed Send enabled for the restored, unsent Test_02 draft. Clean-PATH real Codex/native new-model approval, packaged viewport plane measurement/face cut, direct underside cut/edge finishing and read-only assembly regressions passed. See docs/validation-0.6-2026-12-06.md. Full assemblies remain read-only; step five starts with native planar measurement rather than manufacturing analysis.

## Machine setup and use

The 0.7 upgrade preserved all four project records/history/consent and saved preferences byte-for-byte against the pre-upgrade SQLite backup. The official public Peli Air 2024 catalogue was added to Test_02's References without altering its conversation or CAD model. Live Codex independently found/downloaded/inspected this source in a separate empty test project; no gated Peli CAD agreement was accepted. Native STEP round trip, source-independent reopen, native addition, failure preference restoration and packaged broker approval/view passed. See docs/validation-0.7-2026-12-06.md.

The normal desktop-launched app was left open on Test_02 with SOLIDWORKS/new-part rebound to the restarted session and catalogue page 5 visible. The final preservation check passed allowing only that binding/update timestamp and the normal provider thread-ID reset on rebind; conversation messages, consent, settings and other project data remained unchanged. No Peli modelling request was replayed.

FreeCAD 26.3 official hash-verified portable installation and configured addon/token are available. SOLIDWORKS 2025 Student revision 33.3.0 has a configured part template and separate per-user Python/pywin32 runtime. Native engines are not bundled. Default project cloud consent is false.

Double-click CAD Copilot on the desktop. Select SOLIDWORKS and an open part/assembly to view it in Model & chat. Click a planar part face and choose Sketch on face, or describe a feature using “this face” with project cloud processing enabled. Review the stored operation card. After restart, check connections, refresh saved parts and open the working file. For an external standalone part, use Make editable project copy first. Refresh the viewport after changes made in native SOLIDWORKS. See docs/local-setup.md, docs/solidworks.md and docs/validation-0.5-2026-12-06.md.

## Remaining scope

1. Assembly creation/mates/dependency-aware recovery, drawings/sheet metal, sweeps/mirrors/circular patterns/spherical cuts, guide-curve lofts, arbitrary sketch profiles, curved-face attachment, multi-body face-feature scope and referenced-part import remain open. Assembly display is read-only; nested/mirrored/virtual/lightweight cases remain unqualified. See docs/assemblies.md. Maker/Connected and other native versions remain unverified.
2. Native checks establish performed geometry/integrity results, not strength, manufacturability, full design intent or dice fairness. A synthetic millimetre STEP round trip/native addition/source-free reopen passed in 0.7; broader import formats, inch-authored inputs and complex STEP structures remain unqualified.
3. Persistent files/manifests are not an atomic native crash journal or cross-process writer lease. Retention, crash reconciliation and broader destruction-event races need work. FreeCAD checkpoint registration remains bridge-session-local.
4. Unknown outcomes block writes until restart/rebind and inspection. Started native operations cannot safely be force-stopped. Cancel and restore are separate actions.
5. FreeCAD addon autostart/reconnect qualification is incomplete; the legacy export directory is separate from project-specific SOLIDWORKS output.
6. Codex dynamic tools are experimental. Neutral history persists; direct thread reuse needs a known in-memory signature. Unknown protocol requests fail closed.
7. Voice, richer annotations, native sketch pictures, tracing/overlay comparison, FreeCAD embedded viewing, engineering/manufacturing profiles, more providers, project import/export and third-party plugins are planned. Images/PDF/STEP references and local attachments are implemented. SOLIDWORKS remains required as the running native engine; the 3D view is bounded display tessellation and refresh after external changes is explicit.
8. Native CAD/addons/runtime code are trusted, not OS-sandboxed. No arbitrary Python endpoint is exposed. FreeCAD needs a private plaintext token; desktop storage is encrypted.
9. Continuous monitoring, a complete runtime setup wizard, signed branding/updater and broad upgrade/uninstall coverage remain open. No owner source licence was selected.
