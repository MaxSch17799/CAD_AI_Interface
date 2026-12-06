import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Controller } from "../apps/desktop/main/controller";
import { buildPartSchema } from "../packages/core/src/feature-plan";
describe("engineering project lifecycle", () => {
  it("renames, archives, restores and reopens without losing context or consent", async () => {
    const directory = mkdtempSync(join(tmpdir(), "cad-project-life-"));
    let controller = new Controller(
      directory,
      resolve("bridges"),
      {},
      () => {},
    );
    try {
      const first = controller.snapshot().projects[0]!;
      const renamed = controller.renameProject(first.id, "Dice design");
      expect(renamed.projects[0]?.name).toBe("Dice design");
      const archived = controller.archiveProject(first.id, true);
      expect(archived.activeProjectId).not.toBe(first.id);
      expect(
        archived.projects.find((p) => p.id === first.id)?.archivedAt,
      ).toBeTruthy();
      await controller.dispose();
      controller = new Controller(directory, resolve("bridges"), {}, () => {});
      expect(
        controller.snapshot().projects.find((p) => p.id === first.id)?.name,
      ).toBe("Dice design");
      const restored = controller.archiveProject(first.id, false);
      expect(restored.activeProjectId).toBe(first.id);
      expect(
        restored.projects.find((p) => p.id === first.id)?.archivedAt,
      ).toBeUndefined();
      expect(
        restored.projects.find((p) => p.id === first.id)?.cloudAllowed,
      ).toBe(false);
      expect(() => controller.renameProject(first.id, "   ")).toThrow();
    } finally {
      await controller.dispose();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
describe("feature plan boundary", () => {
  it("rejects unsafe revolve and loft geometry before native dispatch", () => {
    const revolve = {
      action: "revolve",
      name: "Turned",
      points: [
        [0, 0],
        [10, 0],
        [10, 30],
        [0, 30],
      ],
      angle: 360,
    };
    const loft = {
      action: "loft",
      name: "Blend",
      profiles: [
        { center: [0, 0], diameter: 20 },
        { center: [0, 0], diameter: 10 },
      ],
      heights: [0, 30],
    };
    for (const step of [revolve, loft])
      expect(
        buildPartSchema.safeParse({ name: "Shape", steps: [step] }).success,
      ).toBe(true);
    for (const step of [
      { ...revolve, angle: 361 },
      {
        ...revolve,
        points: [
          [-1, 0],
          [10, 0],
          [10, 30],
        ],
      },
      { ...loft, heights: [0, 0] },
      { ...loft, heights: [0, Infinity] },
      { ...loft, heights: [0, 10, 20] },
      {
        ...loft,
        profiles: [
          { center: [0, 0], diameter: 20 },
          [
            [0, 0],
            [10, 0],
            [0, 10],
          ],
        ],
      },
      {
        ...loft,
        profiles: [
          { center: [0, 0], diameter: 20 },
          { center: [0, 0], diameter: true },
        ],
      },
    ])
      expect(
        buildPartSchema.safeParse({ name: "Shape", steps: [step] }).success,
      ).toBe(false);
  });
  const step = {
    action: "box",
    name: "Body",
    width: 20,
    height: 20,
    depth: 20,
  };
  it("accepts a bounded declarative plan and rejects code, unknown fields, invalid numbers and duplicate names", () => {
    expect(
      buildPartSchema.safeParse({ name: "Dice", steps: [step] }).success,
    ).toBe(true);
    for (const steps of [
      [{ action: "python", code: "untrusted" }],
      [{ ...step, width: Infinity }],
      [{ ...step, width: -1 }],
      [{ ...step, script: "untrusted" }],
      [step, step],
      Array.from({ length: 101 }, (_, i) => ({ ...step, name: "Body" + i })),
    ])
      expect(buildPartSchema.safeParse({ name: "Dice", steps }).success).toBe(
        false,
      );
  });
});
