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

A successful new build writes an editable SLDPRT under the project's exports directory. Feature plans may add boxes, cylinders, discs, profiles, holes, pockets, fillets, chamfers, shells, change named dimensions or add linear patterns. Tools use millimetres and degrees, converted at the native boundary. Only project-owned parts may receive feature edits. Saved outputs have a local ownership manifest so reconnecting does not turn them into anonymous external documents. Externally opened documents remain available for inspection and export.

Later edits are checkpointed but not automatically saved over their existing file. **Save native copy to project** creates a new revision without overwriting an existing output. Native SOLIDWORKS Save is also available. STEP export verifies that a nonempty file was written; geometric re-import/round-trip verification for this connector remains open.

## Checks and recovery

Model details includes native features/errors, sketch constraint status, actual solid bodies, body integrity (`IBody2.Check2`), mass properties and extreme-point bounds. It reports configuration and unsaved state. Checks do not establish strength, manufacturing suitability, dice fairness or every aspect of design intent. Assembly/drawing modelling and measurements are outside the qualified part workflow. Python selection inspection currently reports selection type and mark; it does not expose persistent face references.

Every feature plan starts with a native copy checkpoint. A failed plan stops and retains the partial part and checkpoint; it does not claim an automatic rollback. Cancellation waits for a started native feature and stops before the next. Restore opens a distinct native copy and leaves the original open. Checkpoint registration remains worker-session-local even though snapshot files persist. After a worker restart, refresh connections and select the document again. Retained document handles are session-local COM identities, never active-document aliases.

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
```

These runners create synthetic parts and retain them for inspection. Do not run native mutation runners concurrently. The direct dice test created a 20 mm cube, R1.5 edges, 21 diameter-3 mm cylindrical recesses 0.8 mm deep, and 0.15 mm chamfers. Opposite face counts sum to seven. One valid native solid, fully defined sketches, no feature errors and native/STEP files were verified. Chamfer selection by a pip feature may include the recess floor edge as well as its entrance. Spherical pips and fair dice balance are not established. Evidence and remaining scope are in [validation](validation-2026-12-05.md).

## Upstream integration

The Python STA worker imports a pinned MIT SolidWorks-MCP library directly; it does not run its MCP server or expose its complete tool table. Only our schema-validated declarative operations are reachable through private child-process pipes and the canonical permission broker. Source and licence are preserved under bridges/solidworks/vendor. The earlier C# inspection fallback remains packaged.
