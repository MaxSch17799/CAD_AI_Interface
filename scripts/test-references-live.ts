import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import { ReferenceLibrary } from "../apps/desktop/main/references";
import { CodexProvider } from "../packages/ai-providers/src/codex";
import { referenceTools } from "../apps/desktop/main/references";
import { createCanvas } from "@napi-rs/canvas";

mkdirSync("artifacts", { recursive: true });
const workspace = mkdtempSync(resolve("artifacts/reference-live-"));
const projectId = randomUUID();
const library = new ReferenceLibrary(workspace, projectId);
const canvas = createCanvas(700, 300),
  ctx = canvas.getContext("2d");
ctx.fillStyle = "white";
ctx.fillRect(0, 0, 700, 300);
ctx.fillStyle = "#b92328";
ctx.fillRect(50, 60, 220, 150);
ctx.fillStyle = "#111";
ctx.font = "36px Arial";
ctx.fillText("73 mm", 360, 135);
const image = library.add(canvas.toBuffer("image/png"), "Blind vision fixture");
const report: any = { workspace, projectId, imageId: image.id };
const download = await library.execute("download_reference", {
  url: "https://media.pelican.com/docs/catalogs/peli-air-cases-catalog.pdf",
  name: "Peli Air official catalogue",
});
report.download = download;
assert.ok(download.ok, JSON.stringify(download));
const pdfId = (download.data as any).reference.id;
const drawing = await library.execute("view_reference", {
  assetId: pdfId,
  page: 5,
});
assert.ok(drawing.ok, JSON.stringify(drawing));
assert.ok(drawing.images?.[0]);
assert.match((drawing.data as any).text, /1607/);
report.pdfInspection = drawing.data;
writeFileSync(
  join(workspace, "catalogue-page-5.png"),
  Buffer.from(drawing.images[0].imageUrl.split(",")[1]!, "base64"),
);
const provider = new CodexProvider({
  executable: process.env.CAD_COPILOT_CODEX_PATH || "codex",
});
let text = "";
const calls: string[] = [];
try {
  assert.ok((await provider.probe()).authenticated);
  await provider.run(
    {
      cwd: workspace,
      prompt: `Protocol test: view_reference asset ${image.id} and report its visible shape, colour and printed dimension. Do not guess from metadata. Then use built-in web search to find the official Peli 1607 Air case page and give its source URL. No CAD changes.`,
      context: "No CAD target. Public synthetic reference test.",
      tools: referenceTools,
      effort: "low",
    },
    (event) => {
      if (event.type === "text") text += event.delta;
      if (event.type === "progress") console.log(event.message);
    },
    async (name, args) => {
      calls.push(name);
      return library.execute(name, args);
    },
  );
  assert.ok(calls.includes("view_reference"));
  assert.match(text, /73/);
  assert.match(text, /red/i);
  assert.match(text, /rectangle/i);
  assert.match(text, /peli(?:can)?\.com/i);
  report.agent = { text, calls };
  report.passed = true;
  writeFileSync(
    "artifacts/reference-live.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report.agent));
} finally {
  await provider.dispose?.();
}
