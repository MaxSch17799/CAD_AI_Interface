# Engineering workbench

Open the desktop **CAD Copilot** icon. A new project prefers installed SOLIDWORKS; an explicit FreeCAD selection is retained. Research and local project tools do not require a running CAD program. Native work starts the preferred program when necessary, without adopting an unrelated active document. Native dialogs, licences and templates still require valid setup.

## References and decisions

Ask the agent to research manufacturer sources, gather images/drawings/STEP/ZIP files, extract the package and inspect useful references. **References** also supports local attachment, ZIP inspection/extraction, image/PDF preview and source links. Unsupported archive members remain in the immutable extracted batch; they are not executed. Indexed files retain the archive hash and original entry path. Retry extraction to reconcile interrupted reference indexing; the original archive stays intact.

Questions appear as inline buttons with optional changes/free text. An answer resumes that question, while native changes retain their concrete CAD review card. Pending questions survive restart. Recorded answers and full source details remain in Recorded decisions.

For Pelican CAD downloads, the agent can request the actual manufacturer agreement. Read the full captured terms and exact file before choosing **Accept and download**, **Decline**, or **Request changes**. Acceptance applies to one captured action; changed terms invalidate it. Other sites' accounts, CAPTCHAs and unsupported forms remain specific obstacles. No real manufacturer terms were accepted during development qualification.

## Documents, calculations and tables

Choose **Workbench** beside Model details. **Expand workbench** gives the editor more room. Create local Markdown notes, JSON specifications and CSV documents; each save creates an immutable revision. A stale revision cannot overwrite a newer document. Project folders include documents, calculations, tables, downloads and reports; names/renames do not change the project's UUID folder.

Calculate explicit quantities such as `100 N / (100 mm^2) to MPa`. Expressions support finite scalar arithmetic, physical units and the documented basic functions. They do not execute Python/JavaScript, assignments, matrices, filesystem operations or imports. Library initialization is bounded separately from five-second evaluation; the UI reports local work with AI idle.

Engineering tables have up to 26 columns, 100 data rows and 1,000 cells. A1 is the first **data** row, excluding the header. Enter physical values explicitly (`5 mm`); column unit labels do not implicitly convert bare numbers.

| Input | Meaning |
| --- | --- |
| `=A1*B1` | Dependent quantity |
| `=SUM(A1:A3)` | Bounded range sum; compatible quantities required |
| `=AVERAGE(A1:A3)` | Range mean |
| `=IF(A1>0, 5, B2)` | Lazy conditional; the unused branch is not evaluated |
| `=100 N/(100 mm^2) to MPa` | Explicit quantity conversion |
| `'=1+2` in the editor | Literal text, represented as `{literal:"=1+2"}` in the document |

SUM/MIN/MAX/AVERAGE, comparisons and listed scalar functions are supported. Cycles, missing inputs, incompatible units and unsupported functions show explicit errors. Editing clears prior results until **Save and recalculate**; applying a calculated dimension to CAD still requires a native operation and its review policy.

**Import XLSX** reads one data worksheet in a bounded worker and retains the original workbook/hash. Cached Excel formula results are discarded. Supported same-sheet formulas are translated from Excel's header/data row coordinates; external links and unsupported formulas are errors. **Export XLSX** writes formula inputs as text and preserves their intent, units and sources in a checksum-bound hidden metadata sheet. Reimport recalculates those inputs. Changes made to the visible Excel worksheet discard stale app metadata and import current visible values; literal text is not silently treated as a formula. This is a declared engineering subset, not a full Excel calculation engine.

## Staged native part workflows

Messages, workflow cards and live activity share one scroll pane; the prompt stays at the bottom of the window. Scrolling up to review earlier work pauses automatic following. Long command details remain expandable without moving the composer off-screen.

**Dictate** focuses the prompt and opens Windows voice typing, the same Windows facility available with **Win+H**. Review or edit the resulting draft, then Send. The Windows panel owns start/stop and microphone/language settings. It uses online recognition and needs internet and a working microphone; app cloud consent still separately controls sending the text/project context to the AI. No CAD Copilot speech API key is needed. See [Microsoft's voice typing guide](https://support.microsoft.com/en-us/accessibility/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc).

For complex part work, the agent can propose **Review staged CAD workflow**. The first release supports SOLIDWORKS parts: 2–8 stages, up to 12 features per stage and 64 total. Only the first stage can create a new part; remaining stages modify that exact returned project model. Existing-part workflows require an owned editable part. Assemblies and FreeCAD do not expose this tool.

Review the expected solid count, volume/tolerance and optional X/Y/Z size/tolerance for each milestone; expand **Reviewed commands** for the native operations. Tolerances are absolute mm³/mm. **Approve workflow** authorizes those stages, geometry checks and native saves. By default execution pauses after each verified and saved milestone. Inspect it using **Model & chat** or **Model details**, then **Continue with stage N**, **Stop remaining stages** or **Request revised workflow**. The continuation runs locally without another AI turn. A late repeated Continue belongs only to its displayed stage.

The card distinguishes native edit completion, measured checks and native save confirmation. A successful edit followed by a failed check/save remains completed geometry; it is never automatically rebuilt. Later stages stop. Inspect the partial model and request a replacement workflow for remaining work. Cancellation stops new operations; restoring a checkpoint remains a separate reviewed action. Running stages become interrupted after app shutdown. A changed target, model, configuration, revision or native session requires a fresh workflow; existing approvals are not silently migrated. Native checks establish the listed geometry/integrity results, not strength, manufacturability or all design intent.

## Native inspection and recovery

Large parts first load a lightweight whole-part mesh. It supports viewing, not exact topology selection or geometry measurement. **Load detailed geometry** requests face/edge data; complex parts may still exceed its read budget. Native dimensions remain separately paged.

For multi-solid plans, inspect current solid-body names/centroids/volumes and scope affected features explicitly. Support points must lie on the selected trimmed face. Native body ordering/naming can change after a feature, so inspect again between stages. Collateral-body changes reject the new feature through guarded rollback; this does not restore all earlier completed plan steps.

Before a native write, the app persists a dispatch receipt. Interrupted/unknown outcomes remain blocked across restart. Select and inspect the affected project-owned model, then explicitly acknowledge the recovery card to permit **new** plans. For an interrupted new-part build that cannot be inspected here, review it in native CAD and use **I reviewed native CAD; start a fresh part**. This retains the partial part and unknown receipt and discards old pending plans/questions. Other unresolved operations still require review. The interrupted operation is never replayed. A separately reviewed checkpoint restore remains available.

Verified saved project models reconnect by project/model identity, not title. Unverified unsaved/external documents require deliberate selection and, for editing, an independent project-owned copy. An approved, unstarted new-part plan can prepare the same program in a new session without another AI turn; existing-document plans cannot bypass revision/session checks.

The provider limits dynamic tool attempts and repeated unchanged failures, and stops on observed output/total-token thresholds or active processing (twenty minutes excluding accepted tool/question waits). Usage thresholds can overshoot between upstream notifications and do not bound every provider-hosted search activity or represent a billing cap. The latest turn's usage is a snapshot, with cached input and reasoning shown as subsets. A stopped turn retains completed native/project results; review them before continuing.

Unsaved workbench text/table inputs stay in a per-project local draft when switching tabs/projects or restarting. Save a document revision to create the durable project artifact. Drafts remain subject to browser storage capacity; a storage failure is shown in the editor.

Richer sketch profiles, native reference pictures/overlays, richer design-spec dependencies, articulated assemblies/mates and dependency recovery remain on the [roadmap](../ROADMAP.md).
