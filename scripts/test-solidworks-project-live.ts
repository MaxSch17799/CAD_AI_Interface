import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";
const projectId = randomUUID(),
  workspace = resolve("artifacts/solidworks-project-lifecycle");
let adapter = new SolidworksAdapter(
  resolve("bridges/solidworks/probe.ps1"),
  undefined,
  workspace,
  console.log,
);
const recorded: Record<string, unknown> = { projectId };
try {
  let [session] = await adapter.probe();
  assert.ok(session?.ready, session?.detail);
  let binding = { sessionId: session.id, documentId: "__new__" };
  const tool = async (
    operation: any,
    args: Record<string, unknown> = {},
    extra = {},
  ) => {
    const r = await adapter.execute({
      operation,
      arguments: args,
      binding,
      taskId: randomUUID(),
      projectId,
      ...extra,
    });
    assert.ok(r.ok, JSON.stringify(r));
    return r as any;
  };
  const built = await tool("build_part", {
    name: "Lifecycle block",
    steps: [{ action: "box", name: "Body", width: 20, height: 20, depth: 20 }],
  });
  recorded.built = built;
  binding.documentId = built.data.documentId;
  const depth = built.data.completedSteps[0].result.dimensions.depth;
  await tool("modify_part", {
    steps: [{ action: "dimension", dimension: depth, value: 25 }],
  });
  const snapshot = await tool("create_checkpoint");
  recorded.unsaved25Checkpoint = snapshot;
  await tool("modify_part", {
    steps: [{ action: "dimension", dimension: depth, value: 30 }],
  });
  const saved = await tool("save_project_part", { label: "30 mm depth" });
  recorded.saved = saved;
  assert.equal(saved.data.modified, false);
  assert.equal(saved.data.massProperties.bounding_box_mm.size_mm[2], 30);
  const assetId = saved.data.assetId;
  await adapter.dispose();
  adapter = new SolidworksAdapter(
    resolve("bridges/solidworks/probe.ps1"),
    undefined,
    workspace,
  );
  [session] = await adapter.probe();
  assert.ok(session?.ready);
  binding = { sessionId: session.id, documentId: "__new__" };
  const reopened = await tool("open_project_part", { assetId });
  binding.documentId = reopened.data.documentId;
  recorded.reopened = reopened;
  assert.equal(reopened.data.massProperties.bounding_box_mm.size_mm[2], 30);
  const checkpoints = await tool("list_checkpoints");
  assert.ok(
    checkpoints.data.checkpoints.some(
      (c: any) => "checkpoint:" + c.id === snapshot.checkpointId,
    ),
  );
  recorded.persistedCheckpoints = checkpoints;
  const restored = await tool("restore_checkpoint", {
    checkpointId: snapshot.checkpointId,
  });
  recorded.restored = restored;
  assert.notEqual(restored.data.documentId, binding.documentId);
  assert.equal(restored.data.massProperties.bounding_box_mm.size_mm[2], 25);
  const original = await tool("get_model_state");
  assert.equal(original.data.massProperties.bounding_box_mm.size_mm[2], 30);
  const stale = await adapter.execute({
    operation: "modify_part",
    arguments: {
      steps: [{ action: "dimension", dimension: depth, value: 31 }],
    },
    binding,
    taskId: randomUUID(),
    projectId,
    expectedUpdateStamp: -1,
  });
  assert.equal(stale.error?.code, "PLAN_STALE");
  recorded.stale = stale;
  const sourceHash = createHash("sha256")
    .update(readFileSync(original.data.path))
    .digest("hex");
  const importProject = randomUUID();
  const imported = await adapter.execute({
    operation: "import_part",
    arguments: { name: "Independent editable copy" },
    binding,
    taskId: randomUUID(),
    projectId: importProject,
  });
  assert.ok(imported.ok, JSON.stringify(imported));
  recorded.imported = imported;
  assert.equal(
    createHash("sha256").update(readFileSync(original.data.path)).digest("hex"),
    sourceHash,
  );
  const importedData = imported.data as any;
  assert.notEqual(importedData.path, original.data.path);
  assert.equal(importedData.projectId, importProject);
  assert.equal(importedData.validation.passed, true);
  binding = { sessionId: session.id, documentId: importedData.documentId };
  const edit = await adapter.execute({
    operation: "modify_part",
    arguments: {
      steps: [{ action: "dimension", dimension: depth, value: 35 }],
    },
    binding,
    taskId: randomUUID(),
    projectId: importProject,
  });
  assert.ok(edit.ok, JSON.stringify(edit));
  recorded.copyEdit = edit;
  assert.equal(
    createHash("sha256").update(readFileSync(original.data.path)).digest("hex"),
    sourceHash,
  );
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/solidworks-project-lifecycle-live.json",
    JSON.stringify(
      { passed: true, realSolidworks: true, ...recorded },
      null,
      2,
    ),
  );
  console.log(
    "PASS: native unsaved-state checkpoint, save revision, restart/reopen, persistent 25 mm recovery with original at 30 mm, stale-plan rejection and independently editable imported copy.",
  );
} finally {
  await adapter.dispose();
}
