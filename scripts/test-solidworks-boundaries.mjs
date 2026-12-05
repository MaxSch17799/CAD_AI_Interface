// Native acceptance. Creates only synthetic project-owned parts; run alone.
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const workspace = resolve("artifacts/solidworks-boundaries");
const projectId = randomUUID();
const python = join(
  process.env.LOCALAPPDATA,
  "CAD Copilot/runtimes/solidworks/Scripts/python.exe",
);
function worker() {
  const child = spawn(
    python,
    [
      "-u",
      resolve("bridges/solidworks/model_worker.py"),
      "--workspace",
      workspace,
    ],
    {
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: "1", PYTHONDONTWRITEBYTECODE: "1" },
    },
  );
  const pending = new Map();
  let sequence = 0,
    buffer = "",
    progress = () => {};
  child.stdout.setEncoding("utf8");
  child.stderr.resume();
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    for (;;) {
      const i = buffer.indexOf("\n");
      if (i < 0) break;
      const row = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (row.progress) {
        progress(row.progress);
        continue;
      }
      const item = pending.get(row.id);
      if (item) {
        pending.delete(row.id);
        clearTimeout(item.timer);
        row.error
          ? item.reject(new Error(row.error))
          : item.resolve(row.result);
      }
    }
  });
  child.on("exit", () => {
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error("Worker exited"));
    }
    pending.clear();
  });
  return {
    child,
    setProgress: (fn) => (progress = fn),
    call: (method, request, id = ++sequence) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Native boundary call timed out")),
          180000,
        );
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(
          JSON.stringify({ id, method, ...(request ? { request } : {}) }) +
            "\n",
        );
      }),
    stop: () =>
      new Promise((resolve) => {
        child.once("exit", resolve);
        child.stdin.end();
      }),
  };
}
let w = worker();
try {
  const session = await w.call("probe");
  assert.equal(session.ready, true, session.detail);
  const request = {
    operation: "build_part",
    arguments: {
      name: "Recovery block",
      steps: [
        { action: "box", name: "Body", width: 20, height: 20, depth: 20 },
      ],
    },
    binding: { sessionId: session.id, documentId: "__new__" },
    taskId: randomUUID(),
    projectId,
  };
  const built = await w.call("execute", request, 2);
  assert.equal(built.ok, true, JSON.stringify(built.error));
  const replay = await w.call("execute", request, 2);
  assert.deepEqual(replay, built);
  const before = await w.call("probe");
  await w.stop();
  w = worker();
  const restarted = await w.call("probe");
  assert.equal(restarted.ready, true, restarted.detail);
  assert.notEqual(restarted.id, session.id);
  const doc = restarted.documents.find((d) => d.path === built.data.path);
  assert.ok(doc);
  assert.equal(doc.writable, true);
  assert.equal(doc.projectId, projectId);
  assert.equal(
    before.documents.length,
    restarted.documents.length,
    "Replayed creation duplicated a document",
  );
  const base = {
    binding: { sessionId: restarted.id, documentId: doc.id },
    projectId,
    taskId: randomUUID(),
  };
  const denied = await w.call("execute", {
    ...base,
    projectId: randomUUID(),
    operation: "modify_part",
    arguments: {
      steps: [
        { action: "fillet", name: "WrongProject", radius: 1, edges: "all" },
      ],
    },
  });
  assert.equal(denied.error?.code, "READ_ONLY_DOCUMENT");
  const stale = await w.call("execute", {
    ...base,
    binding: request.binding,
    operation: "get_model_state",
    arguments: {},
  });
  assert.equal(stale.error?.code, "SESSION_CHANGED");
  const taskId = randomUUID();
  let cancelSent = false;
  w.setProgress(() => {
    if (!cancelSent) {
      cancelSent = true;
      w.child.stdin.write(JSON.stringify({ method: "cancel", taskId }) + "\n");
    }
  });
  const cancelled = await w.call("execute", {
    ...base,
    taskId,
    operation: "modify_part",
    arguments: {
      steps: [
        {
          action: "fillet",
          name: "RadiusBeforeCancel",
          radius: 1,
          edges: "all",
        },
        {
          action: "hole",
          name: "MustNotStart",
          diameter: 2,
          face: "+z",
          center: [10, 10, 20],
          depth: 1,
        },
      ],
    },
  });
  assert.equal(cancelled.error?.code, "CANCELLED", JSON.stringify(cancelled));
  assert.ok(cancelled.checkpointId);
  assert.ok(cancelled.data.completedSteps.length < 2);
  const partial = await w.call("execute", {
    ...base,
    operation: "get_model_state",
    arguments: {},
  });
  assert.equal(partial.ok, true);
  assert.ok(!partial.data.features.some((f) => f.name === "MustNotStart"));
  const restored = await w.call("execute", {
    ...base,
    operation: "restore_checkpoint",
    arguments: { checkpointId: cancelled.checkpointId },
  });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.notEqual(restored.data.documentId, doc.id);
  assert.equal(restored.data.validation.passed, true);
  assert.ok(Math.abs(restored.data.massProperties.volume_mm3 - 8000) < 0.001);
  const original = await w.call("execute", {
    ...base,
    operation: "get_model_state",
    arguments: {},
  });
  assert.equal(original.ok, true);
  assert.equal(original.data.documentId, doc.id);
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/solidworks-boundaries-live.json",
    JSON.stringify(
      {
        passed: true,
        realSolidworks: true,
        projectId,
        built,
        replaySameDocument: true,
        restarted: doc,
        denied,
        stale,
        cancelled,
        partial,
        restored,
        original,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: native replay protection, project ownership after worker restart, cross-project and stale-session rejection, between-feature cancellation, separate-copy checkpoint recovery and original preservation.",
  );
} finally {
  await w.stop();
}
