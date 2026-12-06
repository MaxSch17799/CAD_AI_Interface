import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { resolveCodexExecutable } from "../packages/ai-providers/src/codex-executable";
import { promptBlocker } from "../packages/core/src/prompt-readiness";
const touch = (path: string, data = "fixture") => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
  return path;
};
describe("desktop Codex startup", () => {
  it("finds the newest official extension binary with no terminal PATH", () => {
    const root = mkdtempSync(join(tmpdir(), "cad-executable-"));
    try {
      const extension = (version: string, publisher = "openai") => {
        const base = join(
          root,
          ".vscode",
          "extensions",
          `openai.chatgpt-${version}`,
        );
        touch(
          join(base, "package.json"),
          JSON.stringify({ name: "chatgpt", publisher, version }),
        );
        return touch(join(base, "bin", "windows-x86_64", "codex.exe"));
      };
      extension("26.9.0");
      const current = extension("26.10.0");
      extension("99.0.0", "wrong-publisher");
      expect(
        resolveCodexExecutable("codex", {
          platform: "win32",
          arch: "x64",
          home: root,
          env: { PATH: "" },
        }),
      ).toBe(current);
      const explicit = join(root, "missing.exe");
      expect(
        resolveCodexExecutable(explicit, {
          platform: "win32",
          home: root,
          env: {},
        }),
      ).toBe(explicit);
      const path = touch(join(root, "cli", "codex.exe"));
      expect(
        resolveCodexExecutable("codex", {
          platform: "win32",
          home: root,
          env: { Path: dirname(path) },
        }),
      ).toBe(path);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("finds a native official npm package and reports an absent install", () => {
    const root = mkdtempSync(join(tmpdir(), "cad-executable-"));
    try {
      expect(() =>
        resolveCodexExecutable("codex", {
          platform: "win32",
          home: root,
          env: {},
        }),
      ).toThrow("Codex was not found");
      const pkg = join(
        root,
        "npm",
        "node_modules",
        "@openai",
        "codex-win32-x64",
      );
      touch(
        join(pkg, "package.json"),
        JSON.stringify({ name: "@openai/codex-win32-x64" }),
      );
      const binary = touch(
        join(pkg, "vendor", "x86_64-pc-windows-msvc", "codex", "codex.exe"),
      );
      expect(
        resolveCodexExecutable("codex", {
          platform: "win32",
          arch: "x64",
          home: root,
          env: { APPDATA: root },
        }),
      ).toBe(binary);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("explains each Send blocker independently of CAD connection", () => {
    const base = {
      prompt: "Create a native part",
      busy: false,
      archived: false,
      cloudAllowed: true,
      provider: {
        id: "codex",
        name: "Codex",
        installed: true,
        connected: true,
        authenticated: true,
        models: [],
        capabilities: [],
        detail: "Ready",
      },
      targetMismatch: false,
    };
    expect(promptBlocker(base)).toBeUndefined();
    expect(
      promptBlocker({
        ...base,
        provider: {
          ...base.provider,
          authenticated: false,
          detail: "Cannot start Codex",
        },
      }),
    ).toEqual({
      reason: "AI unavailable: Cannot start Codex",
      action: "connections",
    });
    expect(promptBlocker({ ...base, cloudAllowed: false })?.action).toBe(
      "consent",
    );
    expect(promptBlocker({ ...base, archived: true })?.action).toBe("restore");
    expect(promptBlocker({ ...base, prompt: " " })?.reason).toContain("Type");
    expect(promptBlocker({ ...base, targetMismatch: true })?.reason).toContain(
      "SOLIDWORKS",
    );
    expect(promptBlocker({ ...base, busy: true })?.reason).toContain(
      "task is running",
    );
  });
});
