import { it, expect } from "vitest";
import { ToolGuard, canonical } from "../packages/ai-providers/src/tool-guard";
it("stops equivalent repeated failures, permits observed revision changes and locks unknown outcomes", () => {
  const g = new ToolGuard();
  expect(canonical({ b: 2, a: 1 })).toBe(canonical({ a: 1, b: 2 }));
  for (let i = 0; i < 3; i++) {
    expect(g.admit("inspect", { a: 1, b: 2 })).toBeUndefined();
    g.observe(
      "inspect",
      { a: 1, b: 2 },
      { ok: false, error: { code: "FAILED", message: "fixture" } },
    );
  }
  g.observe("state", {}, { ok: true, data: { updateStamp: 2 } });
  expect(g.admit("inspect", { b: 2, a: 1 })).toBeUndefined();
  g.observe(
    "write",
    {},
    { ok: false, error: { code: "OUTCOME_UNKNOWN", message: "unknown" } },
  );
  expect(g.admit("write", {})).toBeDefined();
  const budget = new ToolGuard(1);
  expect(budget.admit("read", {})).toBeUndefined();
  expect(budget.admit("read", {})).toMatchObject({
    error: { code: "TOOL_BUDGET" },
  });
});
