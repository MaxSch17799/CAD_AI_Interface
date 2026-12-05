import { describe, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createCadMcpServer } from "../packages/mcp-gateway/src";
describe("Official SDK MCP gateway", () => {
  it("discovers and invokes only the selected adapter capabilities", async () => {
    const server = createCadMcpServer(
      ["get_model_state"],
      async (name, args) => ({
        ok: true,
        data: { name, args, source: "mock-contract-test" },
      }),
    );
    const client = new Client({ name: "contract-test", version: "1.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(a), client.connect(b)]);
      expect((await client.listTools()).tools.map((t) => t.name)).toEqual([
        "get_model_state",
      ]);
      const result = await client.callTool({
        name: "get_model_state",
        arguments: {},
      });
      expect(result.isError).toBe(false);
      expect(JSON.stringify(result)).toContain("mock-contract-test");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
