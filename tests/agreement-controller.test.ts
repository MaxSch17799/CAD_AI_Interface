import { it, expect, vi, beforeEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Controller } from "../apps/desktop/main/controller";
import { fetchPublic } from "../apps/desktop/main/reference-network";
import type { AiProvider } from "../packages/shared-types/src";
vi.mock("../apps/desktop/main/reference-network", async (original) => ({
  ...(await original<any>()),
  fetchPublic: vi.fn(),
}));
const source = "https://business.pelican.com/us/en/resources/downloads",
  file = "https://business.pelican.com/storage/docs/cad/air/1607/1607_step.zip";
let changed = false,
  sourceReads = 0;
beforeEach(() => {
  vi.clearAllMocks();
  changed = false;
  sourceReads = 0;
  vi.mocked(fetchPublic).mockImplementation(
    async (url, _signal, _limit, _hops, allow) => {
      allow?.(new URL(url));
      if (url === file) {
        const bytes = Buffer.alloc(22);
        bytes.writeUInt32LE(0x06054b50);
        return { bytes, finalUrl: file, contentType: "application/zip" };
      }
      sourceReads++;
      return {
        bytes: Buffer.from(
          `<section id="cad-terms-section">Confidential Information Terms and Conditions ${"Synthetic complete test terms. ".repeat(20)} ${changed && sourceReads > 1 ? "changed" : "original"}<input id="cad-terms-checkbox" type="checkbox"><label>I acknowledge that I/my company am/is bound to this agreement.</label><button id="cad-confirm-button">Download</button></section><div id="cad-downloads-content"><a href="${file}">1607</a></div>`,
        ),
        finalUrl: source,
        contentType: "text/html",
      };
    },
  );
});
function fixture(directory = mkdtempSync(join(tmpdir(), "agreement-host-"))) {
  const provider: AiProvider = {
    id: "codex",
    probe: async () => ({
      id: "codex",
      name: "fixture",
      installed: true,
      connected: true,
      authenticated: true,
      models: [],
      capabilities: [],
      detail: "fixture",
    }),
    run: vi.fn(async (_request, _events, tool) => {
      await tool("download_agreement_reference", {
        sourceUrl: source,
        downloadUrl: file,
      });
    }),
    cancel: async () => {},
    dispose: async () => {},
  };
  return {
    directory,
    provider,
    controller: new Controller(directory, resolve("bridges"), {}, () => {}, {
      provider,
      adapters: [],
    }),
  };
}
it("downloads one exact file after the host agreement card, and rejects duplicate acceptance", async () => {
  const { controller: c } = fixture();
  try {
    await c.diagnose();
    await c.setCloudAllowed(true);
    const task = c.send("Get manufacturer CAD");
    await vi.waitFor(() =>
      expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
    );
    const q = c.snapshot().projects[0]!.questions![0]!;
    expect(q.details).toContain("Synthetic complete test terms");
    expect(
      vi.mocked(fetchPublic).mock.calls.filter(([url]) => url === file),
    ).toHaveLength(0);
    await c.answerQuestion(q.id, "Accept and download");
    await task;
    expect(q.action?.state).toBe("completed");
    expect(q.action?.referenceId).toBeTruthy();
    expect(
      vi.mocked(fetchPublic).mock.calls.filter(([url]) => url === file),
    ).toHaveLength(1);
    await expect(
      c.answerQuestion(q.id, "Accept and download"),
    ).rejects.toThrow();
    expect(c.snapshot().projects[0]!.operations).toEqual([]);
  } finally {
    await c.dispose();
  }
});
it("changed terms invalidate consent before file retrieval", async () => {
  changed = true;
  const { controller: c } = fixture();
  try {
    await c.diagnose();
    await c.setCloudAllowed(true);
    const task = c.send("Get manufacturer CAD");
    await vi.waitFor(() =>
      expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
    );
    const q = c.snapshot().projects[0]!.questions![0]!;
    await c.answerQuestion(q.id, "Accept and download");
    await task;
    expect(q.action?.state).toBe("failed");
    expect(q.action?.error).toMatch(/terms changed/);
    expect(
      vi.mocked(fetchPublic).mock.calls.filter(([url]) => url === file),
    ).toHaveLength(0);
  } finally {
    await c.dispose();
  }
});
it("resumes an unanswered agreement after restart without starting an AI turn", async () => {
  const f = fixture(),
    c = f.controller;
  await c.diagnose();
  await c.setCloudAllowed(true);
  const task = c.send("Get manufacturer CAD");
  await vi.waitFor(() =>
    expect(c.snapshot().projects[0]?.questions?.length).toBe(1),
  );
  const id = c.snapshot().projects[0]!.questions![0]!.id;
  await c.dispose();
  await task;
  const next = fixture(f.directory),
    n = next.controller;
  try {
    await n.answerQuestion(id, "Accept and download");
    expect(next.provider.run).not.toHaveBeenCalled();
    expect(n.snapshot().projects[0]!.questions![0]!.action?.state).toBe(
      "completed",
    );
    expect(
      vi.mocked(fetchPublic).mock.calls.filter(([url]) => url === file),
    ).toHaveLength(1);
  } finally {
    await n.dispose();
  }
});
