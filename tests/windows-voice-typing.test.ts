import { it, expect, vi } from "vitest";
import { WindowsVoiceTyping } from "../apps/desktop/main/windows-voice-typing";
it("launches only the fixed hidden Windows helper with an owned foreground handle", async () => {
  const launch = vi.fn(async () => {}),
    service = new WindowsVoiceTyping(
      "C:\\App\\voice-typing.ps1",
      launch,
      "win32",
    );
  await service.open(12345, () => true);
  expect(launch).toHaveBeenCalledOnce();
  const [file, args, options] = launch.mock.calls[0]! as unknown as [
    string,
    string[],
    Record<string, unknown>,
  ];
  expect(file).toMatch(/WindowsPowerShell.*powershell.exe$/);
  expect(args).toEqual([
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    "C:\\App\\voice-typing.ps1",
    "-WindowHandle",
    "12345",
  ]);
  expect(options).toMatchObject({ windowsHide: true, timeout: 10000 });
  expect(options).not.toHaveProperty("shell");
  await expect(service.open(12345, () => true)).rejects.toThrow(
    /just requested/,
  );
  expect(launch).toHaveBeenCalledOnce();
});
it("rejects unsupported platforms, invalid handles and lost focus without sending keys", async () => {
  const launch = vi.fn(async () => {});
  await expect(
    new WindowsVoiceTyping("helper", launch, "linux").open(1, () => true),
  ).rejects.toThrow(/Windows only/);
  const service = new WindowsVoiceTyping("helper", launch, "win32");
  for (const handle of [0, -1, NaN, 1.5])
    await expect(service.open(handle, () => true)).rejects.toThrow(/focused/);
  await expect(service.open(1, () => false)).rejects.toThrow(/focused/);
  expect(launch).not.toHaveBeenCalled();
});
it("coalesces repeated clicks and reports helper failures without claiming to listen", async () => {
  let release!: () => void;
  const service = new WindowsVoiceTyping(
    "helper",
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
    "win32",
  );
  const first = service.open(1, () => true);
  await expect(service.open(1, () => true)).rejects.toThrow(/just requested/);
  release();
  await first;
  const failed = new WindowsVoiceTyping(
    "helper",
    async () => {
      throw Error("No foreground window");
    },
    "win32",
  );
  await expect(failed.open(1, () => true)).rejects.toThrow(
    /could not be opened/,
  );
});
