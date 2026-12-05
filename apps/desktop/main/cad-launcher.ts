import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { CadProgram } from "../../../packages/shared-types/src";
const run = promisify(execFile);

export async function launchCad(program: CadProgram): Promise<string> {
  if (process.platform !== "win32")
    throw new Error("CAD launching currently requires Windows.");
  const processName = program === "freecad" ? "FreeCAD" : "SLDWORKS";
  const running = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `[bool](Get-Process -Name ${processName} -ErrorAction SilentlyContinue)`,
    ],
    { windowsHide: true, timeout: 5000 },
  );
  if (running.stdout.trim() === "True")
    return `${processName} is already running. Check connections to attach.`;
  let executable: string | undefined;
  if (program === "solidworks") {
    const result = await run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$ErrorActionPreference='Stop'; $c=(Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\\SldWorks.Application\\CLSID').'(default)'; (Get-ItemProperty ('Registry::HKEY_CLASSES_ROOT\\CLSID\\'+$c+'\\LocalServer32')).'(default)'",
      ],
      { windowsHide: true, timeout: 5000 },
    );
    const registered = result.stdout.trim();
    executable =
      registered.match(/^"([^"]+\.exe)"/i)?.[1] ??
      registered.match(/^(.+?\.exe)(?:\s|$)/i)?.[1];
  } else {
    // Installed and portable distributions. Never search arbitrary user/project folders.
    const roots = [
      process.env.ProgramFiles,
      join(process.env.LOCALAPPDATA || "", "Programs"),
    ];
    const find = (directory: string, depth: number): string | undefined => {
      for (const name of [
        "FreeCAD.exe",
        "freecad.exe",
        "bin/FreeCAD.exe",
        "bin/freecad.exe",
      ])
        if (existsSync(join(directory, name))) return join(directory, name);
      if (depth <= 0) return;
      for (const entry of readdirSync(directory, { withFileTypes: true }))
        if (entry.isDirectory()) {
          const found = find(join(directory, entry.name), depth - 1);
          if (found) return found;
        }
    };
    for (const root of roots) {
      if (!root || !existsSync(root)) continue;
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^FreeCAD/i.test(entry.name)) continue;
        executable = find(join(root, entry.name), 2);
        if (executable) break;
      }
      if (executable) break;
    }
  }
  if (!executable || !existsSync(executable))
    throw new Error(
      `${processName} executable was not found. Install the application, then check connections.`,
    );
  const child = spawn(executable, [], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
  return `Opening ${processName}. Once its main window is ready, check connections.`;
}
