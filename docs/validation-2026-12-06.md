# Version 0.4 validation - 6 December 2026

Native qualification uses the installed SOLIDWORKS 2025 Student revision 33.3.0 and synthetic test projects. Native mutation runners are serialized. User projects and source parts are not used as mutation fixtures. Raw reports, screenshots, native files and isolated app profiles remain ignored artifacts.

## Approval, chat and timeout correction

`scripts/smoke-plan-chat-live.mjs` passed real Codex + Electron + native SOLIDWORKS: proposed a stored 20 mm block plan without writes, requested a 30 mm width before execution, revoked the old plan and approved the replacement once. Exactly one native build created the measured 30 x 20 x 10 mm part with R1 edges, passed native checks and appeared in the saved-parts library. The proposal pauses the provider turn; approval does not start another model turn.

`scripts/smoke-review-ui.mjs` passed real Electron/preload with mocked controller responses: Enter/Shift+Enter, IME handling, busy draft preservation, computed pulse animation, elapsed clock, latest observable activity and review decisions/feedback. This UI fixture alone does not establish CAD support. Standard desktop security/theme/stream and project rename/archive/restore regressions also passed.

The actual recorded Beetle body request reached the app's fixed ten-minute wall timer. No body build result was recorded; it was not replayed. A later live acceptance attempt independently hit the account's five-hour usage limit. After the account became available, the real review workflow passed. These are separate causes.

The replacement monotonic watchdog pauses inactivity and active-processing budgets for accepted/queued CAD tools and approval waits. Deterministic clock tests simulate twenty minutes of blocked CAD/approval time without expiring; a provider integration test does the same. Active-budget, cancellation and stale timer behavior are covered. This is simulated long-duration coverage, not a twenty-minute real model run. Native transport timeouts and unknown-outcome locks remain separate.

## Native project lifecycle and existing-part edits

- `test-solidworks-project-live.ts`: native 20 mm block, unsaved depth edit to 25 mm, checkpoint, edit to 30 mm, immutable revision plus working save, worker restart/open, persistent 25 mm recovery into a new document while the original stays 30 mm. A changed update stamp rejects an approved edit. Independent import to another project, edit to 35 mm and unchanged source disk SHA-256 passed.
- `test-solidworks-reopen-selection-live.py`: closes only its own clean saved test part, actually reopens it from disk, measures 20 x 20 x 30 mm, captures a real native edge through GetPersistReference3, fillets that exact edge and rejects reusing the stale selector without changing volume.
- Existing native boundary/general runners passed with the new worker: duplicate request caching, ownership after restart, cross-project and stale-session rejection, cancellation before the next feature, distinct restore/original preservation, native block and fillet.

Persistent assets use atomic JSON manifests, stable model/asset IDs, relative paths and immutable file hashes. Five pure-Python repository tests cover restart/integrity, independent paths/hardlinks, cross-project IDs, missing snapshots and failed manifest replacement. They do not prove OS confinement against a hostile same-user process, atomic native crash rollback or cross-process writer coordination.

## Broader shapes

`scripts/test-solidworks-shapes-live.py` checks a revolved solid cylinder, revolved hollow ring, circular frustum loft and polygon taper loft. It compares native volume to analytic expectations, measures bounds, requires native body/feature/sketch checks and saves/closes/reopens each synthetic part. Revolves use a relative volume tolerance of 1e-6; native lofts use 1e-4 (0.01%). A first tighter loft comparison exposed a 0.0036% difference from the ideal frustum, so loft accuracy is reported with its explicit tolerance rather than exactness.

Guide curves, sweeps, spherical cuts, general face references, assemblies and referenced-part import remain unavailable. Native geometry checks do not prove engineering function, strength or manufacturing suitability. FreeCAD's previous live qualification is retained; its unchanged policy/HTTP tests are regression checks, not a fresh native geometry rerun.

## Automated and packaging checks

TypeScript, 32 unit tests across nine files, the production build, twelve FreeCAD Python policy/HTTP tests and five SOLIDWORKS repository tests passed. Python compilation passed for the changed bridge and native acceptance runners.

The final packaged executable passed startup/security/theme/stream acceptance and the real Codex/native proposal-revision-approval workflow. Packaged bridge source SHA-256 values match source. The 0.4.0 per-user NSIS upgrade exited zero. Installed startup opened visibly and found the existing authenticated Codex account plus ready FreeCAD and SOLIDWORKS connections. Desktop and Start Menu shortcut targets were verified. All three existing project database records and saved preferences matched the pre-upgrade backup exactly; no consent was changed. Broad uninstall/upgrade-matrix and code-signing work remains open.
