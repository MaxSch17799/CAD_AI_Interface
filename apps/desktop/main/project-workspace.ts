import { randomUUID, createHash } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  lstatSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join, resolve, dirname } from "node:path";
import { z } from "zod";

const uuid = z.string().uuid();
const kind = z.enum(["markdown", "json", "csv"]);
export const artifactInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    kind,
    content: z.string().max(1_000_000),
  })
  .strict();
export interface WorkspaceArtifact {
  id: string;
  title: string;
  kind: z.infer<typeof kind>;
  revision: number;
  filename: string;
  sha256: string;
  bytes: number;
  createdAt: string;
  updatedAt: string;
}
const artifactSchema = z
  .object({
    id: uuid,
    title: z.string().max(160),
    kind,
    revision: z.number().int().positive(),
    filename: z.string().regex(/^[0-9a-f-]{36}\.r[0-9]+\.(md|json|csv)$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    bytes: z.number().int().min(0).max(1_000_000),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export function digest(bytes: string | Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
/** Reject existing links at every parent. IDs, never titles, determine paths. */
export function guardedDirectory(path: string) {
  const absolute = resolve(path);
  const parents: string[] = [];
  for (let p = absolute; ; p = dirname(p)) {
    parents.push(p);
    if (dirname(p) === p) break;
  }
  for (const p of parents.reverse()) {
    if (existsSync(p)) {
      const s = lstatSync(p);
      if (s.isSymbolicLink() || !s.isDirectory())
        throw new Error(
          "Project folders must be real directories, without links.",
        );
    } else mkdirSync(p);
  }
  if (realpathSync(absolute).toLowerCase() !== absolute.toLowerCase())
    throw new Error("Project folder resolved outside its expected location.");
  return absolute;
}
export function readRegular(path: string, limit: number) {
  const stat = lstatSync(path);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    stat.size > limit
  )
    throw new Error("Invalid project file or size limit exceeded.");
  const bytes = readFileSync(path);
  if (bytes.length > limit)
    throw new Error("Project file size limit exceeded.");
  return bytes;
}
export function atomicJson(path: string, value: unknown) {
  if (existsSync(path)) readRegular(path, 8 * 1024 * 1024);
  const temp = join(dirname(path), `${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2), {
      flag: "wx",
      flush: true,
    });
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}
export class ProjectWorkspace {
  readonly root: string;
  constructor(directory: string, projectId: string) {
    this.root = guardedDirectory(
      join(directory, "projects", uuid.parse(projectId)),
    );
    for (const folder of [
      "documents",
      "calculations",
      "tables",
      "downloads",
      "reports",
    ])
      guardedDirectory(join(this.root, folder));
  }
  list(): WorkspaceArtifact[] {
    const path = join(this.root, "workbench.json");
    return existsSync(path)
      ? z
          .array(artifactSchema)
          .max(500)
          .parse(JSON.parse(readRegular(path, 2_000_000).toString("utf8")))
      : [];
  }
  read(id: string) {
    const artifact = this.list().find((a) => a.id === uuid.parse(id));
    if (!artifact) throw new Error("Project document not found.");
    const bytes = readRegular(
      join(this.root, "documents", artifact.filename),
      1_000_000,
    );
    if (bytes.length !== artifact.bytes || digest(bytes) !== artifact.sha256)
      throw new Error("Project document integrity check failed.");
    return { artifact, content: bytes.toString("utf8") };
  }
  write(raw: unknown, id?: string, expectedRevision?: number) {
    const input = artifactInput.parse(raw),
      bytes = Buffer.from(input.content, "utf8");
    if (bytes.length > 1_000_000)
      throw new Error("Document exceeds 1 MB UTF-8 limit.");
    if (input.kind === "json") JSON.parse(input.content);
    const artifacts = this.list(),
      old = id ? artifacts.find((a) => a.id === uuid.parse(id)) : undefined;
    if (id && (!old || expectedRevision !== old.revision))
      throw new Error(
        "Document changed. Read the current revision before updating.",
      );
    if (old && old.kind !== input.kind)
      throw new Error("Document format cannot change between revisions.");
    if (!old && artifacts.length >= 500)
      throw new Error("Project document limit reached.");
    const now = new Date().toISOString(),
      key = old?.id ?? randomUUID(),
      revision = (old?.revision ?? 0) + 1;
    const filename = `${key}.r${revision}.${{ markdown: "md", json: "json", csv: "csv" }[input.kind]}`;
    const artifact: WorkspaceArtifact = {
      id: key,
      title: input.title,
      kind: input.kind,
      revision,
      filename,
      bytes: bytes.length,
      sha256: digest(bytes),
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
    };
    const path = join(this.root, "documents", filename);
    writeFileSync(path, bytes, { flag: "wx", flush: true });
    try {
      atomicJson(join(this.root, "workbench.json"), [
        ...artifacts.filter((a) => a.id !== key),
        artifact,
      ]);
    } catch (error) {
      unlinkSync(path);
      throw error;
    }
    return artifact;
  }
}
