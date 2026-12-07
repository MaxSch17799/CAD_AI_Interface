import { describe, it, expect } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { ProjectWorkspace } from "../apps/desktop/main/project-workspace";
import { calculate } from "../apps/desktop/main/calculations";
import {
  archivePath,
  inspectArchive,
  extractArchive,
} from "../apps/desktop/main/project-archive";
import { ReferenceLibrary } from "../apps/desktop/main/references";
export function zipFixture(
  files: Array<{ name: string; content: Buffer; crc?: number; mode?: number }>,
) {
  const locals: Buffer[] = [],
    central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name),
      body = deflateRawSync(file.content),
      crc = file.crc ?? crc32(file.content),
      l = Buffer.alloc(30),
      c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(body.length, 18);
    l.writeUInt32LE(file.content.length, 22);
    l.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50);
    c.writeUInt16LE(0x0314, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(body.length, 20);
    c.writeUInt32LE(file.content.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(((file.mode ?? 0x8000) << 16) >>> 0, 38);
    c.writeUInt32LE(offset, 42);
    locals.push(l, name, body);
    central.push(c, name);
    offset += l.length + name.length + body.length;
  }
  const end = Buffer.alloc(22),
    cd = Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
describe("engineering workbench boundaries", () => {
  it("creates scoped folders immediately and retains immutable, checked revisions", () => {
    const root = mkdtempSync(join(tmpdir(), "workbench-")),
      id = randomUUID(),
      w = new ProjectWorkspace(root, id);
    const a = w.write({
      kind: "json",
      title: "../ignored title",
      content: '{"width":20}',
    });
    expect(w.read(a.id).artifact.revision).toBe(1);
    const b = w.write(
      { kind: "json", title: "Updated", content: '{"width":30}' },
      a.id,
      1,
    );
    expect(new ProjectWorkspace(root, id).read(a.id).artifact.revision).toBe(2);
    expect(
      readFileSync(join(w.root, "documents", a.filename), "utf8"),
    ).toContain("20");
    expect(() =>
      w.write({ kind: "json", title: "stale", content: "{}" }, a.id, 1),
    ).toThrow(/changed/);
    expect(() =>
      w.write({ kind: "json", title: "invalid", content: "{oops}" }, a.id, 2),
    ).toThrow();
    expect(w.read(a.id).artifact.sha256).toBe(b.sha256);
    expect(() => new ProjectWorkspace(root, randomUUID()).read(a.id)).toThrow();
    writeFileSync(join(w.root, "documents", b.filename), "tampered");
    expect(() => w.read(a.id)).toThrow(/integrity/);
  });
  it("rejects redirected workspace parents", () => {
    const root = mkdtempSync(join(tmpdir(), "workbench-link-")),
      outside = mkdtempSync(join(tmpdir(), "outside-"));
    symlinkSync(outside, join(root, "projects"), "junction");
    expect(() => new ProjectWorkspace(root, randomUUID())).toThrow(/links/);
  });
  it("calculates units and scalar variables in a disposable worker", async () => {
    expect(
      (
        await calculate({
          expression: "width * height",
          variables: { width: "5 mm", height: "10 mm" },
        })
      ).result,
    ).toMatch(/50.*mm\^2/);
    expect(
      (
        await calculate({
          expression: "sqrt(a^2+b^2)",
          variables: { a: 3, b: 4 },
        })
      ).result,
    ).toBe("5");
  }, 45000);
  it("rejects code, assignments, arrays, nested evaluation and nonfinite results", async () => {
    for (const expression of [
      'import("fs")',
      "a=3",
      "[1,2]",
      'evaluate("2+2")',
      "1/0",
      "sqrt(-1)",
      "constructor",
      "2 cm + 3 s",
    ])
      await expect(calculate({ expression })).rejects.toThrow(
        /not allowed|Only scalar|not finite|finite scalar|Unknown variable|Units do not match|Cannot|dimension/i,
      );
    const abort = new AbortController();
    abort.abort();
    await expect(
      calculate({ expression: "1+2" }, abort.signal),
    ).rejects.toThrow();
  }, 90000);
  it("rejects Windows aliases, traversal and unsafe archive paths", () => {
    for (const name of [
      "../escape",
      "/absolute",
      "C:/file",
      "a\\b",
      "a//b",
      "CON.txt",
      "CON .txt",
      "CONIN$",
      "LPT¹.txt",
      "a/b.",
      "a:b",
      "short~1.txt",
    ])
      expect(() => archivePath(name), name).toThrow();
  });
  it("inventories before extraction, verifies CRC and rejects collisions and links", async () => {
    const good = zipFixture([
      { name: "folder/reference.step", content: Buffer.from("STEP fixture") },
      { name: "empty.txt", content: Buffer.alloc(0) },
    ]);
    expect(await inspectArchive(good)).toHaveLength(2);
    expect((await extractArchive(good))[0]?.bytes.toString()).toBe(
      "STEP fixture",
    );
    for (const files of [
      [
        { name: "A.txt", content: Buffer.from("a") },
        { name: "a.txt", content: Buffer.from("b") },
      ],
      [
        { name: "a/b.txt", content: Buffer.from("a") },
        { name: "a", content: Buffer.from("b") },
      ],
      [{ name: "link", content: Buffer.from("target"), mode: 0xa000 }],
      [{ name: "bomb", content: Buffer.alloc(100000) }],
    ])
      await expect(inspectArchive(zipFixture(files))).rejects.toThrow();
    await expect(
      extractArchive(
        zipFixture([
          { name: "broken", content: Buffer.from("data"), crc: 123 },
        ]),
      ),
    ).rejects.toThrow(/integrity/);
    await expect(
      extractArchive(good.subarray(0, good.length - 5)),
    ).rejects.toThrow();
  });
  it("preserves source archives and per-entry provenance with idempotent reference indexing", async () => {
    const root = mkdtempSync(join(tmpdir(), "zip-index-")),
      lib = new ReferenceLibrary(root, randomUUID());
    const step = Buffer.from(
      "ISO-10303-21;\nDATA;\nENDSEC;\nEND-ISO-10303-21;",
    );
    const asset = lib.add(
      zipFixture([
        { name: "one.step", content: step },
        { name: "two.step", content: step },
        { name: "notes.txt", content: Buffer.from("retained") },
      ]),
      "CAD package",
    );
    expect(
      (await lib.execute("extract_archive", { assetId: asset.id })).ok,
    ).toBe(true);
    expect(
      (await lib.execute("extract_archive", { assetId: asset.id })).ok,
    ).toBe(true);
    expect(lib.list()).toHaveLength(3);
    expect(
      lib
        .list()
        .filter((a) => a.archiveSource)
        .map((a) => a.archiveSource?.entryPath)
        .sort(),
    ).toEqual(["one.step", "two.step"]);
    expect(lib.resolve(asset.id).bytes.length).toBe(asset.bytes);
  });
});
