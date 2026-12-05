# Setup completed on this development machine

The official, hash-verified FreeCAD 26.3 portable build is installed at:

```text
%LOCALAPPDATA%\Programs\FreeCAD-26.3-Portable\FreeCAD_26.3-Windows-x86_64\bin\freecad.exe
```

Archive SHA-256: `097f7bb05e43770583599ed9f079ae3a70649be23a776fa7c426cb33c3413a5a`. The original installer exited during elevation; the portable installation needs no elevation. No system registration repair or CAD licence changes were performed.

The bridge addon is installed under `%APPDATA%\FreeCAD\v26-3\Mod\CADCopilot`. The desktop has the matching token saved with Windows-backed encryption. Cloud processing remains disabled by default. The current test session exports to `artifacts/freecad-exports`; the installed addon uses the desktop workspace's `exports` folder on subsequent starts. Its restart/autostart lifecycle remains unqualified; the first live run used the test macro.

Start the app with `npm.cmd run dev`, or use the generated installer under `release/`. Click **Check connections**, then select the native document. Session IDs include a fresh bridge generation, so refresh after a CAD restart. `CAD_COPILOT_DATA_DIR` optionally overrides desktop app storage.

Editable results are preserved in `artifacts/freecad-exports/reference-plate-100.FCStd` and `reference-plate-120.FCStd`. That folder also contains direct and Codex-produced STEP exports. Native files, secrets, runtime databases and raw reports are intentionally ignored by Git. Do not publish `.cad-copilot/live-test.json` or the addon config.

SOLIDWORKS was launched for a read-only probe. It identifies Student Edition and remains unready because revision dispatch failed after COM attachment. No user model was opened or modified by that probe.
