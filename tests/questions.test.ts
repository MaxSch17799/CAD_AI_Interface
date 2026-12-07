import { it, expect, vi } from "vitest";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Controller } from "../apps/desktop/main/controller";
import type {
  AiProvider,
  ToolHandler,
  ToolResult,
} from "../packages/shared-types/src";
function fixture(directory = mkdtempSync(join(tmpdir(), "cad-questions-"))) {
  let execute: ToolHandler | undefined;
  const provider: AiProvider = {
    id: "codex",
    probe: async () => ({
      id: "codex",
      name: "fixture",
      installed: true,
      connected: true,
      authenticated: true,
      models: [],
      capabilities: [],
      detail: "fixture",
    }),
    run: vi.fn(async (_request, _event, tool) => {
      execute = tool;
      await tool("request_decision", {
        question: "Use an approximate envelope?",
        details: "A design choice, not a CAD plan.",
        options: ["Yes", "No"],
        allowOther: true,
      });
    }),
    cancel: vi.fn(async () => {}),
    dispose: async () => {},
  };
  const controller = new Controller(
    directory,
    resolve("bridges"),
    {},
    () => {},
    { provider, adapters: [] },
  );
  return { controller, provider, directory };
}
it("records one scoped answer, pauses without CAD and rejects duplicate/wrong-project answers", async () => {
  const { controller: c, provider, directory } = fixture();
  try {
    await c.diagnose();
    await c.setCloudAllowed(true);
    const p = c.snapshot().projects[0]!;
    expect(existsSync(join(directory, "projects", p.id, "calculations"))).toBe(
      true,
    );
    const task = c.send("Plan an envelope");
    await vi.waitFor(() =>
      expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
    );
    const q = c.snapshot().projects[0]!.questions![0]!;
    expect(c.snapshot().busy).toBe(true);
    expect(p.operations).toEqual([]);
    await expect(c.send("another prompt")).rejects.toThrow(/already running/);
    await c.answerQuestion(q.id, "With a removable lid");
    await task;
    expect(q.status).toBe("answered");
    expect(q.answer).toBe("With a removable lid");
    expect(q.resumedAt).toBeTruthy();
    expect(provider.run).toHaveBeenCalledTimes(1);
    expect(p.cadPlans ?? []).toEqual([]);
    await expect(c.answerQuestion(q.id, "Yes")).rejects.toThrow(
      /already resumed/,
    );
    c.createProject("Other");
    await expect(c.answerQuestion(q.id, "Yes")).rejects.toThrow(/unavailable/);
  } finally {
    await c.dispose();
  }
});
it("persists a waiting question across shutdown and resumes once through a fresh turn", async () => {
  const f = fixture(),
    c = f.controller;
  await c.diagnose();
  await c.setCloudAllowed(true);
  const task = c.send("Ask first");
  await vi.waitFor(() =>
    expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
  );
  const id = c.snapshot().projects[0]!.questions![0]!.id;
  await c.dispose();
  await task;
  const next = fixture(f.directory),
    n = next.controller;
  try {
    expect(n.snapshot().projects[0]!.questions![0]!.status).toBe("pending");
    await n.diagnose();
    vi.mocked(next.provider.run).mockImplementation(async () => {});
    await n.answerQuestion(id, "No");
    expect(next.provider.run).toHaveBeenCalledTimes(1);
    expect(vi.mocked(next.provider.run).mock.calls[0]![0].prompt).toContain(
      "My answer: No",
    );
    await expect(n.answerQuestion(id, "No")).rejects.toThrow(/already resumed/);
  } finally {
    await n.dispose();
  }
});
it("cancels a question without granting approval or leaving a hanging turn", async () => {
  const { controller: c } = fixture();
  try {
    await c.diagnose();
    await c.setCloudAllowed(true);
    const task = c.send("Ask first");
    await vi.waitFor(() =>
      expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
    );
    await c.cancel();
    await task;
    expect(c.snapshot().busy).toBe(false);
    expect(c.snapshot().projects[0]!.questions![0]!.status).toBe("cancelled");
  } finally {
    await c.dispose();
  }
});
