import {
  readFileSync,
  readdirSync,
  copyFileSync,
  constants,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { FreecadAdapter } from "../packages/cad-adapters/src/freecad";
const config = JSON.parse(
  readFileSync(".cad-copilot/live-test.json", "utf8").replace(/^\uFEFF/, ""),
);
const adapter = new FreecadAdapter({
  url: "http://127.0.0.1:9876",
  token: config.token,
});
const filename = readdirSync("artifacts")
  .filter((n) => /^benchmark-.*\.json$/.test(n))
  .at(-1);
if (!filename) throw new Error("Run direct live benchmark first.");
const benchmark = JSON.parse(readFileSync(join("artifacts", filename), "utf8"));
const created = benchmark.results.find(
  (r: any) => r.operation === "create_mounting_plate",
);
const edited = benchmark.results.find(
  (r: any) => r.operation === "set_plate_length",
);
const binding = {
  sessionId: benchmark.sessionId,
  documentId: created.result.data.documentId,
};
const taskId = "live-recovery";
const checkpointDir = join(config.workspace, ".cad-copilot", "checkpoints");
const before = new Set(readdirSync(checkpointDir));
const current = await adapter.execute({
  operation: "create_checkpoint",
  arguments: {},
  binding,
  taskId,
});
if (!current.ok) throw new Error("Current native checkpoint failed.");
const nativeFile = readdirSync(checkpointDir).find(
  (n) => n.endsWith(".FCStd") && !before.has(n),
);
if (!nativeFile) throw new Error("Native snapshot file missing.");
copyFileSync(
  join(checkpointDir, nativeFile),
  join(config.workspace, "reference-plate-120.FCStd"),
  constants.COPYFILE_EXCL,
);
const restored = await adapter.execute({
  operation: "restore_checkpoint",
  arguments: { checkpointId: edited.result.checkpointId },
  binding,
  taskId,
});
if (!restored.ok) throw new Error(JSON.stringify(restored));
const restoredId = (restored.data as { documentId: string }).documentId;
if (restoredId === binding.documentId)
  throw new Error("Restore replaced original identity.");
const restoredBinding = { ...binding, documentId: restoredId };
const original = await adapter.execute({
  operation: "validate_plate",
  arguments: {},
  binding,
  taskId,
});
const reverted = await adapter.execute({
  operation: "validate_plate",
  arguments: {},
  binding: restoredBinding,
  taskId,
});
const a = original.data as { passed: boolean; parameters: { length: number } };
const b = reverted.data as { passed: boolean; parameters: { length: number } };
if (
  !original.ok ||
  !reverted.ok ||
  !a.passed ||
  !b.passed ||
  a.parameters.length !== 120 ||
  b.parameters.length !== 100
)
  throw new Error(
    "Restore did not preserve original 120 mm and recovered 100 mm documents.",
  );
const beforeRestored = new Set(readdirSync(checkpointDir));
await adapter.execute({
  operation: "create_checkpoint",
  arguments: {},
  binding: restoredBinding,
  taskId,
});
const restoredNative = readdirSync(checkpointDir).find(
  (n) => n.endsWith(".FCStd") && !beforeRestored.has(n),
);
if (!restoredNative) throw new Error("Restored native snapshot missing.");
copyFileSync(
  join(checkpointDir, restoredNative),
  join(config.workspace, "reference-plate-100.FCStd"),
  constants.COPYFILE_EXCL,
);
writeFileSync(
  "artifacts/recovery-live.json",
  JSON.stringify(
    {
      passed: true,
      liveFreeCAD: true,
      originalBinding: binding,
      restoredBinding,
      current,
      restored,
      originalLength: a.parameters.length,
      restoredLength: b.parameters.length,
      nativeCopies: ["reference-plate-100.FCStd", "reference-plate-120.FCStd"],
    },
    null,
    2,
  ),
);
console.log(
  "PASS: live checkpoint restored 100 mm model in a new document; original remains valid at 120 mm. Native editable copies preserved.",
);
