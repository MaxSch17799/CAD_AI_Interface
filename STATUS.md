# Project status — 5 December 2026

The first real Codex + FreeCAD reference workflow is working. This is a proof-of-concept desktop increment, not the complete production engineering platform in PROJECT_BRIEF.txt. Phase 0 research/architecture and Phase 1's FreeCAD reference acceptance are delivered; SOLIDWORKS read-only inspection now works, and broader MVP work remains open.

## Implemented

- Electron/React/TypeScript desktop app: secure preload/validated IPC, SQLite projects and provider-neutral context, model/effort choices, streaming, readable native validation, diagnostics, dark/light themes, compact/always-on-top modes and persisted bounds. Full live chat with four Plan first write approvals, Codex and FreeCAD passed; a scrolling/React cleanup crash found by that test was fixed and covered by an offline renderer regression.
- Canonical broker: strict arguments, capabilities, explicit immutable task binding, Ask only/Plan first/Automatic permissions, single-use write approvals, serialized execution, cancellation-before-admission and unknown-outcome write lock.
- Official Codex App Server: managed existing sign-in, discovery, streaming/final fallback, dynamic tools, thread signature checks, cancellation/timeouts/process errors. Unrelated shell/apps/plugins/hooks/browser/computer/MCP tools are disabled per CAD thread; unsupported approvals fail closed.
- Real FreeCAD bridge: authenticated loopback HTTP, GUI-thread dispatch, spreadsheet-driven constrained native sketches, Pad, four-hole Pocket, corner Fillet, editable length, independent BRep checks, native checkpoints, separate-document restore and STEP round-trip verification.
- Actual selection references and native feature inspection. Official MCP SDK server factory invokes the same broker callback; no standalone packaged MCP launcher yet.
- SOLIDWORKS persistent STA worker with typed installed interop: revision, document enumeration, native feature/error tree, solid-body volume/approximate bounds and selection references. Explicit session/document handles; modelling capabilities remain disabled. A separate native scratch test passed sketch/extrusion, depth edit, measured volumes and native save.
- Reference benchmark and recovery runners, unit/contract/security/transport tests, real Electron and provider smoke scripts, unsigned NSIS installer and complete continuation/setup/research documentation.

## Verification evidence

| Check                | Result and scope                                                                                                                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript and build | Passed                                                                                                                                                                                               |
| npm test             | 21 passed: broker/protocol mock contracts, SQLite reopen, real local HTTP client transport and official SDK in-memory MCP; no engine implied by these tests                                          |
| Python tests         | 12 passed: policies and actual HTTP authentication/origin/allowlist with a fake dispatcher                                                                                                           |
| Real Electron        | Development and packaged executable startup, isolated preload/no renderer Node, benchmark prompt, dark/light settings and screenshots passed                                                         |
| Real Codex           | Installed 0.162.0-alpha.17.2: managed auth, discovered models, stream/final response and real tool calls passed                                                                                      |
| Direct live FreeCAD  | 26.3: 100 × 80 × 5 mm plate, four Ø5.5 holes at 10 mm offsets, R5 corners; 120 mm length edit; both native sketches fully constrained; geometry/rebuild/STEP round trips passed                      |
| Real Codex + FreeCAD | Same six create/validate/export/edit/validate/export operations passed; independent checks outside the agent confirmed both states                                                                   |
| Live recovery        | Restored a distinct valid 100 mm copy; original remained valid at 120 mm. Editable FCStd copies preserved                                                                                            |
| Desktop + live CAD   | Matching encrypted token, addon installation in detected profile and native validation through real IPC/controller/broker passed                                                                     |
| SOLIDWORKS           | 2025 Student: typed dispatch fixes the PowerShell binding failure. Live inspection passed; separate scratch native create/edit/volume/save passed. Full mounting-plate acceptance is not implemented |
| Packaging            | Per-user NSIS install and desktop/Start Menu shortcuts qualified; executable startup passed. Uninstall/upgrade lifecycle still needs broad coverage                                                  |
| Audit                | Production dependencies: zero reported vulnerabilities. Development tooling: 11 moderate Electron Builder/transitive glob/minimatch advisories; high tar issues addressed by override                |

See docs/validation-2026-12-05.md for measurements, methods and reproduction. Seventeen geometric/native checks passed per state; structural strength was explicitly not evaluated. Raw reports/screenshots/native files/generated schemas are ignored artifacts, never represented as mock proof.

## Machine setup

User approved FreeCAD installation. The elevated installer exited before completion; the official portable 26.3 build was hash-verified and installed per user. The addon is installed under the detected v26-3 Mod directory, and the desktop has its matching encrypted token. The live test process and scratch documents remain available. See docs/local-setup.md for exact paths. Cloud processing remains disabled by default in the configured desktop project.

## Known limitations and remaining work

1. SOLIDWORKS inspection works through typed COM, without registration repair. UI modelling remains disabled. Next: review/adapt the MIT upstream modelling tools behind the broker; add mounting-plate geometry, native checkpoints, explicit document routing and verified exports. The scratch extrusion test is not mounting-plate acceptance. Maker/Connected remains unverified. Document handles are session-local; native destroy-event tracking and close/reopen race coverage are required before general editing.
2. Codex dynamic tools are experimental. Neutral context survives restart, but direct thread resume requires an in-memory known signature. Unknown protocol requests fail closed.
3. Native snapshots persist, but checkpoint registration is bridge-session-local. Restore opens a separate document and preserves the original. No crash manifest, retention manager or assembly reference backup yet.
4. FreeCAD addon restart/autostart still requires qualification; the first real run used the test macro. The installed addon is configured for the normal desktop export directory; the current test bridge uses ignored artifacts/freecad-exports.
5. Session IDs include a random bridge generation. Generic close/reopen native-document-name reuse needs stronger lifetime identity before broad user-document editing. Persistent face/edge references and late-result polling remain open.
6. Unknown native outcomes block further writes until restart/inspection; no automatic replay. Started native operations cannot safely be force-cancelled. Cancellation is independent of rollback.
7. CAD/addons/native documents are trusted and not OS-sandboxed. The addon needs a private plaintext token; the desktop copy is encrypted. No unrestricted Python endpoint exists.
8. Voice, images/PDF/DOCX inputs, annotation, actual embedded preview, general modelling, drawings/assemblies/sheet metal, manufacturing/engineering profiles, Claude/local models, project import/export/archive and third-party plugin loading are planned, not complete.
9. UI CAD launch buttons and a terminal-free desktop shortcut are installed. Connections refresh on demand; continuous reconnect monitoring and a comprehensive setup wizard remain open. The installer is unsigned, uses the Electron icon, and has no updater. The repository is connected to the owner's GitHub origin; no owner source licence was selected.

## Run and continue

Double-click the installed CAD Copilot desktop icon. For development, use npm.cmd ci then npm.cmd run dev, or npm.cmd run build and npm.cmd start. npm.cmd run package:win writes the installer under release/. CAD_COPILOT_DATA_DIR optionally overrides local storage. README.md and adapter guides contain setup details.

Next: qualify addon autostart/durable recovery, extend the working typed SOLIDWORKS connector with reviewed upstream modelling, expand native modelling/selection tests, then multimodal input and the complete MVP connection lifecycle. Keep every unsupported capability explicit.
