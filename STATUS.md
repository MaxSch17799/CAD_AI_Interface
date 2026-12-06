# Project status - 6 December 2026

Version 0.4.0 adds concrete approval/revision controls, observable activity, persistent SOLIDWORKS file recovery, practical independent-part editing and the first broader modelling tools. This is a working development increment, not the complete universal engineering platform in PROJECT_BRIEF.txt.

## Implemented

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
- Per-user installer with desktop/Start Menu shortcuts, CAD launch buttons and GitHub origin/main.

## Verification

| Check                               | Result and scope                                                                                                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript / production build       | Passed                                                                                                                                                                                  |
| TypeScript tests                    | 32 passed across nine files, including exact plan review, watchdog and strict shape boundaries                                                                                          |
| Python tests                        | 12 FreeCAD policy/HTTP tests and five SOLIDWORKS asset repository tests passed                                                                                                          |
| Desktop UI                          | Real Electron startup/security/theme/stream, project lifecycle/safe Markdown and review/keyboard/activity fixtures passed                                                               |
| Real Codex + desktop + SOLIDWORKS   | Stored proposal without writes, request changes, one approval, exactly one revised 30 x 20 x 10 mm R1 block build and saved-parts library passed                                        |
| Native project lifecycle            | Unsaved 25 mm checkpoint, 30 mm save/revision, worker restart/open, persistent restore/original preservation, stale-plan rejection and independently imported 35 mm edit passed         |
| Actual disk reopen / selection      | Clean synthetic part closed/reopened, saved dimensions measured, captured native edge filleted and stale selector rejected without volume change                                        |
| Broader native shapes               | Solid cylinder/ring revolves and circle/polygon lofts passed volume/bounds/native checks and save/close/reopen. Loft relative volume tolerance 0.01%; revolves 0.0001%                  |
| Native recovery boundaries          | Replay cache, ownership after restart, cross-project/stale-session guards, cancellation before next feature and distinct restore passed                                                 |
| Prior qualified reference workflows | Real FreeCAD 100/120 mm plates with STEP round trips; real SOLIDWORKS 44-step cylindrical-pip dice with native checks. Not rerun in full for 0.4                                        |
| Packaging                           | 0.4 NSIS upgrade exited zero; packaged real Codex/native review workflow, installed visible startup, saved Codex/FreeCAD/SOLIDWORKS connections and desktop/Start Menu shortcuts passed |

The actual Beetle body turn stopped at the former app-level ten-minute wall limit; no body build was recorded and no request was replayed. A later test separately hit the account usage limit. The corrected review flow passed after quota returned. Simulated twenty-minute CAD/approval waits verify watchdog behavior; this is not a twenty-minute real model run. See docs/validation-2026-12-06.md and the prior validation report.

## Machine setup and use

FreeCAD 26.3 official hash-verified portable installation and configured addon/token are available. SOLIDWORKS 2025 Student revision 33.3.0 has a configured part template and separate per-user Python/pywin32 runtime. Native engines are not bundled. Default project cloud consent is false.

Double-click CAD Copilot on the desktop. Select the CAD application and exact document (or Create a new part), enable project cloud processing, send a request and review its card. After restart, check connections, refresh saved parts and open the working file. For an external standalone part, use Make editable project copy first. See docs/local-setup.md and docs/solidworks.md.

## Remaining scope

1. Assemblies/drawings/sheet metal, sweeps/mirrors/circular patterns/spherical cuts, guide-curve lofts, persistent face/component editing and referenced-part import remain open. See docs/assemblies.md. Maker/Connected and other native versions remain unverified.
2. Native checks establish performed geometry/integrity results, not strength, manufacturability, full design intent or dice fairness. SOLIDWORKS STEP geometric re-import remains open.
3. Persistent files/manifests are not an atomic native crash journal or cross-process writer lease. Retention, crash reconciliation and broader destruction-event races need work. FreeCAD checkpoint registration remains bridge-session-local.
4. Unknown outcomes block writes until restart/rebind and inspection. Started native operations cannot safely be force-stopped. Cancel and restore are separate actions.
5. FreeCAD addon autostart/reconnect qualification is incomplete; the legacy export directory is separate from project-specific SOLIDWORKS output.
6. Codex dynamic tools are experimental. Neutral history persists; direct thread reuse needs a known in-memory signature. Unknown protocol requests fail closed.
7. Voice, attachments, annotations, embedded 3D preview, engineering/manufacturing profiles, more providers, project import/export and third-party plugins are planned.
8. Native CAD/addons/runtime code are trusted, not OS-sandboxed. No arbitrary Python endpoint is exposed. FreeCAD needs a private plaintext token; desktop storage is encrypted.
9. Continuous monitoring, a complete runtime setup wizard, signed branding/updater and broad upgrade/uninstall coverage remain open. No owner source licence was selected.
