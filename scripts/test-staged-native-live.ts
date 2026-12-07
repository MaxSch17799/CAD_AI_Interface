// Real controller/broker/native bridge, isolated synthetic geometry only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { Controller } from "../apps/desktop/main/controller";
import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { CodexProvider } from "../packages/ai-providers/src/codex";
import type { AiProvider } from "../packages/shared-types/src";
const root = resolve("."),
  directory = join(root, "artifacts", `staged-native-${randomUUID()}`);
mkdirSync(directory, { recursive: true });
const guardPath = join(root, "artifacts", "staged-native-preservation.json");
const python = join(
  process.env.LOCALAPPDATA!,
  "CAD Copilot",
  "runtimes",
  "solidworks",
  "Scripts",
  "python.exe",
);
function guard(mode: string) {
  const result = spawnSync(
    python,
    ["scripts/stage-native-guard.py", mode, guardPath],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  if (result.stdout) console.log(result.stdout.trim());
}
guard("capture");
const continuous = process.env.CAD_COPILOT_STAGES_CONTINUOUS === "1";
const spec = {
  summary: "Synthetic staged plate: checked blank, blind hole, through hole.",
  pauseBetweenStages: !continuous,
  stages: [
    {
      title: "Plate blank",
      operation: "build_part",
      arguments: {
        name: "Staged_Qualification",
        steps: [
          {
            action: "box",
            name: "PlateBase",
            width: 100,
            height: 80,
            depth: 5,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000, tolerance: 0.01 },
        sizeMm: { expected: [100, 80, 5], tolerance: 0.001 },
      },
    },
    {
      title: "Blind hole",
      operation: "modify_part",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "BlindHole",
            diameter: 10,
            face: "+z",
            center: [25, 30, 5],
            depth: 2,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000 - 50 * Math.PI, tolerance: 0.01 },
      },
    },
    {
      title: "Through hole",
      operation: "modify_part",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "ThroughHole",
            diameter: 6,
            face: "+z",
            center: [75, 50, 5],
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000 - 95 * Math.PI, tolerance: 0.01 },
      },
    },
  ],
};
const useCodex = process.env.CAD_COPILOT_LIVE_CODEX === "1",
  real = useCodex ? new CodexProvider() : undefined;
const provider: AiProvider = real
  ? {
      id: "codex",
      probe: () => real.probe(),
      cancel: () => real.cancel(),
      dispose: () => real.dispose(),
      run: (request, event, tool) =>
        real.run(
          {
            ...request,
            tools: request.tools.filter(
              (t) => t.name === "propose_cad_workflow",
            ),
          },
          event,
          tool,
        ),
    }
  : {
      id: "codex",
      probe: async () => ({
        id: "codex",
        name: "Fixture",
        connected: true,
        authenticated: true,
        installed: true,
        models: [],
        capabilities: [],
        detail: "synthetic proposal",
      }),
      run: async (_r, _e, tool) => {
        assert.equal((await tool("propose_cad_workflow", spec)).ok, true);
      },
      cancel: async () => {},
      dispose: async () => {},
    };
const adapter = new SolidworksAdapter(
  join(root, "bridges", "solidworks", "probe.ps1"),
  undefined,
  join(directory, "projects"),
  console.log,
);
const controller = new Controller(
  directory,
  resolve("bridges"),
  {},
  (event) => {
    if (event.type === "progress") console.log(event.message);
  },
  { provider, adapters: [adapter] },
);
try {
  await controller.diagnose();
  const session = controller
    .snapshot()
    .diagnostics.sessions.find((s) => s.program === "solidworks" && s.ready)!;
  assert.ok(session, "Start exactly one SOLIDWORKS instance.");
  controller.bind({ sessionId: session.id, documentId: "__new__" });
  await controller.setCloudAllowed(true);
  await controller.send(
    `Synthetic qualification only. Call propose_cad_workflow once with exactly this JSON; do not make CAD changes or change any checks. The host will show approval buttons. ${JSON.stringify(spec)}`,
  );
  const p = controller.snapshot().projects[0]!,
    w = p.cadWorkflows?.[0];
  assert.ok(w, p.messages.at(-1)?.text);
  assert.deepEqual(w.spec, spec);
  assert.equal(p.operations.length, 0);
  await controller.reviewWorkflow(w.id, "approve");
  assert.equal(w.status, continuous ? "completed" : "paused", w.error);
  const path = (w.stages[0]!.save!.data as { path: string }).path;
  const preserved = JSON.parse(readFileSync(guardPath, "utf8"));
  preserved.fixturePaths = [path];
  writeFileSync(guardPath, JSON.stringify(preserved, null, 2));
  if (!continuous) {
    await controller.reviewWorkflow(w.id, "continue", undefined, 1);
    assert.equal(w.status, "paused", w.error);
  }
  await assert.rejects(
    controller.reviewWorkflow(w.id, "continue", undefined, 1),
    /earlier milestone|no longer/,
  );
  const before = w.lastVerified!;
  const stale = await adapter.execute({
    operation: "modify_part",
    arguments: spec.stages[2]!.arguments,
    binding: w.currentBinding!,
    projectId: p.id,
    taskId: randomUUID(),
    expectedUpdateStamp: before.updateStamp,
    expectedConfiguration: "Nonexistent_Qualification_Config",
  });
  assert.equal(stale.error?.code, "PLAN_STALE");
  if (!continuous)
    await controller.reviewWorkflow(w.id, "continue", undefined, 2);
  assert.equal(w.status, "completed", w.error);
  assert.ok(
    w.stages.every(
      (s) =>
        s.status === "verified" &&
        s.save?.ok &&
        s.checks?.every((c) => c.status === "passed"),
    ),
  );
  assert.equal(
    p.operations.filter((o) => o.operation === "build_part").length,
    1,
  );
  assert.equal(
    p.operations.filter((o) => o.operation === "modify_part").length,
    2,
  );
  const report = {
    passed: true,
    realSolidworks: true,
    liveCodex: useCodex,
    continuous,
    syntheticOnly: true,
    stages: w.stages,
    wrongConfigurationRejected: true,
    delayedContinueRejected: true,
    aiUsage: p.usage,
    directory,
  };
  writeFileSync(
    `artifacts/staged-native-live${continuous ? "-continuous" : useCodex ? "-codex" : ""}.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(
    "PASS: three native checked/saved milestones; no replay; stale configuration and duplicate Continue rejected.",
  );
} finally {
  await controller.dispose();
  guard("cleanup");
}
