import type { CadViewport } from "../../shared-types/src";
/** Treat native/IPC geometry as data with a bounded allocation cost. */
export function validateViewport(value: unknown): CadViewport {
  const scene = value as CadViewport;
  const finite = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e7;
  const vector = (v: unknown) =>
    Array.isArray(v) && v.length === 3 && v.every(finite);
  const fail = () => {
    throw new Error(
      "Native 3D snapshot is invalid or exceeds the preview limits.",
    );
  };
  if (
    !scene ||
    scene.units !== "mm" ||
    typeof scene.snapshotId !== "string" ||
    typeof scene.documentId !== "string" ||
    !Number.isInteger(scene.updateStamp) ||
    !vector(scene.bounds?.min) ||
    !vector(scene.bounds?.max) ||
    !Array.isArray(scene.faces) ||
    !scene.faces.length ||
    scene.faces.length > 2000 ||
    !Array.isArray(scene.edges) ||
    scene.edges.length > 5000 ||
    !Array.isArray(scene.bodies) ||
    !scene.bodies.length ||
    scene.bodies.length > 100 ||
    typeof scene.source !== "string" ||
    scene.source.length > 500 ||
    typeof scene.readAt !== "string" ||
    scene.readAt.length > 100 ||
    !Array.isArray(scene.warnings) ||
    scene.warnings.length > 50 ||
    !scene.warnings.every((w) => typeof w === "string" && w.length <= 500)
  )
    fail();
  let triangles = 0,
    edgePoints = 0;
  const ids = new Set<string>();
  for (const face of scene.faces) {
    if (
      typeof face.id !== "string" ||
      typeof face.label !== "string" ||
      face.label.length > 1000 ||
      typeof face.kind !== "string" ||
      typeof face.bodyId !== "string" ||
      !Number.isFinite(face.areaMm2) ||
      face.areaMm2 < 0 ||
      (face.feature !== undefined && typeof face.feature !== "string") ||
      ids.has(face.id) ||
      !Array.isArray(face.positions) ||
      !face.positions.length ||
      face.positions.length % 9 ||
      !face.positions.every(finite)
    )
      fail();
    ids.add(face.id);
    triangles += face.positions.length / 9;
    if (
      face.normals &&
      (!Array.isArray(face.normals) ||
        face.normals.length !== face.positions.length ||
        !face.normals.every(finite))
    )
      fail();
    if (
      face.frame &&
      ![face.frame.origin, face.frame.normal, face.frame.u, face.frame.v].every(
        vector,
      )
    )
      fail();
    if (face.frame) {
      const vectors = [face.frame.normal, face.frame.u, face.frame.v];
      const dot = (a: number[], b: number[]) =>
        a.reduce((s, n, i) => s + n * b[i]!, 0);
      if (
        vectors.some((v) => Math.abs(dot(v, v) - 1) > 0.001) ||
        Math.abs(dot(vectors[0]!, vectors[1]!)) > 0.001 ||
        Math.abs(dot(vectors[0]!, vectors[2]!)) > 0.001 ||
        Math.abs(dot(vectors[1]!, vectors[2]!)) > 0.001
      )
        fail();
    }
  }
  for (const edge of scene.edges) {
    if (
      typeof edge.id !== "string" ||
      typeof edge.label !== "string" ||
      edge.label.length > 1000 ||
      typeof edge.bodyId !== "string" ||
      (edge.lengthMm !== undefined &&
        (!finite(edge.lengthMm) || edge.lengthMm < 0)) ||
      ids.has(edge.id) ||
      !Array.isArray(edge.points) ||
      edge.points.length < 6 ||
      edge.points.length % 3 ||
      !edge.points.every(finite)
    )
      fail();
    ids.add(edge.id);
    edgePoints += edge.points.length / 3;
  }
  if (
    triangles > 50000 ||
    triangles !== scene.triangleCount ||
    edgePoints > 200000 ||
    scene.bounds.min.some((n, i) => n > scene.bounds.max[i]!)
  )
    fail();
  const bodyIds = new Set<string>();
  for (const body of scene.bodies) {
    if (
      typeof body.id !== "string" ||
      bodyIds.has(body.id) ||
      typeof body.label !== "string" ||
      body.label.length > 1000 ||
      !Array.isArray(body.faceIds) ||
      !Array.isArray(body.edgeIds) ||
      ![...body.faceIds, ...body.edgeIds].every((id) => ids.has(id))
    )
      fail();
    bodyIds.add(body.id);
  }
  if (
    [...scene.faces, ...scene.edges].some((item) => !bodyIds.has(item.bodyId))
  )
    fail();
  return scene;
}
