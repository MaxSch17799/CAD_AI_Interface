# CAD Copilot

A local Windows desktop engineering workspace built with Electron, React and TypeScript. Codex and CAD connect through separate adapters. This is an early development version implementing the first proof-of-concept slice of the [project brief](PROJECT_BRIEF.txt), not the completed universal engineering platform.

Version 0.4 implements real Codex streaming and CAD tools, local projects with rename/archive/restore, explicit cloud consent, selectable CAD targets, reviewable plans with Approve / Decline / Request changes, cancellation and recovery. FreeCAD supports the native mounting-plate workflow. SOLIDWORKS supports native feature plans, independent editable copies, saved working parts and persistent revisions. Assemblies, drawings and universal modelling remain open.

## Open the installed app

Double-click **CAD Copilot** on the Windows desktop or in the Start Menu. The app is installed per user under `%LOCALAPPDATA%\Programs\CAD Copilot`; Node, npm and a terminal are unnecessary for this installed build. CAD applications and providers remain separate installations. Run **Check connections**, then use **Open** beside an installed, stopped CAD application.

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

1. Create or select a project. Use its menu to rename or archive it; archived projects can be restored with their history and files.
2. Click **SOLIDWORKS** or **FreeCAD** on the left. Choose **Create a new part** or the exact open document in the toolbar. The request area repeats the target. An explicit SOLIDWORKS request is blocked while FreeCAD is selected.
3. Describe the design. **Enter** sends; **Shift+Enter** adds a line. With project cloud consent, Codex stores a concrete feature plan. In **Plan first**, choose **Approve plan**, **Decline**, or **Request changes**. Approval executes the exact stored arguments once without another model turn. A glowing activity indicator, elapsed time and latest observable action show progress; the activity panel retains history.
4. Open **Model details** to refresh measured dimensions, volume, feature errors, sketch constraints and performed checks. This reads the selected native document. **Connections** explains availability and setup.
5. New SOLIDWORKS builds save an editable native part automatically. **Save working part and revision** saves later changes and retains an immutable native revision. **Refresh saved parts** / **Open working file** reopens project assets after restart. **Refresh recovery copies** lists persistent snapshots; restore opens a separate working copy. Cancel stops between features.
6. To edit an existing saved SLDPRT, select it and choose **Make editable project copy**. Edit that independent copy; the source is preserved. Parts with external file dependencies are rejected until dependency copying is implemented. Select native edges in SOLIDWORKS, then **Selection** to capture an exact edge token for a fillet/chamfer. Recapture it after geometry changes.

SOLIDWORKS supports boxes, cylinders, discs, extruded and revolved profiles, simple parallel-section lofts, holes, pockets, fillets, chamfers, shells, dimensions and linear patterns. Edits are restricted to project-owned parts, including independently imported copies. [Setup and limits](docs/solidworks.md) describe the separate Python runtime and native checks. Cylindrical dice recesses are supported; spherical dimples are not yet a tool. See the [assembly implementation plan](docs/assemblies.md).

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
