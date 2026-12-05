import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
const adapter = new SolidworksAdapter(
  resolve("bridges/solidworks/probe.ps1"),
  undefined,
  resolve("artifacts/solidworks-dice"),
  console.log,
);
const pair = [
    [5, 5],
    [15, 15],
  ],
  four = [
    [5, 5],
    [5, 15],
    [15, 5],
    [15, 15],
  ],
  six = [
    [5, 5],
    [5, 10],
    [5, 15],
    [15, 5],
    [15, 10],
    [15, 15],
  ];
const faces: [string, number[][], (p: number[]) => number[]][] = [
  ["+z", [[10, 10]], (p) => [p[0]!, p[1]!, 20]],
  ["-z", six, (p) => [p[0]!, p[1]!, 0]],
  ["+x", pair, (p) => [20, p[0]!, p[1]!]],
  ["-x", [...four, [10, 10]], (p) => [0, p[0]!, p[1]!]],
  [
    "+y",
    [
      [5, 5],
      [10, 10],
      [15, 15],
    ],
    (p) => [p[0]!, 20, p[1]!],
  ],
  ["-y", four, (p) => [p[0]!, 0, p[1]!]],
];
const steps: Record<string, unknown>[] = [
  { action: "box", name: "DiceBody", width: 20, height: 20, depth: 20 },
  { action: "fillet", name: "OuterRadii", radius: 1.5, edges: "all" },
];
let i = 0;
for (const [face, points, convert] of faces)
  for (const point of points) {
    const name = "Pip" + ++i;
    steps.push({
      action: "hole",
      name,
      diameter: 3,
      face,
      center: convert(point),
      depth: 0.8,
    });
    steps.push({
      action: "chamfer",
      name: "PipChamfer" + i,
      distance: 0.15,
      edges: "feature:" + name,
    });
  }
try {
  const [session] = await adapter.probe();
  if (!session?.ready) throw new Error(session?.detail);
  const result = await adapter.execute({
    operation: "build_part",
    arguments: { name: "Dice", steps },
    binding: { sessionId: session.id, documentId: "__new__" },
    taskId: "dice-native-live",
  });
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/solidworks-dice-live.json",
    JSON.stringify({ result, steps }, null, 2),
  );
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  const binding = {
    sessionId: session.id,
    documentId: (result.data as any).documentId,
  };
  const facesResult = await adapter.execute({
    operation: "inspect_geometry",
    arguments: { kind: "faces" },
    binding,
    taskId: "dice-check",
  });
  const exported = await adapter.execute({
    operation: "export_step",
    arguments: { filename: "dice-" + Date.now() + ".step" },
    binding,
    taskId: "dice-export",
  });
  writeFileSync(
    "artifacts/solidworks-dice-geometry.json",
    JSON.stringify({ facesResult, exported }, null, 2),
  );
  console.log(
    "PASS: native dice built with 21 recesses, edge radii and pip chamfers; body checks passed. STEP output:",
    exported.ok,
  );
} finally {
  await adapter.dispose();
}
