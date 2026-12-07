import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
const executeFile = promisify(execFile);
type Launch = (
  file: string,
  args: string[],
  options: { windowsHide: boolean; timeout: number; maxBuffer: number },
) => Promise<unknown>;
export class WindowsVoiceTyping {
  private running = false;
  private lastLaunch = -Infinity;
  constructor(
    private helper: string,
    private launch: Launch = executeFile,
    private platform = process.platform,
  ) {}
  async open(windowHandle: number, isFocused: () => boolean) {
    if (this.platform !== "win32")
      throw new Error("Windows voice typing is available on Windows only.");
    if (this.running || Date.now() - this.lastLaunch < 2000)
      throw new Error(
        "Voice typing was just requested. Use the Windows panel to start/stop it.",
      );
    if (
      !Number.isSafeInteger(windowHandle) ||
      windowHandle <= 0 ||
      !isFocused()
    )
      throw new Error("Keep CAD Copilot focused to open voice typing.");
    this.running = true;
    this.lastLaunch = Date.now();
    try {
      await this.launch(
        join(
          process.env.SystemRoot || "C:\\Windows",
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        ),
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          this.helper,
          "-WindowHandle",
          String(windowHandle),
        ],
        { windowsHide: true, timeout: 10000, maxBuffer: 16000 },
      );
    } catch {
      throw new Error(
        "Windows voice typing could not be opened. Keep this window focused and release any modifier keys.",
      );
    } finally {
      this.running = false;
    }
  }
}
