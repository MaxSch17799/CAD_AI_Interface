import { z } from "zod";
const mm = z.number().finite().positive().max(10000);
const coordinate = z.number().finite().min(-10000).max(10000);
const point2 = z.array(coordinate).length(2);
const point3 = z.array(coordinate).length(3);
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,79}$/);
const face = z.enum(["+x", "-x", "+y", "-y", "+z", "-z"]);
const edges = z.string().min(1).max(512);
export const featureStep = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("box"),
      name,
      width: mm,
      height: mm,
      depth: mm,
    })
    .strict(),
  z
    .object({ action: z.literal("cylinder"), name, diameter: mm, height: mm })
    .strict(),
  z
    .object({ action: z.literal("disc"), name, diameter: mm, thickness: mm })
    .strict(),
  z
    .object({
      action: z.literal("profile"),
      name,
      points: z.array(point2).min(3).max(256),
      depth: mm,
      cornerRadius: mm.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("revolve"),
      name,
      points: z
        .array(point2)
        .min(3)
        .max(128)
        .refine(
          (points) => points.every((p) => p[0]! >= 0),
          "Revolve radii must be nonnegative.",
        ),
      angle: z.number().finite().positive().max(360),
    })
    .strict(),
  z
    .object({
      action: z.literal("loft"),
      name,
      profiles: z
        .array(
          z.union([
            z.array(point2).min(3).max(128),
            z.object({ center: point2, diameter: mm }).strict(),
          ]),
        )
        .min(2)
        .max(12),
      heights: z.array(z.number().finite().min(0).max(10000)).min(2).max(12),
    })
    .strict()
    .superRefine((step, ctx) => {
      if (
        step.profiles.length !== step.heights.length ||
        step.heights[0] !== 0 ||
        step.heights.some((h, i) => i > 0 && h <= step.heights[i - 1]!)
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Loft heights must match the profiles, start at zero and strictly increase.",
        });
      const first = step.profiles[0];
      if (
        !step.profiles.every((p) =>
          Array.isArray(first)
            ? Array.isArray(p) && p.length === first.length
            : !Array.isArray(p),
        )
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Use circles throughout, or polygons with matching vertex counts and consistent ordering.",
        });
    }),
  z
    .object({
      action: z.literal("hole"),
      bodyName: z.string().min(1).max(200).optional(),
      name,
      diameter: mm,
      face,
      center: point3,
      depth: mm.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("pocket"),
      bodyName: z.string().min(1).max(200).optional(),
      name,
      points: z.array(point3).min(3).max(256),
      face,
      depth: mm.optional(),
      cornerRadius: mm.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("fillet"),
      name,
      radius: mm,
      edges,
      bodyName: z.string().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("chamfer"),
      name,
      distance: mm,
      edges,
      bodyName: z.string().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("shell"),
      thickness: mm,
      openFace: face,
      bodyName: z.string().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("dimension"),
      dimension: z.string().min(1).max(200),
      value: mm,
    })
    .strict(),
  z
    .object({
      action: z.literal("linear_pattern"),
      count: z.number().int().min(2).max(100),
      spacing: mm,
      direction: face,
      feature: z.string().min(1).max(80),
    })
    .strict(),
]);
export const featureSteps = z
  .array(featureStep)
  .min(1)
  .max(100)
  .superRefine((steps, ctx) => {
    const names = steps.flatMap((step) => ("name" in step ? [step.name] : []));
    if (new Set(names).size !== names.length)
      ctx.addIssue({
        code: "custom",
        message: "Give each new native feature a unique name.",
      });
  });
export const buildPartSchema = z.object({ name, steps: featureSteps }).strict();
export const modifyPartSchema = z.object({ steps: featureSteps }).strict();
export const inspectGeometrySchema = z
  .object({
    kind: z.enum(["faces", "edges", "dimensions", "mass", "bodies"]),
    bodyName: z.string().min(1).max(200).optional(),
    feature: z.string().max(80).optional(),
    offset: z.number().int().min(0).max(10000).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    updateStamp: z.number().int().min(0).optional(),
    configuration: z.string().min(1).max(200).optional(),
  })
  .strict()
  .superRefine((args, ctx) => {
    if (args.bodyName && args.kind !== "faces" && args.kind !== "edges")
      ctx.addIssue({
        code: "custom",
        message: "bodyName applies to face and edge pages only.",
      });
    if (
      (args.offset ?? 0) > 0 &&
      (args.updateStamp === undefined || !args.configuration)
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Continuation pages require the returned updateStamp and configuration.",
      });
    if (args.kind === "mass" && ((args.offset ?? 0) > 0 || args.feature))
      ctx.addIssue({
        code: "custom",
        message:
          "Mass is a complete part query, without an offset or feature filter.",
      });
    if (args.feature && args.kind !== "edges")
      ctx.addIssue({
        code: "custom",
        message: "The feature filter applies to edges only.",
      });
  });
