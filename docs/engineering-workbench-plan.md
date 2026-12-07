# Engineering workbench and reliability implementation plan

Updated 7 December 2026 for 0.9. Audited baseline: 0.7.0 / `0a731cf`; the original requirements below remain the full plan. Version 0.8 implemented bounded workbench services and substantial reliability/lifecycle work. Version 0.9 adds the first reviewed native stage executor: geometry checks and native save after every bounded part stage, explicit milestone continuation, immutable authorization and no replay after failure. Three stages passed through live Codex and SOLIDWORKS on a synthetic fixture. Advanced reference-guided features and assemblies remain open; no user Peli build was replayed.

| Workstream | Delivered through 0.9 | Remaining qualification/scope |
| --- | --- | --- |
| R1 | Separate AI/CAD/workspace tasks; serialized diagnostics and native-PID helper lease; parent-disconnect cancellation; pre-dispatch/outcome receipts; usage and tool/repeat/token/time guards; compact resumed context and turn-local vision reuse | Per-feature crash transactions, cost attribution for every upstream activity, broader native failure races and retention |
| R2 | SOLIDWORKS default/explicit preference; one bounded startup admission; owned-model read reconnection by unique identity; exact unstarted new-part approval continuation | Existing-document approval migration remains conservative; unsaved/unverified targets require selection/copy; stopped-process startup and FreeCAD autostart need broader live qualification |
| R3 | Persisted general/native-protocol questions; single answers; restart continuation; exact Pelican terms/file receipts and executor | No real agreement accepted during testing; other authenticated/interactive gates need separate adapters |
| R4 | Immediate folders; immutable bounded text revisions; ZIP inventory/CRC/size/path checks; retained batch payloads and idempotent reference indexing | Indexing is a separate transaction; broader file formats, search/retention and project export remain future work |
| R5 | Scalar/unit worker; editable table graph, ranges/aggregates/lazy conditionals, staleness/cycles/literals; source-preserving XLSX I/O and metadata round trips | Full Excel semantics, named/cross-sheet ranges, rich report dependencies and broader quantity/display editing remain outside the declared subset |
| R6 | Lightweight native preview; body inventory; named-body/trimmed-face/collateral guards; 0.9 bounded SOLIDWORKS part stage executor with reviewed checks, saved milestones and failure/restart handling | Richer design-spec/dependency execution, images on planes/overlays, richer native features, broad multi-body finishing and articulated assemblies/mates/dependency recovery |

## Intended experience

An engineer describes an outcome in a project. The assistant gathers references, extracts downloaded archives, reads drawings, records assumptions, calculates dimensions, maintains tables/documents, and prepares native CAD changes. The engineer can review decisions and geometry in CAD Copilot. SOLIDWORKS supplies the native modelling engine and can be started when needed.

A normal request should not depend on remembering to select an application or manually unzip a manufacturer download. Genuine design choices use an inline question with useful options. Native edits retain the existing concrete review/permission flow. Research, local inspection, calculations and routine project-file creation should not introduce repetitive approval questions.

The immediate priority is dependable execution and understandable status. More native feature types follow that foundation.

## What the investigation established

The [reliability audit](reliability-audit-2026-12-06.md) distinguishes observed failures, code defects and remaining uncertainty. In particular:

| Symptom | Evidence | Required change |
| --- | --- | --- |
| Inspection looks as if AI starts thinking | Local `runTool` and provider `send` share `busy`/`task`; the inspection path does not call `provider.run` | Separate activity origin and phase; prove inspection starts zero model turns |
| Inspection disconnects SOLIDWORKS | `inspect_geometry` has a 20-second deadline; expiry kills the worker; a following viewport request needs a new probe | Bounded inspection, progress, lifecycle coordination and read-only recovery |
| Empty/stale target stops native work | A turn snapshots its binding/tool catalog before running; persisted session IDs become stale after restart | Stable target intent, defaults, native startup and verified fresh binding |
| Downloaded CAD ZIP cannot be used | Archives are deliberately rejected by the current reference service | Project-owned archive inventory/extraction tools |
| Agreement/question stays in prose | Existing persisted cards cover concrete CAD plans; general questions are not controller-owned | General persisted question cards, explicit decisions and action-specific continuation |
| Long planning is difficult to assess | Tool/usage accounting is incomplete; operation `startedAt` is recorded after execution | Correct timing, actual provider usage, call budgets and cache/repeat controls |
| Peli build stops partway through | Retry completed 53 of 88 operations, then failed to find a planar face at the proposed coordinate; checkpoint retained | Staged modelling, body/reference scope, prechecks and measured verification |

There is no evidence sufficient to call the long Peli planning turn an infinite loop. There is also no evidence of a new AI turn during the later inspection sequence. Both must become directly observable rather than inferred from a pulse or elapsed time.

## Delivery order

Each increment must be independently reviewable and pass its stated exit checks. Version numbers can be assigned at packaging time; they are not delivery-time promises.

| Increment | Engineer-visible outcome | Main dependency |
| --- | --- | --- |
| R1 — Activity and execution accounting | Clear AI / CAD read / CAD write / download / calculation / waiting states, measured usage and repeated-call protection | Shared task/event and durable operation identities |
| R2 — CAD startup and recovery | SOLIDWORKS default, automatic attach/start, saved-target reopening, recoverable unstarted plans | R1; stable logical target separate from live session |
| R3 — Conversation decisions | Yes / No / options / changes cards; exact download-agreement consent; one continuation | R1 operation journal; download executor integrated with R4 assets |
| R4 — Project files and archives | Immediate workspace folder, file/document tools, automatic useful ZIP extraction | Durable asset/version/commit boundaries; R3 for gated sources |
| R5 — Calculations and tables | Unit-aware notebook, editable engineering tables, XLSX/CSV reading and export | R4 assets, quantity semantics and dependency invalidation |
| R6 — Reference-guided native modelling | Smaller validated stages, body-scoped features, reference overlays, bounded correction; then assembly edits | R1/R2 and qualified native feature additions |

R1 and the inspection portion of R2 are the first release gate. Bring forward R6's body-scoped face resolution/staged verification for the actual Peli build failure before expanding autonomous native writes. Extract R4's asset/path/staging foundation before implementing R3's gated-download executor. R3/R4 then form the next end-to-end manufacturer-download slice. R5 should not hold up ZIP support; its quantity core can support native checks before the table UI exists. Neutral workbench tools remain independent of CAD availability.

## R1: activity, observability and efficient turns

Replace the ambiguous activity representation with a typed task origin (`user_prompt`, `model_inspection`, `viewport_refresh`, `measurement`, `plan_execution`, `connection_check`) and a current phase. Keep independent provider, CAD and request states. A local viewport refresh displays “Reading SOLIDWORKS geometry”; an AI turn displays its actual public activity. An old planning message must not label a new CAD inspection.

The main-process run journal records project/run/operation IDs, initiating UI action, queued/start/completion times, monotonic duration, tool name, argument fingerprint, outcome and recovery state. Persist native intent before dispatch and completion after acknowledgement, with per-step receipts/checkpoints/resulting native references. Dispatched work without a receipt is unknown, not unstarted. Record reference/download/calculation calls as well as CAD calls. Diagnostic text is classified and sanitized; do not persist image bytes, authentication data or private reasoning.

Use the documented App Server `thread/tokenUsage/updated` event for input/cached/output/reasoning counters when supplied, with thread/turn attribution. Deduplicate cumulative snapshots rather than summing every notification. Show “unavailable” when absent. Subscription token totals are not a dollar invoice. Native protocol questions can be mapped to the same application question service after compatibility checks. These are supported protocol facilities, not features currently handled by our provider: [official OpenAI App Server documentation](https://learn.chatgpt.com/docs/app-server).

Add controller/provider safeguards around the existing Codex loop:

- Normalize and fingerprint tool requests using asset hash, page/crop, arguments and native revision. Reuse unchanged read results and rendered reference images. Writes use operation IDs and outcome journals rather than result caching as a substitute for execution safety.
- Detect repeated identical failures/no-progress requests, including different provider call IDs. Start with a configurable three-repeat stop and an actionable status; legitimate changed inputs/revisions reset the comparison. A useful successful read may be cached, rather than counted as a failure loop.
- Add configurable tool-call and processing budgets. Preserve the checkpoint/plan and offer Continue when a budget is reached. Waiting for the engineer or an accepted native operation does not burn the AI-processing clock. Keep the existing inactivity watchdog distinct from native timeouts and account quota errors.
- Send incremental context on a known resumed thread. On a new thread, send a compact handover once. Refer to full plans and assets by ID/version instead of repeatedly including three complete plans and duplicate chat history.
- Offer a balanced routine-planning preset using the model's advertised choices. Preserve explicit user model/effort choices. Larger reasoning budgets should be visible choices for difficult design tasks, not a hidden default.

Exit checks: inspect/measure/refresh/reconnect starts zero `turn/start` requests; one Send starts one run despite double-click/remount; waiting cards remain idle; usage does not leak across turns; repeated failures stop predictably; cached images match the requested view; cancellation cannot leave admitted writes executing invisibly. A baseline benchmark reports provider time, native time, calls and usage separately.

## R2: sensible CAD defaults, startup and recovery

Persist logical project target intent: preferred program plus new-part intent or an owned asset/configuration. Live session/document/face tokens remain transient. Preserve an explicit FreeCAD choice. With no preference, choose installed SOLIDWORKS for native work and announce “Using SOLIDWORKS” with a Change action. Research and calculation continue without an installed CAD engine.

At task admission, capture logical target intent. Before the first native call, a controller-owned coordinator attaches to the existing matching process or launches the validated installed executable once, polls bounded readiness, and resolves a fresh immutable native binding. The tool catalog/handler must allow this preparation while unbound; merely adding an auto-launch button will not fix the present turn-start snapshot limitation. Freeze the resolved binding before any CAD operation. Never follow the active document.

If the process exists but is starting/busy, wait and report the native state; do not create a second instance. Multiple processes, missing templates or a blocking dialog receive an actionable status. Native readiness checks create no test geometry. Reopen the exact saved owned file where necessary. Ask which external document only when there is a real unresolved choice; do not silently select a random open model.

For inspection, split expensive all-model requests into bounded scope/pages (summary, selected body, faces, edges, dimensions). Cache by native revision, coalesce redundant refreshes and serialize native traffic. Expose read progress before the deadline. A lost/hung worker must have an explicit recovery state; fresh probes invalidate stale tokens. A verified reconnect may retry a read once against the same unchanged logical target. It must not replay a write.

An approved but demonstrably **unstarted** plan may continue without AI regeneration only with proof of the same document identity/revision, capabilities, authorization scope, exact operation digest and unused output reservation. Logical target intent alone does not transfer approval to a different binding. Distinguish helper connection generation from actual CAD session identity. Persist execution admission before the first native mutation. A partial/unknown write never automatically restarts from step one. Keep the checkpoint and offer inspection/recovery of the recorded partial result. Unsaved lost documents cannot be recovered by their title.

Exit checks: stopped SOLIDWORKS starts once; a running instance is reused; slow startup does not spawn duplicates; explicit FreeCAD preference is retained; changed active document cannot redirect work; restart before dispatch preserves an unchanged plan without regeneration; lost acknowledgement after a feature never duplicates it; signed-out Codex does not prevent native inspection. A slow synthetic/native inspection must not produce an unexplained worker disconnect.

## R3: general questions and agreements in chat

Introduce one controller-owned question service for yes/no, named options, optional free text and requested changes. Render cards in the conversation with the reason and consequences in ordinary engineering language. Prefer inline cards over modal pop-ups that block viewing the model. The same service supports “Use this approximation?”, “Which variant?” and manufacturer-download terms.

Persist an immutable question ID, project/run, kind, exact displayed text/options, dependency versions, proposed action digest, status and answer receipt. For an agreement, retain the actual source URL, captured terms/version/hash and the particular download/action. The engineer can read the complete terms before answering. A short agent paraphrase alone is not the agreement record.

One answer atomically resolves one pending question once. A changed action/terms invalidates the old answer. Ordinary choice questions may resume a provider turn with a trusted answer receipt; existing CAD plan approvals execute their stored operation directly. A generic “Yes” is never global permission for future CAD writes, cloud processing or other websites. Unambiguous typed answers can route through the same handler when only one matching question is pending.

Waiting suspends generation. If the provider transport remains alive, reply to its exact pending request/tool call. Across restart, resume the persisted logical continuation once; do not send a stale RPC ID to a new process or silently repeat external actions. Decline ends the pending action and permits legitimate alternatives; Changes records feedback and revokes the old action before revision.

Consent and execution are separate capabilities. The first gated-download executor should support the actual manufacturer workflow: capture the gate, request a decision, then submit that exact supported form/session and retrieve the file. Account/login or unsupported interactive challenges remain specific obstacles; an approval card by itself cannot make an HTTP-only downloader operate every website. Use ephemeral per-source session state and keep credentials out of project logs.

Exit checks: Yes/No/options/changes, double click, stale cards, restart while waiting, modified terms and another project all behave correctly; no generation runs while waiting; one accepted download starts once; an informative choice does not authorize geometry changes. Test the real Peli gate only with an actual decision made through this UI.

## R4: project folders, documents and ZIPs

Create the engineering workspace when a project is created, and initialize missing directories for existing projects without moving existing native assets/checkpoints. Keep the stable project UUID independent of its display name. Present a Files view with References, Documents, Calculations, Tables and Outputs; expose Open project folder locally.

Extend the existing asset registry with parent/source relationships, content hash, media type, immutable revision, producer operation ID and completion state. Start with bounded text/Markdown/JSON/CSV reads and document create/patch tools, plus the existing image/PDF/STEP readers. Search files by indexed name/type/content rather than repeatedly dumping folders. Cite source page/cell/line and asset version where available. Overwrites use expected-version checks and retain previous revisions; routine new project documents need no CAD approval.

Agent-facing tools should use asset IDs and logical collections; main resolves storage paths. Examples: `list_project_files`, `read_project_file`, `create_project_document`, `update_project_document`, `inspect_archive`, `extract_archive`. Reuse `list_references`/`view_reference` for recognized extracted references. A tool should return an artifact link and useful metadata, not force the engineer to navigate Windows folders to continue.

Use [yauzl](https://github.com/thejoshwolfe/yauzl) (MIT) for asynchronous ZIP metadata and bounded entry streams. Preserve the original ZIP; validate the full inventory before extraction. Enforce Windows path/alias rules, containment, link rejection, duplicate/case collision detection, member/count/expanded-byte/ratio limits and actual streamed-byte limits. Extract to private staging, then publish/register a complete batch atomically. Cancellation/failure publishes no partial reference set. Never execute archive contents. Reject unsupported/encrypted/nested content with an actionable result rather than recursively expanding it blindly.

Manufacturer ZIP downloads should normally be inspected/extracted automatically within these limits; only real ambiguity needs a question. Example: one STEP plus its PDF/photos becomes registered usable reference assets without “please unzip this yourself.” Extension alone must not determine file type. Existing STEP single-product/single-solid limitations still apply after extraction; ZIP support does not imply STEP assembly import.

Exit checks: a public ZIP containing STEP/PDF/images becomes a usable reference set; the source/hash chain survives restart; readers can inspect extracted files; traversal, drive paths, ADS, reserved Windows names, links, collisions, excessive expansion and interrupted imports write no escaped or published partial files; retry after a lost response returns the existing completed import. Existing projects/references/native files remain unchanged.

## R5: calculation notebook and spreadsheet workspace

Add an editable notebook and engineering table view alongside Model/Chat/References/Files. A calculation cell records named inputs, expressions, canonical/display units, assumptions, result, input versions and evaluator version. Derived outputs carry dependencies and become visibly stale when inputs change. A late worker response cannot overwrite a newer input revision.

Use [mathjs](https://mathjs.org/docs/datatypes/units.html) (Apache-2.0) behind a small allowlisted expression AST in a bounded worker. Define quantity semantics before implementing formulas: millimetre/degree CAD boundaries, explicit engineering units, degree/radian rules, finite-result checks, dimension compatibility, precision and matrix/complexity limits. Disable parser/import/metaprogramming functions per the [official security guidance](https://mathjs.org/docs/expressions/security.html). An evaluator is not an unrestricted Python/JavaScript workspace.

Start tables with typed literal, input, expression/result and source cells. Support useful engineering operations: named dimensions, clearances/tolerance budgets, material/density/mass estimates and parameter variants. Store assumptions and provenance visibly. Calculation results may propose CAD parameters; applying them remains a concrete native change with its own review.

Use [ExcelJS](https://github.com/exceljs/exceljs) (MIT) for XLSX/CSV import/export and formatting. **ExcelJS does not calculate formulas.** Define and test an explicit initial formula subset and dependency graph (arithmetic, references, ranges, SUM/MIN/MAX/AVERAGE and simple conditionals) using the bounded calculation service. Import unsupported formulas as unsupported/stale; never claim their cached values were recalculated. Distinguish a literal beginning `=` from an intentional formula, detect cycles and avoid macros/external-link execution. Preserve physical units in explicit metadata/columns through exports.

Exit checks: N/mm² and MPa agree; incompatible dimensions fail; changing display units preserves a quantity; edits recalculate dependents and mark reports stale; cycle/unsupported formula status is clear; sheet/cell sources can be read by the agent; table/notebook/XLSX round trips retain inputs, formulas and result status. These capabilities work with no CAD target and no AI connection for local edits/calculation.

## R6: native modelling that follows engineering intent

Replace giant speculative feature lists with a design specification and stages: envelope/datum/body layout, primary solids, functional cuts/interfaces, finishing/details, independent verification. Establish named bodies, coordinate frames and feature references explicitly. Precheck structural constraints, references, bounds and expected body counts before a long native operation. A cheap preview is useful but cannot prove a native feature will succeed.

Build in checkpoints with measured bounds/volume/rebuild checks after meaningful stages. A failed stage exposes completed steps, the native checkpoint and the precise failed reference. Limit automatic correction attempts and never rebuild completed geometry blindly. Prefer parametric patterns/templates over many copied operations. For the case example, verify the base cavity and lid as separate intended bodies/parts before adding hardware or attempting assembly motion.

Add source-linked dimensions, reference-plane sketch pictures, calibrated orthographic overlays and richer constrained profiles. Printed dimensions, native measurements, pixel estimates and assumptions retain separate evidence classes. Perspective pictures support visual interpretation, not a single trustworthy engineering scale. Body-scoped face operations, arcs/splines, sweeps/mirrors/patterns and guide curves each need their own live native qualification.

For assemblies, extend the existing read-only view with project-owned parts, fixed base, component insertion, explicit datum selection and a small set of native mates, followed by dependency-aware save/reopen/checkpoint recovery. Do not label two side-by-side bodies an articulated assembly. Retain the detailed [assembly plan](assemblies.md).

Exit checks: a case-like base/lid model verifies agreed functional dimensions at each stage; a bad face fails locally with a usable checkpoint; native additions remain editable; comparison reports identify view/scale limitations; new assembly operations save/reopen dependencies and preserve instance/mate identities. User Peli geometry is not the destructive test fixture.

## Reuse decisions

The [expanded upstream investigation](engineering-tool-research-2026-12-06.md) records sources and license findings. Selected directions:

| Candidate | Decision |
| --- | --- |
| yauzl | Adopt after version/dependency review for the bounded archive service |
| mathjs | Adopt for units and expressions behind our restricted calculation boundary |
| ExcelJS | Adopt for workbook I/O; implement a declared calculation subset separately |
| czuryk/SolidworksMCP | Evaluate isolated preview/comparison/geometry modules and native feature methods; adapt typed operations behind our broker |
| Adze CAD | Borrow verified orchestration/policy/quick-action patterns; its C# add-in is not a drop-in replacement for our worker |
| agentcad / cadsmith | Use staged precheck/validate/hash-cache and bounded-repair architecture; do not expose generated-code execution as if it were confined |
| AnkusDrive | Future FreeCAD typed-feature/validation evaluation, with runtime/dependency qualification |

Do not install multiple competing agent loops or expose all upstream tools indiscriminately. Keep one controller, one CAD broker and one native writer. Before copying any module, pin its revision, inspect its transitive dependencies/license notices, adapt the project/units/permission boundary and pass local/native acceptance. No code from these newly researched CAD projects has been adopted by this plan.

## End-to-end release qualification

Use a clean project and dedicated synthetic CAD fixtures:

1. With no CAD selected and SOLIDWORKS stopped, research a manufacturer product. The conversation remains usable; a sensible program preference is announced.
2. Obtain any exact required agreement through a persisted card, download a supported archive, extract/register useful assets and inspect the correct PDF page/STEP inventory without manual unzipping.
3. Record source dimensions/assumptions in a table and reproduce a unit-aware calculation. Save a report linked to the source versions.
4. Start/attach SOLIDWORKS once, prepare a staged native plan and review it. Restart the engine before dispatch: the unchanged unstarted plan recovers without asking AI to regenerate it.
5. Execute/verify/save/reopen native geometry. Simulate a lost response during a write: no automatic duplicate feature or prompt replay.
6. Refresh, select and measure the resulting model with **zero new AI turns**. Verify clear status during slow reads, reconnect and cancellation.
7. Restart the desktop: project artifacts, decisions, formulas, sources and recovery state remain coherent. Upgrade preserves existing projects/preferences/native assets.

Run repository TypeScript checks/tests, desktop build/UI automation, Python bridge tests and focused live native acceptance appropriate to each increment. Mock/contract tests establish state and boundary behavior; they cannot establish live CAD support. Package/install only the qualified increment, with an explicit changelog and remaining limitations.
