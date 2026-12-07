# Version 0.8 validation — 7 December 2026

This increment delivers the bounded engineering workbench and reliability foundation in the [implementation plan](engineering-workbench-plan.md). It does not complete reference-guided reconstruction or assembly editing. User modelling requests were not replayed. Native writes used isolated synthetic parts; the existing partial Peli model was inspected read-only.

## Automated and desktop checks

| Check | Result and scope |
| --- | --- |
| TypeScript / production build | `npm run check` and `npm run build` passed |
| TypeScript suite | 83 tests across 21 files passed |
| SOLIDWORKS Python suite | 23 tests passed |
| FreeCAD Python suite | 12 policy/HTTP tests passed; no new native geometry qualification |
| Real Electron workbench | Document revisions, tab-preserved drafts, expanded editor, unit table edits/recalculation, stale-result removal, XLSX export/reimport, calculation worker, ZIP inspection/extraction/indexing and question buttons passed; zero AI prompts/CAD writes/page errors |
| Real Electron regression | Startup, preload isolation, theme changes, streaming fixture, Enter/Shift+Enter/IME, protected busy drafts, elapsed/animated latest activity and approval/change/decline controls passed |
| Actual Codex workbench | One fixture choice answered B, scalar result 25, table area 50 mm² and Markdown notes; three persisted documents; usage reported 15,645 tokens; zero CAD/network tool calls |

Service tests cover stale text revisions, hash changes, parent junctions, archive traversal/Windows aliases/collisions/special entries/CRC and expansion limits, idempotent provenance indexing, forbidden calculator syntax/nonfinite quantities, dependency cycles/missing inputs/ranges/lazy IF/literals, XLSX source/formula intent, agreement invalidation/receipts, persisted question continuation, native default/startup coordination, verified target identity, pre-dispatch receipts and recovery. Recovery tests retain an unknown outcome after explicit abandonment and prevent that acknowledgement from clearing another unresolved receipt. Protocol tests reuse duplicate dynamic/native-question IDs and attribute usage snapshots to the current turn.

Early full-suite runs exposed cold worker startup failures. The release already used a bundled math runtime; development and tests now prepare/use that same runtime. Workbook initialization now has its own 15-second deadline, separate from five-second parsing; math evaluation remains bounded separately from initialization. Two concurrent test workers avoid excessive cold-module I/O. Tests require actual validation errors rather than accepting timeouts as evidence of safe expression rejection. The final complete suite passed after these corrections. An initial desktop test also exposed an admission race during startup diagnostics; probes now coalesce, and settings visibly remain locked during a task.

## Native SOLIDWORKS acceptance

`scripts/test-solidworks-body-scope-live.py` created two separate 10 × 10 × 10 mm bodies in its own project. It verified:

- An unscoped edit of multiple bodies is rejected.
- A support point outside the named body's trimmed face is rejected.
- An oversized scoped cut affecting another body is rejected and its new feature rolled back.
- Two subsequent holes in the second body remove 10.210176124166878 mm³, matching 3.25π within the declared tolerance; the first body stays unchanged. Native body-name changes are followed within the plan.
- The already-open user's part retains its update stamp and unsaved state. Synthetic fixture cleanup saves/closes only its own verified test path.

`scripts/test-solidworks-lease-live.py` held the native-PID mutex in one process. A separate helper returned `CAD_BUSY` before probe admission; a read probe succeeded after release. No native write was made. Unit tests cover acquired/abandoned/busy/failing lock outcomes and handle cleanup. Parent-EOF cancellation is implemented at between-operation/feature boundaries; a blocked COM call cannot be force-stopped, and process-death/native-server races remain outside the transaction guarantees.

The actual desktop loaded the existing Peli model through the lightweight whole-part mesh and paged native dimensions from ten to twenty. Its isolated project had zero messages, cloud consent false and only viewport/inspection operations. A separate direct native read fetched two five-dimension pages in approximately 3.05/1.88 seconds; native model identity/update stamp/save flag/configuration, active document and body volumes were preserved. Detailed topology can still exceed its read budget; the lightweight preview has no exact face/edge picks or per-body visibility.

## Manufacturer references

The current public Pelican downloads page was captured read-only. The adapter extracted 3,613 characters of terms and verified the exact listed 1607 STEP download. No real manufacturer agreement was accepted or gated CAD file downloaded for testing. Synthetic sources qualify acceptance, changed-term rejection, declined/changed choices, dispatch receipts and one-action continuation. Other interactive forms, accounts and CAPTCHAs need explicit support.

## Release and preservation

`npm run package:win` completed successfully. The 0.8.0 NSIS per-user upgrade exited zero, and the installed executable reports product version 0.8.0.0. The installed archive matches the qualified unpacked package; all five changed native helper files match source hashes. The retained desktop shortcut targets the installed executable.

The packaged workbench, approval/keyboard/activity and startup/preload/theme/stream runners passed. The installed application also opened visibly on normal user data with a minimal Windows PATH, reporting 0.8.0 and authenticated Codex plus connected SOLIDWORKS. Both CAD sessions were connected in that final check; FreeCAD autostart itself was not tested. No AI prompt was sent by installed startup.

A read-only SQLite backup was created before upgrading. All five project payloads and saved preferences matched exactly after installed startup and diagnostics; no identity migration was needed in that check. Consent, conversations, native plans and operations were preserved. The backup stays local under ignored artifacts. No credentials, project databases, user CAD files or generated test artifacts are committed.

Installer SHA-256: `a89855e7f016e22ea993255e83895e81c906f25b588f8cfd7bc4cede6c99a887`.

The dependency audit recorded 16 moderate advisories, zero high and zero critical. These include builder tooling and ExcelJS's transitive archive/glob/UUID chain. They remain dependency-maintenance work; no forced major-version downgrade was applied to hide the report.

## Remaining boundaries

SOLIDWORKS 2025 Student 33.3.0 is the live native engine used here. Stopped-process launch is covered by lifecycle fixtures; the existing process with the user's unsaved model was retained instead of closed to test that path. FreeCAD addon autostart remains unqualified. The helper mutex coordinates CAD Copilot processes, not other plugins or the native UI. Dispatch receipts are not per-feature crash transactions, and interrupted operations are never automatically replayed.

Tables implement the declared scalar/unit/same-sheet subset, not full Excel semantics. App exports preserve formulas as text plus checked intent metadata; imported cached values are discarded. Quantity labels do not convert bare inputs. ZIP payload publication and reference indexing are distinct transactions, with visible indexing errors and idempotent retry.

Observed provider token thresholds can overshoot between updates and do not price or bound every hosted search operation. The active-processing limit excludes accepted tool/question waits. No claim is made that every long model turn is a loop.

Full staged specifications, native sketch pictures/overlays, richer native features, broader multi-body face editing and articulated assemblies/mates/dependency recovery remain open. No geometry, structural or manufacturing result beyond the recorded checks is claimed.
