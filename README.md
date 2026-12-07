# CAD Copilot

Version 0.10 adds exact native face picking directly from lightweight SOLIDWORKS previews, a right-click geometry menu, normal/face zoom and visual instruction attachments. Reference a face, or draw freehand lines, arrows, rectangles and text on a frozen model view, then attach it to the editable prompt. The AI receives the actual PNG and verified native face context only when you Send. [Interaction guide](docs/model-interaction.md).

Version 0.9.1 fixes chat overflow during long staged work: the composer stays visible while messages, approvals and workflow cards scroll in one pane. A **Dictate** button focuses the prompt and opens Windows voice typing (Win+H). Windows handles online speech recognition and microphone settings; speech stays in the editable draft until Send. See [validation](docs/validation-0.9.1-2026-12-07.md).

A local Windows desktop engineering workspace built with Electron, React and TypeScript. Codex and CAD connect through separate adapters. This is an early development version implementing the first proof-of-concept slice of the [project brief](PROJECT_BRIEF.txt), not the completed universal engineering platform.

Version 0.9 adds reviewed SOLIDWORKS part workflows with small stages, independent geometry checks, native revision saves and explicit milestone continuation. Successful edits remain distinct from failed verification or save; stopped stages are never replayed. A live Codex/native three-stage plate qualification passed. See the [workbench guide](docs/workbench.md), [implementation progress](docs/engineering-workbench-plan.md) and [0.9 validation report](docs/validation-0.9-2026-12-07.md).

Version 0.8 added persistent question/choice cards, reviewed manufacturer downloads, guarded ZIP extraction, revisioned project documents, unit calculations and editable engineering tables with XLSX import/export. New projects prefer installed SOLIDWORKS; native startup occurs when a CAD operation needs it. Large parts get a lightweight 3D preview, while exact topology loads separately. Native write receipts survive restart and unknown outcomes block further edits pending inspection. See the retained [0.8 validation report](docs/validation-0.8-2026-12-07.md).

Version 0.7 adds autonomous public reference research/downloads, actual image/PDF vision, a persistent References library with page previews/zoom, calibrated orthographic estimates and reviewed standalone STEP import into native SOLIDWORKS parts. It retains desktop Codex discovery, drafts, native measurements, the interactive 3D workspace, face sketches, review cards and persistent native recovery. Assembly editing and faithful arbitrary photo-to-CAD reconstruction remain open. See [reference workflow](docs/reference-workflow.md) and [research findings](docs/reference-research-2026-12-06.md).

## Open the installed app

Double-click **CAD Copilot** on the Windows desktop or in the Start Menu. The per-user installation needs no terminal. CAD applications and providers remain separate installations. Connection checks select a new-part default when the project has no target. An explicit FreeCAD choice is retained. Existing unsaved/external models still require deliberate selection; verified saved project models can reconnect by their model identity, without following the active native document.

## Develop and build

Requirements: Windows 10/11, Node.js 22.13+ (development tested with 25.1.0), npm, an official Codex installation, and either FreeCAD or licensed SOLIDWORKS for live native modelling. The installer bundles Electron; the development source requires Node/npm. FreeCAD and AI providers are separate installations.

```powershell
npm.cmd ci
npm.cmd run dev
```

The development command prints renderer/server/process/window readiness and stays running until the desktop closes. Vite's initial "bundling dependencies..." message is normal; it is not a completion prompt. If startup fails, the command now prints the error. Use the desktop shortcut for ordinary use.

For a production build:

```powershell
npm.cmd run build
npm.cmd start
```

Build a Windows NSIS installer with desktop and Start Menu shortcuts:

```powershell
npm.cmd run package:win
```

The generated installer is unsigned and has no automatic updater. Build output is in `release/`, ignored by Git. Branding is configured in `package.json`, the main-process name, renderer title and SVG icon component; no external logos are embedded.

## First workflow

1. Sign in through the official Codex CLI (`codex login`). Set its executable path in Settings if it is not available on PATH.
2. Install FreeCAD separately. In Connections, select **Install local bridge** and choose the actual FreeCAD user `Mod` directory. Restart FreeCAD. See [FreeCAD setup](docs/freecad.md) for exact configuration and manual startup.
3. Run **Check connections**, select the ready FreeCAD session and **New mounting plate**.
4. Keep **Plan first** mode to review each CAD write, or select Automatic to permit the predefined tools. Ask only blocks writes at the broker boundary.
5. Enable cloud processing for this project before sending prompts/context/tool results to Codex. Direct benchmark controls work locally without an AI provider.
6. Select **Build the reference plate**, send the instruction, approve the concrete tools, and inspect measured validation. Follow with “Increase the plate length to 120 mm while maintaining original hole offsets, width, thickness and corner radius.”
7. Export STEP or restore a recovery checkpoint from Model details. Restore opens a separate native document and retains the original. Cancellation does not roll back changes.

The reference workflow passed against **FreeCAD 26.3 and real Codex**, including both constrained native models, measured geometry, STEP round trips and checkpoint recovery. See [validation evidence](docs/validation-2026-12-05.md) and [STATUS.md](STATUS.md) for scope and limitations. Unavailable CAD is never represented as a fake connected session. See [local setup](docs/local-setup.md) for the portable installation configured on this machine.

## Engineering workflow

For a product/reference-based design, ask the agent to research and gather public manufacturer images, drawings or STEP. **References** shows downloaded/attached files, sources and enlarged page previews. Printed dimensions, native measurements and image estimates remain distinct. A standalone STEP can become a reviewed new project-owned native part; original feature history is not recovered. See the [complete reference workflow and limits](docs/reference-workflow.md).

1. Create or select a project. Use its menu to rename or archive it; archived projects can be restored with their history and files.
2. Click **SOLIDWORKS** or **FreeCAD** on the left. Choose **Create a new part** or the exact open document in the toolbar. The request area repeats the target. An explicit SOLIDWORKS request is blocked while FreeCAD is selected.
3. Describe the design. **Enter** sends; **Shift+Enter** adds a line. With project cloud consent, Codex stores a concrete feature plan. In **Plan first**, choose **Approve plan**, **Decline**, or **Request changes**. Approval executes the exact stored arguments once without another model turn. A glowing activity indicator, elapsed time and latest observable action show progress; the activity panel retains history.
4. Selecting an open SOLIDWORKS part or assembly opens **Model & chat**. Orbit by dragging, zoom by scrolling, and pan with right-drag. Use **Focus model**, standard views, **Fit**, the body list and local hide/isolate controls. **Conversation** returns to the full chat. Refresh the view after changes made directly in SOLIDWORKS.
5. New SOLIDWORKS builds save an editable native part automatically. **Save working part and revision** saves later changes and retains an immutable native revision. **Refresh saved parts** / **Open working file** reopens project assets after restart. **Refresh recovery copies** lists persistent snapshots; restore opens a separate working copy. Cancel stops between features.
6. To edit an existing saved SLDPRT, select it and choose **Make editable project copy**. Edit that independent copy; the source is preserved. Parts with external file dependencies are rejected until dependency copying is implemented.
7. Click a planar face in the 3D view, choose **Sketch on face**, draw a circle/rectangle or enter dimensions, then review an **Add material** or **Cut material** feature. The displayed profile is a preview until the approved native operation creates a constrained sketch. Select an edge for an exact fillet/chamfer, or use **Dimensions** to edit a native driving length. Repick after a geometry change.
8. Right-click a face for **Reference this face**, **Draw instructions**, **Look normal to face**, **Zoom to face** or **Sketch on this face**. Reference/markup actions add a previewable attachment to the draft; Send delivers the actual image with its native reference. Freehand markup is a visual instruction, while the dimensioned circle/rectangle tool creates reviewed native features. Mesh buffers stay local. **Model details** reads measurements, features, constraints and native checks. Assemblies expose read-only component/configuration/transform and mate inspection.
9. **Measure faces** picks two native planar part faces and reports their acute plane angle and, for parallel support planes, their offset in mm. It does not infer minimum face distance or wall thickness. This is read-only and available for external parts too.

If Send is disabled, the explanation below the composer identifies missing consent, unavailable AI, an archived project, a target mismatch or an empty instruction. **Retry AI connection**, **Connection details** and **AI settings** provide recovery actions. A connected CAD application is separate from a connected AI provider. The default `codex` setting discovers installed native CLI/official OpenAI VS Code binaries without depending on terminal PATH additions; explicit executable paths override discovery. Unsent drafts stay local per project across restart and are restored after a rejected submission.

SOLIDWORKS supports boxes, cylinders, discs, extruded and revolved profiles, simple parallel-section lofts, holes, pockets, fillets, chamfers, shells, dimensions and linear patterns. Face sketches currently support circles/rectangles on planar faces with positive blind depth. Edits are restricted to project-owned parts, including independently imported copies. SOLIDWORKS must remain installed and running; the app renders its native display tessellation, while exact native geometry drives edits/checks. FreeCAD embedded viewing is not implemented. [Setup and limits](docs/solidworks.md) describe the separate Python runtime and native checks. Cylindrical dice recesses are supported; spherical dimples are not yet a tool. See the [assembly implementation plan](docs/assemblies.md) and [0.5 live validation](docs/validation-0.5-2026-12-06.md).

## Verification

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run test:python
python -m unittest discover -s bridges/solidworks/tests -v
npm.cmd run test:desktop
npm.cmd run diagnose
```

`npm run test:codex:live` uses your signed-in Codex account for a short real model turn and a local protocol-check tool (not CAD). `npm run benchmark:freecad` requires `CAD_COPILOT_TOKEN` and optionally `CAD_COPILOT_FREECAD_URL`; it creates scratch geometry and exports, and exits 2 with SKIPPED when a live bridge is unavailable. Runtime reports and screenshots are written under ignored `artifacts/`.

Project history and settings are stored under the Electron user-data directory (`%APPDATA%/CAD Copilot/workspace`, subject to Electron's resolved application name). Use **Project files** to open the selected project directory. SOLIDWORKS outputs are in projects/<project-id>/exports; the legacy FreeCAD addon uses its separately configured export directory. Authentication stays with Codex. The local bridge token is encrypted using Electron safeStorage/Windows storage, and the installed FreeCAD addon needs a plaintext copy in its private local configuration. Never share that config.

See [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md), [research](docs/research.md), [Codex setup](docs/codex.md), [SOLIDWORKS setup](docs/solidworks.md), and [third-party notices](THIRD_PARTY_NOTICES.md).

The former ten-minute wall-clock Codex cutoff is replaced by a monotonic inactivity/active-processing watchdog. Accepted CAD work and approval waits pause both budgets. Account usage limits remain separate and are reported by Codex. See [0.4 validation](docs/validation-2026-12-06.md).
