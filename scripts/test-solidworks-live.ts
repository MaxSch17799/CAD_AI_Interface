import { SolidworksAdapter } from "../packages/cad-adapters/src/solidworks";
import { resolve } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
const adapter = new SolidworksAdapter(resolve("bridges/solidworks/probe.ps1"));
try {
  const [session] = await adapter.probe();
  if (!session?.ready)
    throw new Error(session?.detail || "SOLIDWORKS unavailable");
  const document = session.documents.find((d) =>
    /sw-synthetic-.+\.SLDPRT$/i.test(d.path || ""),
  );
  if (!document) throw new Error("Run the synthetic native smoke first.");
  const [again] = await adapter.probe();
  if (
    again?.id !== session.id ||
    !again.documents.some((d) => d.id === document.id)
  )
    throw new Error(
      "Inspection binding changed while the document remained open.",
    );
  const request = {
    operation: "get_model_state" as const,
    arguments: {},
    binding: { sessionId: session.id, documentId: document.id },
    taskId: "live-solidworks-smoke",
  };
  const result = await adapter.execute(request);
  const data = result.data as {
    name: string;
    features?: { name: string }[];
    solidBodies?: { volumeMm3: number }[];
  };
  if (
    !result.ok ||
    data.name !== document.name ||
    !data.features?.some((f) => f.name === "CADCopilotSmokeBlock") ||
    data.solidBodies?.length !== 1 ||
    Math.abs(data.solidBodies[0]!.volumeMm3 - 48000) > 0.001
  )
    throw new Error("Native inspection mismatch: " + JSON.stringify(result));
  const other = session.documents.find(
    (d) =>
      d.id !== document.id &&
      d.name.startsWith("CAD Copilot synthetic API test"),
  );
  let routing;
  if (other) {
    routing = await adapter.execute({
      ...request,
      binding: { ...request.binding, documentId: other.id },
    });
    if (!routing.ok || (routing.data as { name: string }).name !== other.name)
      throw new Error(
        "Inspection followed the active document instead of the bound document.",
      );
  }
  const selection = await adapter.execute({
    ...request,
    operation: "get_selection",
  });
  if (!selection.ok)
    throw new Error(
      "Selection inspection failed: " + JSON.stringify(selection),
    );
  const stale = await adapter.execute({
    ...request,
    binding: { ...request.binding, sessionId: "solidworks:stale" },
  });
  if (stale.ok) throw new Error("Stale session was admitted.");
  const rejected = await adapter.execute({
    ...request,
    operation: "set_plate_length",
    arguments: { length: 120 },
  });
  if (rejected.ok || rejected.error?.code !== "NOT_SUPPORTED")
    throw new Error("Unsupported write was admitted.");
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/solidworks-inspection-live.json",
    JSON.stringify(
      {
        passed: true,
        realSolidworks: true,
        session,
        result,
        selection,
        routing,
        stale,
        rejected,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: live typed SOLIDWORKS worker, stable binding, feature/body/selection inspection, mm conversion and stale/unsupported rejection.",
  );
} finally {
  await adapter.dispose();
}
