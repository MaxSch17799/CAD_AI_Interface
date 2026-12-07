# Setup completed on this development machine

Version 0.8 retains the desktop shortcut and runtime setup, adding Workbench documents/calculations/tables, ZIP tools and persistent questions. New targets default to installed SOLIDWORKS and start it on demand for CAD work; explicit FreeCAD choices remain. Verified saved project models can reconnect by identity. Unverified unsaved/external documents still need deliberate selection/copy. See the [workbench guide](workbench.md).

The official, hash-verified FreeCAD 26.3 portable build is installed at:

```text
%LOCALAPPDATA%\Programs\FreeCAD-26.3-Portable\FreeCAD_26.3-Windows-x86_64\bin\freecad.exe
```

Archive SHA-256: `097f7bb05e43770583599ed9f079ae3a70649be23a776fa7c426cb33c3413a5a`. The original installer exited during elevation; the portable installation needs no elevation. No system registration repair or CAD licence changes were performed.

The bridge addon is installed under `%APPDATA%\FreeCAD\v26-3\Mod\CADCopilot`. The desktop has the matching token saved with Windows-backed encryption. Cloud processing remains disabled by default. The current test session exports to `artifacts/freecad-exports`; the installed addon uses the desktop workspace's `exports` folder on subsequent starts. Its restart/autostart lifecycle remains unqualified; the first live run used the test macro.

Double-click **CAD Copilot** on the desktop or in the Start Menu. It is installed under `%LOCALAPPDATA%\Programs\CAD Copilot` and needs no command prompt or development server. For development, use `npm.cmd run dev`; Vite's initial dependency bundling message is normal. Click **Check connections**, then select the native document. Refresh after a CAD/bridge restart. `CAD_COPILOT_DATA_DIR` optionally overrides app storage.

Version 0.7 bundles its PDF/image inspection dependencies and adds **References** beside Model details. Ask the agent to gather public product sources or attach local images/PDF/STEP. References stay under the project's local folder, with source URLs/hashes. Inspected pages can be sent to Codex only in a cloud-enabled agent turn. Standalone STEP import uses the existing SOLIDWORKS runtime and review card; no manual STEP-to-SLDPRT conversion is required. See [reference workflow](reference-workflow.md).

Version 0.6 discovers the installed native Codex binary even when launched from the desktop without VS Code's terminal PATH. Keep Settings → Codex executable set to `codex` for discovery, or configure an explicit native executable. Send now explains any missing AI connection/consent beside the composer and offers Retry AI connection. CAD and AI connection statuses are separate. Unsent drafts stay local to each project across restart; an explicit send is still required.

Editable results are preserved in `artifacts/freecad-exports/reference-plate-100.FCStd` and `reference-plate-120.FCStd`. That folder also contains direct and Codex-produced STEP exports. Native files, secrets, runtime databases and raw reports are intentionally ignored by Git. Do not publish `.cad-copilot/live-test.json` or the addon config.

SOLIDWORKS 2025 Student Edition supports project-owned native feature plans through the per-user Python/pywin32 runtime at `%LOCALAPPDATA%/CAD Copilot/runtimes/solidworks/Scripts/python.exe`. The pinned upstream library is packaged with the app; the runtime is outside the installation and survives app upgrades. Version 0.5 adds embedded native 3D viewing, face/edge selection, planar face sketches, driving-length controls and read-only assembly viewing. Stored review buttons, independent editable copies, native revisions/recovery, revolves and simple lofts remain available.

Select SOLIDWORKS and an open part to display it inside the app. **Refresh saved parts** / **Open working file** reopens project assets after restart. Select a face, choose **Sketch on face**, draw/size a circle or rectangle, and review an add/cut feature. Use **Conversation** for full chat or **Show conversation** beside the model. After external native changes use the viewport refresh button and pick again. Face edits require a project-owned single-solid part; use **Make editable project copy** for an external standalone part. Select **Create a new part** before requesting another part. Assembly inspection does not yet create components or mates. Maker/Connected, referenced-part copying and FreeCAD embedded viewing remain open. See [SOLIDWORKS setup](solidworks.md).
