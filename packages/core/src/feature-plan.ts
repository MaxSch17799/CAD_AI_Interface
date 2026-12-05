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
      action: z.literal("hole"),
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
      name,
      points: z.array(point3).min(3).max(256),
      face,
      depth: mm.optional(),
      cornerRadius: mm.optional(),
    })
    .strict(),
  z.object({ action: z.literal("fillet"), name, radius: mm, edges }).strict(),
  z
    .object({ action: z.literal("chamfer"), name, distance: mm, edges })
    .strict(),
  z
    .object({ action: z.literal("shell"), thickness: mm, openFace: face })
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
    kind: z.enum(["faces", "edges", "dimensions", "mass"]),
    feature: z.string().max(80).optional(),
  })
  .strict();
