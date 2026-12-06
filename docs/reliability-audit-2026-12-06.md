# Reliability audit — 6 December 2026

Read-only review of installed 0.7.0 project/operation records, official managed Codex history metadata and repository `0a731cf`. No modelling prompt was replayed, no native document was edited, and no new provider generation was started for this audit. Private authentication files were not accessed. User databases/logs/model files remain local and uncommitted.

## Findings and confidence

### Inspection appears to restart AI: misleading shared state confirmed

`apps/desktop/main/controller.ts` sets the same global `busy` flag and task shape in `send` and `runTool`. The renderer bases the chat working pulse, elapsed time and footer on that state. `runTool` invokes the CAD broker directly; it does not call `provider.run`. Renderer inspection/viewport paths invoke this local tool path.

The reviewed post-build inspection sequence contains viewport, reference-inspection and measurement calls, followed by an inspection timeout. No subsequent assistant message is stored in that sequence. This supports a misleading activity indicator rather than a demonstrated background AI turn. There is no persisted `turn/start` origin/usage trace sufficient to prove every historic UI event, so add that instrumentation instead of treating the appearance as proof of generation.

### Native inspection can cause a worker disconnect: code and recorded sequence confirmed

`packages/cad-adapters/src/solidworks.ts` assigns `inspect_geometry` the default 20-second deadline, while viewport/other heavier operations receive 180 seconds and modelling receives 900 seconds. Timeout calls `stop`, clears pending requests and kills the STA worker. A newly started worker has no initialized driver until `probe` succeeds.

The recorded inspection failed with the adapter timeout; the next viewport failed with “Check connections first.” This is consistent with that exact lifecycle. It does not establish whether the original COM call was slow because of model complexity, a native dialog or another cause. The current message suggests dismissing a dialog without evidence that one exists.

Fix inspection scope/progress and lifecycle/reconnect handling. Simply extending every timeout would hide the failure and lengthen genuine hangs.

### Peli plan: two different failures, not one generic connection error

The first 88-operation proposal took approximately 10 minutes 35 seconds from its initiating message to plan creation. When approved, execution rejected a changed/ambiguous SOLIDWORKS process before geometry/checkpoint creation (`SESSION_CHANGED`). This guard protected the target; startup/rebinding/recovering an unstarted plan is missing.

A later retry created another 88-operation proposal. The build completed 53 operations, then stopped at the next face-based feature (`PLAN_STOPPED`): the requested planar +Z face was not at the supplied coordinate. The adapter returned completed-step information, retained partial geometry and a checkpoint. This failure needs staged/body-scoped geometric prechecks and recovery, rather than a larger provider time limit.

The latest managed retry turn metadata reports about 116 seconds and an interrupted status without a provider error. The application intentionally interrupts generation after storing a reviewable proposal. That status alone does not establish a connection fault. The older long planning turn is not available through the current project thread handle after target rebinding; its complete tool/usage breakdown was not reconstructed.

### Missing general decisions, ZIPs and workspace tools: confirmed capability gaps

The current persisted review cards represent concrete CAD plans. General design questions, source agreements and option selection have no equivalent persistent controller state. App Server requests other than supported dynamic tool calls fail closed. Native protocol question support is documented but not currently implemented here.

The reference service intentionally rejects archives. Projects receive a SQLite record on creation; reference/native directories arise when used. There is no general project document-editing service, calculation notebook or spreadsheet evaluator. Downloading and inspecting public images/PDF/STEP already works independently of a CAD target and should be retained.

### CAD selection and restart: confirmed design gap

`send` snapshots the target and capability list at turn start. With no binding, only reference/research tools are offered. The agent cannot establish a native target during that turn. A saved binding includes volatile session/document IDs; diagnostics does not automatically resolve a stable target intent. Manual launch support exists in `cad-launcher.ts`, but it is not a coordinated agent startup/readiness/rebind operation.

Add logical program/asset intent and controller-owned startup resolution while preserving immutable native task targets. Automatic selection must not follow the active document or redirect a partial write.

### Long planning: measurement gaps and efficiency risks confirmed; loop not proven

`ToolBroker` creates its operation log entry after awaiting the adapter, assigning that time to `startedAt`. Existing records therefore cannot be used as accurate native start times or durations. Reference calls lack equivalent persisted accounting; the provider ignores token-usage notifications. Tool-call IDs prevent duplicate IDs within a turn, but do not detect equivalent repeated calls with new IDs.

The context includes recent conversation and up to three full plans even on a known resumed thread. Image/PDF views are rerendered/delivered without a revision/view cache. These are plausible avoidable costs. Their contribution to the user's long Peli planning request cannot be quantified from the current logs. Do not claim a token saving percentage or infinite loop diagnosis.

## Immediate implementation gates

1. Task origin/phase and correct queued/start/end timing; native reads start zero AI turns.
2. Independent CAD lifecycle and bounded inspection; explicit reconnect and same-target read recovery.
3. Stable program/owned-target intent with exact unstarted-plan recovery and no partial-write replay.
4. Actual usage/call accounting and bounded repeat handling before broadening autonomous tools.

The detailed [engineering workbench implementation plan](engineering-workbench-plan.md) adds generic decisions, project archives/files, unit calculations/tables and staged native modelling in that order. This audit introduces no runtime fixes or new installed functionality.
