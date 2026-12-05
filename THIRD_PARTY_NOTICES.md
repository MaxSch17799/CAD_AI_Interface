# Third-party notices and licensing

No source from Cxddie, FreeCAD MCP, SolidWorks MCP, ChatCAD, CAD Agent or AgenticCAD is included. Their documentation informed architecture decisions; links and reviewed licence status are in docs/research.md. FreeCAD and SOLIDWORKS are separately installed products, not bundled engines. Codex/Claude binaries and account credentials are not bundled.

Runtime dependencies are installed through npm and pinned in package-lock.json. Their own licence files remain authoritative:

| Dependency                            | Upstream licence                                       |
| ------------------------------------- | ------------------------------------------------------ |
| Electron                              | MIT (plus Chromium/Node and bundled component notices) |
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

The repository is private by package configuration. The owner has not selected a source-code distribution licence; do not infer an open-source licence from the development tools. Review the dependency notices and any adopted upstream code before public distribution. Installer signing and distribution qualification are not complete.
