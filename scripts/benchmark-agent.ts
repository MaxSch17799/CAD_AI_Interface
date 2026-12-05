import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { FreecadAdapter } from "../packages/cad-adapters/src/freecad";
import { CodexProvider } from "../packages/ai-providers/src/codex";
import { ToolBroker } from "../packages/core/src/broker";
import { discoverTools } from "../packages/core/src/tools";
import type { Operation, OperationRecord } from "../packages/shared-types/src";
const config = JSON.parse(
  readFileSync(".cad-copilot/live-test.json", "utf8").replace(/^\uFEFF/, ""),
);
const adapter = new FreecadAdapter({
  url: "http://127.0.0.1:9876",
  token: config.token,
});
const sessions = await adapter.probe();
const session = sessions.find((s) => s.ready);
if (!session) throw new Error("No live FreeCAD bridge.");
const provider = new CodexProvider();
const records: OperationRecord[] = [];
const binding = { sessionId: session.id, documentId: "__new__" };
let threadId: string | undefined;
let text = "";
const broker = new ToolBroker({
  adapters: [adapter],
  getSessions: () => sessions,
  approve: async () => true,
  log: (entry) => records.push(entry),
});
const tools = discoverTools(session.capabilities);
const abort = new AbortController();
const taskId = randomUUID();
const cwd = mkdtempSync(join(tmpdir(), "cad-agent-benchmark-"));
async function turn(prompt: string) {
  await provider.run(
    {
      prompt,
      cwd,
      context: JSON.stringify({
        binding,
        units: "mm",
        purpose:
          "Live native CAD acceptance benchmark on scratch documents only",
      }),
      threadId,
      tools,
      signal: abort.signal,
    },
    (event) => {
      if (event.type === "thread") threadId = event.threadId;
      if (event.type === "text") text += event.delta;
      if (event.type === "progress") console.log(event.message);
    },
    async (name, args) => {
      const result = await broker.execute(
        name as Operation,
        args,
        binding,
        taskId,
        "automatic",
        abort.signal,
      );
      console.log(`${name}: ${result.ok ? "ok" : result.error?.code}`);
      const data = result.data as { documentId?: string } | undefined;
      if (data?.documentId) {
        binding.documentId = data.documentId;
        if (!session!.documents.some((d) => d.id === data.documentId))
          session!.documents.push({
            id: data.documentId,
            name: data.documentId,
          });
      }
      return result;
    },
  );
}
try {
  await turn(
    "Create a native parametric mounting plate of length 100 mm, width 80 mm, thickness 5 mm, four diameter 5.5 mm through holes positioned 10 mm from adjacent edges, and radius 5 mm fillets on four outer vertical corners. Use the provided tools. Validate geometry and constrained sketches, then export to a new STEP filename. Stop and report any failure.",
  );
  const first = await adapter.execute({
    operation: "validate_plate",
    arguments: {},
    binding: { ...binding },
    taskId,
  });
  if (!first.ok || (first.data as { passed?: boolean })?.passed !== true) {
    writeFileSync(
      "artifacts/agent-benchmark-failure.json",
      JSON.stringify({ binding, records, first, text }, null, 2),
    );
    throw new Error(
      "Independent validation after first agent turn failed. See artifacts/agent-benchmark-failure.json",
    );
  }
  await turn(
    "Increase the plate length to 120 mm while maintaining original hole offsets, width, thickness, hole diameter and corner radius. Validate the rebuilt result and export it to a new STEP filename.",
  );
  const second = await adapter.execute({
    operation: "validate_plate",
    arguments: {},
    binding: { ...binding },
    taskId,
  });
  const data = second.data as {
    passed?: boolean;
    parameters?: { length: number };
  };
  if (!second.ok || !data?.passed || data.parameters?.length !== 120)
    throw new Error("Independent follow-up validation failed.");
  const exports = records.filter(
    (r) => r.operation === "export_step" && r.result.ok,
  );
  if (exports.length < 2)
    throw new Error("Agent did not export both native geometry variants.");
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/agent-benchmark.json",
    JSON.stringify(
      {
        passed: true,
        liveCodex: true,
        liveFreeCAD: true,
        binding,
        records,
        first,
        second,
        text,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real Codex + FreeCAD native 100/120 mm benchmark and STEP exports.",
  );
} finally {
  await provider.dispose();
}
