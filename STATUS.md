# Project status - 5 December 2026

Version 0.3.0 adds real SOLIDWORKS modelling and a project-oriented workflow to the existing Codex + FreeCAD reference implementation. This is a working development increment, not the complete universal engineering platform in PROJECT_BRIEF.txt.

## Implemented

- Electron/React/TypeScript desktop app with secure preload/validated IPC, local SQLite projects, explicit cloud consent, official Codex sign-in, model/effort choices, streaming, themes, compact/always-on-top and persisted window bounds.
- Project create/name/rename/archive/restore, with history, CAD context, files and consent retained. Archived projects cannot initiate tasks through main-process APIs.
- Clickable CAD applications, capability descriptions and an explicit application/document target above each request. Explicit SOLIDWORKS prompts are blocked while FreeCAD is selected. Model details separates native features/measurements/checks from Connections/setup.
- Canonical broker: strict arguments, immutable task/session/document binding, Ask only/Plan first/Automatic permissions, one approval per complete native feature plan, serialized execution, cancellation and uncertain-outcome write lock.
- Official Codex App Server dynamic tools and native auth. Unrelated shell/apps/plugins/hooks/browser/computer/MCP tools are disabled for CAD threads. Safe Markdown and paragraph separation between assistant items.
- FreeCAD: authenticated GUI-thread dispatch; constrained spreadsheet-driven mounting plate, Pad/Pocket/Fillet, length edit, independent BRep validation, native snapshots, separate-copy restore and STEP round trips.
- SOLIDWORKS: private Python/pywin32 STA worker using pinned MIT library source; new native parts and bounded plans for boxes/cylinders/discs/profiles/holes/pockets/fillets/chamfers/shells/dimensions/patterns. Only project-owned parts accept edits. Native-file ownership manifests survive connection restart.
- SOLIDWORKS native model/selection/face/edge/dimension/mass inspection, checkpoint/restore, native copy save and STEP output. New builds automatically save native files; later modifications remain dirty until a save action. Missing Python runtime falls back to typed C# inspection.
- Native feature progress, between-feature cancellation, same-worker request result caching and project-bound file outputs. Checkpoints precede modifications; failures stop with partial state retained.
- Per-user Windows installer, desktop/Start Menu shortcuts and CAD launch buttons. GitHub origin/main configured and pushed.

## Verification

| Check                            | Result and scope                                                                                                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript / production build    | Passed                                                                                                                                                                                                        |
| TypeScript tests                 | 24 passed across seven files: broker, protocol, transport, SQLite and project/schema contracts                                                                                                                |
| Python tests                     | 12 passed: FreeCAD policy/authentication/HTTP transport using a fake native dispatcher                                                                                                                        |
| Desktop UI                       | Real Electron startup/security/theme/stream regression and clickable target/project lifecycle/safe Markdown tests passed                                                                                      |
| Codex + SOLIDWORKS               | Full real desktop chat passed one approved 44-step plan: 20 mm die, R1.5 edges, 21 cylindrical recesses and 0.15 mm chamfers; saved native SLDPRT                                                             |
| Independent native dice reads    | 20 x 20 x 20 mm, volume 7769.734281382006 mm3, one solid, Check2 zero, zero feature errors, all sketches fully defined; 66 native feature-tree entries                                                        |
| Native recovery boundaries       | Passed duplicate request without duplicate creation, ownership after worker restart, cross-project/stale-session rejection, cancellation before next feature, separate-copy restore and original preservation |
| Direct native SOLIDWORKS         | General block/fillet and complete dice creation/STEP file output passed; STEP geometric round trip not evaluated                                                                                              |
| FreeCAD prior live qualification | Real Codex 100/120 mm plates, actual native dimensions/constraints, STEP round trips and separate-copy recovery passed                                                                                        |
| Packaging                        | v0.3 NSIS upgrade exited zero; packaged startup/native inspection and installed startup with saved Codex, FreeCAD and SOLIDWORKS connections passed                                                           |

The first full SOLIDWORKS chat exposed a five-minute transport limit near feature 42/44. It reported OUTCOME_UNKNOWN and did not replay. The feature-plan deadline was extended to 15 minutes; the complete chat then passed. Contract/mock tests do not establish native support. See docs/validation-2026-12-05.md for evidence and reproduction.

## Machine setup

FreeCAD 26.3 official hash-verified portable installation and configured addon/token are available. SOLIDWORKS 2025 Student revision 33.3.0 is running with a configured part template. Its separate per-user Python/pywin32 runtime is installed; the app packages the pinned MIT library and licence. Native engines are not bundled. Default project cloud consent is false. See docs/local-setup.md and adapter guides.

## Remaining scope

1. Broader native feature combinations, arbitrary external-part editing, assemblies/drawings/sheet metal, spherical dimples and robust persistent face references remain open. General destruction-event/close-reopen races need more coverage. Maker/Connected is unverified.
2. Validation establishes performed geometry/native checks, not all design intent, fair dice balance, manufacturing suitability or strength. SOLIDWORKS STEP geometric re-import remains open.
3. Checkpoint files persist but registration is connection-local. Durable crash recovery, retention and referenced assemblies need implementation. Saved-part ownership resume is not a native crash transaction journal.
4. Unknown outcomes block writes until restart/rebind and inspection. Started native operations cannot safely be force-stopped. Cancel and restore are separate actions.
5. FreeCAD addon autostart/reconnect qualification is incomplete; the current live test bridge used a macro. Its legacy export directory is separate from project-specific SOLIDWORKS outputs.
6. Codex dynamic tools are experimental. Neutral history persists; direct thread reuse requires a known in-memory signature. Unknown protocol requests fail closed.
7. Voice, attachments, annotations, embedded 3D preview, engineering/manufacturing profiles, more providers, project import/export and third-party plugin loading are planned.
8. Native CAD/addons/runtime code are trusted, not OS-sandboxed. No arbitrary Python endpoint is exposed. The FreeCAD addon needs a private plaintext token; desktop storage is encrypted.
9. Continuous monitoring, a complete runtime setup wizard, signed branding/updater and broad upgrade/uninstall coverage remain open. No owner source licence was selected.

## Run

Double-click CAD Copilot on the desktop. Development: npm.cmd ci, then npm.cmd run dev. Production source build: npm.cmd run build then npm.cmd start. npm.cmd run package:win writes the NSIS installer to release/. CAD_COPILOT_DATA_DIR overrides local storage for isolated acceptance runs.
