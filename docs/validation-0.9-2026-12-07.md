# 0.9 staged modelling validation — 7 December 2026

This increment qualifies bounded staged SOLIDWORKS **part** workflows. It does not qualify assembly editing, arbitrary photo reconstruction, native sketch pictures or manufacturing analysis. The user's Peli request was not replayed.

| Check | Evidence |
| --- | --- |
| TypeScript and production build | `npm.cmd run check`, `npm.cmd test`, `npm.cmd run build`: passed; 104 tests across 23 files |
| Python bridges | 25 SOLIDWORKS and 12 FreeCAD tests passed; configuration/revision preconditions added |
| Stage runner/controller | Complete proposal before writes; single approval; stage-bound duplicate Continue; immutable commands/checks/target; revision/config/model changes; checkpoint/write/check/save failure separation; unknown outcome; dirty/invalid saved results; restart interruption; no failed-stage replay |
| XLSX | Blank trailing rows/cells preserve intent/units; numeric/text/boolean/zero and formula/literal sources remain distinct; edited visible cells/appended data discard stale metadata; cached Excel formula values ignored |
| Renderer/preload | Real Electron stage approval/Continue/changes; stage index crosses IPC; saved checks; changed-target disable; failed stage has no replay control. Review/Enter/Shift+Enter/IME/activity and startup/security/theme fixtures passed |
| Live Codex + controller + broker + SOLIDWORKS | Codex supplied the exact bounded stage proposal with **zero native operations before review**. One approval and two explicit continuations completed and saved three milestones; no additional AI turn was needed |
| Native geometry | Blank 100 × 80 × 5 mm: 40,000 mm³. Ø10 × 2 mm blind hole: 40,000 − 50π mm³. Separate Ø6 through hole: 40,000 − 95π mm³ (39,701.5486979 mm³). Each stage passed native body/feature checks and absolute volume tolerance 0.01 mm³; blank bounds tolerance 0.001 mm |
| Native guards and preservation | Wrong configuration rejected with `PLAN_STALE` before a feature; delayed duplicate Continue rejected. Only the clean saved synthetic fixture was closed. Existing documents' titles/paths/update stamps/save flags matched before/after, and original active document was restored |

The live Codex turn reported 14,733 total tokens (14,392 input, 341 output). This is one controlled proposal test, not a latency/cost benchmark or evidence that every complex user design can be built. Independent local native execution checks followed approval.

Reproduce the live synthetic qualification with one running SOLIDWORKS instance:

```powershell
$env:CAD_COPILOT_LIVE_CODEX = '1'
npx.cmd tsx scripts/test-staged-native-live.ts
```

Without that flag the same native/controller fixture uses a deterministic proposal provider. `stage-native-guard.py` checks existing documents and closes only the known clean generated path. Test reports, synthetic CAD files, databases and screenshots stay under ignored `artifacts/` or temporary directories.

The reviewed no-pause policy also passed three consecutive native stages without another approval or AI turn. Regression tests cover revision advancement for new and existing parts.

The final per-user NSIS installer exited zero. Installed executable, app archive, `model_worker.py` and `revision_guard.py` hashes matched the final unpacked build/source. All five project payloads and preferences matched the pre-0.9 SQLite backup exactly. Packaged workbench/XLSX/ZIP/question, stage-review, review/keyboard/activity and startup/security/theme fixtures passed. Installer SHA-256: `43ABA5F202B5934FD34617F3B64BD76421F1481EBBD380E29B2E6F30A819CA47`.

The first release candidate's review caught a stale revision between consecutive stages; the final build advances the verified identity after every native save. Two targeted regressions and the live consecutive run verify that correction.


The final packaged desktop also passed an end-to-end live Codex test using the real composer and Approve/Continue buttons. Two native stages were checked and saved; between milestones the generated plate rendered in the embedded WebGL view. No native writes occurred before review, and original native documents matched afterward. The installed 0.9 executable then opened with minimal PATH, saved Codex/native connections and the retained catalogue preview; project consent and all five database payloads/preferences remained exact.

The UI qualification initially used an incorrect apostrophe in its consent locator and then an unreliable asynchronous page wait. Both harness errors were corrected before qualification passed; neither failure dispatched CAD writes. The final harness polls main-process project state explicitly.
