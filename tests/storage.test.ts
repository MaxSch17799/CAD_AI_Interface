import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProjectStore } from "../packages/storage/src";
import type { Project } from "../packages/shared-types/src";
describe("SQLite persistence", () => {
  it("preserves provider-independent engineering context across reopen", () => {
    const directory = mkdtempSync(join(tmpdir(), "cad-store-"));
    try {
      const store = new ProjectStore(directory);
      const project: Project = {
        id: "project",
        name: "Bracket",
        createdAt: "2026-12-05",
        updatedAt: "2026-12-05",
        messages: [],
        requirements: ["Width 80 mm"],
        decisions: ["Machine from aluminium"],
        operations: [],
        cloudAllowed: false,
      };
      store.save(project);
      store.setPreference("settings", { mode: "plan" });
      store.close();
      const reopened = new ProjectStore(directory);
      expect(reopened.list()[0]?.requirements).toEqual(["Width 80 mm"]);
      expect(reopened.preference("settings")).toEqual({ mode: "plan" });
      reopened.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
