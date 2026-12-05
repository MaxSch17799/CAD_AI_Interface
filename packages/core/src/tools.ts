import { z } from "zod";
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
  "create_mounting_plate",
  "set_plate_length",
  "export_step",
  "restore_checkpoint",
  "create_checkpoint",
]);
const descriptions: Record<Operation, string> = {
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
