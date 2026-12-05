# Project status — 5 December 2026

This is a working desktop proof-of-concept increment, not the complete production version described in PROJECT_BRIEF.txt. Phase 0's initial research and architecture are delivered. Phase 1's Codex transport is proven; the native CAD end-to-end exit criterion remains open. Phase 2 desktop foundations are implemented in parallel.

## Implemented

- Electron/React/TypeScript desktop app with secure preload and validated IPC, dark/light themes, sidebars, compact/always-on-top modes, persisted window bounds, project history, model/effort pickers, observable operation activity and diagnostics.
- SQLite provider-neutral projects/conversations/requirements/decisions/operation results, separate encrypted local bridge token and safe default cloud privacy.
- Official Codex App Server handshake, existing managed sign-in, model discovery, streaming/final-message fallback, dynamic tools, thread signature checks, cancellation, timeouts and process failure handling. Unrelated shell/apps/plugins/hooks/browser/computer/MCP tools are disabled per CAD thread; unsupported approvals are denied.
- Canonical broker: strict operation arguments, capability discovery, immutable task target, permission modes, single-use write approvals, serialized CAD execution, cancellation-before-admission and unknown-outcome write lock.
- FreeCAD authenticated loopback bridge and GUI-thread dispatch; native spreadsheet-driven constrained sketches, Pad, four-hole Pocket and outer corner Fillet; length editing preserving offsets; BRep measurements and validation; native snapshot/restore; STEP export with re-import volume/validity checks. **Implementation only; live geometry unverified.**
- SOLIDWORKS registered installation/process detection, STA COM attachment/document enumeration probe, ambiguity rejection. **No modelling tools exposed.**
- Official TypeScript MCP SDK server factory backed by the same broker callback, plus in-memory SDK communication test. No packaged standalone MCP launcher yet.
- Native regression specification, benchmark runner, diagnostic/live-provider/desktop smoke scripts and unsigned NSIS installer configuration.
- Full source brief, architecture, phased roadmap, continuation instructions, setup guides, research comparison and third-party notices.

## Verification evidence

| Check                       | Result and scope                                                                                                                                                                                                                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`             | Passed TypeScript checking                                                                                                                                                                                                                                                                     |
| `npm test`                  | 17 tests passed: mock broker/protocol contracts, SQLite reopen, real local HTTP client transport and official SDK MCP in-memory transport. No CAD engine in these tests                                                                                                                        |
| `npm run test:python`       | 12 passed: parameter/path/binding policies and actual HTTP authentication/origin/allowlist handling with a fake dispatcher. No native FreeCAD imported                                                                                                                                         |
| `npm run test:desktop`      | Passed against real Electron 45.6.1: startup, isolated preload/no renderer Node, benchmark prompt, dark/light settings and screenshots                                                                                                                                                         |
| `npm run test:codex:live`   | Passed real installed Codex 0.162.0-alpha.17.2: existing auth, discovered models, streamed/final response and exactly one local connection-check tool. No CAD geometry exercised                                                                                                               |
| `npm run benchmark:freecad` | **SKIPPED**, exit 2: FreeCAD/bridge unavailable. No geometry, constraints, export or rollback pass claimed                                                                                                                                                                                     |
| SOLIDWORKS live probe       | Installed 2025 binary 33.3.0.0092. Launched for read-only check. Running COM object attachment succeeded; `RevisionNumber` dispatch failed with `0x8002802B TYPE_E_ELEMENTNOTFOUND`. Not ready for automation; no model opened/created/modified                                                |
| Packaging                   | Unsigned Windows NSIS build created. Installer shortcut configuration present; installed-program/shortcut lifecycle not yet qualified                                                                                                                                                          |
| Dependency audit            | Production dependencies: zero reported vulnerabilities. Full development tree: 11 moderate advisories in Electron Builder's glob/minimatch/transitive tooling. High tar advisories addressed with current tar override. Release qualification must resolve/review remaining tooling advisories |

Machine-local screenshots/reports and generated schemas are intentionally ignored by Git. Test scripts reproduce them. No mock CAD sessions appear as real connections in the UI.

## Missing dependencies, known limitations and risks

1. **FreeCAD not installed.** User approval to install was requested and has not been received. Installation is not assumed. Native expression/API compatibility, empty-document snapshot, fully constrained sketches, fillet selection, STEP round trip and restore require the first live run. Do not mark Phase 1 complete before this.
2. **SOLIDWORKS COM dispatch failure.** Initial read-only connection found the active COM object but could not read its revision. Investigate typelib registration/edition/startup context using the licensed application. Do not repair registration or run an elevated installer without the user's approval. Maker/Connected compatibility remains unknown.
3. Codex dynamic tools are experimental. The installed generated schemas match, but future versions may differ. Neutral context survives restarts; direct thread resumption currently requires an in-memory known tool signature.
4. FreeCAD snapshots persist as files, but registration is bridge-session-local. Restore opens a distinct document and retains the original; no crash-recovery manifest, retention manager or assembly reference backup yet. Document IDs use native names within a random bridge generation; generic closed/reopened document-name reuse needs stronger lifetime identity before broad editing.
5. Unknown native operation outcomes block further writes until the app/bridge is restarted and the document inspected. There is no late-result polling or automatic recovery. Native operations cannot safely be force-cancelled.
6. Cloud consent and CAD tool permissions are enforced. The trusted CAD application/addons are not sandboxed. Native documents must be trusted. The addon needs a plaintext local token in its private configuration; the desktop copy is encrypted.
7. Voice, images/PDF/DOCX attachments, screenshot annotation, embedded actual 3D preview, broader modelling, drawings/assemblies/sheet metal, engineering calculations/manufacturing profiles, Claude, raw local models, project import/export/archive and third-party plugin loading are planned rather than represented as working features.
8. The app does not yet launch CAD from its UI, continuously monitor/reconnect CAD, provide a complete first-launch wizard, or detect all custom installation paths. It refreshes on demand and records unavailable capability states.
9. The development installer is unsigned, uses the Electron default application icon, and has no updater. Branding is configurable but production assets/signing remain open. No GitHub remote was created and no source licence was selected for the owner.

## Run and continue

Use `npm.cmd ci` then `npm.cmd run dev`, or `npm.cmd run build` and `npm.cmd start`. Run `npm.cmd run package:win` for an installer under `release/`. `CAD_COPILOT_DATA_DIR` optionally overrides the local app-data directory; normal launches use Electron's user-data location. See README.md and adapter guides.

Next: obtain FreeCAD installation approval, install/configure the bridge, run the exact 100/120 mm live benchmark and checkpoint restore, fix native issues, and repeat through Codex. Independently diagnose SOLIDWORKS COM and review the MIT upstream SolidWorks MCP for reuse behind our broker. Then complete connection lifecycle, durable recovery and multimodal inputs.
