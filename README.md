# CAD Copilot

A local Windows desktop engineering workspace built with Electron, React and TypeScript. Codex and CAD connect through separate adapters. This is an early development version implementing the first proof-of-concept slice of the [project brief](PROJECT_BRIEF.txt), not the completed universal engineering platform.

Implemented: real Codex App Server streaming and tool calls, local SQLite projects, explicit cloud consent, document-bound CAD tools, Plan first approvals, cancellation, diagnostics, dark/light themes, compact/always-on-top modes, and a restricted native FreeCAD reference-part bridge. The SOLIDWORKS adapter now provides live typed-API document, feature, solid-body and selection inspection. Its modelling tools are not enabled.

## Open the installed app

Double-click **CAD Copilot** on the Windows desktop or in the Start Menu. The app is installed per user under `%LOCALAPPDATA%\Programs\CAD Copilot`; Node, npm and a terminal are unnecessary for this installed build. CAD applications and providers remain separate installations. Run **Check connections**, then use **Open** beside an installed, stopped CAD application.

## Develop and build

Requirements: Windows 10/11, Node.js 22.13+ (development tested with 25.1.0), npm, an official Codex installation, and FreeCAD for live native modelling. The installer bundles Electron; the development source requires Node/npm. FreeCAD and AI providers are separate installations.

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
2. Install FreeCAD separately. In Diagnostics, select **Install local bridge** and choose the actual FreeCAD user `Mod` directory. Restart FreeCAD. See [FreeCAD setup](docs/freecad.md) for exact configuration and manual startup.
3. Run **Check connections**, select the ready FreeCAD session and **New document**.
4. Keep **Plan first** mode to review each CAD write, or select Automatic to permit the predefined tools. Ask only blocks writes at the broker boundary.
5. Enable cloud processing for this project before sending prompts/context/tool results to Codex. Direct benchmark controls work locally without an AI provider.
6. Select **Build the reference plate**, send the instruction, approve the concrete tools, and inspect measured validation. Follow with “Increase the plate length to 120 mm while maintaining original hole offsets, width, thickness and corner radius.”
7. Export STEP or restore a recovery checkpoint from the inspector. Restore opens a separate native document and retains the original. Cancellation does not roll back changes.

The reference workflow passed against **FreeCAD 26.3 and real Codex**, including both constrained native models, measured geometry, STEP round trips and checkpoint recovery. See [validation evidence](docs/validation-2026-12-05.md) and [STATUS.md](STATUS.md) for scope and limitations. Unavailable CAD is never represented as a fake connected session. See [local setup](docs/local-setup.md) for the portable installation configured on this machine.

## SOLIDWORKS inspection

Start your licensed SOLIDWORKS installation, check connections, select its session and an open document, then use **Inspect** or **Selection**. With project cloud consent, Codex can call these same read-only tools. The connector uses the installed interop assembly on a dedicated STA worker and retains explicit document handles; switching the active CAD document does not redirect an inspection. Measurements use mm and mm³; body bounds are explicitly approximate. See [SOLIDWORKS setup and live tests](docs/solidworks.md) for what has passed and the remaining modelling work.

## Verification

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run test:python
npm.cmd run test:desktop
npm.cmd run diagnose
```

`npm run test:codex:live` uses your signed-in Codex account for a short real model turn and a local protocol-check tool (not CAD). `npm run benchmark:freecad` requires `CAD_COPILOT_TOKEN` and optionally `CAD_COPILOT_FREECAD_URL`; it creates scratch geometry and exports, and exits 2 with SKIPPED when a live bridge is unavailable. Runtime reports and screenshots are written under ignored `artifacts/`.

Project history and settings are stored under the Electron user-data directory (`%APPDATA%/CAD Copilot/workspace`, subject to Electron's resolved application name). Use **Project files** to open the exact path. Authentication stays with Codex. The local bridge token is encrypted using Electron safeStorage/Windows storage, and the installed FreeCAD addon needs a plaintext copy in its private local configuration. Never share that config.

See [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md), [research](docs/research.md), [Codex setup](docs/codex.md), [SOLIDWORKS setup](docs/solidworks.md), and [third-party notices](THIRD_PARTY_NOTICES.md).
