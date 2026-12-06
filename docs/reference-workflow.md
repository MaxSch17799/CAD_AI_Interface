# Reference research and image-assisted CAD

Version 0.7 adds project reference tools independently of the CAD connection. With project cloud processing enabled, ask: “Research the Peli 1607 Air case, gather its public manufacturer references, inspect the drawings and propose a model.” The agent can use live web search, read public pages, download supported reference files and inspect them without asking the engineer to collect them first. Research also works without a CAD target. Select an explicit application/new-part target before a native import or build.

## Engineer workflow

1. Describe the product, required fidelity and intended use. The agent checks existing references, finds authoritative sources and gathers accessible files.
2. Open **References** beside Model details and Connections. Downloaded assets appear automatically after the task. Attach local PNG/JPEG/WebP, PDF or STEP files when needed. Preview drawing pages, expand/zoom and open the original source. Reference files remain in this project across restarts.
3. The agent inspects images or rendered PDF pages with actual vision input. PDFs also return available text; scans still have a rendered page. Relevant crops help inspect small dimension annotations.
4. Review the evidence and assumptions. Printed dimensions, native measurements and calibrated image estimates are different evidence classes. A photo alone cannot determine hidden geometry, depth, exact radii or manufacturing intent.
5. For a standalone STEP, select **SOLIDWORKS → Create a new part** and ask to import the project reference. Review the concrete import card. It creates a separate project-owned SLDPRT, checks its solid geometry, saves it and records a recovery checkpoint. Subsequent supported native features can be added in the existing model workspace.

The source STEP stays intact. The imported body is a BRep solid; it does not recover the manufacturer's original sketches, constraints or feature sequence. Native additions remain editable. Initial import accepts one product/one valid solid/no surface bodies/no external file dependencies. STEP assemblies, multibody references and uncertain structure are rejected rather than silently flattened. 3D Interconnect is temporarily disabled for independent import, then its original setting is restored and checked. Failed import and pre-admission cancellation restoration are covered by live tests.

## Agent tools

| Tool                      | Purpose                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Built-in Codex web search | Find public manufacturer/product/reference sources; search activity appears in the app                        |
| `read_reference_page`     | Bounded page text, links and image URLs; no script execution                                                  |
| `download_reference`      | Store a public supported file with UUID, source/final URL, SHA-256 and time                                   |
| `list_references`         | Discover this project's downloaded and attached assets                                                        |
| `view_reference`          | Actual image or PDF-page vision input, optional crop, page text and coordinate metadata                       |
| `measure_reference_image` | Known-scale orthographic pixel estimate, with calibration source, page/view identity and explicit limitations |
| `import_reference_step`   | Reviewed typed native import through the CAD broker; no arbitrary filesystem path                             |

`view_reference` returns `measurementInput` identifying the asset, page, crop and deterministic view ID. Measurements consume those fields and endpoints in the displayed image's top-left pixel frame. A changed crop/view is rejected. The known dimension must be in the same undistorted orthographic plane; perspective measurements are rejected. Pixel sensitivity is reported, not a comprehensive uncertainty bound. These estimates are not manufacturing measurements.

## Boundaries

Only public HTTP(S) sources are downloaded, with DNS/address checks, pinned lookup, validated redirects, time/byte limits and content detection. Local/private destinations, credentials, custom ports, executables, HTML disguised as CAD and archives are rejected. Files use generated names and project-owned immutable hashes. Images are limited before decoding to 40 megapixels; display images are bounded to 2400 pixels on the longest side. PDF inspection selects one page, with a 500-page input cap. Downloads are limited to 32 MiB; native STEP import is limited to 30 MiB. Each project currently holds at most 200 references.

Sites may block automated access, require sign-in, or present a legal download agreement. The agent should use other legitimate public sources and surface a specific remaining obstacle. It cannot silently accept an agreement, bypass an access gate or promise that the source's licence permits cloud upload. Peli's CAD-download page presents an agreement; the ordinary public catalogue was used for the autonomous research acceptance test instead. Manufacturer files are local project data and are never committed to this repository.

Images/PDF pages are sent to the selected cloud AI only through an explicitly requested agent turn in a cloud-enabled project. Local preview needs no cloud processing. Base64 image bytes are delivered as App Server `inputImage` items, excluded from JSON tool text and app operation/history logs. Managed Codex may retain its own conversation according to its account settings.

## Remaining work

Reference-plane sketch pictures, manual calibration/dimension annotation controls, geometric tracing/segmentation, arbitrary constrained profiles and visual model/reference overlay are not implemented. Reading a drawing and planning supported native features is available; automatic faithful reconstruction of every moulded detail is not. Current assembly tooling remains read-only. Inch-authored STEP inputs, complex AP242 structures and imports from other CAD versions need further native qualification.
