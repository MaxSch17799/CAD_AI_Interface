import yauzl, { type Entry, type ZipFile } from "yauzl";
import { crc32 } from "node:zlib";
export interface ArchiveEntry {
  path: string;
  bytes: number;
  compressedBytes: number;
  directory: boolean;
}
export function archivePath(name: string) {
  if (
    !name ||
    name.length > 240 ||
    /[\\\x00-\x1f\x7f:]/.test(name) ||
    name.startsWith("/") ||
    name.includes("//")
  )
    throw new Error("Unsafe ZIP path.");
  const parts = name.replace(/\/$/, "").split("/");
  if (
    parts.length > 16 ||
    parts.some(
      (p) =>
        !p ||
        p === "." ||
        p === ".." ||
        /[. ]$/.test(p) ||
        /[<>"|?*~]/.test(p) ||
        /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(
          p,
        ),
    )
  )
    throw new Error("ZIP contains an unsafe Windows filename.");
  return parts.join("/");
}
function open(bytes: Buffer): Promise<ZipFile> {
  if (bytes.length > 32 * 1024 * 1024) throw new Error("ZIP exceeds 32 MiB.");
  return new Promise((resolve, reject) =>
    yauzl.fromBuffer(
      bytes,
      {
        lazyEntries: true,
        strictFileNames: true,
        validateEntrySizes: true,
        autoClose: false,
      },
      (e, z) => (e ? reject(e) : resolve(z!)),
    ),
  );
}
async function inventory(zip: ZipFile) {
  const entries: Entry[] = [],
    paths = new Map<string, boolean>();
  let total = 0;
  await new Promise<void>((resolve, reject) => {
    zip.once("error", reject);
    zip.once("end", resolve);
    zip.on("entry", (entry: Entry) => {
      try {
        const path = archivePath(entry.fileName),
          key = path.normalize("NFC").toLowerCase(),
          directory = entry.fileName.endsWith("/"),
          mode = (entry.externalFileAttributes >>> 16) & 0xf000;
        if (entries.length >= 500 || paths.has(key))
          throw new Error(
            "ZIP has too many entries or duplicate Windows paths.",
          );
        if (
          entry.generalPurposeBitFlag & 1 ||
          entry.externalFileAttributes & 0x400 ||
          ![0, 8].includes(entry.compressionMethod) ||
          (mode && mode !== (directory ? 0x4000 : 0x8000))
        )
          throw new Error(
            "Encrypted, linked or special ZIP entries are unsupported.",
          );
        if (directory && entry.uncompressedSize !== 0)
          throw new Error("ZIP directory contains data.");
        for (const [other, isDir] of paths)
          if (
            (key.startsWith(other + "/") && !isDir) ||
            (other.startsWith(key + "/") && !directory)
          )
            throw new Error("ZIP file/directory paths conflict.");
        total += entry.uncompressedSize;
        if (
          entry.uncompressedSize > 32 * 1024 * 1024 ||
          total > 128 * 1024 * 1024 ||
          entry.uncompressedSize > Math.max(1, entry.compressedSize) * 200
        )
          throw new Error(
            "ZIP expansion exceeds its size or compression-ratio budget.",
          );
        paths.set(key, directory);
        entries.push(entry);
        zip.readEntry();
      } catch (error) {
        reject(error);
      }
    });
    zip.readEntry();
  });
  return entries;
}
export async function inspectArchive(bytes: Buffer): Promise<ArchiveEntry[]> {
  const zip = await open(bytes);
  try {
    return (await inventory(zip)).map((e) => ({
      path: e.fileName,
      bytes: e.uncompressedSize,
      compressedBytes: e.compressedSize,
      directory: e.fileName.endsWith("/"),
    }));
  } finally {
    zip.close();
  }
}
export async function extractArchive(
  bytes: Buffer,
  signal?: AbortSignal,
): Promise<Array<{ path: string; bytes: Buffer }>> {
  signal?.throwIfAborted();
  const zip = await open(bytes);
  try {
    const entries = await inventory(zip),
      output: Array<{ path: string; bytes: Buffer }> = [];
    let total = 0;
    for (const entry of entries) {
      signal?.throwIfAborted();
      if (entry.fileName.endsWith("/")) continue;
      const data = await new Promise<Buffer>((resolve, reject) =>
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream)
            return reject(error ?? new Error("ZIP stream unavailable."));
          const abort = () =>
            stream.destroy(new Error("ZIP extraction cancelled."));
          signal?.addEventListener("abort", abort, { once: true });
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on("data", (chunk) => {
            size += chunk.length;
            total += chunk.length;
            if (
              size > entry.uncompressedSize ||
              size > 32 * 1024 * 1024 ||
              total > 128 * 1024 * 1024
            )
              stream.destroy(
                new Error("ZIP actual expansion exceeds its budget."),
              );
            else chunks.push(chunk);
          });
          stream.once("error", (e) => {
            signal?.removeEventListener("abort", abort);
            reject(e);
          });
          stream.once("end", () => {
            signal?.removeEventListener("abort", abort);
            const bytes = Buffer.concat(chunks);
            if (size !== entry.uncompressedSize || crc32(bytes) !== entry.crc32)
              reject(new Error("ZIP entry integrity check failed."));
            else resolve(bytes);
          });
        }),
      );
      output.push({ path: entry.fileName, bytes: data });
    }
    return output;
  } finally {
    zip.close();
  }
}
