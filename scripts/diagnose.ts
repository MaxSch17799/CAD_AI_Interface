import { CodexProvider } from "../packages/ai-providers/src/codex";
import { FreecadAdapter } from "../packages/cad-adapters/src/freecad";
import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { resolve } from "node:path";
const codex = new CodexProvider({
  executable: process.env.CAD_COPILOT_CODEX_PATH || "codex",
});
const solidworks = new SolidworksAdapter(
  resolve("bridges/solidworks/probe.ps1"),
);
const results = await Promise.allSettled([
  codex.probe(),
  new FreecadAdapter({
    url: process.env.CAD_COPILOT_FREECAD_URL || "http://127.0.0.1:9876",
    token: process.env.CAD_COPILOT_TOKEN || "",
  }).probe(),
  solidworks.probe(),
]);
for (let i = 0; i < results.length; i++)
  console.log(
    JSON.stringify(
      { component: ["codex", "freecad", "solidworks"][i], result: results[i] },
      null,
      2,
    ),
  );
await codex.dispose();
await solidworks.dispose();
