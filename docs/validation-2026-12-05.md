# Live reference benchmark — 5 December 2026

Tested with the official FreeCAD 26.3 Windows x64 portable build and Codex App Server 0.162.0-alpha.17.2. These results used the real native engine and real Codex, with synthetic requirements and scratch documents.

| Measurement         |                                      Initial model |        Follow-up model | Result                                   |
| ------------------- | -------------------------------------------------: | ---------------------: | ---------------------------------------- |
| Length              |                                             100 mm |                 120 mm | Passed                                   |
| Width               |                                              80 mm |                  80 mm | Passed                                   |
| Thickness           |                                               5 mm |                   5 mm | Passed                                   |
| Holes               |                                        4 × Ø5.5 mm |            4 × Ø5.5 mm | Passed                                   |
| Hole edge offsets   |                                              10 mm |                  10 mm | Passed                                   |
| Outer corner radius |                                               5 mm |                   5 mm | Passed                                   |
| Volume              |                              39417.53319284328 mm³ | 47417.533192843286 mm³ | Matches independent analytic calculation |
| Sketches            |                             Both fully constrained | Both fully constrained | Passed                                   |
| Geometry            |                             One valid closed solid | One valid closed solid | Passed                                   |
| Rebuild errors      |                                               None |                   None | Passed                                   |
| STEP                | Valid single-solid re-import and volume comparison |     Same checks passed | Passed                                   |
| Structural strength |                                      Not evaluated |          Not evaluated | No FEA claim                             |

Final BRep measurements supplied bounds, cylinder centers/radii/areas, volume and topology. Checks used 0.00001 mm linear tolerance and relative volume tolerance 0.0000001 with a small absolute floor. Seventeen checks passed per state; structural strength was the eighteenth, explicitly not evaluated.

The native feature tree contains a parameter spreadsheet, PartDesign Body, constrained base sketch, Pad, constrained four-circle hole sketch, through-all Pocket and outer corner Fillet. Expression-driven hole positions retained adjacent-edge offsets after editing.

Direct adapter execution passed create, validate, STEP export, length edit, validate and second export. Real Codex then completed those same six CAD tool operations; independent validation outside the agent confirmed both states. Initial development found that a New document target must be created before inspection. Provider guidance was corrected and the live run repeated successfully.

Recovery restored the pre-edit checkpoint to a distinct valid 100 mm document while the original remained valid at 120 mm. Editable native copies were preserved. Desktop encrypted-token setup and real IPC/controller/broker validation also passed. The complete desktop chat then passed with four Plan first write approvals, real Codex, native creation/modification, validation and both STEP exports. This test found and fixed a renderer effect returning the scrolling API's Promise as a React cleanup value; an offline streaming regression was added. The addon was installed in the detected FreeCAD profile; autostart after restart remains unqualified.

Real Electron development and packaged-executable smoke tests passed. The per-user installer subsequently created desktop and Start Menu shortcuts. Uninstall and broad upgrade coverage remain open.

Raw evidence is in ignored `artifacts/benchmark-*.json`, `agent-benchmark.json`, `recovery-live.json`, `local-setup.json`, and `desktop-live-freecad.png`. Reproduce the direct benchmark with `npm run benchmark:freecad` and a configured `CAD_COPILOT_TOKEN`. Development harnesses are `scripts/test-freecad-live.ps1`, `scripts/benchmark-agent.ts` and `scripts/test-recovery-live.ts`; they use a private ignored config and scratch outputs. Recovery reference copies use exclusive creation, so use a fresh output directory for another full run.

## SOLIDWORKS continuation

The original PowerShell dispatch failure was resolved using compiled typed calls against the installed interop assembly. Revision `33.3.0` and native document enumeration succeed without registration repair. A persistent STA worker now exposes read-only native features/errors, solid-body volume/approximate bounds and selection references through the desktop broker.

A separate synthetic native test created an editable 100 × 80 mm rectangle/extrusion, measured 40,000 mm³ at 5 mm depth, changed its native depth dimension to 6 mm, rebuilt and measured 48,000 mm³, then saved a new SLDPRT. This proves native creation/edit access, not full mounting-plate acceptance or fully constrained sketch acceptance. Only generated scratch documents were changed. Maker remains unverified.

The live adapter test passed feature/body/selection inspection, stable handles across refreshes, inspection of a second inactive synthetic document, stale-session rejection and unsupported-write rejection. The desktop test passed real IPC/controller/broker inspection and selection, disabled unsupported controls and the running-instance CAD launch guard. Reports/screenshots are in ignored `artifacts/solidworks-*.json/png`; runners are documented in [SOLIDWORKS setup](solidworks.md).

Type checking, production build and 21 TypeScript tests passed. Twelve unchanged Python bridge policy/transport tests remain part of the regression checks. Vite development startup again passed while printing the optimizer dependency-bundling message, confirming that line alone does not establish a startup failure.
