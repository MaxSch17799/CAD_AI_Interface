# Architecture

## Native picking and model-view instructions (0.10)

Overview display triangles never stand in for native topology. The typed viewer-only `pick_face` broker operation checks the cached document instance, snapshot, native revision and configuration; `IModelDocExtension.RayIntersections` queries actual bodies without altering native selection, view or activation. The worker immediately reads hit/topology arrays, rejects front-edge/tangent/coincident ambiguity, chooses the nearest forward face, captures its persistent reference and returns only that face's bounded highlight tessellation. Repeated picks reuse a token. Full native edge picking and local body visibility still use detailed topology. Geometry buffers are stripped from operation records and agent discovery.

The renderer serializes picks, invalidates late results on new gestures/navigation/target changes, and opens context actions only after native verification. Drawing instructions freezes a viewport-only capture with normalized screen-space marks. A strict `viewport:markup` IPC rechecks the bound native snapshot/reference and validates, decodes and re-encodes a bounded PNG. Immutable project references retain source binding, snapshot/revision/configuration, verified selection, camera, user note and hash. Camera/marks are descriptive user data, never measured geometry.

Draft attachment IDs remain project-local. Explicit Send rechecks cloud consent, project ownership, immutable bytes/hash, target, snapshot and native references before delivery. The provider sends native `turn/start` image items; base64 pixels never enter project messages, operation logs or textual prompts. Messages retain only asset IDs/names/hashes, and historical views stay previewable through References. Saving/previewing/annotating starts no AI turn and authorizes no native write. Stale views must be recaptured for a new prompt; native operation guards still apply after dispatch.

## Chat layout and operating-system voice typing (0.9.1)

The constrained chat column separates a nonshrinking composer from one flexible scroll pane containing its headers/model/messages/activity/reviews. Workflow cards participate in normal flow; command previews can scroll locally. Autoscroll targets the pane only and follows new content only while the engineer remains near its end. It never scrolls an overflow-hidden app ancestor. Short viewport styles bound the textarea and compact optional labels.

The no-argument `input:voice-typing` IPC focuses no external application and accepts no arbitrary keyboard input. Main validates the sender, project editability, platform, foreground state and repeated calls, then runs the packaged fixed Windows helper with an absolute PowerShell path and hidden window. Native `SendInput` checks the foreground handle and held modifiers before the fixed Win+H sequence. Windows owns the microphone UI, language, connectivity and privacy policy. A successful shortcut dispatch does not assert that Windows is listening. CAD Copilot neither captures audio nor changes speech settings; text arrives through the normal editable draft input.

## Reviewed native stages (0.9)

`core/cad-workflow.ts` validates bounded declarative part stages and independent whole-part checks. The host tool proposes a spec only; main captures its immutable native identity and SHA-256 over commands/checks/order/pause policy/initial target. Renderer review travels through validated named IPC. Approval/Continue use the controller task lock; Continue includes the expected stage index so a delayed duplicate cannot advance a later milestone.

`main/cad-workflow.ts` runs only a verified prefix followed by unstarted stages. Every read/write/save still uses the typed broker. Main grants one exact command tuple from the reviewed spec; automatic mode does not bypass workflow review. Existing-part stages bind to project-owned model/document/configuration/update stamp. New builds derive the remaining target only from the first returned owned model. Native revision/configuration preconditions run inside the SOLIDWORKS helper mutex; model-state reads reject changed start/end snapshots.

Stage records retain write result, independent checks and native save separately. A verified milestone requires native validity, body count/volume and optional X/Y/Z bounds, then the same clean owned model after save with passing geometry. Failure keeps partial geometry/checkpoints and terminates the workflow; no failed operation is replayed. Cancellation stops new operations. Shutdown converts running stages to interrupted, and session replacement never silently migrates approval. Native UI/plugins do not share the helper mutex, so these guards do not constitute a native crash transaction or external edit lock.

Version 0.8 adds main-owned workbench services behind validated preload IPC and provider-neutral tools. Project folders exist at creation. Text documents use immutable revision files, hashes and optimistic revision checks; the manifest is atomically replaced. ZIP validation precedes bounded CRC-checked extraction. A committed payload batch and idempotent reference indexing are separate transactions; indexing failures remain visible and retryable. Neither archive names nor document titles become filesystem paths.

Questions persist exact text/options and one answer. A live answer resolves the existing suspended tool request; after restart a generic answer starts one explicit continuation. Manufacturer actions are separate: the qualified Pelican adapter captures complete terms/source/file/hash, rechecks them after acceptance, records dispatch before GET, and never automatically replays an interrupted download. Generic Yes does not authorize native writes. Native App Server questions use the same service; secret elicitation is rejected.

Scalar/unit calculations and table dependency evaluation use an allowlisted mathjs AST in a disposable 128 MiB worker. Startup and evaluation have separate bounded deadlines; the worker's library is a separate bundled module. Workbook decoding also runs in a bounded worker after ZIP preflight. ExcelJS provides I/O, not calculation. App exports preserve formula/literal/unit/source intent in a checksum-bound hidden metadata sheet; visible worksheet edits invalidate that metadata. Imported formula caches are discarded. Native CAD parameters still require broker validation and the selected review policy.

The provider caches duplicate call IDs, limits attempted dynamic calls, stops repeated unchanged failures/unknown outcomes, reports usage snapshots and avoids resending conversation on thread resume. Immutable reference vision is reused within a turn and invalidated on context compaction. Token/active-processing limits close admission; accepted CAD/question waits do not consume processing time. Connection probes and workspace tasks hold the controller task lock, preventing probe deadlines from killing a worker behind a concurrent native write.

Before each native write, the broker synchronously persists a dispatch ID, binding, argument hash and timestamp. Results settle that receipt. Unsettled receipts become unknown on startup and require fresh native inspection plus explicit engineer acknowledgement before new plans; no interrupted operation is replayed. Saved owned models reconnect only through a unique project/model identity. Only an unstarted new-part plan can migrate its reviewed arguments to a newly ready session of the same program; existing geometry plans keep their session/revision guard.

An interrupted new-document intent can instead be explicitly abandoned after engineer review in native CAD. A fresh ready probe selects a new-part target, invalidates old plans/questions/thread/picks, and records the recovery decision while retaining the unknown outcome and partial part. Other unresolved receipts remain blocked. SOLIDWORKS helpers share a Windows mutex keyed by native PID for probe/execute admission. Parent EOF stops queued work and prevents the next feature; an in-flight COM call finishes before the helper releases its lease. This coordinates CAD Copilot helpers, not external plugins or native UI edits, and is not a per-feature crash transaction.

Large-part previews use IPartDoc display triangles without creating topology picks. Detailed previews retain native persistent references. Body-scoped plan features require an exact current body name when several solids exist, reject support points outside trimmed faces, and check other bodies' volume/centroid before accepting a feature. Unexpected collateral changes reject the feature through native guarded rollback; a whole plan is not implicitly restored. Native auto-renaming is tracked only within that reviewed plan. Between-feature update-stamp/configuration checks detect outside edits.

The retained 0.7.1 foundation separates AI/direct CAD activity, records native timing and pages geometry against update stamp/configuration. Worker loss retains its cause and requires a successful probe. Version 0.8 adds the conservative logical-target recovery described above; neither version replays an interrupted native write.

Version 0.7 uses Electron main/preload/React renderer, one typed application controller, a provider manager boundary, one CAD tool broker, replaceable CAD adapters and SQLite persistence. A project reference service handles bounded public downloads and image/PDF inspection independently of CAD. A lazy-loaded Three.js viewport displays native tessellation. FreeCAD's embedded Python owns native geometry; a Python STA worker owns native SOLIDWORKS modelling, with typed PowerShell/.NET inspection as a runtime fallback. There is no application-hosted backend; Codex web search is a provider-hosted tool.

```text
React renderer -> narrow isolated preload -> validated Electron IPC
                                            |
                                      Controller + SQLite
                                      /              \
                         Codex App Server          CAD tool broker
                         stdio JSONL                /           \
                         dynamic tools ----------> /             \
                                         FreeCAD HTTP         SOLIDWORKS STA worker
                                         authenticated        native features/checkpoints/files
                                         loopback             restricted feature plans
                                         |
                                         Qt GUI dispatch -> native Sketcher/PartDesign
```

## Contracts and units

`packages/shared-types/src/index.ts` defines protocol 1.0 contracts for CAD sessions, documents, bindings, providers, tool requests/results, project context, checks and events. Capabilities are discovered per session. Millimetres/degrees are canonical; SOLIDWORKS modelling must convert at its boundary to metres/radians. Unsupported operations are rejected rather than simulated.

Each task captures a session/document binding before work starts. UI target changes are blocked while a task runs; switching projects cannot redirect the task. Native document creation and restore can explicitly return a new document ID, which the controller adopts. No tool resolves the active CAD document implicitly. The single broker serializes tools, validates arguments, checks capabilities and permissions, waits for approvals and records results. The FreeCAD GUI dispatch queue serializes the underlying API access too.

## Agent independence

`AiProvider` consumes neutral project context and tool definitions. `CadAdapter` receives structured operations without knowing which agent requested them. Codex uses the official App Server; no raw model agent loop is duplicated. Experimental dynamic tool names/schemas are checked against the installed generated protocol. The official MCP SDK gateway is transport-independent and calls the same broker callback; its in-memory protocol test runs without a CAD application. A separately launched stdio gateway/Claude configuration is not shipped yet.

On Windows the default Codex command resolves an absolute installed native executable from PATH, the user's native local bin, known official npm package layouts or the newest installed official OpenAI VS Code/Insiders extension. It does not search the project, invoke command wrappers through a shell or open authentication files. An explicit configured path/command bypasses discovery. Resolution happens on connection, so extension updates do not leave a persisted stale path. Diagnostics reports the binary actually used. Settings changes invalidate the old provider status and reprobe; an older concurrent probe cannot replace the new provider result.

The renderer and main process share prompt readiness rules for consent, provider availability, archived state, target mismatch and empty text. The composer exposes the blocking reason with connection recovery controls. Its local-only drafts use per-project renderer storage; they are outside neutral project/AI context until submitted. A preflight rejection restores the text. CAD readiness and AI availability remain separate.

## Security boundaries

- Sandboxed renderer, `contextIsolation:true`, `nodeIntegration:false`; only typed preload methods. Main IPC checks sender and main frame, schemas and limits. Remote navigation/windows and browser permission requests are denied. Assistant Markdown skips HTML, images and clickable remote links; user text remains plain text.
- Local bridge requires a 256-bit bearer token, binds 127.0.0.1, rejects browser Origin, limits JSON requests to 1 MiB and exposes an operation allowlist. It is not an OS sandbox. FreeCAD documents/addons are trusted code and native CAD retains user privileges.
- Ask only rejects writes. Plan first and Advanced use single-use per-operation approvals; Automatic permits only the predefined operations. Arbitrary Python/macros are unavailable. Exports permit a new filename within the configured directory and never overwrite existing files.
- Provider writes in Plan first/Advanced are captured as persisted proposals. Main derives project/binding, validates canonical arguments, records native GetUpdateStamp for existing SOLIDWORKS models, and pauses the provider. Approve atomically claims that exact plan and grants one matching broker operation; changes revoke the previous plan before another provider turn. The renderer cannot supply an approval token or replace stored commands.
- Every project defaults to cloud disabled. Enabling cloud permits prompts, selected project context, conversation and CAD tool results to the chosen provider. No attachment upload is implemented. No private model reasoning is stored or displayed.
- Codex manages its own authentication. The app does not open auth caches or handle subscription tokens. Bridge token storage uses Windows-backed safeStorage; the FreeCAD config needs its own local plaintext token. Do not expose that config or listener.
- Codex starts in read-only mode; command/file-change approval requests are declined and unknown server requests fail closed. Native agent features outside the CAD broker are not presented as CAD permissions. A separate account/process is required for strong process-level confinement.

## Persistence, recovery and cancellation

SQLite stores neutral engineering projects/messages/decisions/requirements/operation history and preferences. Credentials are excluded from SQLite. Window bounds are separate local JSON; operation results append to local JSONL. The controller caps stored operation history at 500 and visible activity at 80. The schema currently has one migration level; project naming/rename/archive/restore are persisted in the neutral project payload. Import/export and retention remain future work.

Native FreeCAD snapshots are created before model creation and length changes. Restore opens a separate snapshot copy, preserving the original. Snapshot registrations are currently bridge-session-local; files persist but automatic restart recovery is not implemented. Assembly mutation and dependency recovery are outside the current tool surface.

Cancellation aborts pending approvals and blocks subsequent tools. A started native CAD operation is awaited and its result logged; it cannot safely be force-stopped. Transport failures with uncertain outcomes lock further broker writes until application/bridge restart and inspection. No automatic replay. Rollback is explicit and independent.

The Codex watchdog uses a monotonic clock, ten minutes of recognised inactivity and a separate sixty-minute active-processing budget. Accepted tools are counted before serial queueing, pausing both clocks while CAD/approval waits settle. Terminal/cancelled runs cannot rearm old timers. Native transport deadlines remain separate. Public progress phases and tool events are displayed; private model reasoning is never displayed.

## Native reference part and independent checks

The generated document contains a parameter spreadsheet, metadata on the native Body, constrained rectangle sketch, Pad, dimensionally constrained hole sketch, through-all Pocket and vertical corner Fillet. Expressions preserve edge offsets after length changes. Fillet edges are selected geometrically. Actual final BRep bounds, cylinders/radii/positions/areas, volume, solid validity, native constraints and rebuild states drive validation. STEP is re-imported and checked for valid single-solid volume agreement. These paths and separate-document checkpoint restoration passed live on FreeCAD 26.3, both directly and through Codex. The desktop IPC/controller/broker also passed live geometry validation.

Voice, richer annotations, manufacturing profiles, unrestricted modelling, assembly editing, native drawings, raw LLM loops and third-party plugins remain roadmap items. Project reference attachments/inspection are implemented in 0.7.

## SOLIDWORKS native modelling and desktop launch

The default per-user Python/pywin32 STA worker imports the pinned MIT library from bridges/solidworks/vendor. The upstream server is not started. Main-process and worker boundaries both allowlist operations, while strict Zod schemas accept bounded declarative feature plans (no arbitrary code or paths). All COM remains on the worker main thread. A stdin reader thread only queues requests and cancellation flags. Without this runtime the C# inspection worker compiles against the installed interop assembly on a PowerShell STA thread.

Private JSONL pipes correlate responses by monotonically increasing IDs. Feature progress is a separate message. Completed execution IDs are cached in-worker; changed/expired reused IDs are rejected. Process failure settles pending calls; writes with uncertain outcomes lock the broker and are not replayed. A new worker has a new session generation. Same-worker caching is not a crash transaction log.

Document handles retain explicit COM identity and are checked against open documents before each feature. Upstream helpers activate the bound document when required and restore the former active document after the tool. They do not redirect to an unrelated active model. Process identity is rechecked and ambiguous multiple instances are rejected. Handles are session-local, not persistent geometry references; native destruction-event races require more qualification before arbitrary user-file editing.

New part plans require a configured native template and create a native copy checkpoint before any feature. Only project-owned parts can receive modifications. Independent import captures the selected saved part's current native state with SaveAs copy semantics, rejects external dependencies and verifies the source disk fingerprint is unchanged. Normal export/import APIs never accept arbitrary paths.

ProjectFiles stores stable model/asset UUIDs, relative filenames, kind, SHA-256, bytes and revision metadata in an atomically replaced assets.json. Working files retain identity across saves; immutable revisions/checkpoints are hash-verified on recovery. Native copies include unsaved state, and save results are checked before registration. Reopening derives paths only from project-owned assets. Restoring makes a fresh registered working file, preserving the original. Legacy ownership manifests migrate recognised saved parts. Direct native Save remains available. This is persistent file recovery, not an all-or-nothing native crash journal or a cross-process file lease.

SOLIDWORKS Selection captures GetPersistReference3 bytes and returns an opaque server-side edge selector bound to COM document identity and update stamp. The embedded view provides equivalent exact edge picks and planar face references. Fillet/chamfer and face sketch operations resolve exact objects through GetObjectByPersistReference3; changed geometry rejects stale selectors. Tokens are session-local and must be recaptured after edits/restart.

The broader feature plan now admits revolved radial polygons about Y and lofts through parallel XY circles or matching polygon sections along Z. The pinned native helper creates editable sketches, offset planes and real features. There are no sweep, guide-curve, end-tangency or assembly tools exposed by this increment.

Actual native body integrity, volume, extreme-point bounds, feature errors and sketch constraints are reported; structural/design intent acceptance remains open. Version 0.7 qualifies a synthetic millimetre STEP round trip, native addition and source-independent reopening; broader neutral import qualification remains open. Failed plans retain partial state and stop; cancellation waits for the current feature and starts no further steps. No forced native interruption or automatic full rollback is promised.

CAD launch IPC accepts only the two supported program enums, discovers installed executables from registration/known roots and refuses a second running instance. The per-user installer creates desktop and Start Menu shortcuts; Vite is development-only.

## Native viewport and face editing

`get_viewport` reads each final solid body's native face tessellation and trimmed edge curves from the bound SOLIDWORKS document, converting metres to millimetres. Each face is a separate mesh with an opaque native reference. The worker limits snapshots to 50,000 triangles, 2,000 faces, 5,000 edges, 200,000 edge points, 100 bodies and 10 MB. Missing face geometry or exceeded limits fail explicitly; unavailable edge curves produce warnings. The renderer validates finite buffers, counts, bounds, frames and body references before GPU allocation. Display tessellation is not a machining representation.

Part snapshots cache by native document identity/update stamp. At most three snapshots and their references are retained. The renderer discards responses from an old target, disposes GPU resources, and refreshes after app edits or explicit Refresh; it does not continuously poll CAD. Orbit, camera, highlighting, hide/isolate and draft profiles are local view state. Viewport buffers are stripped from broker history/logs and the viewport tool is excluded from agent discovery. Only a verified selected reference and native metadata enter project-enabled cloud context; deselection, failed picks, target switches and modelling invalidate that context.

`sketch_face` rechecks an exact current persistent face reference and project ownership, checkpoints, rejects curved supports or an existing native sketch, and converts the server-owned face frame through the actual native ModelToSketchTransform. It creates a constrained circle/rectangle, a blind add/cut feature, rebuilds and performs native integrity/constraint checks. Native sketch orientation determines add/cut direction. The preview supplies no arbitrary transforms or executable code. Standard main-process review, stale-plan checks, write serialization and unknown-outcome locks remain in force.

Assembly snapshots transform resolved leaf component bodies into assembly coordinates exactly once, preserving repeated instance labels. Suppressed components are omitted from display; unresolved/lightweight components remain in the structure tree and produce display warnings. No automatic resolving/loading occurs. Assembly face IDs are view-only, cannot be used for native edits, and are not passed as editable agent selections. Component/configuration/path/fixed-state/transforms and existing mate summaries are read-only; assembly-owned revisions and dependency closure are not implemented.

`measure_references` resolves two distinct exact part-face tokens, reads native planar surfaces/normals, and checks configuration/revision again after both reads. It reports the acute angle between support planes; support-plane offset exists only when parallel within 0.000001 degrees. A pure numeric helper normalizes vectors and computes the angle with atan2 of cross magnitude/absolute dot before rounding. This is not minimum distance between trimmed faces or a wall-thickness inference. Curved faces and assembly view IDs are rejected; no checkpoint or CAD mutation occurs.

## Project reference boundary

The main-process reference service is separate from CAD adapters and is available without a document binding. Official Codex live web search discovers sources; strict dynamic tools read pages, download supported files, list/inspect project references and calculate calibrated estimates. HTTP(S) fetch validates public IP/DNS on every redirect and pins the resolved address. Bytes, time, formats, pixel dimensions and reference counts are bounded. Generated asset paths, project ownership and SHA-256 are checked when resolving files. Assets and provenance live under `projects/<UUID>/references`, outside SQLite conversation records.

Cheerio returns bounded text/links/images without page scripts. PDF.js renders selected pages with Canvas and extracts any text layer; image-only pages still produce vision input. File content and dimensions are checked before image decode. `view_reference` supplies a hash-derived view identity including source/page/size/crop; calibration uses the displayed pixel frame and an attributed known length, rejects perspective, and reports `calibrated_estimate`. No automatic trace or original feature-history inference is implemented.

Transient tool images become verified App Server `inputImage/imageUrl` items; they are removed from JSON text and never placed in app tool history/logs. Renderer preview uses named project/asset/page IPC and bounded data PNGs, with no arbitrary local path. Cloud consent still gates every agent turn. Native `import_reference_step` remains a broker write with explicit `__new__` intent, project asset-ID resolution again in Python, conservative standalone-product/single-valid-solid checks, independent import, preference restoration, native save and checkpoint. The original source is preserved; native additions can be parametrically edited.
