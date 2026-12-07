# FreeCAD setup and native reference workflow

The 0.8 questions, files/ZIPs and local calculations/tables are independent of this adapter. An explicitly selected FreeCAD preference overrides the SOLIDWORKS default. Launch/readiness coordination is available, but this machine's FreeCAD addon restart/autostart remains unqualified; native capability remains the reference plate workflow rather than general SOLIDWORKS modelling.

FreeCAD is a separate installation. The bridge runs inside its GUI process, not system Python. The reference plate, length edit, constraints, numerical validation, STEP round trips and recovery passed live on FreeCAD 26.3. See [evidence](validation-2026-12-05.md). Pure policy tests alone do not establish geometry support.

## Guided addon setup

Run the app, open Diagnostics and click **Install local bridge**. Select the actual FreeCAD user `Mod` directory. Find the user data location using `FreeCAD.getUserAppDataDir()` in the FreeCAD Python console; paths differ between versions/profiles, including versioned Windows profiles. The app creates a new `CADCopilot` subdirectory and refuses to overwrite an existing addon. Restart FreeCAD; `InitGui.py` schedules startup on the GUI thread. If the addon package is not loaded by your version, run the supplied macro manually and report the version.

The addon `config.json` contains `port:9876`, `token`, and a dedicated absolute export `workspace`. The main application uses the matching token. Keep the config private. HTTP is loopback-only and authenticated. A FreeCAD restart is needed after token/config changes. Additional existing instances on the same port are not supported; startup fails rather than sharing a session silently.

Manual alternative: set `CAD_COPILOT_TOKEN` (a randomly generated secret with at least 32 characters) and `CAD_COPILOT_WORKSPACE` (an existing absolute export directory), then run `bridges/freecad/start_bridge.FCMacro` in FreeCAD. Or, in its GUI Python console:

```python
import sys
sys.path.insert(0, r'C:\path\to\CAD_AI_Interface\bridges\freecad')
import cad_copilot_bridge
cad_copilot_bridge.start(workspace=r'C:\CAD-output', token='your-local-random-secret')
```

Configure the same token/origin in desktop Settings. Tokens entered there are persisted using Windows-backed secure storage; guided setup uses that same token. Stop with `cad_copilot_bridge.stop()` from the GUI console. Native operations cannot safely be interrupted mid-call.

## Typed protocol

`GET /health` and `POST /execute` require `Authorization: Bearer <token>`; browser-origin requests are denied. Request JSON must be <=1 MiB. An execute body has `operation`, `arguments`, `binding:{sessionId,documentId}` and `taskId`. Responses use `{ok,data,error?,checkpointId?}`. Errors can use HTTP 200: callers must check `ok`.

All dimensions use mm. New-model binding is `__new__`; all other model operations require the actual native document ID returned by discovery/creation. No operation follows `ActiveDocument`.

| Operation                                                                                   | Arguments                                                     |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `create_mounting_plate`                                                                     | `length,width,thickness,holeDiameter,holeOffset,cornerRadius` |
| `set_plate_length`                                                                          | `length`                                                      |
| `validate_plate`, `get_model_state`, `get_selection`, `create_checkpoint`, `list_documents` | `{}`                                                          |
| `export_step`                                                                               | `filename`, simple new `.step` or `.stp` basename             |
| `restore_checkpoint`                                                                        | `checkpointId`                                                |

The acceptance defaults are 100 × 80 × 5 mm, four Ø5.5 mm holes, 10 mm edge offsets and R5 corners. A named spreadsheet drives constrained native sketches, Pad, Pocket and Fillet. The final BRep is measured independently; structural strength is explicitly not evaluated.

## Live acceptance and recovery

Run `npm run benchmark:freecad` with the bridge token in `CAD_COPILOT_TOKEN`. It creates a new scratch document, validates and exports the 100 mm part, changes length to 120 mm, then validates/exports again. Reports go to ignored `artifacts/`; exports go to the configured native workspace. Missing bridge means SKIPPED (exit 2), never PASS.

Verify each checkpoint restoration manually too. Restoring opens a distinct document and leaves the original open; the application adopts only the explicit returned ID. Checkpoint registrations are lost on bridge restart, though snapshot files remain. This is not yet a complete document version manager. Existing assemblies/external references are not supported by these tools. Treat installed addons and opened native documents as trusted; the bridge is not a process sandbox.
