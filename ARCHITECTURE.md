# Architecture

Version 0.1 uses Electron main/preload/React renderer, one typed application controller, a provider manager boundary, one CAD tool broker, replaceable CAD adapters and SQLite persistence. FreeCAD's embedded Python owns native geometry; Windows PowerShell/.NET owns the initial SOLIDWORKS COM probe. There is no hosted backend.

```text
React renderer -> narrow isolated preload -> validated Electron IPC
                                            |
                                      Controller + SQLite
                                      /              \
                         Codex App Server          CAD tool broker
                         stdio JSONL                /           \
                         dynamic tools ----------> /             \
                                         FreeCAD HTTP         SOLIDWORKS STA probe
                                         authenticated        installed/running/COM/documents
                                         loopback             inspection only
                                         |
                                         Qt GUI dispatch -> native Sketcher/PartDesign
```

## Contracts and units

`packages/shared-types/src/index.ts` defines protocol 1.0 contracts for CAD sessions, documents, bindings, providers, tool requests/results, project context, checks and events. Capabilities are discovered per session. Millimetres/degrees are canonical; SOLIDWORKS modelling must convert at its boundary to metres/radians. Unsupported operations are rejected rather than simulated.

Each task captures a session/document binding before work starts. UI target changes are blocked while a task runs; switching projects cannot redirect the task. Native document creation and restore can explicitly return a new document ID, which the controller adopts. No tool resolves the active CAD document implicitly. The single broker serializes tools, validates arguments, checks capabilities and permissions, waits for approvals and records results. The FreeCAD GUI dispatch queue serializes the underlying API access too.

## Agent independence

`AiProvider` consumes neutral project context and tool definitions. `CadAdapter` receives structured operations without knowing which agent requested them. Codex uses the official App Server; no raw model agent loop is duplicated. Experimental dynamic tool names/schemas are checked against the installed generated protocol. The official MCP SDK gateway is transport-independent and calls the same broker callback; its in-memory protocol test runs without a CAD application. A separately launched stdio gateway/Claude configuration is not shipped yet.

## Security boundaries

- Sandboxed renderer, `contextIsolation:true`, `nodeIntegration:false`; only typed preload methods. Main IPC checks sender and main frame, schemas and limits. Remote navigation/windows and browser permission requests are denied. Text is rendered as React text rather than raw untrusted HTML.
- Local bridge requires a 256-bit bearer token, binds 127.0.0.1, rejects browser Origin, limits JSON requests to 1 MiB and exposes an operation allowlist. It is not an OS sandbox. FreeCAD documents/addons are trusted code and native CAD retains user privileges.
- Ask only rejects writes. Plan first and Advanced use single-use per-operation approvals; Automatic permits only the predefined operations. Arbitrary Python/macros are unavailable. Exports permit a new filename within the configured directory and never overwrite existing files.
- Every project defaults to cloud disabled. Enabling cloud permits prompts, selected project context, conversation and CAD tool results to the chosen provider. No attachment upload is implemented. No private model reasoning is stored or displayed.
- Codex manages its own authentication. The app does not open auth caches or handle subscription tokens. Bridge token storage uses Windows-backed safeStorage; the FreeCAD config needs its own local plaintext token. Do not expose that config or listener.
- Codex starts in read-only mode; command/file-change approval requests are declined and unknown server requests fail closed. Native agent features outside the CAD broker are not presented as CAD permissions. A separate account/process is required for strong process-level confinement.

## Persistence, recovery and cancellation

SQLite stores neutral engineering projects/messages/decisions/requirements/operation history and preferences. Credentials are excluded from SQLite. Window bounds are separate local JSON; operation results append to local JSONL. The controller caps stored operation history at 500 and visible activity at 80. The schema currently has one migration level; import/export, retention and archival remain future work.

Native FreeCAD snapshots are created before model creation and length changes. Restore opens a separate snapshot copy, preserving the original. Snapshot registrations are currently bridge-session-local; files persist but automatic restart recovery is not implemented. Assemblies/external references are outside the current tool surface.

Cancellation aborts pending approvals and blocks subsequent tools. A started native CAD operation is awaited and its result logged; it cannot safely be force-stopped. Transport failures with uncertain outcomes lock further broker writes until application/bridge restart and inspection. No automatic replay. Rollback is explicit and independent.

## Native reference part and independent checks

The generated document contains a parameter spreadsheet, metadata on the native Body, constrained rectangle sketch, Pad, dimensionally constrained hole sketch, through-all Pocket and vertical corner Fillet. Expressions preserve edge offsets after length changes. Fillet edges are selected geometrically. Actual final BRep bounds, cylinders/radii/positions/areas, volume, solid validity, native constraints and rebuild states drive validation. STEP is re-imported and checked for valid single-solid volume agreement. These paths and separate-document checkpoint restoration passed live on FreeCAD 26.3, both directly and through Codex. The desktop IPC/controller/broker also passed live geometry validation.

Voice, attachments, manufacturing profiles, general modelling, assemblies, drawings, preview, raw LLM loops and third-party plugins remain roadmap items. No empty pretend modules were added for them.

## SOLIDWORKS inspection and desktop launch

A persistent Windows PowerShell STA worker compiles the small C# inspection layer against the interop assembly belonging to the registered installation. All COM calls remain typed and on that thread; PowerShell COM dynamic dispatch is avoided. Framed JSONL over private child-process pipes replaces loopback/network access for this connector. Responses correlate by ID, requests time out, and process failure settles all pending calls without replay. The controller disposes workers during graceful shutdown.

Session IDs include a random worker generation. Document handles are random IDs retained with COM identity references; every call re-enumerates the open documents and resolves the captured handle, never the active document. These IDs are not persistent file identities. Native destroy-event tracking and close/reopen race coverage remain prerequisites to broad editing. The exposed capabilities are inspection only; native smoke creation is a separate explicit development runner.

CAD launch IPC accepts only the two supported program enums, discovers installed executables from registration/known installation roots, refuses to start another already-running instance, and does not accept a path or command from the renderer. The per-user installer creates desktop and Start Menu shortcuts to the packaged executable; Vite is development-only.
