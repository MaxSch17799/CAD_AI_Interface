import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { operationSchemas, discoverTools } from "../../core/src/tools";
import type { Operation, ToolHandler } from "../../shared-types/src";
// Host attaches an official SDK transport. The same broker callback is used by direct Codex tools.
export function createCadMcpServer(
  operations: Operation[],
  execute: ToolHandler,
): McpServer {
  const server = new McpServer({ name: "cad-copilot", version: "0.1.0" });
  for (const tool of discoverTools(operations))
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: operationSchemas[tool.name as Operation],
      },
      async (args: unknown) => {
        const result = await execute(
          tool.name,
          args as Record<string, unknown>,
        );
        return {
          isError: !result.ok,
          content: [{ type: "text" as const, text: JSON.stringify(result) }],
        };
      },
    );
  return server;
}
