# Native SOLIDWORKS assembly workspace and implementation plan

Status in 0.5: read-only native SLDASM viewing and structure inspection are implemented. Component insertion, movement, mate editing and assembly-owned save/recovery are not exposed. Separate parts aligned in space do not constitute a constrained assembly.

## Available now

Select an already open assembly in the document toolbar. The embedded view displays resolved leaf component solid bodies in assembly coordinates, including distinct repeated instances with different placements. Orbit, zoom, fit and hide/isolate remain local to the app. Assembly face/edge highlights use view-only IDs and cannot become part-editing references.

In Model details, **Read components and mates** reads the native instance hierarchy, file paths, referenced configurations, fixed/free state, suppression/resolution state, transforms and mate summaries. Display translations are converted to millimetres. Suppressed components remain in the tree but are omitted from the mesh; unresolved/lightweight components require explicit resolving in SOLIDWORKS and produce a warning. The app does not load/resolve files automatically. A free component or absence of mate errors does not establish a fully constrained assembly.

Live acceptance created only a synthetic test assembly with two instances of one saved fixture part, one fixed and one translated/rotated. Render bounds matched independently measured native component bounds; the real desktop displayed both instances and the structure inspector without modelling writes. The fixture used native insertion APIs directly for qualification; no assembly-creation endpoint is advertised by the app. Nested, mirrored, virtual and lightweight assembly cases remain unqualified. See [0.5 validation](validation-0.5-2026-12-06.md).

The next useful increment will assemble project-owned, saved standalone parts, preserve component/configuration identities, and create real mates through the official local COM API. It must preserve every referenced part alongside the assembly when reopening or sharing a project.

## First acceptance workflow

1. Retain the implemented native document-kind/instance/configuration discovery and extend project manifests with assembly dependency ownership. Add a validated `build_assembly` plan with component aliases, project asset IDs, placements and supported mate definitions. Keep exact stored approval and project binding.
2. Create a native assembly through `ISldWorks.NewDocument` using a configured assembly template. Load component files through `OpenDoc6`, then insert instances through `IAssemblyDoc.AddComponent5`. Convert placement millimetres to metres. Verify component count, exact file paths, configurations and transforms.
3. Fix a selected base component, verifying `IComponent2.IsFixed`; place subsequent instances through native transforms. Use component-context datum/persistent references rather than guessed face indexes or localized plane names.
4. Create coincident, concentric and distance mates through `CreateMateData` / `CreateMate`. Rebuild and report native mate errors, missing/suppressed/lightweight components and intentional remaining motion. Do not equate every unconstrained component with a failure if motion is intended.
5. Save an SLDASM plus its complete owned dependency closure. Close only the clean synthetic test assembly, reopen from disk and verify references, configurations, component count, transforms and mates. Revision/recovery must preserve the whole dependency set, not just copy the SLDASM file.

First fixture: a project-owned base and pin/bracket, fixed base, verified standard mates, save/reopen with no missing references. Then connect the approved plan through desktop chat. Nested assemblies, external dependency import, virtual components, in-context edits, motion studies, drawings and BOM generation follow separately.

## Official API references

- [IAssemblyDoc API](https://help.solidworks.com/2026/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IAssemblyDoc.html).
- [AddComponent5](https://help.solidworks.com/2026/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IAssemblyDoc~AddComponent5.html): component files must already be loaded in memory.
- [CreateMate](https://help.solidworks.com/2023/english/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IAssemblyDoc~CreateMate.html) and [CreateMateData](https://help.solidworks.com/2020/English/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IAssemblyDoc~CreateMateData.html).

These establish API availability, not qualification of this connector. Implementation must verify signatures against the installed 2025 type library and pass native acceptance on that installation. In particular, legacy `IModelDoc2.SaveAs3` returns a status code in the installed wrapper; it is not the newer extension method with a different signature.
