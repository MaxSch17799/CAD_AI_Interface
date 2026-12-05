import { describe, it, expect } from "vitest";
import { ToolBroker } from "../packages/core/src/broker";
import {
  ACCEPTANCE_PLATE,
  type CadAdapter,
  type CadSession,
  type OperationRecord,
} from "../packages/shared-types/src";
function fixture() {
  const calls: unknown[] = [];
  const logs: OperationRecord[] = [];
  const session: CadSession = {
    id: "freecad:123",
    program: "freecad",
    label: "FreeCAD",
    installed: true,
    running: true,
    connected: true,
    ready: true,
    capabilities: [
      "get_model_state",
      "create_mounting_plate",
      "set_plate_length",
      "export_step",
    ],
    documents: [
      { id: "PlateA", name: "A" },
      { id: "PlateB", name: "B" },
    ],
    detail: "mock",
    simulated: true,
  };
  const adapter: CadAdapter = {
    id: "freecad",
    probe: async () => [session],
    execute: async (request) => {
      calls.push(request);
      return { ok: true, data: { documentId: request.binding.documentId } };
    },
  };
  let allowed = true;
  const broker = new ToolBroker({
    adapters: [adapter],
    getSessions: () => [session],
    approve: async () => allowed,
    log: (e) => logs.push(e),
  });
  return {
    broker,
    adapter,
    calls,
    logs,
    session,
    decline: () => {
      allowed = false;
    },
  };
}
const binding = { sessionId: "freecad:123", documentId: "PlateA" };
describe("CAD execution boundary (mock adapter)", () => {
  it("rejects writes in Ask only mode", async () => {
    const f = fixture();
    const result = await f.broker.execute(
      "set_plate_length",
      { length: 120 },
      binding,
      "task",
      "ask",
      new AbortController().signal,
    );
    expect(result.error?.code).toBe("READ_ONLY");
    expect(f.calls).toHaveLength(0);
  });
  it("honours single-use approval result before a write", async () => {
    const f = fixture();
    f.decline();
    const result = await f.broker.execute(
      "set_plate_length",
      { length: 120 },
      binding,
      "task",
      "plan",
      new AbortController().signal,
    );
    expect(result.error?.code).toBe("DECLINED");
    expect(f.calls).toHaveLength(0);
  });
  it("rejects unvalidated arguments and path traversal", async () => {
    const f = fixture();
    for (const args of [
      { filename: "../part.step" },
      { filename: "part.step", code: "unsafe" },
    ])
      expect(
        (
          await f.broker.execute(
            "export_step",
            args,
            binding,
            "task",
            "automatic",
            new AbortController().signal,
          )
        ).ok,
      ).toBe(false);
    expect(f.calls).toHaveLength(0);
  });
  it("locks the execution document even if the caller changes its selection", async () => {
    const f = fixture();
    let release!: () => void;
    f.adapter.execute = async (request) => {
      f.calls.push(request);
      await new Promise<void>((r) => {
        release = r;
      });
      return { ok: true };
    };
    const target = { ...binding };
    const running = f.broker.execute(
      "get_model_state",
      {},
      target,
      "task",
      "ask",
      new AbortController().signal,
    );
    target.documentId = "PlateB";
    release();
    await running;
    expect((f.calls[0] as { binding: unknown }).binding).toEqual(binding);
  });
  it("prevents new calls after cancellation but awaits a started native operation", async () => {
    const f = fixture();
    let finish!: (v: { ok: boolean }) => void;
    f.adapter.execute = async (r) => {
      f.calls.push(r);
      return await new Promise((resolve) => {
        finish = resolve;
      });
    };
    const abort = new AbortController();
    const running = f.broker.execute(
      "set_plate_length",
      { length: 120 },
      binding,
      "task",
      "automatic",
      abort.signal,
    );
    abort.abort();
    finish({ ok: true });
    expect((await running).ok).toBe(true);
    expect(
      (
        await f.broker.execute(
          "get_model_state",
          {},
          binding,
          "task",
          "automatic",
          abort.signal,
        )
      ).error?.code,
    ).toBe("CANCELLED");
    expect(f.calls).toHaveLength(1);
  });
  it("fails closed after unknown mutation outcomes", async () => {
    const f = fixture();
    f.adapter.execute = async () => ({
      ok: false,
      error: { code: "OUTCOME_UNKNOWN", message: "Disconnected" },
    });
    await f.broker.execute(
      "set_plate_length",
      { length: 120 },
      binding,
      "task",
      "automatic",
      new AbortController().signal,
    );
    expect(
      (
        await f.broker.execute(
          "set_plate_length",
          { length: 140 },
          binding,
          "task",
          "automatic",
          new AbortController().signal,
        )
      ).error?.code,
    ).toBe("OUTCOME_UNKNOWN");
  });
  it("rejects stale document and unsupported capabilities", async () => {
    const f = fixture();
    expect(
      (
        await f.broker.execute(
          "get_model_state",
          {},
          { ...binding, documentId: "closed" },
          "task",
          "ask",
          new AbortController().signal,
        )
      ).error?.code,
    ).toBe("STALE_DOCUMENT");
    expect(
      (
        await f.broker.execute(
          "get_selection",
          {},
          binding,
          "task",
          "ask",
          new AbortController().signal,
        )
      ).error?.code,
    ).toBe("NOT_SUPPORTED");
  });
  it("accepts the real benchmark dimensions but rejects overlapping holes", async () => {
    const f = fixture();
    const b = { ...binding, documentId: "__new__" };
    expect(
      (
        await f.broker.execute(
          "create_mounting_plate",
          ACCEPTANCE_PLATE,
          b,
          "task",
          "automatic",
          new AbortController().signal,
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await f.broker.execute(
          "create_mounting_plate",
          { ...ACCEPTANCE_PLATE, holeDiameter: 30 },
          b,
          "task",
          "automatic",
          new AbortController().signal,
        )
      ).ok,
    ).toBe(false);
  });
});
