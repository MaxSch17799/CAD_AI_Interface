# 0.10 validation — 7 December 2026

The qualification uses isolated synthetic project parts. Existing user SOLIDWORKS document paths, update stamps and modified flags were compared before/after, and the original active document was restored. No user modelling prompt was replayed.

## Source and native qualification

- TypeScript check/build passed; 110 tests across 25 files passed. Markup tests cover local immutable storage, actual image inputs, consent, stale/foreign references, decoded image/camera/ray limits and excluding pixels/mesh buffers from persisted histories/logs. Existing reference integrity checks apply to markup assets too.
- 28 SOLIDWORKS and 12 FreeCAD Python tests passed. Pure native-ray decoding covers unsorted forward/behind hits, mm/metre conversion, inside origins, malformed results, front-edge/tangent rejection and coincident ambiguity.
- `test-native-ray-live.py`: real native overview-to-face selection of distinct top/side faces; repeated same-face token reuse, miss and inside-body ray, native area, unchanged native selection/stamp/save flag, followed by a synthetic cut and rejection of the old snapshot. Only the clean saved synthetic part was closed.
- `smoke-model-markup-live.mjs`: real desktop/broker/SOLIDWORKS 100 × 80 × 5 mm plate with an 80-instance blind-hole pattern (166 faces, 8,240 display triangles). Right-click in its lightweight preview resolved an exact native planar face and enabled supported actions. Reference and drawing created no AI messages or native changes. Blank-space context clicks did not reuse the face; right-drag remained pan; native face zoom worked.
- Freehand, arrow and literal text survived frozen-view resizing at 1100 × 720, 520 × 600, and 150%/200% zoom. Attach remained reachable. Viewport banners no longer appear over the editor. Source PNG capture excludes the application UI.
- A live Codex request received the actual annotated PNG and verified native face metadata. It read **KITE 73**, present only in the image, and used `inspect_reference` to verify normal [0, 0, 1]. No modify/sketch operations occurred. The official App Server user-image input differs from dynamic tool output; both use their respective native protocol shapes.
- `smoke-viewport-live.mjs`: retained real native plane-angle measurement, canvas face pick, mouse/numeric circle, review before write, native pocket/volume/integrity checks, refreshed mesh and driving dimensions passed. The fixture was saved and closed; original user documents were preserved.

## Distribution qualification

- `npm run package:win` succeeded. The final packaged executable passed the same real native overview/right-click/freehand/arrow/text/attachment path, including blank-space and right-drag behavior, face zoom, small-window/150%/200% zoom, and actual blind-image Codex delivery. Existing native user documents were preserved.
- The long-workflow/composer regression passed in both source and packaged executables at 1100 × 720, 800 × 600, 520 × 600, and 150%/200% zoom. Root scroll stayed zero and the input/Stop remained visible. Keyboard/IME/review/activity regression also passed.
- The per-user silent installer exited 0. Installed executable, app.asar and modified native bridge files match the tested unpacked package; native source hashes match too. Installer SHA-256: `b472d644e6361ba6c1b307b34afda9258f5e93773f55f012349669df189197e2`.
- All six project payloads and preferences were exactly preserved before normal startup. After installed qualification, five remained byte-for-byte identical; the current project changed only its verified native connection binding/update timestamp and appended one `get_viewport` read. All previous operations, conversation, plans, workflow state and cloud consent remained exact. No native write or AI request was replayed.
- Installed 0.10.0 opened visibly using normal user data and a minimal terminal PATH, with authenticated Codex and both CAD connections ready. The desktop shortcut retains its installed executable target.

## Practical limits

Native ray picks currently support part faces. Exact edge selection/per-body visibility uses detailed geometry. Assembly view annotations have no editable native face token. Screen marks do not create arbitrary constrained profiles or measure physical dimensions. Native circle/rectangle face features remain restricted to owned single-solid planar parts. Maker/Connected and other SOLIDWORKS versions were not qualified by these tests.

Primary protocol/API references: [SOLIDWORKS RayIntersections](https://help.solidworks.com/2026/English/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IModelDocExtension~RayIntersections.html), [native hit layout](https://help.solidworks.com/2022/English/api/sldworksapi/SolidWorks.Interop.sldworks~SolidWorks.Interop.sldworks.IModelDoc2~GetRayIntersectionsPoints.html), and [Codex App Server turn input](https://developers.openai.com/codex/app-server/#turns). Live checks used the installed SOLIDWORKS 2025 Student 33.3.0 and official Codex executable.
