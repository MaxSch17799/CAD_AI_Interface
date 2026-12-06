# Third-party notices and licensing

The SOLIDWORKS modelling connector vendors the MIT-licensed Python source of [hjbaard/SolidWorks-MCP](https://github.com/hjbaard/SolidWorks-MCP), version 0.21.0, commit `8fc4ecca9a774e1cdd40638689b2e13ab8db0770`. Its original MIT copyright/licence is preserved in [SolidWorks-MCP.LICENSE](bridges/solidworks/vendor/SolidWorks-MCP.LICENSE), with provenance in UPSTREAM.txt. Our worker imports the session library and exposes a restricted operation allowlist, not the upstream MCP server/full tool surface. pywin32 is a separately installed PSF-licensed runtime dependency; its distribution notices remain authoritative.

No source from Cxddie, FreeCAD MCP, ChatCAD, CAD Agent or AgenticCAD is included. FreeCAD and SOLIDWORKS are separately installed products, not bundled engines. Codex/Claude binaries and account credentials are not bundled.

Runtime dependencies are installed through npm and pinned in package-lock.json. Their own licence files remain authoritative:

| Dependency                            | Upstream licence                                       |
| ------------------------------------- | ------------------------------------------------------ |
| Electron                              | MIT (plus Chromium/Node and bundled component notices) |
| react-markdown                        | MIT                                                    |
| React / React DOM                     | MIT                                                    |
| Vite / Vitest                         | MIT                                                    |
| TypeScript                            | Apache-2.0                                             |
| Zod                                   | MIT                                                    |
| Radix UI Dialog                       | MIT                                                    |
| Lucide React                          | ISC                                                    |
| Model Context Protocol TypeScript SDK | MIT                                                    |
| Electron Builder                      | MIT                                                    |
| Playwright                            | Apache-2.0                                             |
| esbuild / tsx / Prettier              | MIT                                                    |
| Three.js                              | MIT; full notice in licenses/three.LICENSE             |

The embedded native model viewer uses Three.js 0.187.0 and its OrbitControls addon. Its upstream MIT notice is preserved in licenses/three.LICENSE and included with the packaged application. It renders native display tessellation; no CAD engine is bundled with it.

The repository is private by package configuration. The owner has not selected a source-code distribution licence; do not infer an open-source licence from the development tools. Review the dependency notices and any adopted upstream code before public distribution. Installer signing and distribution qualification are not complete.
