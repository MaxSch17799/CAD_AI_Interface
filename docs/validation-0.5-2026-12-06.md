# Version 0.5 validation — 6 December 2026

This increment implements native SOLIDWORKS viewing and practical face-based part editing inside CAD Copilot. It starts assembly workspace implementation with read-only viewing/inspection. Native engine: SOLIDWORKS 2025 Student revision 33.3.0 on Windows, one running instance, private pywin32 STA worker. These results do not qualify Maker/Connected or other native versions.

## Automated and desktop checks

- TypeScript check, production build and 36 tests across ten files passed. The new tests cover malformed/oversized mesh buffers, broker mesh redaction, exclusion from agent tool discovery, strict face-feature schemas and verified selected-geometry context including deselection/failed picks.
- Twelve FreeCAD policy/HTTP tests, five SOLIDWORKS asset repository tests and bridge Python compilation passed. These are unit checks, not FreeCAD viewport acceptance.
- Real Electron startup/security/theme/stream, project create/rename/archive/restore, archived guards, safe Markdown, keyboard/IME/draft preservation, review controls and observable activity fixtures passed. Fixture-driven tests do not establish native geometry support.

## Real native part view/edit acceptance

`scripts/test-solidworks-viewport-live.py` created only a synthetic 20 × 20 × 10 mm part. Its native per-face mesh contained six faces, twelve edges and twelve triangles, with measured mesh bounds `[0,0,0]` to `[20,20,10]` mm. Repeated reads reused the unchanged snapshot. Native planar top-face area was 400 mm².

An exact top-face pick produced a constrained diameter-4 mm, depth-2 mm native circular cut. Independent native volume agreed with `4000 − 8π` mm³ within 0.001 mm³. Reusing the old face token failed after the edit. A new pick on the opposite-oriented −X side produced a constrained 4 × 4 mm boss, outward depth 3 mm; native volume increased by 48 mm³ and minimum X became −3 mm. An exact viewport edge token then created a native R0.3 fillet. Native integrity/rebuild checks passed.

`scripts/smoke-viewport-live.mjs` exercised the actual Electron/WebGL canvas and broker: face click, mouse-drawn circle, numeric adjustment, stored review card before any face-feature write, approval, native cut/validation, automatic mesh refresh and native dimensions. With `CAD_COPILOT_VIEWPORT_CHAT=1`, the real signed-in Codex provider used a newly selected front face to propose `sketch_face` with the exact reference; approval built a 4 × 4 × 3 mm boss and native volume again agreed within 0.001 mm³. Cloud consent was enabled only in that isolated synthetic project. No renderer exceptions were recorded.

Part face-feature scope is deliberately limited to one solid body. Tokens verify COM document identity, active configuration and native update stamp. Display geometry is not the authority for native selection or sketch coordinates. Existing sketch, curved support, stale pick and wrong project remain rejection boundaries. Underside/pocket-floor direction, large/complex models and broad configuration-switch races need more native fixtures.

## Real native assembly view acceptance

`scripts/test-solidworks-assembly-view-live.py` saved its own synthetic source part and created a native assembly fixture through native APIs. Two distinct instances reference that same file. One was fixed; the other was translated 40/10 mm and rotated 90 degrees about Z. Component count, repeated source path, instance identity, fixed/free states and native transform were checked. Embedded mesh bounds agreed with independently measured native component bounds within 0.05 mm.

`scripts/smoke-assembly-view-live.mjs` selected that exact assembly in a separate real desktop profile, displayed both component bodies, read the component/mate inspector, and verified that operation history contained only viewport/assembly reads. No assembly modelling endpoint is exposed. These fixtures contain no mates; they validate displaying an assembly and reporting the absence of mates, not creating a constrained assembly. Nested, mirrored, virtual, suppressed and lightweight cases need dedicated native fixtures.

## Packaging and installed upgrade

The final 0.5 packaged executable passed the real WebGL/native face workflow and read-only assembly inspector. Startup/security/theme/stream and review/keyboard/activity fixtures also passed in the packaged desktop. SHA-256 checks matched its native bridge, pinned library, main/preload bundles and Three.js MIT notice to source/build output.

The per-user NSIS upgrade exited zero. The installed archive and native viewer matched the tested release. Installed startup was visible, version 0.5.0, and found saved authenticated Codex plus ready FreeCAD/SOLIDWORKS connections. Desktop and Start Menu shortcut targets were verified. All three project records and saved preferences matched the pre-upgrade backup exactly, including after installed startup/diagnostics; project cloud consent was not changed. The backup remains under ignored `artifacts/pre-upgrade-0.5`. Signing, automatic updates and a broader upgrade/uninstall matrix remain open.

## Evidence and limits

Raw reports/screenshots are local ignored artifacts: `solidworks-viewport-live.json`, `viewport-desktop-live.json` (final packaged run), `viewport-desktop-codex-live.json` (source real Codex selection run), `viewport-sketch-live.png`, `viewport-completed-live.png`, `viewport-ai-face-live.png`, `solidworks-assembly-view-live.json`, `assembly-desktop-live.json`, `assembly-workspace-live.png`, `package-0.5-integrity.json`, `upgrade-0.5-data.json` and `installed-app-live.json`. Native fixtures and isolated test databases are excluded from Git. Prior 0.4 recovery/shape qualification remains in [the earlier report](validation-2026-12-06.md); those complete suites were not rerun for every viewport change.

The view uses [IFace2.GetTessTriangles](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IFace2~GetTessTriangles.html), [native persistent reference resolution](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IModelDocExtension~GetObjectByPersistReference3.html), actual [ModelToSketchTransform](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.ISketch~ModelToSketchTransform.html) and [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html). Display triangles are an approximation; native BRep measurements and persistent topology drive modelling. Bounds matching establishes display transform behavior for the fixture, not machining accuracy.

SOLIDWORKS must stay installed/running. FreeCAD embedded viewing, arbitrary sketch editing, assembly creation/movement/mates, dependency-aware assembly revisions, drawings and full engineer-workbench parity remain open. Native dialogs and advanced unsupported work still require the native application. Save later native edits explicitly; cancellation and restore remain separate actions.
