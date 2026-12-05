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
  build_part:
    "Create a new editable SOLIDWORKS part from a complete, ordered native feature plan. Show the user the design intent and assumptions first. The whole plan gets one approval. New native part is checkpointed before features and saved automatically in this project's folder. Actions: box (origin to width/height on XY, extruded +Z), cylinder/disc, profile, blind/through hole on any face at a 3D center, pocket, fillet, chamfer, shell, dimension and linear_pattern. mm throughout. Fillet/chamfer edges: all, x/y/z, feature:Name, +z:outline, or comma-separated current edge indices. Name every feature uniquely. Dice pips can be blind circular recesses with small chamfers; do not claim spherical pips. Plan completes with native model checks. Stops on first failed feature, retaining its checkpoint and partial part.",
  modify_part:
    "Apply an ordered feature plan to the bound SOLIDWORKS part owned by this project. Creates a native copy checkpoint first. Same action schema as build_part. Inspect faces/edges/dimensions before referring to their indices. Changes remain unsaved until native Save or save_native creates a new revision. General editing of externally opened documents is currently blocked.",
  inspect_geometry:
    "Read bound SOLIDWORKS native faces, edges, dimensions or mass. Feature filter applies to edges. Use returned dimension names to edit source dimensions, and inspect current edges before explicit index selection.",
  validate_model:
    "Read native solid-body count, volume, feature errors and sketch constraint statuses. Reports only performed checks. Does not prove design intent, fair dice balance, manufacturing suitability or strength.",
  save_native:
    "Save a new native SLDPRT copy in this project's export folder without replacing an existing file. Filename only.",
  list_documents: "List documents in this CAD session.",
  get_model_state:
    "Inspect the bound document feature tree, actual BRep, parameters and rebuild state.",
  get_selection:
    "Read actual selected native geometry references in the bound document.",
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
  return operations.map((name) => ({
    name,
    description: descriptions[name],
    inputSchema: z.toJSONSchema(operationSchemas[name]) as Record<
      string,
      unknown
    >,
  }));
}
export function parsePlate(value: unknown): PlateParameters {
  return plateSchema.parse(value);
}
