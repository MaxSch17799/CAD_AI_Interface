import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createCanvas } from "@napi-rs/canvas";
import {
  ReferenceLibrary,
  detectReference,
} from "../apps/desktop/main/references";
import {
  publicAddress,
  publicUrl,
} from "../apps/desktop/main/reference-network";
import { toolContent } from "../packages/ai-providers/src/tool-content";
import { Controller } from "../apps/desktop/main/controller";

describe("reference boundaries", () => {
  it("reuses immutable vision within a turn without retransmitting the same image", async () => {
    let assetId = "",
      completed = false;
    const c = new Controller(
      mkdtempSync(join(tmpdir(), "ref-reuse-")),
      join(process.cwd(), "bridges"),
      {},
      () => {},
      {
        adapters: [],
        provider: {
          id: "fixture",
          probe: async () => ({
            id: "codex",
            name: "Fixture",
            installed: true,
            connected: true,
            authenticated: true,
            detail: "fixture",
            models: [],
            capabilities: [],
          }),
          run: async (_r, _event, execute) => {
            const first = await execute("view_reference", { assetId }),
              again = await execute("view_reference", { page: 1, assetId });
            expect(first.images).toHaveLength(1);
            expect(again.images).toBeUndefined();
            expect((again.data as any).visionAlreadyProvided).toBe(true);
            expect((again.data as any).measurementInput.viewId).toBe(
              (first.data as any).measurementInput.viewId,
            );
            completed = true;
          },
          cancel: async () => {},
          dispose: async () => {},
        },
      },
    );
    try {
      const id = c.snapshot().activeProjectId;
      assetId = c
        .referenceLibrary(id, true)
        .add(createCanvas(100, 100).toBuffer("image/png"), "Fixture").id;
      await c.diagnose();
      await c.setCloudAllowed(true);
      await c.send("Inspect twice");
      expect(completed).toBe(true);
    } finally {
      await c.dispose();
    }
  });
  it("rejects private, mapped, metadata, reserved and unsafe URL destinations", () => {
    for (const ip of [
      "127.0.0.1",
      "10.2.3.4",
      "169.254.169.254",
      "172.17.0.1",
      "192.168.1.1",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "fc00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "2001:db8::1",
      "2002:7f00:1::",
    ])
      expect(publicAddress(ip), ip).toBe(false);
    for (const ip of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"])
      expect(publicAddress(ip), ip).toBe(true);
    for (const value of [
      "file:///C:/test",
      "http://127.1/test",
      "https://user:pass@example.com/",
      "http://localhost/",
      "http://x.local/",
      "https://example.com:1234/",
    ])
      expect(() => publicUrl(value)).toThrow();
  });
  it("detects bytes and rejects disguised HTML/archives", () => {
    expect(
      detectReference(
        Buffer.from("ISO-10303-21;\nDATA;\nENDSEC;\nEND-ISO-10303-21;"),
      ).kind,
    ).toBe("step");
    expect(() =>
      detectReference(Buffer.from("<html>Login to get model.step</html>")),
    ).toThrow();
    expect(() => detectReference(Buffer.from("PK archive"))).toThrow();
  });
  it("keeps assets project scoped and checks immutable bytes", () => {
    const workspace = mkdtempSync(join(tmpdir(), "cad-ref-"));
    const library = new ReferenceLibrary(workspace, randomUUID());
    const bytes = createCanvas(200, 100).toBuffer("image/png");
    const asset = library.add(bytes, "fixture");
    expect(library.add(bytes, "duplicate").id).toBe(asset.id);
    expect(() =>
      new ReferenceLibrary(workspace, randomUUID()).resolve(asset.id),
    ).toThrow();
    writeFileSync(
      join(library.root, asset.filename),
      Buffer.alloc(asset.bytes),
    );
    expect(() => library.resolve(asset.id)).toThrow(/integrity/);
  });
  it("delivers vision as inputImage and excludes bytes from JSON text", () => {
    const imageUrl = "data:image/png;base64,AAAA";
    const output = toolContent({
      ok: true,
      data: { assetId: "fixture" },
      images: [{ imageUrl }],
    });
    expect(output.contentItems[0]).toEqual({
      type: "inputText",
      text: '{"ok":true,"data":{"assetId":"fixture"}}',
    });
    expect(output.contentItems[1]).toEqual({ type: "inputImage", imageUrl });
    expect(() =>
      toolContent({ ok: true, images: [{ imageUrl: "file:///secret" }] }),
    ).toThrow();
  });
  it("renders an image-only PDF drawing when no text layer exists", async () => {
    const canvas = createCanvas(200, 100),
      ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 200, 100);
    ctx.fillStyle = "#0044cc";
    ctx.fillRect(40, 20, 80, 40);
    const jpg = canvas.toBuffer("image/jpeg");
    const stream = Buffer.from("q 200 0 0 100 0 0 cm /Im0 Do Q");
    const objects = [
      Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
      Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
      Buffer.from(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>",
      ),
      Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width 200 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
        ),
        jpg,
        Buffer.from("\nendstream"),
      ]),
      Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),
        stream,
        Buffer.from("\nendstream"),
      ]),
    ];
    const chunks = [Buffer.from("%PDF-1.4\n")],
      offsets = [0];
    let length = chunks[0]!.length;
    objects.forEach((object, i) => {
      offsets.push(length);
      const item = Buffer.concat([
        Buffer.from(`${i + 1} 0 obj\n`),
        object,
        Buffer.from("\nendobj\n"),
      ]);
      chunks.push(item);
      length += item.length;
    });
    chunks.push(
      Buffer.from(
        `xref\n0 6\n0000000000 65535 f \n${offsets
          .slice(1)
          .map((offset) => String(offset).padStart(10, "0") + " 00000 n ")
          .join(
            "\n",
          )}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${length}\n%%EOF`,
      ),
    );
    const library = new ReferenceLibrary(
      mkdtempSync(join(tmpdir(), "cad-ref-scan-")),
      randomUUID(),
    );
    const asset = library.add(Buffer.concat(chunks), "Scanned drawing fixture");
    const result = await library.execute("view_reference", {
      assetId: asset.id,
      page: 1,
    });
    expect(result.ok, JSON.stringify(result.error)).toBe(true);
    expect((result.data as any).text).toBe("");
    expect(result.images?.[0]?.imageUrl).toMatch(/^data:image\/png/);
    const rendered = await library.render(asset.id, 1);
    const pixel = rendered.canvas
      .getContext("2d")
      .getImageData(180, 100, 1, 1).data;
    expect(pixel[2]!).toBeGreaterThan(150);
    expect(pixel[0]!).toBeLessThan(30);
  });
  it("views and crops images; calibration is an explicit orthographic estimate", async () => {
    const library = new ReferenceLibrary(
      mkdtempSync(join(tmpdir(), "cad-ref-")),
      randomUUID(),
    );
    const asset = library.add(
      createCanvas(400, 200).toBuffer("image/png"),
      "scale fixture",
    );
    const viewed = await library.execute("view_reference", {
      assetId: asset.id,
      crop: { x: 10, y: 20, width: 100, height: 80 },
    });
    expect(viewed.ok).toBe(true);
    expect((viewed.data as any).renderPixels).toEqual([400, 200]);
    expect(viewed.images?.[0]?.imageUrl).toMatch(/^data:image\/png/);
    const full = await library.execute("view_reference", { assetId: asset.id });
    const args = {
      ...(full.data as any).measurementInput,
      knownLengthMm: 100,
      calibrationSource: "Printed 100 mm dimension in fixture",
      calibration: [
        [0, 0],
        [200, 0],
      ],
      target: [
        [0, 50],
        [100, 50],
      ],
      projection: "orthographic",
    };
    const result = await library.execute("measure_reference_image", args);
    expect(result.ok).toBe(true);
    expect((result.data as any).valueMm).toBe(50);
    expect((result.data as any).classification).toBe("calibrated_estimate");
    expect(
      (
        await library.execute("measure_reference_image", {
          ...args,
          projection: "perspective",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await library.execute("measure_reference_image", {
          ...args,
          target: [
            [0, 0],
            [999, 0],
          ],
        })
      ).ok,
    ).toBe(false);
    const cropResult = await library.execute("measure_reference_image", {
      ...args,
      ...(viewed.data as any).measurementInput,
      calibration: [
        [0, 0],
        [80, 0],
      ],
      target: [
        [0, 40],
        [40, 40],
      ],
    });
    expect(cropResult.ok).toBe(true);
    expect((cropResult.data as any).valueMm).toBe(50);
    expect(
      (
        await library.execute("measure_reference_image", {
          ...args,
          crop: { x: 10, y: 20, width: 100, height: 80 },
        })
      ).ok,
    ).toBe(false);
  });
  it("exposes research and executes it without any CAD binding", async () => {
    let completed = false;
    const controller = new Controller(
      mkdtempSync(join(tmpdir(), "cad-ref-chat-")),
      join(process.cwd(), "bridges"),
      {},
      () => {},
      {
        adapters: [],
        provider: {
          id: "fixture",
          probe: async () => ({
            id: "codex",
            name: "Fixture",
            installed: true,
            connected: true,
            authenticated: true,
            detail: "test",
            models: [],
            capabilities: [],
          }),
          run: async (request, _event, execute) => {
            expect(request.tools.some((t) => t.name === "view_reference")).toBe(
              true,
            );
            const result = await execute("list_references", {});
            expect(result).toEqual({ ok: true, data: { references: [] } });
            completed = true;
          },
          cancel: async () => {},
          dispose: async () => {},
        },
      },
    );
    try {
      await controller.diagnose();
      controller.setCloudAllowed(true);
      await controller.send("Research a reference without a CAD target");
      expect(completed).toBe(true);
    } finally {
      await controller.dispose();
    }
  });
});
