import { it, expect, vi } from "vitest";
import { CadLifecycle, defaultCad } from "../apps/desktop/main/cad-lifecycle";
import type { CadSession } from "../packages/shared-types/src";
const session = (
  program: "solidworks" | "freecad",
  ready = true,
): CadSession => ({
  id: program,
  program,
  label: program,
  installed: true,
  running: true,
  connected: ready,
  ready,
  capabilities: [],
  documents: [],
  detail: "fixture",
});
it("uses SOLIDWORKS as default and preserves an explicit FreeCAD choice", () => {
  const sessions = [session("freecad"), session("solidworks")];
  expect(defaultCad(undefined, sessions)?.program).toBe("solidworks");
  expect(defaultCad("freecad", sessions)?.program).toBe("freecad");
  expect(defaultCad("solidworks", [session("freecad")])).toBeUndefined();
});
it("shares startup admission and does not launch a running CAD process", async () => {
  let probes = 0;
  const launch = vi.fn(async () => "opened"),
    lifecycle = new CadLifecycle(
      async () => [session("solidworks", ++probes > 1)],
      launch,
      () => {},
      1000,
      1,
    );
  const [a, b] = await Promise.all([
    lifecycle.ensure("solidworks"),
    lifecycle.ensure("solidworks"),
  ]);
  expect(a).toEqual(b);
  expect(launch).not.toHaveBeenCalled();
  expect(probes).toBe(2);
});
it("launches once when stopped and bounds a stuck probe", async () => {
  let probes = 0;
  const launch = vi.fn(async () => "opened"),
    lifecycle = new CadLifecycle(
      async () => [
        { ...session("solidworks", ++probes > 1), running: probes > 1 },
      ],
      launch,
      () => {},
      1000,
      1,
    );
  await Promise.all([
    lifecycle.ensure("solidworks"),
    lifecycle.ensure("solidworks"),
  ]);
  expect(launch).toHaveBeenCalledTimes(1);
  await expect(
    new CadLifecycle(
      () => new Promise(() => {}),
      launch,
      () => {},
      20,
      1,
    ).ensure("solidworks"),
  ).rejects.toThrow(/timed out/);
});
