import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
const adapter = new SolidworksAdapter(
  resolve("bridges/solidworks/probe.ps1"),
  undefined,
  resolve("artifacts/solidworks-general"),
  console.log,
);
try {
  const [session] = await adapter.probe();
  if (!session?.ready) throw new Error(session?.detail);
  console.log("Connected", session.version, session.capabilities);
  const result = await adapter.execute({
    operation: "build_part",
    arguments: {
      name: "First general block",
      steps: [
        { action: "box", name: "Body", width: 20, height: 20, depth: 20 },
        { action: "fillet", name: "OuterRadii", radius: 1.5, edges: "all" },
      ],
    },
    binding: { sessionId: session.id, documentId: "__new__" },
    taskId: "general-smoke",
  });
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/solidworks-general-first.json",
    JSON.stringify(result, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        error: result.error,
        data: result.ok
          ? {
              documentId: (result.data as any).documentId,
              validation: (result.data as any).validation,
            }
          : result.data,
      },
      null,
      2,
    ),
  );
} finally {
  await adapter.dispose();
}
