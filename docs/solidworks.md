# SOLIDWORKS setup and live status

SOLIDWORKS 2025 Student Edition now connects through the installed typed .NET interop API. The earlier `TYPE_E_ELEMENTNOTFOUND` came from the PowerShell dynamic-dispatch path; compiled `ISldWorks.RevisionNumber()` succeeds. No registry repair, licence change or elevated registration command was needed. Maker/Connected compatibility remains unverified.

## Use the connector

1. Open CAD Copilot from its desktop icon and run **Check connections**.
2. If SOLIDWORKS is installed but stopped, click **Open** beside it. Wait until its main window is ready, then check connections again. You can also start it normally.
3. Open a part, assembly or drawing in SOLIDWORKS. Refresh connections and select the SOLIDWORKS session and the intended document.
4. Use **Inspect** for native features/errors and part solid-body measurements, or **Selection** for selection types and native persistent references. With project cloud consent, ask Codex to inspect that same bound document.

Inspection does not activate, modify, save or close the target. Part volume is converted from m³ to mm³. Body bounds are converted from metres to millimetres and explicitly marked approximate. The scope includes hidden part solid bodies in document coordinates and reports the active configuration. Assembly/drawing body measurements and full geometry/structural acceptance are not provided. Feature lists are top level and capped at 2,000 entries. Error codes describe current feature status; inspection does not rebuild the document.

The persistent child worker hosts C# compiled against this installation's interop assembly on a Windows PowerShell STA thread. It attaches to the running object and refuses ambiguous multiple instances. Every inspection checks the native process ID/start time and open documents, then resolves the captured session/document handle. An active-document switch cannot redirect it. Restarting the worker changes the session ID; refresh and select the document again. Handles are session-local; native destroy-event tracking and close/reopen race coverage remain work before general editing.

The worker uses private stdio pipes, no TCP listener and no code-execution endpoint. The process-local execution-policy bypass runs these packaged scripts only; Windows policy is unchanged. A 20-second timeout terminates the inspection worker when native modal dialogs block it. Dismiss dialogs, refresh connections, then rebind. It never replays requests. Selection reference bytes are scoped to their document; unsupported reference types are marked unavailable.

## Reproduce the live evidence

With exactly one licensed SOLIDWORKS instance running and a configured default part template:

```powershell
powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File scripts/smoke-solidworks.ps1
npx.cmd tsx scripts/test-solidworks-live.ts
```

The first command creates a new synthetic rectangular block, sketches 100 × 80 mm, extrudes 5 mm, measures 40,000 mm³, changes the native extrusion dimension to 6 mm, rebuilds and measures 48,000 mm³. It saves a new `.SLDPRT` under ignored `artifacts/` and leaves that test part open. It does not change existing documents or template preferences. The sketch is editable; full constraint acceptance is not tested. If an operation fails, the newly created partial scratch document may remain open for inspection.

The second command verifies live native feature/body/selection reads, stable binding across refreshes and rejection of stale sessions and unsupported writes. When another synthetic test document is present, it checks that document's name independently of the active part. Runtime JSON reports are ignored. These tests passed against revision `33.3.0`. This is not full mounting-plate acceptance or evidence of Maker compatibility.

## Next modelling increment

The app exposes read-only SOLIDWORKS capabilities. It rejects creation, edit, checkpoint, validation and export tools for this adapter. Before enabling them, review/adapt [hjbaard/SolidWorks-MCP](https://github.com/hjbaard/SolidWorks-MCP) (MIT) behind the canonical broker, retaining STA ownership, explicit document routing, before-write native checkpoints, permission approvals and metres/radians conversion. Verify the mounting plate, parameter change and native/STEP round trips independently. No upstream source has been copied into this increment.

Official references: [API guide](https://help.solidworks.com/2025/english/api/sldworksapiprogguide/Welcome.htm), [RevisionNumber](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.ISldWorks~RevisionNumber.html), [IBody2.GetBodyBox](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IBody2~GetBodyBox.html), [IBody2.GetMassProperties](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IBody2~GetMassProperties.html).
