# Native SOLIDWORKS assembly implementation plan

Status: planned; no SLDASM tool is exposed in 0.4. Separate parts aligned in space do not constitute an assembly.

The existing local COM bridge can use the official assembly API. A first useful increment should assemble project-owned, saved standalone parts, preserve component/configuration identities, and create real mates. It must preserve every referenced part alongside the assembly when reopening or sharing a project.

## First acceptance workflow

1. Add document kind and referenced-asset/configuration metadata to project manifests and native discovery. Add a validated `build_assembly` plan with component aliases, project asset IDs, placements and supported mate definitions. Keep exact stored approval and project binding.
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
