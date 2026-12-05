import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { FreecadAdapter } from "../packages/cad-adapters/src/freecad";
import {
  ACCEPTANCE_PLATE,
  type ToolRequest,
} from "../packages/shared-types/src";
const adapter = new FreecadAdapter({
  url: process.env.CAD_COPILOT_FREECAD_URL || "http://127.0.0.1:9876",
  token: process.env.CAD_COPILOT_TOKEN || "",
});
const session = (await adapter.probe()).find((s) => s.ready);
if (!session) {
  console.error(
    "SKIPPED: No authenticated live FreeCAD bridge. Nothing was modelled or validated.",
  );
  process.exitCode = 2;
} else {
  const taskId = randomUUID();
  const binding = { sessionId: session.id, documentId: "__new__" };
  const results: unknown[] = [];
  let passed = true;
  const steps: [ToolRequest["operation"], Record<string, unknown>][] = [
    ["create_mounting_plate", { ...ACCEPTANCE_PLATE }],
    ["validate_plate", {}],
    ["export_step", { filename: `benchmark-100-${taskId}.step` }],
    ["set_plate_length", { length: 120 }],
    ["validate_plate", {}],
    ["export_step", { filename: `benchmark-120-${taskId}.step` }],
  ];
  for (const [operation, args] of steps) {
    const start = performance.now();
    const result = await adapter.execute({
      operation,
      arguments: args,
      binding: { ...binding },
      taskId,
    });
    const data = result.data as
      { documentId?: string; passed?: boolean } | undefined;
    results.push({
      operation,
      arguments: args,
      result,
      durationMs: performance.now() - start,
    });
    if (result.ok && data?.documentId) binding.documentId = data.documentId;
    if (!result.ok || data?.passed === false) {
      passed = false;
      break;
    }
  }
  mkdirSync("artifacts", { recursive: true });
  const output = resolve(`artifacts/benchmark-${taskId}.json`);
  writeFileSync(
    output,
    JSON.stringify(
      { live: true, passed, sessionId: session.id, taskId, results },
      null,
      2,
    ),
  );
  console.log(
    `${passed ? "PASSED" : "FAILED"} live FreeCAD benchmark. Report: ${output}`,
  );
  if (!passed) process.exitCode = 1;
}
