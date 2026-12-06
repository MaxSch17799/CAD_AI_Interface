import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { spawn } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import type { ToolRequest } from "../packages/shared-types/src";
function fixture() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    stdin: undefined as unknown as Writable,
    kill: vi.fn(() => {
      child.exitCode = 0;
      queueMicrotask(() => child.emit("exit", 0));
      return true;
    }),
  });
  const messages: { id: number; method: string }[] = [];
  child.stdin = new Writable({
    write(chunk, _encoding, done) {
      messages.push(JSON.parse(chunk.toString()));
      done();
    },
  });
  const spawnProcess = vi.fn(() => child) as unknown as typeof spawn;
  const adapter = new SolidworksAdapter(
    "bridges/solidworks/probe.ps1",
    spawnProcess,
  );
  return {
    child,
    messages,
    adapter,
    spawnProcess,
    reply(id: number, result: unknown) {
      child.stdout.write(JSON.stringify({ id, result }) + "\n");
    },
  };
}
const request: ToolRequest = {
  operation: "get_model_state",
  arguments: {},
  binding: { sessionId: "solidworks:bound", documentId: "swdoc:bound" },
  taskId: "test",
};
afterEach(() => vi.useRealTimers());
describe("SOLIDWORKS inspection worker transport", () => {
  it("allows a paged geometry read past the former 20-second deadline", async () => {
    const f = fixture();
    vi.useFakeTimers();
    const running = f.adapter.execute({
      ...request,
      operation: "inspect_geometry",
      arguments: { kind: "dimensions" },
    });
    await vi.advanceTimersByTimeAsync(20_001);
    expect(f.child.kill).not.toHaveBeenCalled();
    f.reply(f.messages[0]!.id, { ok: true, data: { dimensions: [] } });
    expect((await running).ok).toBe(true);
    await f.adapter.dispose();
  });
  it("retains a timed-out inspection's cause and refuses tools until verified probe", async () => {
    const f = fixture();
    vi.useFakeTimers();
    const running = f.adapter.execute({
      ...request,
      operation: "inspect_geometry",
      arguments: { kind: "faces", limit: 10 },
    });
    await vi.advanceTimersByTimeAsync(180_001);
    const failed = await running;
    expect(failed.error?.code).toBe("INSPECTION_TIMEOUT");
    expect(failed.error?.message).toContain("inspect_geometry timed out");
    const next = await f.adapter.execute({
      ...request,
      operation: "get_viewport",
    });
    expect(next.error?.code).toBe("CAD_CONNECTION_LOST");
    expect(next.error?.message).toBe(failed.error?.message);
    expect(f.messages).toHaveLength(1);
    expect(f.spawnProcess).toHaveBeenCalledOnce();
    await f.adapter.dispose();
  });
  it("correlates concurrent responses and preserves the bound request", async () => {
    const f = fixture();
    const first = f.adapter.execute(request);
    const second = f.adapter.execute({
      ...request,
      operation: "get_selection",
    });
    f.reply(f.messages[1]!.id, { ok: true, data: "selection" });
    f.reply(f.messages[0]!.id, { ok: true, data: "model" });
    expect(await first).toEqual({ ok: true, data: "model" });
    expect(await second).toEqual({ ok: true, data: "selection" });
    expect(f.messages[0]).toMatchObject({
      request: { binding: request.binding },
    });
    await f.adapter.dispose();
  });
  it("rejects writes and malformed arguments before starting any worker", async () => {
    const f = fixture();
    expect(
      (await f.adapter.execute({ ...request, operation: "set_plate_length" }))
        .error?.code,
    ).toBe("NOT_SUPPORTED");
    expect(
      (
        await f.adapter.execute({
          ...request,
          arguments: { code: "untrusted" },
        })
      ).error?.code,
    ).toBe("INVALID_ARGUMENTS");
    expect(f.spawnProcess).not.toHaveBeenCalled();
  });
  it("settles pending inspection on worker crash and timeout without replay", async () => {
    const f = fixture();
    const crashed = f.adapter.execute(request);
    f.child.stderr.write("private-native-path");
    f.child.exitCode = 1;
    f.child.emit("exit", 1);
    expect(JSON.stringify(await crashed)).not.toContain("private-native-path");
    const g = fixture();
    vi.useFakeTimers();
    const timedOut = g.adapter.execute(request);
    await vi.advanceTimersByTimeAsync(20_001);
    expect((await timedOut).error?.message).toContain("timed out");
    expect(g.child.kill).toHaveBeenCalledOnce();
    expect(g.messages).toHaveLength(1);
    await g.adapter.dispose();
  });
});
