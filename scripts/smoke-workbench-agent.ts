// Actual Codex, synthetic isolated project. No CAD adapter or network tools.
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { Controller } from "../apps/desktop/main/controller";
import { CodexProvider } from "../packages/ai-providers/src/codex";
import type { AiProvider } from "../packages/shared-types/src";
import { ProjectWorkspace } from "../apps/desktop/main/project-workspace";
const directory = mkdtempSync(join(tmpdir(), "cad-agent-workbench-")),
  real = new CodexProvider(),
  allowed = new Set([
    "request_decision",
    "calculate",
    "create_engineering_table",
    "write_project_document",
    "list_project_documents",
    "read_project_document",
  ]);
const provider: AiProvider = {
  id: "codex",
  probe: () => real.probe(),
  cancel: () => real.cancel(),
  dispose: () => real.dispose(),
  run: (request, event, tool) =>
    real.run(
      { ...request, tools: request.tools.filter((t) => allowed.has(t.name)) },
      event,
      (name, args) => {
        if (!allowed.has(name)) throw Error("Unexpected qualification tool.");
        return tool(name, args);
      },
    ),
};
const answered = new Set<string>(),
  errors: string[] = [];
const controller = new Controller(
  directory,
  resolve("bridges"),
  {},
  (event) => {
    if (event.type !== "snapshot") return;
    const p = event.snapshot.projects.find(
      (p) => p.id === event.snapshot.activeProjectId,
    );
    for (const q of p?.questions ?? [])
      if (
        q.status === "pending" &&
        !answered.has(q.id) &&
        q.question === "Choose fixture variant"
      ) {
        answered.add(q.id);
        queueMicrotask(() => {
          void controller
            .answerQuestion(q.id, "B")
            .catch((e) => errors.push(String(e)));
        });
      }
  },
  { provider, adapters: [] },
);
const timer = setTimeout(() => {
  void controller.cancel();
}, 120000);
try {
  await controller.diagnose();
  await controller.setCloudAllowed(true);
  await controller.send(
    'This is a synthetic local qualification, not a real engineering decision. Call request_decision exactly once with question "Choose fixture variant", options ["A","B"], allowOther false. After the host answers B, call calculate for expression "3^2+4^2". Create an engineering table titled "Agent qualification" with columns Width, Height, Area and one row ["5 mm","10 mm","=A1*B1"]. Save a Markdown document titled "Agent notes" recording the answer and calculated results. No other tasks or tools.',
  );
  const p = controller.snapshot().projects[0]!,
    workspace = new ProjectWorkspace(directory, p.id),
    docs = workspace.list();
  assert.equal(answered.size, 1);
  assert.equal(p.questions?.[0]?.answer, "B");
  assert.equal(p.operations.length, 0);
  assert.equal(docs.length, 3);
  assert.ok(docs.some((d) => d.title === "Agent notes"));
  const table = docs.find((d) => d.title === "Agent qualification");
  assert.ok(table);
  assert.match(
    JSON.parse(workspace.read(table.id).content).evaluation.cells[0][2].result,
    /50.*mm\^2/,
  );
  assert.ok(
    !p.messages.at(-1)?.text.includes("Task stopped:"),
    p.messages.at(-1)?.text,
  );
  assert.deepEqual(errors, []);
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/workbench-agent-live.json",
    JSON.stringify(
      {
        passed: true,
        liveCodex: true,
        syntheticOnly: true,
        questionAnswered: true,
        documents: docs.length,
        unitTableCalculated: true,
        usageReported: !!p.usage,
        totalTokens: p.usage?.total,
        cadCalls: 0,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: live Codex decision → calculation → unit table → project note; three persistent documents, no CAD or network tool calls.",
  );
} finally {
  clearTimeout(timer);
  await controller.dispose();
}
