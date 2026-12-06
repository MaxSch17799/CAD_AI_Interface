# Version 0.6 validation — 6 December 2026

## Disabled Send diagnosis and correction

The actual installed 0.5 app had SOLIDWORKS connected, New part selected, cloud consent enabled and a nonempty prompt, while Send remained disabled. Connections reported “Cannot start Codex”; Settings used the default `codex` command. The development terminal found the official OpenAI VS Code extension's binary through its added PATH. The desktop launch environment did not contain that addition. Earlier terminal-launched installed tests therefore missed this case.

The provider now resolves an absolute installed native executable without a shell or private authentication reads. It checks native PATH/local-bin/known official npm layouts and installed official OpenAI VS Code/Insiders extensions, preferring the newest extension version. Explicit configured paths override discovery. Diagnostics records the actual executable. Changing the setting reprobes and invalidates old status; stale concurrent provider probes are not reused.

Shared main/renderer prompt readiness identifies consent, unavailable AI, archived state, target mismatch and empty text. The composer exposes the reason and recovery controls. Local per-project unsent text survives restart, and preflight submission errors restore it.

## Automated and desktop regression

- TypeScript check, production build and 39 tests across eleven files passed.
- Twelve FreeCAD policy/HTTP tests and nine SOLIDWORKS repository/plane-math tests passed. Bridge Python compilation passed. Pure tests do not establish native geometry support.
- `smoke-readiness-ui.mjs` launched real Electron with PATH restricted to Windows/System32. Real installed Codex discovery, handshake, existing sign-in and model discovery succeeded. A renderer-only failure fixture disabled Send with its exact reason; Retry AI connection recovered through actual diagnostics. Consent toggling immediately changed readiness. A mocked send handler checked button submission and rejection recovery without CAD writes. The local draft survived app close/reopen.
- Standard Electron security/theme/stream, approval/keyboard/IME/activity, and project lifecycle/safe Markdown regression runners passed.

## Real CAD qualification

All native mutation runners are serialized and use synthetic project parts, not user CAD files. Native engine remains SOLIDWORKS 2025 Student revision 33.3.0. `smoke-plan-chat-live.mjs` runs with `CAD_COPILOT_MINIMAL_PATH=1` to exercise the exact desktop discovery case through Send, real Codex, stored review/change/approval and native geometry.

`test-solidworks-viewport-live.py` adds native two-face checks: opposing cube faces have 20 mm support-plane offset, adjacent planes have a 90-degree angle and no parallel offset. It also exercises an underside inward cut, top-face cut, opposite-oriented side boss, exact edge fillet and stale references. Native volume checks account for both independent circular pockets. `smoke-viewport-live.mjs` adds actual canvas picks for a 90-degree planar measurement before its reviewed mouse-drawn/numeric cut workflow. Assembly direct/UI fixtures retain repeated-instance native transform/bounds checks and read-only operation history.

The final packaged executable passed the clean-PATH readiness test, real Codex Send → stored proposal → request changes → approval → native 30 × 20 × 10 mm R1 block build and saved-parts library. The actual WebGL viewport passed face picking, native 90-degree plane measurement, reviewed mouse/numeric circle cutting, native validation, automatic refresh and dimensions. Direct native tests passed 20 mm opposing-plane offset, 90-degree adjacent planes, both top/underside inward pockets, outward side boss, exact edge fillet and stale picks. Direct and packaged assembly fixtures passed repeated transformed instance bounds, component inspector and read-only operation history. One earlier source runner reached a successful build but raced automatic viewport refresh before the saved-parts read; waiting for the actual mesh before that read corrected the acceptance runner, and the complete packaged workflow passed.

Package SHA-256 checks matched native worker/view/plane helper, unchanged pinned native library, main/preload bundles and Three.js notice to source/build output. The 0.6 per-user installer exited zero. Installed startup was tested with only Windows/System32 on PATH and found ready Codex/FreeCAD/SOLIDWORKS connections. All four project rows and preferences matched the pre-upgrade backup before restoring the selected CAD target. The original unsent Peli case-model prompt was preserved locally, restored in Test_02 after the upgrade, and the actual desktop-launched app showed an enabled Send button with “Ready to send · Codex connected.” That prompt was not submitted. Backup/evidence remains ignored under `artifacts/pre-upgrade-0.6` and the release reports.

Native display tessellation and support-plane offset do not establish machining accuracy, minimum face distance, strength or design intent. Assembly editing/mates/dependency-aware recovery remain open. Other geometry/configuration/version cases retain the qualification limits from 0.5; the real AI-selected-face fixture was not repeated for 0.6, while the actual face/measurement/edit broker UI and new-model AI workflow were repeated.

Raw evidence stays under ignored `artifacts/`: readiness UI report, plan-chat/native viewport/assembly reports, packaged integrity and installed-upgrade checks. The user’s unsent case-model prompt is preserved locally and is not submitted by these tests.
