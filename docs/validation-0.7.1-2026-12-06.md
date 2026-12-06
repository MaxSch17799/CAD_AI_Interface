# 0.7.1 reliability validation — 6 December 2026

This increment implements the first inspection/activity fixes from the [workbench plan](engineering-workbench-plan.md). It does not complete the entire reliability program or add general question cards, archives, spreadsheets or CAD autostart.

## Automated and desktop checks

- TypeScript check and production build passed. Vite retains its existing large viewer chunk advisory; the viewer remains lazy-loaded.
- 51 TypeScript tests passed across thirteen files. New checks establish direct inspection/cancellation without provider generation/cancellation, task attribution, real start/completion timing, monotonic duration despite a wall-clock change, conservative unknown-write locking after an adapter exception, slow geometry inspection past twenty seconds and retained worker-loss causes without replay.
- 20 SOLIDWORKS Python tests passed, including bounded face/edge/dimension pages, preserved native indices after filtering, cancellation, stale/mid-read revision rejection, dimension-cache reuse/invalidation and cooperative preview budget/cancellation.
- 12 FreeCAD policy/HTTP tests passed. No new FreeCAD geometry capability is claimed.
- Real Electron startup/preload isolation/theme and review/keyboard/activity fixtures passed. The local-CAD fixture shows Inspecting CAD / AI idle and excludes an earlier AI run's progress from the current status. Those UI fixtures mock tool outcomes and do not establish native modelling support.

## Live native read-only acceptance

`scripts/test-solidworks-inspection-live.py` was run with the configured pywin32 runtime against the already-open case-like native part. It read two five-row pages each of faces, edges and dimensions. Each continuation used the returned update stamp/configuration; returned indices/names did not overlap across those pages. Dimension continuation reused its native inventory.

All six reads passed. Native title/path, update stamp, save flag, configuration and active-document title remained identical. Body volumes matched within relative tolerance `1e-12` / absolute `1e-15 m³`. An initial exact-float comparison failed on a roughly `2e-18 m³` numerical difference; the explicit tolerance corrects that measurement check rather than hiding a native revision change.

Observed per-page times: faces approximately 4.8/9.5 seconds, edges 25.8/26.5 seconds, dimensions 4.9/4.3 seconds. The edge readings demonstrate why the former twenty-second deadline was insufficient on this model. New geometry defaults use ten rows; larger explicit pages can still be slow and remain bounded by the native deadline.

No AI generation, native modelling operation, document opening/saving, checkpoint restore or source-file edit was performed by this read-only runner. Raw model names, paths and geometry remain local in ignored artifacts rather than in this report.

The final real Electron/preload/broker/SOLIDWORKS check passed on the same open case with isolated project data and cloud processing disabled: the preview returned its explicit time-budget limitation, the helper remained usable, ten native dimensions loaded, and **Load more dimensions** extended the list to twenty. There were zero prompts, zero geometry writes and no renderer errors. This verifies graceful preview failure plus continued inspection, not successful full rendering of that case.

## Packaging and preservation

The 0.7.1 NSIS package built and its per-user silent upgrade exited zero. The installed executable reports product version 0.7.1.0; installed startup reports application version 0.7.1 with the saved Codex/SOLIDWORKS connection. Packaged review/keyboard/local-activity fixtures passed. All four changed native helper files match source hashes in the installed resources.

A read-only SQLite backup was made before upgrading. After installed startup/diagnostics, all five project payloads and the saved preference payload matched their pre-upgrade hashes exactly. No consent, conversation, target binding or native plan was changed/replayed by the upgrade test. The desktop shortcut is retained.

## Remaining boundaries

Geometry inspection/validation now has a three-minute transport deadline. A genuinely blocked native call can still time out; the helper is disconnected while SOLIDWORKS remains open. The original cause is retained, session readiness is invalidated and a successful probe is required before further adapter work. There is no automatic new-session target rebind or write retry. A helper restart invalidates old document/selection handles.

An initial real-desktop check exposed a second performance limit: the case's full face/edge preview did not load within three minutes. The native viewer now emits body/face/edge progress and checks cancellation plus a ninety-second read budget between native calls. Reaching this budget returns a native `VIEW_TIME_LIMIT` without disconnecting the helper; dimension inspection remains available. A single blocked COM call still depends on the outer deadline. Progressive loading of large previews is pending; this patch does not claim the complex case now renders fully.

Faces/edges still describe the first solid body, now explicitly named in the result. General body-scoped native feature execution and staged recovery of the earlier partially completed case plan remain open. This patch did not replay or repair that user's modelling plan. Usage counters, durable dispatch receipts, generic decision cards, ZIP extraction, calculations/tables and automatic CAD lifecycle recovery remain implementation-plan work.
