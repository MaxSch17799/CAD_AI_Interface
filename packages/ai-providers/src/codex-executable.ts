import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

type Discovery = {
  platform?: NodeJS.Platform;
  arch?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
};
const isFile = (file: string) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};
const directories = (root: string) => {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
};

/** Locate an installed native binary without a shell or private credential files.
 * Explicit custom paths/commands are preserved; only the default command uses discovery.
 */
export function resolveCodexExecutable(
  configured = "codex",
  options: Discovery = {},
): string {
  const command = configured.trim() || "codex";
  if (
    (options.platform ?? process.platform) !== "win32" ||
    !/^codex(?:\.exe)?$/i.test(command)
  )
    return command;
  const env = options.env ?? process.env,
    home = options.home ?? homedir();
  const path =
    Object.entries(env).find(([key]) => key.toLowerCase() === "path")?.[1] ??
    "";
  const pathDirs = path
    .split(";")
    .map((p) => p.trim().replace(/^"|"$/g, ""))
    .filter((p) => p && isAbsolute(p));
  for (const root of pathDirs) {
    const file = join(root, "codex.exe");
    if (isFile(file)) return file;
  }
  const local = join(home, ".local", "bin", "codex.exe");
  if (isFile(local)) return local;

  const arm = (options.arch ?? process.arch) === "arm64";
  const triple = arm ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  const npmRoots = [
    ...pathDirs.map((p) => join(p, "node_modules", "@openai")),
    ...(env.APPDATA
      ? [join(env.APPDATA, "npm", "node_modules", "@openai")]
      : []),
  ];
  for (const root of new Set(npmRoots)) {
    for (const pkg of [
      "codex",
      arm ? "codex-win32-arm64" : "codex-win32-x64",
    ]) {
      try {
        const manifest = JSON.parse(
          readFileSync(join(root, pkg, "package.json"), "utf8"),
        );
        if (manifest.name !== "@openai/" + pkg) continue;
        const file = join(root, pkg, "vendor", triple, "codex", "codex.exe");
        if (isFile(file)) return file;
      } catch {
        /* Missing or incomplete installation: try the next installed source. */
      }
    }
  }
  // Explorer does not inherit the OpenAI extension's terminal PATH additions.
  const extensions = [
    join(home, ".vscode", "extensions"),
    join(home, ".vscode-insiders", "extensions"),
  ];
  const candidates: Array<{ file: string; version: string }> = [];
  for (const root of extensions) {
    for (const folder of directories(root).filter((n) =>
      n.startsWith("openai.chatgpt-"),
    )) {
      try {
        const base = join(root, folder),
          manifest = JSON.parse(
            readFileSync(join(base, "package.json"), "utf8"),
          );
        if (manifest.publisher !== "openai" || manifest.name !== "chatgpt")
          continue;
        const file = join(
          base,
          "bin",
          arm ? "windows-aarch64" : "windows-x86_64",
          "codex.exe",
        );
        if (isFile(file))
          candidates.push({ file, version: String(manifest.version ?? "") });
      } catch {
        /* Ignore incomplete extension updates. */
      }
    }
  }
  candidates.sort((a, b) =>
    b.version.localeCompare(a.version, undefined, { numeric: true }),
  );
  if (candidates[0]) return candidates[0].file;
  throw new Error(
    "Codex was not found. Install the official Codex CLI/OpenAI VS Code extension, or choose its native codex.exe in Settings, then check connections.",
  );
}
