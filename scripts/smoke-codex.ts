import { CodexProvider } from "../packages/ai-providers/src/codex";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const provider = new CodexProvider({
  executable: process.env.CAD_COPILOT_CODEX_PATH || "codex",
});
const status = await provider.probe();
if (!status.authenticated) throw new Error(status.detail);
let calls = 0,
  text = "";
const directory = mkdtempSync(join(tmpdir(), "cad-codex-smoke-"));
try {
  await provider.run(
    {
      cwd: directory,
      prompt:
        "Call connection_check exactly once with value 17. Then report only the returned message. Do not use any other tool.",
      context:
        "Integration protocol smoke test with no CAD document and no user engineering data.",
      tools: [
        {
          name: "connection_check",
          description:
            "Local protocol smoke check. Returns a fixed test message; this is not CAD modelling.",
          inputSchema: {
            type: "object",
            properties: { value: { type: "number" } },
            required: ["value"],
            additionalProperties: false,
          },
        },
      ],
    },
    (event) => {
      if (event.type === "text") text += event.delta;
    },
    async (name, args) => {
      if (name !== "connection_check" || args.value !== 17)
        throw new Error("Unexpected tool call.");
      calls++;
      return {
        ok: true,
        data: { message: "CAD Copilot protocol connection verified" },
      };
    },
  );
  if (calls !== 1 || !text.includes("protocol connection verified"))
    throw new Error(`Protocol smoke failed (${calls} tool calls, text=${JSON.stringify(text)}).`);
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/codex-smoke.json",
    JSON.stringify(
      {
        passed: true,
        liveCodex: true,
        cadModelled: false,
        toolCalls: calls,
        text,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: live Codex streaming and experimental dynamic tool round trip. No CAD integration was exercised.",
  );
} finally {
  await provider.dispose();
}
