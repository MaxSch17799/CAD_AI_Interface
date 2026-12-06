# SOLIDWORKS setup and workflow

SOLIDWORKS 2025 Student Edition (revision 33.3.0) is qualified on this machine. Maker/Connected and other versions remain unverified. No registry repair, licence change or elevated registration was needed.

## Setup

Install and licence SOLIDWORKS separately and configure its default part template. Start exactly one instance and dismiss any native dialogs. The modelling connector needs an existing Python 3.11+ installation and a per-user pywin32 runtime:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File bridges/solidworks/setup.ps1
```

This creates `%LOCALAPPDATA%/CAD Copilot/runtimes/solidworks` and installs pinned `pywin32==312` from PyPI. It is already configured on the development machine. Without that runtime the app falls back to typed C# inspection only. Restart CAD Copilot after installing the runtime.

## Use

Click **SOLIDWORKS** under CAD application, then select **Create a new part** or a named open document. Check the target summary before sending. With project cloud consent, describe the part; review and approve its entire feature plan once. The native application shows progress and the resulting geometry. Model details reads actual native data; Connections reports setup issues.

A successful new build writes an editable SLDPRT under the project's exports directory. Feature plans may add boxes, cylinders, discs, extruded/revolved profiles, simple lofts, holes, pockets, fillets, chamfers, shells, named dimension changes and linear patterns. Tools use millimetres and degrees, converted at the native boundary. Revolves use radial/axial points `[radius, y]` on XY about Y, with a positive angle up to 360 degrees. Lofts use parallel XY sections at increasing Z heights starting at zero: all circles or polygons with matching vertex counts and consistent ordering. Guide curves, custom axes, tangency controls, sweeps and spherical cuts are not exposed.

In Plan first, review the concrete card and choose **Approve plan**, **Decline**, or **Request changes**. Approval executes the stored arguments once without another model turn. Existing-document plans capture a native geometry update stamp; editing geometry before approval invalidates the plan. Enter sends, Shift+Enter adds a line; working status shows a pulse, elapsed time and latest observable activity.

Later edits create checkpoints and remain unsaved until **Save working part and revision**, which saves the working file and retains an immutable native revision. **Refresh saved parts** / **Open working file** reopens files by project asset after restart. **Refresh recovery copies** lists persistent snapshots and revisions; restoring creates a separate working copy. Native SOLIDWORKS Save is also available. **Save native copy to project** remains an export-only copy. STEP output checks a nonempty file; geometric re-import verification remains open.

For an existing external saved SLDPRT, select it and choose **Make editable project copy**. This captures its current native state, including unsaved edits, in a new project-owned file and preserves the source. External file dependencies are rejected until copying/relinking is supported. All feature edits still require project ownership; the source itself remains available for inspection/export.

## Checks and recovery

Model details includes native features/errors, sketch constraint status, actual solid bodies, body integrity (`IBody2.Check2`), mass properties and extreme-point bounds. It reports configuration and unsaved state. Checks do not establish strength, manufacturing suitability, dice fairness or every aspect of design intent. Assembly/drawing modelling is outside the qualified part workflow. For exact edge editing, select edges in native SOLIDWORKS, click **Selection**, and use the returned `selection:` token as fillet/chamfer edges. The worker stores native persistent references, verifies the same document/update stamp and rejects stale tokens. Recapture after a geometry edit or bridge restart. General persistent face editing is still open.

Every feature plan starts with a native copy checkpoint, including unsaved state. A failed plan stops and retains the partial part/checkpoint. Cancellation waits for a started native feature and stops before the next. Restore opens a distinct native copy and leaves the original open. Stable model/asset IDs and atomic project manifests persist working files, checkpoints and revisions across restarts. Immutable files are hash-verified on recovery; missing/changed files are unavailable. Document handles and captured selector tokens remain session-local COM identities. Refresh connections and open the saved project asset after restart. This is file recovery, not an atomic native crash transaction journal; automatic replay, retention and referenced assemblies remain open.

Feature plans have a 15-minute native deadline; reads have 20 seconds and file/recovery operations 3 minutes. Modal dialogs can block COM. An unknown write outcome locks further writes until restart and inspection, with no automatic replay. Repeated completed request IDs in the same worker return the cached result. Runtime native code and CAD files are trusted, not OS-sandboxed.

## Reproduce native acceptance

With one SOLIDWORKS instance running:

```powershell
npx.cmd tsx scripts/test-solidworks-general.ts
npx.cmd tsx scripts/test-solidworks-dice.ts
npm.cmd run build
node scripts/smoke-solidworks-chat-live.mjs
node scripts/test-solidworks-boundaries.mjs
node scripts/smoke-workflow-ui.mjs
npx.cmd tsx scripts/test-solidworks-project-live.ts
& "$env:LOCALAPPDATA\CAD Copilot\runtimes\solidworks\Scripts\python.exe" scripts/test-solidworks-reopen-selection-live.py
& "$env:LOCALAPPDATA\CAD Copilot\runtimes\solidworks\Scripts\python.exe" scripts/test-solidworks-shapes-live.py
node scripts/smoke-plan-chat-live.mjs
node scripts/smoke-review-ui.mjs
```

These runners create synthetic parts and retain them for inspection. Do not run native mutation runners concurrently. The direct dice test created a 20 mm cube, R1.5 edges, 21 diameter-3 mm cylindrical recesses 0.8 mm deep, and 0.15 mm chamfers. Opposite face counts sum to seven. One valid native solid, fully defined sketches, no feature errors and native/STEP files were verified. Chamfer selection by a pip feature may include the recess floor edge as well as its entrance. Spherical pips and fair dice balance are not established. Evidence and remaining scope are in [validation](validation-2026-12-05.md).

## Upstream integration

The Python STA worker imports a pinned MIT SolidWorks-MCP library directly; it does not run its MCP server or expose its complete tool table. Only our schema-validated declarative operations are reachable through private child-process pipes and the canonical permission broker. Source and licence are preserved under bridges/solidworks/vendor. The earlier C# inspection fallback remains packaged.

The connector calls the official local SOLIDWORKS COM API. It does not use a cloud modelling endpoint, generated macros or mouse/keyboard automation. The pinned library wraps real native calls; the application exposes only its qualified subset. See [0.4 native evidence](validation-2026-12-06.md) and [assembly next steps](assemblies.md).
