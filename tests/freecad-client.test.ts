import { describe, it, expect } from "vitest";
import { createServer, type Server, type RequestListener } from "node:http";
import { FreecadAdapter } from "../packages/cad-adapters/src/freecad";
async function localServer(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No listener");
  return { server, url: `http://127.0.0.1:${address.port}` };
}
const close = (s: Server) =>
  new Promise<void>((resolve) => s.close(() => resolve()));
describe("FreeCAD client transport (local test server; no CAD)", () => {
  it("preserves a structured not-started rejection instead of marking its outcome unknown", async () => {
    const { server, url } = await localServer((_req, res) => {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          ok: false,
          error: { code: "INVALID_BINDING", message: "No document exists" },
        }),
      );
    });
    try {
      const result = await new FreecadAdapter({ url, token: "test" }).execute({
        operation: "validate_plate",
        arguments: {},
        binding: { sessionId: "freecad:123", documentId: "__new__" },
        taskId: "task",
      });
      expect(result.error?.code).toBe("INVALID_BINDING");
    } finally {
      await close(server);
    }
  });
  it("rejects remote origins and credentials before communication", () => {
    for (const url of [
      "http://example.org",
      "https://127.0.0.1",
      "http://user:pass@127.0.0.1",
      "http://127.0.0.1/other",
    ])
      expect(() => new FreecadAdapter({ url, token: "secret" })).toThrow();
  });
  it("sends token only to loopback and preserves explicit native binding", async () => {
    let observed: unknown;
    const { server, url } = await localServer((request, response) => {
      expect(request.headers.authorization).toBe("Bearer test-secret");
      let body = "";
      request.on("data", (s) => {
        body += s;
      });
      request.on("end", () => {
        observed = JSON.parse(body);
        response.setHeader("Content-Type", "application/json");
        response.end(
          JSON.stringify({ ok: true, data: { documentId: "PlateA" } }),
        );
      });
    });
    try {
      const adapter = new FreecadAdapter({ url, token: "test-secret" });
      const binding = { sessionId: "freecad:123", documentId: "PlateA" };
      expect(
        (
          await adapter.execute({
            operation: "get_model_state",
            arguments: {},
            binding,
            taskId: "task",
          })
        ).ok,
      ).toBe(true);
      expect((observed as { binding: unknown }).binding).toEqual(binding);
    } finally {
      await close(server);
    }
  });
  it("marks dropped mutation communication as unknown instead of safe-to-retry", async () => {
    const { server, url } = await localServer((request) =>
      request.socket.destroy(),
    );
    try {
      const result = await new FreecadAdapter({ url, token: "test" }).execute({
        operation: "set_plate_length",
        arguments: { length: 120 },
        binding: { sessionId: "freecad:123", documentId: "PlateA" },
        taskId: "task",
      });
      expect(result.error?.code).toBe("OUTCOME_UNKNOWN");
    } finally {
      await close(server);
    }
  });
});
