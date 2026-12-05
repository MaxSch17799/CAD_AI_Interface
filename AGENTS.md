# CAD Copilot development instructions

- This repository implements a local Windows engineering assistant. Read STATUS.md before continuing.
- Keep AI providers independent of CAD adapters. Route every CAD call through the typed broker.
- Bind tasks to immutable session/document IDs; never follow active-document changes mid-task.
- Millimetres and degrees are canonical. Convert explicitly at CAD boundaries.
- Never claim mock tests prove live CAD support. Report unavailable capabilities explicitly.
- Prefer named native parametric features, constrained sketches, independent geometry measurements and rebuild checks.
- Enforce permissions and validation in main-process/broker boundaries. Renderer has no Node or raw IPC access.
- Do not enable arbitrary CAD code execution by default. Local Python code is not sandboxed.
- Use authenticated loopback communication; serialize CAD mutations and dispatch FreeCAD calls on its GUI thread.
- Checkpoint before modifications. Cancellation stops new operations; rollback is a separate action.
- Do not read private authentication files. Use official Codex app-server auth and installed unmodified provider binaries.
- Never commit credentials, user CAD files, databases, logs, attachments, build output or environment files.
- Run npm run check and npm test for functional changes, npm run build for desktop changes, and Python tests for bridge changes.
- Maintain README.md, ARCHITECTURE.md, ROADMAP.md, STATUS.md, CHANGELOG.md and adapter setup guides.
- Keep commits small and descriptive. Do not select a public source license on the owner's behalf.
