# Working on model faces

Open **Model & chat**, select **Faces**, and click a surface. A native part face highlights green; hover highlighting in detailed previews helps locate individual faces and edges. Drag to orbit, wheel to zoom, right-drag to pan, and use Fit/standard views to recover the view. You can zoom closely into small features. Large parts retain a lightweight display while a click resolves just the selected native face.

Right-click without dragging to select the face under the cursor and open its actions. A blank-space click clears the previous selection; its menu offers view actions. Shift+F10 opens actions for the current selection when the canvas has keyboard focus. Escape closes the menu or clears selection; arrow keys navigate menu actions.

- **Reference this face** captures the viewport and exact native face into a draft attachment. This makes the reference explicit even when your written instruction is simply “modify this face.” Click its chip to preview or remove it from the prompt.
- **Draw instructions for this face** opens a frozen image editor. Draw freehand, arrows or rectangles. Select Text, enter a label and click to place it. Undo/clear correct marks; the instruction field carries dimensions and design intent. Attach adds the image to the draft. Cancel leaves the draft unchanged.
- **Look normal to face** aligns a planar face with the camera. **Zoom to face** frames the picked face. Curved faces can be referenced and marked up; they do not have a planar sketch frame.
- **Sketch on this face** opens the dimensioned circle/rectangle tool on an editable project-owned single-solid part. Drag or enter profile coordinates/dimensions, choose blind add/cut depth, then review the native feature. Approval creates a constrained native sketch and validates the feature. Visual marks alone do not create CAD geometry.

You can also use **Annotate view** without selecting a face. Only the 3D canvas is captured, with its current orientation and highlight; chat and other application windows are excluded. The image stays fixed while you draw, including across window resizing. Model-view attachments are retained in the project's References library and are previewable from sent messages.

Attach up to four current model views, write the instruction and press Send. The AI receives their actual images and verified face/frame/source context. Local capture, annotation and preview do not start an AI turn. Cloud processing consent is required to send, and native changes follow the project's CAD permission/review settings.

The host rechecks the document, configuration and geometry revision before attaching/sending. If the geometry changed, a document was replaced, or the native connection restarted, keep the old image as a historical reference and recapture the current face. The existing drawing and draft remain available when an attachment fails. Tokens never silently retarget another document or face.

Freehand marks use image coordinates; their pixels do not establish millimetres. Include engineering dimensions or let the agent ask for missing values before a reviewed plan. General constrained profiles, native sketch pictures, curved-face sketches, assembly face editing and FreeCAD embedded viewing are future work. Exact edge selection/per-body visibility still use **Load detailed geometry**; a failed detailed read preserves the lightweight display.
