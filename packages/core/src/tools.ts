import { z } from "zod";
import {
  buildPartSchema,
  modifyPartSchema,
  inspectGeometrySchema,
} from "./feature-plan";
import type {
  AgentTool,
  Operation,
  PlateParameters,
} from "../../shared-types/src";
const mm = z.number().finite().positive().max(10000);
export const plateSchema = z
  .object({
    length: mm,
    width: mm,
    thickness: mm,
    holeDiameter: mm,
    holeOffset: mm,
    cornerRadius: mm,
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.cornerRadius * 2 >= Math.min(p.length, p.width))
      ctx.addIssue({
        code: "custom",
        message:
          "Corner radius must be less than half the plate width and length.",
      });
    if (
      p.holeOffset <= p.holeDiameter / 2 ||
      p.holeOffset * 2 + p.holeDiameter >= Math.min(p.length, p.width)
    )
      ctx.addIssue({
        code: "custom",
        message: "Hole pattern does not fit inside this plate.",
      });
    if (p.cornerRadius > p.holeOffset)
      ctx.addIssue({
        code: "custom",
        message: "Use a corner radius no greater than the hole offset.",
      });
  });
export const operationSchemas = {
  pick_face: z
    .object({
      snapshotId: z.string().regex(/^mesh:[a-f0-9]{32}$/),
      origin: z.tuple([
        z.number().finite().min(-1e7).max(1e7),
        z.number().finite().min(-1e7).max(1e7),
        z.number().finite().min(-1e7).max(1e7),
      ]),
      direction: z.tuple([
        z.number().finite().min(-1).max(1),
        z.number().finite().min(-1).max(1),
        z.number().finite().min(-1).max(1),
      ]),
    })
    .strict()
    .refine(
      (a) => Math.abs(Math.hypot(...a.direction) - 1) < 0.001,
      "Ray direction must be a unit vector.",
    ),
  get_viewport: z
    .object({ detail: z.enum(["auto", "overview", "detailed"]).optional() })
    .strict(),
  inspect_reference: z
    .object({ reference: z.string().regex(/^(face|edge):[0-9a-f]{32}$/) })
    .strict(),
  measure_references: z
    .object({
      first: z.string().regex(/^face:[0-9a-f]{32}$/),
      second: z.string().regex(/^face:[0-9a-f]{32}$/),
    })
    .strict()
    .refine((a) => a.first !== a.second, "Select two different native faces."),
  get_assembly_structure: z.object({}).strict(),
  sketch_face: z
    .object({
      reference: z.string().regex(/^face:[0-9a-f]{32}$/),
      name: z.string().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,79}$/),
      mode: z.enum(["add", "cut"]),
      depth: mm,
      profile: z.discriminatedUnion("kind", [
        z
          .object({
            kind: z.literal("circle"),
            center: z.tuple([
              z.number().finite().min(-10000).max(10000),
              z.number().finite().min(-10000).max(10000),
            ]),
            diameter: mm,
          })
          .strict(),
        z
          .object({
            kind: z.literal("rectangle"),
            corner1: z.tuple([
              z.number().finite().min(-10000).max(10000),
              z.number().finite().min(-10000).max(10000),
            ]),
            corner2: z.tuple([
              z.number().finite().min(-10000).max(10000),
              z.number().finite().min(-10000).max(10000),
            ]),
          })
          .strict(),
      ]),
    })
    .strict()
    .superRefine((args, ctx) => {
      if (
        args.profile.kind === "rectangle" &&
        (Math.abs(args.profile.corner1[0] - args.profile.corner2[0]) < 0.001 ||
          Math.abs(args.profile.corner1[1] - args.profile.corner2[1]) < 0.001)
      )
        ctx.addIssue({
          code: "custom",
          message: "Rectangle sides must be at least 0.001 mm.",
        });
    }),
  list_project_parts: z.object({}).strict(),
  open_project_part: z.object({ assetId: z.string().uuid() }).strict(),
  import_part: z
    .object({ name: z.string().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,79}$/) })
    .strict(),
  import_reference_step: z
    .object({
      assetId: z.string().uuid(),
      name: z.string().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,79}$/),
    })
    .strict(),
  save_project_part: z
    .object({ label: z.string().trim().min(1).max(120).optional() })
    .strict(),
  list_checkpoints: z.object({}).strict(),
  build_part: buildPartSchema,
  modify_part: modifyPartSchema,
  inspect_geometry: inspectGeometrySchema,
  validate_model: z.object({}).strict(),
  save_native: z
    .object({
      filename: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.sldprt$/i),
    })
    .strict(),
  list_documents: z.object({}).strict(),
  get_model_state: z.object({}).strict(),
  get_selection: z.object({}).strict(),
  create_mounting_plate: plateSchema,
  set_plate_length: z.object({ length: mm }).strict(),
  validate_plate: z.object({}).strict(),
  export_step: z
    .object({
      filename: z
        .string()
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}\.(step|stp)$/i),
    })
    .strict(),
  create_checkpoint: z.object({}).strict(),
  restore_checkpoint: z
    .object({ checkpointId: z.string().min(1).max(200) })
    .strict(),
} satisfies Record<Operation, z.ZodType>;
export const writeOperations = new Set<Operation>([
  "sketch_face",
  "import_part",
  "import_reference_step",
  "save_project_part",
  "build_part",
  "modify_part",
  "save_native",
  "create_mounting_plate",
  "set_plate_length",
  "export_step",
  "restore_checkpoint",
  "create_checkpoint",
]);
const descriptions: Record<Operation, string> = {
  pick_face:
    "Resolve a viewer camera ray against the current native part without changing CAD selection. Requires the exact current viewport snapshot. Returns a persisted native face and only its highlight mesh. Viewer use only; no fabricated rays from image pixels.",
  get_viewport:
    "Read a bounded local display mesh mapped to native faces/edges. Display tessellation is not manufacturing geometry.",
  inspect_reference:
    "Inspect an exact native face or edge captured in the in-app 3D view. Tokens are bound to that document and geometry revision. Returns native area/length and a planar face frame in millimetres. Rejects stale picks.",
  measure_references:
    "Read the acute angle between two exact selected native planar faces of the same part. If their support planes are parallel within the reported tolerance, return their support-plane offset in millimetres. This is not minimum distance between bounded faces or inferred wall thickness. Rejects curved faces, assembly view IDs and stale references. No CAD changes.",
  sketch_face:
    "Create a fully defined circle or rectangle on an exact selected planar face of a project-owned SOLIDWORKS part, then add or cut material by a blind positive depth. Use the reference returned by in-app selection. Profile coordinates are millimetres in that face's returned frame: origin + u*x + v*y. The worker resolves the exact face and actual sketch transform; it checkpoints before changes and validates after rebuild. The selected face must still be unchanged. Unsupported on curved faces or assembly components. Changes remain unsaved until working-save.",
  get_assembly_structure:
    "Read native assembly component instances, configurations, placements, suppressed/unresolved status and mates without loading missing/lightweight components. This does not create, move or mate components.",
  list_project_parts:
    "List this project's native working parts and saved revisions. Asset IDs are scoped to this project; no arbitrary paths.",
  open_project_part:
    "Open a saved working native part from this project by assetId. Use restore_checkpoint for immutable revisions. Returns a new explicit document binding.",
  import_part:
    "Create an editable working copy of the selected saved external SLDPRT in this project. The source remains open and unchanged. Referenced/dependent parts are rejected until dependency copying is supported. Includes the selected document's unsaved state.",
  import_reference_step:
    "Import a downloaded/attached project STEP reference by assetId into a NEW independent project-owned SOLIDWORKS part. Choose Create a new part first. Single solid only; STEP assemblies/surfaces are rejected. Saves a native working file and checkpoint. Imported BRep has no recovered original parametric history; subsequent supported native features remain editable. Source STEP and native Interconnect preference are preserved. No arbitrary paths.",
  save_project_part:
    "Save the selected project-owned part's current state and retain an immutable native revision. Never saves an external source. Optional revision label.",
  list_checkpoints:
    "List this project's persisted checkpoints for the selected logical model, including after app/worker restart. Recovery opens a separate copy; the original is preserved.",
  build_part:
    "Create a new editable SOLIDWORKS part from a complete, ordered native feature plan. Show the user the design intent and assumptions first. The whole plan gets one approval. New native part is checkpointed before features and saved automatically in this project's folder. Actions: box (origin to width/height on XY, extruded +Z), cylinder/disc, profile, revolve, loft, blind/through hole on any face at a 3D center, pocket, fillet, chamfer, shell, dimension and linear_pattern. Revolve: closed points [radius, axialY] on XY about Y, radii nonnegative, angle in degrees (0,360]. Loft: parallel XY sections at heights along +Z, heights start at 0 and increase, profiles all circles {center:[x,y],diameter} or polygons with matching vertex counts and consistent ordering; no guides or tangent constraints. mm throughout. Fillet/chamfer edges: all, x/y/z, feature:Name, +z:outline, or comma-separated current edge indices. Name every feature uniquely. Dice pips can be blind circular recesses with small chamfers; do not claim spherical pips. Plan completes with native model checks. Stops on first failed feature, retaining its checkpoint and partial part.",
  modify_part:
    "Apply an ordered feature plan to the bound SOLIDWORKS part owned by this project. Creates a native copy checkpoint first. Same action schema as build_part. Inspect faces/edges/dimensions before referring to their indices. Changes remain unsaved until save_project_part saves the working file and an immutable revision. For external parts, use import_part first to make an independent project-owned copy; dependent parts are rejected.",
  inspect_geometry:
    "Read bound SOLIDWORKS native faces, edges, dimensions or mass. Faces/edges describe the first solid body, named in bodyName. Returns at most limit rows (default 10, maximum 100); count is this page's count. For slow/complex geometry use a small limit. When hasMore, continue with nextOffset plus the returned updateStamp and configuration; changed geometry rejects stale pages. Dimension pages reuse the unchanged native inventory. Feature filter applies to edges. Use returned dimension names to edit source dimensions, and inspect current edges before explicit index selection. Mass is a complete part query.",
  validate_model:
    "Read native solid-body count, volume, feature errors and sketch constraint statuses. Reports only performed checks. Does not prove design intent, fair dice balance, manufacturing suitability or strength.",
  save_native:
    "Save a new native SLDPRT copy in this project's export folder without replacing an existing file. Filename only.",
  list_documents: "List documents in this CAD session.",
  get_model_state:
    "Inspect the bound document feature tree, actual BRep, parameters and rebuild state.",
  get_selection:
    "Read actual selected native geometry references in the bound document. SOLIDWORKS edge selections return an opaque selection: token for fillet/chamfer edges, valid only for this exact unchanged native document. Recapture after a model edit.",
  create_mounting_plate:
    "Create a native parametric mounting plate in a new empty document. All dimensions in millimetres. Four through holes, symmetric edge offsets and outer vertical corner fillets.",
  set_plate_length:
    "Change the native plate length in millimetres, preserving hole edge offsets, width, thickness and corner radius. Creates a recovery checkpoint.",
  validate_plate:
    "Independently measure final native geometry and validate the plate requirements. Only performed checks may pass.",
  export_step:
    "Export final geometry to a new STEP file in the project export folder. filename only; never overwrites.",
  create_checkpoint: "Snapshot the bound document for recovery.",
  restore_checkpoint:
    "Restore an explicit recovery checkpoint. Cancellation is separate from rollback.",
};
export function discoverTools(operations: Operation[]): AgentTool[] {
  return operations
    .filter((name) => !["get_viewport", "pick_face"].includes(name))
    .map((name) => ({
      name,
      description: descriptions[name],
      inputSchema: z.toJSONSchema(operationSchemas[name]) as Record<
        string,
        unknown
      >,
    }));
}
export function proposalTool(operations: Operation[]): AgentTool | undefined {
  const writes = operations.filter((op) => writeOperations.has(op));
  if (!writes.length) return undefined;
  return {
    name: "propose_cad_plan",
    description:
      "Present a concrete CAD operation for the application's Approve / Decline / Request changes buttons. This stores the exact validated operation without executing it. Use this whenever modelling needs approval. Do not ask for approval in prose alone or wait for the user to type approval. After proposing, stop making CAD calls and tell the user to review the plan card. Approval executes these exact arguments directly, without another model turn.",
    inputSchema: {
      anyOf: writes.map((operation) => ({
        type: "object",
        additionalProperties: false,
        required: ["summary", "operation", "arguments"],
        properties: {
          summary: { type: "string", minLength: 1, maxLength: 3000 },
          operation: { type: "string", const: operation },
          arguments: z.toJSONSchema(operationSchemas[operation]),
        },
      })),
    },
  };
}
export function parseProposal(value: unknown, operations: Operation[]) {
  const parsed = z
    .object({
      summary: z.string().trim().min(1).max(3000),
      operation: z.string(),
      arguments: z.record(z.string(), z.unknown()),
    })
    .strict()
    .parse(value);
  const operation = parsed.operation as Operation;
  if (!operations.includes(operation) || !writeOperations.has(operation))
    throw new Error(
      "This CAD operation cannot be proposed for the selected target.",
    );
  return {
    summary: parsed.summary,
    operation,
    arguments: operationSchemas[operation].parse(parsed.arguments) as Record<
      string,
      unknown
    >,
  };
}
export function parsePlate(value: unknown): PlateParameters {
  return plateSchema.parse(value);
}
