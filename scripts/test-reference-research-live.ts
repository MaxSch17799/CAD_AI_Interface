import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdtempSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  ReferenceLibrary,
  referenceTools,
} from "../apps/desktop/main/references";
import { CodexProvider } from "../packages/ai-providers/src/codex";
const workspace = mkdtempSync(resolve("artifacts/autonomous-research-")),
  projectId = randomUUID();
const library = new ReferenceLibrary(workspace, projectId),
  provider = new CodexProvider({
    executable: process.env.CAD_COPILOT_CODEX_PATH || "codex",
  });
const calls: any[] = [];
let text = "";
try {
  await provider.run(
    {
      cwd: workspace,
      context:
        "Empty reference library, no CAD target. Public product research acceptance test.",
      effort: "medium",
      tools: referenceTools,
      prompt:
        "Research the Peli 1607 Air case yourself. Find an official public manufacturer brochure or product drawing, download it into this project, actually inspect the relevant image/PDF page, and report the published interior/exterior dimensions with units and source. Do not ask me to gather the references. Do not build CAD. Do not accept any legal download agreement or fetch agreement-gated CAD files; an ordinary public brochure is sufficient. If the main product page blocks access, find another legitimate official public source.",
    },
    (event) => {
      if (event.type === "text") text += event.delta;
      if (event.type === "progress") console.log(event.message);
    },
    async (name, args) => {
      const result = await library.execute(name, args);
      calls.push({
        name,
        args,
        ok: result.ok,
        data: result.data,
        error: result.error,
        imageCount: result.images?.length ?? 0,
      });
      return result;
    },
  );
  assert.ok(
    calls.some((c) => c.name === "download_reference" && c.ok),
    text,
  );
  assert.ok(
    calls.some((c) => c.name === "view_reference" && c.ok && c.imageCount > 0),
    text,
  );
  assert.match(text, /53[.,]5|535/);
  assert.match(text, /61[.,]3|613/);
  assert.ok(library.list().length);
  writeFileSync(
    "artifacts/autonomous-research-live.json",
    JSON.stringify(
      { passed: true, workspace, projectId, text, calls },
      null,
      2,
    ),
  );
  console.log(
    "PASS: agent autonomously found, downloaded and inspected manufacturer references.\n" +
      text,
  );
} finally {
  await provider.dispose();
}
