# SOLIDWORKS compatibility probe

The initial adapter is read-only. It detects COM registration and running processes, attaches through `Marshal.GetActiveObject('SldWorks.Application')` from a dedicated Windows PowerShell STA process, reads revision and enumerates documents. It refuses ambiguous multiple-running-instance automation. It never launches COM automatically or creates/modifies a document.

Run SOLIDWORKS using your own licensed installation, then choose **Check connections** or `npm run diagnose`. The PowerShell script uses a process-local execution-policy bypass solely to run the repository probe; it does not change Windows policy. COM calls have a 15-second process timeout because CAD modal dialogs can block automation.

Detected initially: SOLIDWORKS 2025 `33.3.0.0092`, installed and COM-registered, not running. No COM attachment, native modelling, export or Maker result is implied by that finding.

The next modelling implementation should adapt [hjbaard/SolidWorks-MCP](https://github.com/hjbaard/SolidWorks-MCP) (MIT) behind the canonical broker rather than rewriting its full COM tool layer. Before enabling tools, establish correct document routing, STA ownership, scratch-document checkpoints, early-bound API compatibility and explicit metres/radians conversion. Native undo is not a complete assembly backup.

SOLIDWORKS Connected for Makers remains **unverified**. Identify the actual edition and test attachment, inspection, sketch/feature creation, dimension edits, screenshots, assembly handling, exports and macros individually. Upstream claims about 3DEXPERIENCE do not establish this installed edition's capabilities. Do not bypass licensing or Maker watermarks. See [official API documentation](https://help.solidworks.com/2026/english/api/sldworksapiprogguide/Welcome.htm).
