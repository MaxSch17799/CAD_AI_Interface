import { z } from "zod";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { imageSize } from "image-size";

const vec = z.tuple([
  z.number().finite().min(-1e7).max(1e7),
  z.number().finite().min(-1e7).max(1e7),
  z.number().finite().min(-1e7).max(1e7),
]);
export const markupSourceSchema = z
  .object({
    binding: z
      .object({
        sessionId: z.string().min(1).max(300),
        documentId: z.string().min(1).max(2048),
      })
      .strict(),
    snapshotId: z.string().regex(/^mesh:[a-f0-9]{32}$/),
    updateStamp: z.number().int(),
    configuration: z.string().max(1000).optional(),
    selection: z.record(z.string(), z.unknown()).optional(),
    camera: z
      .object({
        position: vec,
        target: vec,
        up: vec,
        fov: z.number().finite().min(1).max(150),
      })
      .strict(),
    note: z.string().max(2000),
    capturedAt: z.string().datetime(),
  })
  .strict();
export const markupInputSchema = markupSourceSchema
  .pick({ snapshotId: true, camera: true, note: true })
  .extend({
    reference: z
      .string()
      .regex(/^(face|edge):[a-f0-9]{32}$/)
      .optional(),
    pngDataUrl: z
      .string()
      .max(6_000_000)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
  })
  .strict();

/** A local screenshot is untrusted renderer input. Bound pixels before decoding and strip metadata. */
export async function cleanMarkupPng(dataUrl: string) {
  const bytes = Buffer.from(
    dataUrl.slice("data:image/png;base64,".length),
    "base64",
  );
  const size = imageSize(bytes);
  if (
    size.type !== "png" ||
    !size.width ||
    !size.height ||
    size.width > 2400 ||
    size.height > 2400 ||
    size.width * size.height > 4_000_000
  )
    throw new Error(
      "Markup must be a PNG up to 2400 px per side and four megapixels.",
    );
  const image = await loadImage(bytes);
  if (image.width !== size.width || image.height !== size.height)
    throw new Error("Invalid markup dimensions.");
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  const png = canvas.toBuffer("image/png");
  if (png.length > 4_000_000)
    throw new Error(
      "Markup exceeds four MB. Use fewer marks or a smaller view.",
    );
  return png;
}
