# SOLIDWORKS setup and workflow

Version 0.10 lets you click or right-click native part faces directly in a lightweight preview. The connection queries native ray intersections and obtains an exact revision/configuration-bound face reference, rather than treating a triangle or whole-part mesh as a face. Right-click offers reference attachment, visual drawing instructions, normal/face zoom and the existing reviewed planar sketch feature tool. See [model interaction](model-interaction.md). Edge picking and per-body visibility still need detailed geometry; assembly viewing remains read-only. Screen markup is not a native sketch picture or arbitrary constrained CAD profile.

The 0.9.1 interface keeps the prompt visible during long staged native work. Scroll the conversation/workflow pane to reach stage checks and Continue controls. **Dictate** uses Windows voice typing to edit the next prompt while a native task runs; it never sends that draft automatically or authorizes CAD changes. Native engine requirements and capabilities are unchanged.

Version 0.9 adds reviewed native part stages with body-count/volume/optional size checks and a native revision save before each verified milestone. Default pauses offer **Continue with stage N** without another AI turn. Failed/interrupted stages cannot replay; inspect and propose remaining work again. Native writes check the expected configuration and update stamp inside the helper lease, and model-state reads reject mixed revisions. A three-stage synthetic plate passed through live Codex/controller/broker/native execution; user documents were preserved. See [staged workflow use](workbench.md#staged-native-part-workflows). Assemblies remain read-only and native reference pictures are not implemented.

Version 0.8 defaults new projects to installed SOLIDWORKS and starts one instance when native work needs it. A running but unready process is polled, never used as a reason to launch another instance. Native dialogs and licence/template setup still need attention. Unique saved project models reconnect by project/model identity; unsaved/external files are not guessed from their title. Unknown write receipts survive restart and require inspection plus acknowledgement before new plans.

CAD Copilot helpers share a Windows native-process mutex. A second helper fails before probe/execute while the first holds it. Losing the parent connection stops the next feature; a started COM operation can still finish. For interrupted new-part creation, the recovery card offers an explicit fresh-target choice after native review, retaining the partial part and unknown receipt while discarding old pending continuations. External plugins/native UI do not participate in this mutex.

Large parts initially use a whole-part display mesh. Choose **Load detailed geometry** for exact face/edge picks; this remains bounded and may be slow. **Model details → Read solid bodies** exposes current names/centroids/volumes. Multi-solid hole/pocket/finishing/shell plans require `bodyName`; body auto-renaming is tracked only within one plan, so inspect again between stages. Native cut scoping, outside-face rejection and collateral-body rollback were qualified on synthetic blocks; arbitrary molded cases, all finishing/shell combinations and articulated assemblies are not thereby qualified.

SOLIDWORKS 2025 Student Edition (revision 33.3.0) is qualified on this machine. Maker/Connected and other versions remain unverified. No registry repair, licence change or elevated registration was needed.

## Setup

Install and licence SOLIDWORKS separately and configure its default part template. Start exactly one instance and dismiss any native dialogs. The modelling connector needs an existing Python 3.11+ installation and a per-user pywin32 runtime:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File bridges/solidworks/setup.ps1
```

This creates `%LOCALAPPDATA%/CAD Copilot/runtimes/solidworks` and installs pinned `pywin32==312` from PyPI. It is already configured on the development machine. Without that runtime the app falls back to typed C# inspection only. Restart CAD Copilot after installing the runtime.

## Use

Full previews show native body/face/edge progress and check a ninety-second read budget between COM calls. If that budget is reached, the helper stays connected and **Dimensions** still works. Version 0.10 adds on-demand native face resolution for lightweight part previews; a blocked individual COM call still relies on the outer transport deadline. A failed detailed load retains the lightweight preview.

Version 0.7.1 labels direct inspection as **Inspecting CAD / AI idle**. Geometry tools return bounded pages (default ten rows); the native dimension editor offers **Load more dimensions**. Continuations require the original native update stamp/configuration and reuse an unchanged document's dimension inventory. Face/edge lists still refer to the first solid body, now explicitly named in their result; general multi-body editing remains open. Geometry inspection/validation has a three-minute native deadline. If the helper disconnects, use **Check connections**, then explicitly reselect the intended target; no write is retried automatically. See [0.7.1 validation](validation-0.7.1-2026-12-06.md).

Click **SOLIDWORKS** under CAD application, then select **Create a new part** or a named open document. Check the target summary before sending. With project cloud consent, describe the part; review and approve its entire feature plan once. Selecting an open part/assembly displays actual native geometry inside **Model & chat**. Model details reads actual native data; Connections reports setup issues. SOLIDWORKS remains installed/running as the native engine.

A successful new build writes an editable SLDPRT under the project's exports directory. Feature plans may add boxes, cylinders, discs, extruded/revolved profiles, simple lofts, holes, pockets, fillets, chamfers, shells, named dimension changes and linear patterns. Tools use millimetres and degrees, converted at the native boundary. Revolves use radial/axial points `[radius, y]` on XY about Y, with a positive angle up to 360 degrees. Lofts use parallel XY sections at increasing Z heights starting at zero: all circles or polygons with matching vertex counts and consistent ordering. Guide curves, custom axes, tangency controls, sweeps and spherical cuts are not exposed.

In Plan first, review the concrete card and choose **Approve plan**, **Decline**, or **Request changes**. Approval executes the stored arguments once without another model turn. Existing-document plans capture a native geometry update stamp; editing geometry before approval invalidates the plan. Enter sends, Shift+Enter adds a line; working status shows a pulse, elapsed time and latest observable activity.

Later edits create checkpoints and remain unsaved until **Save working part and revision**, which saves the working file and retains an immutable native revision. **Refresh saved parts** / **Open working file** reopens files by project asset after restart. **Refresh recovery copies** lists persistent snapshots and revisions; restoring creates a separate working copy. Native SOLIDWORKS Save is also available. **Save native copy to project** remains an export-only copy. STEP output checks a nonempty file; version 0.7 additionally qualifies one synthetic millimetre STEP/native round trip. Broader input/version qualification remains open.

For an existing external saved SLDPRT, select it and choose **Make editable project copy**. This captures its current native state, including unsaved edits, in a new project-owned file and preserves the source. External file dependencies are rejected until copying/relinking is supported. All feature edits still require project ownership; the source itself remains available for inspection/export.

## Embedded model workspace

Version 0.7 can gather public manufacturer files through chat. Inspect them under **References**, choose **Create a new part**, and ask to import a project STEP reference. Approval creates a separate project-owned native part with an imported solid, native checks, saved working file and checkpoint. One standalone product/solid is supported; assemblies, surfaces and external dependencies are rejected. Original feature history is not recovered, but supported native features can be added. Live qualification includes a 30 × 20 × 10 mm round trip, native hole and reopening the SLDPRT with its STEP source unavailable. See [reference workflow](reference-workflow.md).

Drag to orbit, scroll to zoom, right-drag to pan; use Fit or standard views to orient. The body list provides local hide/isolate; the native feature labels identify face ownership, not the complete editable feature tree. **Focus model** maximizes drawing space and **Show conversation** brings chat alongside it. **Conversation** displays full chat. Refresh after geometry changes made directly in SOLIDWORKS; app edits refresh automatically. Nothing is continuously polled from CAD.

Choose Faces or Edges and click the actual displayed geometry. A part pick resolves a native persistent reference and displays native face area/frame or edge length. With a face selected, Codex can use “this face” through the same broker tools. Mesh buffers are not sent to Codex or stored in operation history. Picks expire after geometry/configuration changes, target changes or worker restart.

For a planar face on a project-owned single-solid part, **Sketch on face** turns the view normal to the support. Draw a circle/rectangle by dragging or enter coordinates relative to the shown face-centre frame, then specify a positive blind depth and Add/Cut material. **Review face feature** uses the existing approval card. Only the approved native operation creates a constrained editable sketch/feature; the drawn outline is a preview. Curved-face attachment, arbitrary profiles, through-all/up-to-surface modes and explicit multi-body feature scope are not implemented. Finish any native open sketch first. Save later edits with **Save working part and revision**.

An exact picked edge exposes reviewed fillet/chamfer controls. **Dimensions** reads native dimensions and offers positive driving lengths for review; angular, equation-driven and reference dimensions are not edited there. Read-only external parts can be viewed without making an editable copy. Assemblies expose local geometry highlights and the [read-only component/mate inspector](assemblies.md), with no component/mate modification controls.

Version 0.6 adds **Measure faces** for parts. Pick two distinct native planar faces to see the acute angle between their support planes and, if parallel within 0.000001 degrees, their offset in mm. Opposing normals are handled. This is read-only and available for external parts. It does not report minimum distance between trimmed faces or infer wall thickness. Curved faces and assembly component measurement are not exposed; geometry/configuration changes invalidate the picks.

This is native display tessellation, not machining geometry or a replacement geometric kernel. The preview is bounded to 50,000 triangles, 2,000 faces, 5,000 edges, 200,000 edge points, 100 solid bodies and 10 MB. Missing face tessellation or oversized models report an unavailable view rather than a partial editable mesh. Failed edge display is reported separately. Native BRep measurements and persistent references determine checks and edits. The renderer uses [Three.js](https://threejs.org/docs/pages/WebGLRenderer.html); mesh extraction uses the official [GetTessTriangles API](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IFace2~GetTessTriangles.html), with actual [ModelToSketchTransform](https://help.solidworks.com/2025/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.ISketch~ModelToSketchTransform.html) for native sketch coordinates.

## Checks and recovery

Model details includes native features/errors, sketch constraint status, actual solid bodies, body integrity (`IBody2.Check2`), mass properties and extreme-point bounds. It reports configuration and unsaved state. Checks do not establish strength, manufacturing suitability, dice fairness or every aspect of design intent. Assembly/drawing modelling is outside the qualified part workflow. Native SOLIDWORKS edge selection plus **Selection** remains available alongside embedded picking; its returned `selection:` token can target fillet/chamfer features. Embedded `face:`/`edge:` picks verify native identity, configuration and update stamp. Recapture after a geometry edit or bridge restart.

Every feature plan starts with a native copy checkpoint, including unsaved state. A failed plan stops and retains the partial part/checkpoint. Cancellation waits for a started native feature and stops before the next. Restore opens a distinct native copy and leaves the original open. Stable model/asset IDs and atomic project manifests persist working files, checkpoints and revisions across restarts. Immutable files are hash-verified on recovery; missing/changed files are unavailable. Document handles and captured selector tokens remain session-local COM identities. Refresh connections and open the saved project asset after restart. This is file recovery, not an atomic native crash transaction journal; automatic replay, retention and referenced assemblies remain open.

Feature plans and face features have a 15-minute native deadline; viewport/assembly reads and file/recovery operations have 3 minutes, and other reads have 20 seconds. Modal dialogs can block COM. An unknown write outcome locks further writes until restart and inspection, with no automatic replay. Repeated completed request IDs in the same worker return the cached result. Runtime native code and CAD files are trusted, not OS-sandboxed.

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
& "$env:LOCALAPPDATA\CAD Copilot\runtimes\solidworks\Scripts\python.exe" scripts/test-solidworks-viewport-live.py
& "$env:LOCALAPPDATA\CAD Copilot\runtimes\solidworks\Scripts\python.exe" scripts/test-solidworks-assembly-view-live.py
node scripts/smoke-viewport-live.mjs
node scripts/smoke-assembly-view-live.mjs
```

These runners create synthetic parts and retain them for inspection. Do not run native mutation runners concurrently. The direct dice test created a 20 mm cube, R1.5 edges, 21 diameter-3 mm cylindrical recesses 0.8 mm deep, and 0.15 mm chamfers. Opposite face counts sum to seven. One valid native solid, fully defined sketches, no feature errors and native/STEP files were verified. Chamfer selection by a pip feature may include the recess floor edge as well as its entrance. Spherical pips and fair dice balance are not established. Evidence and remaining scope are in [validation](validation-2026-12-05.md).

Set `CAD_COPILOT_VIEWPORT_CHAT=1` for the optional real Codex-selected-face boss test; only its synthetic project enables cloud processing. `CAD_COPILOT_PACKAGED_EXE` selects an unpacked production executable for compatible desktop runners. The assembly UI runner expects the direct assembly fixture to remain open. See [0.5 validation](validation-0.5-2026-12-06.md).

## Upstream integration

The Python STA worker imports a pinned MIT SolidWorks-MCP library directly; it does not run its MCP server or expose its complete tool table. Only our schema-validated declarative operations are reachable through private child-process pipes and the canonical permission broker. Source and licence are preserved under bridges/solidworks/vendor. The earlier C# inspection fallback remains packaged.

The connector calls the official local SOLIDWORKS COM API. It does not use a cloud modelling endpoint, generated macros or mouse/keyboard automation. The pinned library wraps real native calls; the application exposes only its qualified subset. See [0.4 native evidence](validation-2026-12-06.md) and [assembly next steps](assemblies.md).
