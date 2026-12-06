# Version 0.7 validation — 6 December 2026

Environment: Windows, installed official Codex/native App Server, SOLIDWORKS 2025 Student revision 33.3.0, existing private pywin32 runtime. Only synthetic native test parts were built or modified. The user's Peli request was not replayed as a modelling task. Manufacturer references and raw reports remain ignored local data.

## Automated and desktop checks

- `npm.cmd run check`: passed.
- `npm.cmd test`: 46 tests across twelve files passed. New coverage includes private/reserved URL rejection, actual format detection, cross-project/hash integrity, image-content transport without base64 text, source/crop/view-bound calibration, perspective/out-of-bounds rejection, image-only PDF raster rendering, and reference execution without a CAD target.
- `npm.cmd run test:python`: twelve FreeCAD policy/HTTP tests passed. `python -m unittest discover -s bridges/solidworks/tests -v`: eleven SOLIDWORKS asset/plane/reference tests passed.
- Production build and NSIS packaging passed. Production dependency audit reported no vulnerabilities (`npm audit --omit=dev`); the development dependency audit retains moderate findings.
- Real Electron startup/preload isolation, benchmark composer, light/dark settings and stream fixture passed.
- `smoke-references-desktop.mjs` passed against the packaged executable: main-process file-dialog attachment path, image preview, PDF page 5/text, enlarged reference/zoom, project isolation rejection, reviewed STEP import, exact imported bounds and actual native 3D canvas, reference persistence and restart. Native writes were serialized with other live CAD runners.

## Actual reference vision and autonomous research

`test-references-live.ts` downloaded the public manufacturer catalogue through the new service and rendered its relevant page. A blind synthetic PNG showed a red rectangle and the text “73 mm”; neither its colour, shape nor dimension was supplied in tool metadata. Real Codex called `view_reference` and correctly reported all three, and used built-in web search to find the official Peli product page. This establishes actual image input rather than merely returning image filenames or base64 text.

`test-reference-research-live.ts` started with an empty reference library and no CAD target. Without a supplied source URL or request for user files, the real agent searched manufacturer sources, downloaded the official Peli Air 2024 catalogue, inspected full and cropped PDF content, and reported interior 535 × 402 × 295 mm and exterior 613 × 478 × 337 mm from printed dimensions with source attribution. No legal agreement was accepted or gated CAD file downloaded. The rendered catalogue page was visually inspected during development as well.

The image-only PDF test has no text layer and verifies the rendered coloured drawing pixels; the scanned-page path is therefore exercised separately from PDF text extraction. It is not a qualification of arbitrary OCR accuracy or automatic engineering-drawing reconstruction.

## Native standalone STEP import

`test-solidworks-reference-live.py` created a synthetic native 30 × 20 × 10 mm block and exported STEP, registered that immutable reference, then imported through `import_reference_step` into a separate project-owned part. The imported solid passed native body/feature checks, bounds and 6000 mm³ volume. A 4 mm diameter × 5 mm deep native hole passed the independent expected volume check. The working SLDPRT/revision/checkpoint were saved; the part was closed and reopened while its STEP source was renamed unavailable. Native geometry and the addition remained valid with no external dependencies. The source hash remained unchanged.

The actual 3D Interconnect setting matched its original value after success. A synthetic importer failure after disabling Interconnect restored the previous enabled setting, and pre-admission cancellation left it unchanged. The setting was also restored to its original value after the test itself. A started native import is awaited, not force-aborted. Unit tests reject STEP assembly-use entities/multiple products and cross-project/tampered references before native loading.

Qualification is for a standalone millimetre-authored part on this native version. Original STEP parametric history, STEP assemblies/multibody import, inch-authored inputs and complex AP242 structures are not qualified by this fixture.

## Installed upgrade and user preservation

The 0.7 per-user installer exited zero. The installed executable passed startup/ready Codex/FreeCAD/SOLIDWORKS checks with PATH reduced to Windows/System32. Its actual Test_02 References tab displayed the newly staged official public catalogue and rendered page 5/text using packaged PDF/Canvas resources. All four existing project records, including conversation/context/consent, and saved preferences matched the pre-upgrade SQLite backup hashes exactly. No existing project was deleted or archived. The catalogue was added only to the project reference directory; the user's native CAD geometry was not changed.

After that exact comparison, the normal desktop-launched app's SOLIDWORKS/new-part target was explicitly rebound to the fresh native session, and catalogue page 5 was opened. The final comparison passed allowing only Test_02's binding/update timestamp and the existing bind behaviour's Codex thread-ID reset; history, consent, preferences and all other project fields remained unchanged. Clearing the provider thread handle starts a fresh context for the new native session and does not remove conversation messages. The app was left open, with no modelling request submitted.

Ignored evidence: `artifacts/reference-live.json`, `autonomous-research-live.json`, `solidworks-reference-live.json`, `references-desktop.json`, `installed-app-live.json`, screenshots and `upgrade-0.7-backup.json` plus its local SQLite backup. Test scripts and this report are committed; user files, credentials, downloaded manufacturer assets and raw test outputs are not.

Native sketch pictures, arbitrary tracing/profiles, visual reference/model overlay and assembly creation remain future work. Image estimates are explicitly estimates, not native dimensional verification, manufacturing acceptance or strength analysis.
