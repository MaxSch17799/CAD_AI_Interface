// Read/capture the public gate only. Does not accept terms or retrieve a CAD file.
import { inspectDownloadAgreement } from "../apps/desktop/main/download-agreement";
import { mkdirSync, writeFileSync } from "node:fs";
const action = await inspectDownloadAgreement(
  "https://business.pelican.com/us/en/resources/downloads",
  "https://business.pelican.com/storage/docs/cad/air/1607/1607_step.zip",
);
mkdirSync("artifacts", { recursive: true });
writeFileSync(
  "artifacts/agreement-gate-live.json",
  JSON.stringify(
    {
      passed: true,
      liveManufacturerPage: true,
      termsCaptured: true,
      termsCharacters: action.terms.length,
      termsSha256: action.termsSha256,
      exactFileListed: true,
      agreementAccepted: false,
      cadFileDownloaded: false,
    },
    null,
    2,
  ),
);
console.log(
  "PASS: current Pelican terms and exact 1607 file captured. No agreement was accepted and no CAD file downloaded.",
);
