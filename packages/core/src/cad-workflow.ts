import { z } from "zod";
import { buildPartSchema, modifyPartSchema } from "./feature-plan";
import type {
  AgentTool,
  CadIdentity,
  CadWorkflowSpec,
  ValidationCheck,
} from "../../shared-types/src";

const positive = z.number().finite().positive().max(1e15);
const checks = z
  .object({
    bodyCount: z.number().int().min(1).max(100),
    volumeMm3: z
      .object({ expected: positive, tolerance: positive })
      .strict()
      .refine(
        (v) => v.tolerance < v.expected,
        "Volume tolerance must be smaller than expected volume.",
      ),
    sizeMm: z
      .object({
        expected: z.tuple([positive, positive, positive]),
        tolerance: positive,
      })
      .strict()
      .optional(),
  })
  .strict();
const stage = z.discriminatedUnion("operation", [
  z
    .object({
      title: z.string().trim().min(1).max(160),
      operation: z.literal("build_part"),
      arguments: buildPartSchema,
      checks,
    })
    .strict(),
  z
    .object({
      title: z.string().trim().min(1).max(160),
      operation: z.literal("modify_part"),
      arguments: modifyPartSchema,
      checks,
    })
    .strict(),
]);
export const workflowSchema = z
  .object({
    summary: z.string().trim().min(1).max(3000),
    pauseBetweenStages: z.boolean().default(true),
    stages: z.array(stage).min(2).max(8),
  })
  .strict()
  .superRefine((v, ctx) => {
    const steps = v.stages.flatMap((s) => s.arguments.steps);
    if (
      v.stages.some(
        (s, i) =>
          s.arguments.steps.length > 12 ||
          (i > 0 && s.operation !== "modify_part"),
      ) ||
      steps.length > 64
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Use at most 12 features per stage and 64 total; only the first stage may build a new part.",
      });
    const names = steps.flatMap((s) => ("name" in s && s.name ? [s.name] : []));
    if (new Set(names).size !== names.length)
      ctx.addIssue({
        code: "custom",
        message: "Feature names must be unique across the workflow.",
      });
  });
export const workflowTool: AgentTool = {
  name: "propose_cad_workflow",
  description:
    "Review a bounded SOLIDWORKS part workflow before any writes. Prefer this for complex work: 2–8 stages, at most 12 features each, independent whole-part body/volume and optional X/Y/Z size checks after every stage, followed by a native save. Default pauses require Continue after each saved milestone. No failed stage is replayed. Tolerances are absolute mm³/mm; explain approximations in the summary. Assemblies and FreeCAD are unsupported.",
  inputSchema: z.toJSONSchema(workflowSchema) as Record<string, unknown>,
};
export function identity(data: unknown, projectId: string): CadIdentity {
  const d = data as Record<string, unknown> | undefined;
  if (
    !d ||
    d.writable !== true ||
    d.projectId !== projectId ||
    typeof d.documentId !== "string" ||
    typeof d.modelId !== "string" ||
    typeof d.configuration !== "string" ||
    !Number.isSafeInteger(d.updateStamp)
  )
    throw new Error(
      "Workflow requires a project-owned part with a native model identity, configuration and revision.",
    );
  return {
    documentId: d.documentId,
    modelId: d.modelId,
    configuration: d.configuration,
    updateStamp: d.updateStamp as number,
  };
}
export function sameIdentity(a: CadIdentity, b: CadIdentity) {
  return (
    a.documentId === b.documentId &&
    a.modelId === b.modelId &&
    a.configuration === b.configuration &&
    a.updateStamp === b.updateStamp
  );
}
export function checkStage(
  data: unknown,
  expected: CadWorkflowSpec["stages"][number]["checks"],
): ValidationCheck[] {
  const d = data as {
    validation?: { passed?: boolean };
    solidBodies?: { volumeMm3: number }[];
    massProperties?: { bounding_box_mm?: { size_mm?: number[] } };
  };
  const result: ValidationCheck[] = [
    {
      requirement: "Native solid integrity and feature errors",
      status: d?.validation?.passed === true ? "passed" : "failed",
      method: "Native body and feature checks",
    },
  ];
  const count = d?.solidBodies?.length ?? 0;
  result.push({
    requirement: "Whole-part solid count",
    measured: count,
    expected: expected.bodyCount,
    status: count === expected.bodyCount ? "passed" : "failed",
    method: "IPartDoc.GetBodies2, including hidden bodies",
  });
  const volume = d?.solidBodies?.reduce((v, b) => v + b.volumeMm3, 0) ?? NaN;
  result.push({
    requirement: "Whole-part volume (mm³)",
    measured: Number.isFinite(volume) ? volume : "Unavailable",
    expected: expected.volumeMm3.expected,
    tolerance: expected.volumeMm3.tolerance,
    status:
      Number.isFinite(volume) &&
      Math.abs(volume - expected.volumeMm3.expected) <=
        expected.volumeMm3.tolerance
        ? "passed"
        : "failed",
    method: "Sum of independent IBody2.GetMassProperties solid volumes",
  });
  if (expected.sizeMm) {
    const sizes = d?.massProperties?.bounding_box_mm?.size_mm;
    expected.sizeMm.expected.forEach((value, i) =>
      result.push({
        requirement: `Whole-part ${["X", "Y", "Z"][i]} size (mm)`,
        measured: Number.isFinite(sizes?.[i]) ? sizes![i] : "Unavailable",
        expected: value,
        tolerance: expected.sizeMm!.tolerance,
        status:
          Number.isFinite(sizes?.[i]) &&
          Math.abs(sizes![i]! - value) <= expected.sizeMm!.tolerance
            ? "passed"
            : "failed",
        method: "Native whole-part extreme-point bounds",
      }),
    );
  }
  return result;
}
