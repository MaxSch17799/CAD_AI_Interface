import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import { CodexProvider } from "../packages/ai-providers/src/codex";
vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
type Obj = Record<string, any>;
function fakeServer(handle: (msg: Obj, send: (msg: Obj) => void) => void) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
  const messages: Obj[] = [];
  let buffer = "";
  const send = (m: Obj) => child.stdout.write(JSON.stringify(m) + "\n");
  child.stdin.on("data", (data) => {
    buffer += data.toString();
    let i: number;
    while ((i = buffer.indexOf("\n")) >= 0) {
      const m = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      messages.push(m);
      queueMicrotask(() => {
        if (m.method === "initialize") send({ id: m.id, result: {} });
        else if (m.method === "account/read")
          send({
            id: m.id,
            result: {
              account: { type: "chatgpt", email: "private@example.test" },
            },
          });
        else if (m.method === "thread/start")
          send({ id: m.id, result: { thread: { id: "thread1" } } });
        else if (m.method === "config/read")
          send({
            id: m.id,
            result: {
              config: {
                mcp_servers: { unrelated_server: { command: "must-not-run" } },
              },
            },
          });
        else handle(m, send);
      });
    }
  });
  vi.mocked(spawn).mockReturnValue(child as any);
  return { child, messages, send };
}
const request = {
  prompt: "Inspect the bound document",
  cwd: "C:/test",
  context: "Bound to document A",
  tools: [
    {
      name: "get_model_state",
      description: "Read document",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ],
};
beforeEach(() => vi.clearAllMocks());
describe("Codex protocol with a fake process", () => {
  it("delivers explicitly attached PNGs as image inputs rather than prompt text", async () => {
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "image-turn" } } });
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "image-turn", status: "completed" },
          },
        });
      }
    });
    const imageUrl = "data:image/png;base64,AAAA";
    await new CodexProvider().run(
      { ...request, images: [{ imageUrl }] },
      () => {},
      async () => ({ ok: true }),
    );
    const input = f.messages.find((m) => m.method === "turn/start")!.params
      .input;
    expect(input[1]).toEqual({ type: "image", url: imageUrl });
    expect(input[0].text).not.toContain(imageUrl);
  });
  it("reuses a repeated native question without displaying or answering it twice", async () => {
    let responses = 0;
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        for (const id of [910, 911])
          s({
            id,
            method: "tool/requestUserInput",
            params: {
              threadId: "thread1",
              turnId: "turn1",
              itemId: "same-question",
              questions: [
                {
                  id: "choice",
                  question: "Which?",
                  options: [
                    { label: "A", description: "First" },
                    { label: "B", description: "Second" },
                  ],
                },
              ],
            },
          });
      }
      if ([910, 911].includes(m.id) && m.result && ++responses === 2)
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "completed" },
          },
        });
    });
    const tool = vi.fn(async () => ({ ok: true, data: { answer: "A" } }));
    await new CodexProvider().run(
      {
        ...request,
        tools: [
          ...request.tools,
          {
            name: "request_decision",
            description: "Question",
            inputSchema: { type: "object" },
          },
        ],
      },
      () => {},
      tool,
    );
    expect(tool).toHaveBeenCalledTimes(1);
    expect(f.messages.find((m) => m.id === 910)?.result).toEqual(
      f.messages.find((m) => m.id === 911)?.result,
    );
  });
  it("reuses a duplicate dynamic-call result and rejects changed arguments without executing twice", async () => {
    let responses = 0;
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        for (const [id, args] of [
          [901, { a: 1, b: 2 }],
          [902, '{"b":2,"a":1}'],
          [903, { a: 99 }],
        ])
          s({
            id,
            method: "item/tool/call",
            params: {
              threadId: "thread1",
              turnId: "turn1",
              callId: "same",
              tool: "get_model_state",
              arguments: args,
            },
          });
      }
      if ([901, 902, 903].includes(m.id) && m.result && ++responses === 3)
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "completed" },
          },
        });
    });
    const tool = vi.fn(async () => ({ ok: true, data: { fixture: true } }));
    await new CodexProvider().run(request, () => {}, tool);
    expect(tool).toHaveBeenCalledTimes(1);
    expect(f.messages.find((m) => m.id === 901)?.result).toEqual(
      f.messages.find((m) => m.id === 902)?.result,
    );
    expect(f.messages.find((m) => m.id === 903)?.result.success).toBe(false);
  });
  it("maps structured questions to the host decision service and replaces usage snapshots", async () => {
    const events: any[] = [];
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        s({
          method: "thread/tokenUsage/updated",
          params: {
            threadId: "thread1",
            turnId: "old",
            tokenUsage: { last: { totalTokens: 999 } },
          },
        });
        for (const total of [10, 20, 20])
          s({
            method: "thread/tokenUsage/updated",
            params: {
              threadId: "thread1",
              turnId: "turn1",
              tokenUsage: {
                last: {
                  totalTokens: total,
                  inputTokens: 12,
                  cachedInputTokens: 4,
                  outputTokens: 8,
                  reasoningOutputTokens: 3,
                },
              },
            },
          });
        s({
          id: 904,
          method: "tool/requestUserInput",
          params: {
            threadId: "thread1",
            turnId: "turn1",
            itemId: "question",
            questions: [
              {
                id: "variant",
                question: "Which variant?",
                isOther: true,
                isSecret: false,
                options: [
                  { label: "A", description: "First" },
                  { label: "B", description: "Second" },
                ],
              },
            ],
          },
        });
      }
      if (m.id === 904 && m.result)
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "completed" },
          },
        });
    });
    const tool = vi.fn(async () => ({ ok: true, data: { answer: "B" } }));
    await new CodexProvider().run(
      {
        ...request,
        tools: [
          ...request.tools,
          {
            name: "request_decision",
            description: "Host question",
            inputSchema: { type: "object" },
          },
        ],
      },
      (e) => events.push(e),
      tool,
    );
    expect(tool).toHaveBeenCalledWith(
      "request_decision",
      expect.objectContaining({
        question: "Which variant?",
        options: ["A", "B"],
      }),
    );
    expect(f.messages.find((m) => m.id === 904)?.result).toEqual({
      answers: { variant: { answers: ["B"] } },
    });
    expect(events.filter((e) => e.type === "usage").at(-1).tokens.total).toBe(
      20,
    );
    expect(events.some((e) => e.tokens?.total === 999)).toBe(false);
  });
  it("does not consume the provider idle budget while an accepted CAD tool is running", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    let entered!: () => void;
    const enteredTool = new Promise<void>((resolve) => {
      entered = resolve;
    });
    fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        s({
          id: 900,
          method: "item/tool/call",
          params: {
            threadId: "thread1",
            turnId: "turn1",
            callId: "slow",
            tool: "get_model_state",
            arguments: {},
          },
        });
      }
      if (m.id === 900 && m.result)
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "completed" },
          },
        });
    });
    const run = new CodexProvider({ idleMs: 100, activeMs: 500 }).run(
      request,
      () => {},
      async () => {
        entered();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return { ok: true };
      },
    );
    try {
      await enteredTool;
      await vi.advanceTimersByTimeAsync(1_200_000);
      release();
      await run;
    } finally {
      vi.useRealTimers();
    }
  });
  it("separates streamed message items and does not duplicate completion snapshots", async () => {
    fakeServer((m, s) => {
      if (m.method !== "turn/start") return;
      s({ id: m.id, result: { turn: { id: "turn1" } } });
      for (const [itemId, text] of [
        ["progress", "Checking."],
        ["final", "**Created** the part."],
      ]) {
        s({
          method: "item/agentMessage/delta",
          params: { threadId: "thread1", turnId: "turn1", itemId, delta: text },
        });
        s({
          method: "item/completed",
          params: {
            threadId: "thread1",
            turnId: "turn1",
            item: { type: "agentMessage", id: itemId, text },
          },
        });
      }
      s({
        method: "turn/completed",
        params: {
          threadId: "thread1",
          turn: { id: "turn1", status: "completed" },
        },
      });
    });
    let text = "";
    await new CodexProvider().run(
      request,
      (event) => {
        if (event.type === "text") text += event.delta;
      },
      async () => ({ ok: true }),
    );
    expect(text).toBe("Checking.\n\n**Created** the part.");
  });
  it("uses official handshake and sanitized discovery without starting a turn", async () => {
    const f = fakeServer((m, s) => {
      if (m.method === "model/list")
        s({
          id: m.id,
          result: {
            data: [
              {
                model: "available-model",
                displayName: "Available model",
                supportedReasoningEfforts: [{ reasoningEffort: "high" }],
              },
            ],
          },
        });
    });
    const status = await new CodexProvider().probe();
    expect(status.authenticated).toBe(true);
    expect(status.models[0]?.id).toBe("available-model");
    expect(JSON.stringify(status)).not.toContain("private@example.test");
    expect(f.messages.map((m) => m.method)).not.toContain("turn/start");
    expect(f.messages.slice(0, 2).map((m) => m.method)).toEqual([
      "initialize",
      "initialized",
    ]);
  });
  it("routes dynamic tools, denies command approval, and streams actual text", async () => {
    const calls: string[] = [];
    let text = "";
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        s({
          id: 40,
          method: "item/commandExecution/requestApproval",
          params: {},
        });
        s({
          id: 41,
          method: "item/tool/call",
          params: {
            threadId: "thread1",
            turnId: "turn1",
            callId: "call1",
            tool: "get_model_state",
            arguments: {},
          },
        });
      }
      if (m.id === 41 && m.result) {
        s({
          method: "item/agentMessage/delta",
          params: { threadId: "thread1", turnId: "turn1", delta: "Measured." },
        });
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "completed" },
          },
        });
      }
    });
    await new CodexProvider().run(
      request,
      (e) => {
        if (e.type === "text") text += e.delta;
      },
      async (name) => {
        calls.push(name);
        return { ok: true };
      },
    );
    expect(text).toBe("Measured.");
    expect(calls).toEqual(["get_model_state"]);
    expect(f.messages.find((m) => m.id === 40)?.result).toEqual({
      decision: "decline",
    });
    expect(
      f.messages.find((m) => m.method === "thread/start")?.params
        .dynamicTools[0].type,
    ).toBe("function");
    const policy = f.messages.find((m) => m.method === "thread/start")?.params
      .config;
    expect(policy.features.shell_tool).toBe(false);
    expect(policy.features.apps).toBe(false);
    expect(policy.features.hooks).toBe(false);
    expect(policy.mcp_servers.unrelated_server.enabled).toBe(false);
    expect(policy.web_search).toBe("live");
  });
  it("prevents new tools after cancellation and sends turn interrupt", async () => {
    const abort = new AbortController();
    let calls = 0;
    const f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        abort.abort();
        s({
          id: 50,
          method: "item/tool/call",
          params: {
            threadId: "thread1",
            turnId: "turn1",
            callId: "late",
            tool: "get_model_state",
            arguments: {},
          },
        });
      }
      if (m.method === "turn/interrupt") {
        s({ id: m.id, result: {} });
        s({
          method: "turn/completed",
          params: {
            threadId: "thread1",
            turn: { id: "turn1", status: "interrupted" },
          },
        });
      }
    });
    await new CodexProvider().run(
      { ...request, signal: abort.signal },
      () => {},
      async () => {
        calls++;
        return { ok: true };
      },
    );
    expect(calls).toBe(0);
    expect(f.messages.some((m) => m.method === "turn/interrupt")).toBe(true);
  });
  it("propagates process crashes without stderr secrets", async () => {
    let f: ReturnType<typeof fakeServer>;
    f = fakeServer((m, s) => {
      if (m.method === "turn/start") {
        s({ id: m.id, result: { turn: { id: "turn1" } } });
        f.child.stderr.write("secret-token");
        f.child.emit("exit", 1);
      }
    });
    await expect(
      new CodexProvider().run(
        request,
        () => {},
        async () => ({ ok: true }),
      ),
    ).rejects.toThrow("exited");
  });
});
