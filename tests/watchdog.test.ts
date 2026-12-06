import { afterEach, describe, it, expect, vi } from "vitest";
import { RunWatchdog } from "../packages/ai-providers/src/watchdog";
afterEach(() => vi.useRealTimers());
describe("provider watchdog", () => {
  it("excludes overlapping CAD and approval waits and resumes only after all settle", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const expired = vi.fn();
    const watch = new RunWatchdog(expired, {
      idleMs: 100,
      activeMs: 250,
      now: () => Date.now(),
    });
    vi.advanceTimersByTime(80);
    const first = watch.beginTool(),
      second = watch.beginTool();
    vi.advanceTimersByTime(600000);
    first();
    first();
    vi.advanceTimersByTime(600000);
    expect(expired).not.toHaveBeenCalled();
    second();
    vi.advanceTimersByTime(99);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledWith("idle");
  });
  it("resets inactivity without resetting cumulative active processing", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const expired = vi.fn();
    const watch = new RunWatchdog(expired, {
      idleMs: 100,
      activeMs: 250,
      now: () => Date.now(),
    });
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(80);
      watch.activity();
    }
    vi.advanceTimersByTime(10);
    expect(expired).toHaveBeenCalledOnce();
    expect(expired).toHaveBeenCalledWith("active-budget");
  });
  it("cannot rearm after completion/cancellation or fire an old paused timer", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const expired = vi.fn();
    const watch = new RunWatchdog(expired, {
      idleMs: 100,
      activeMs: 250,
      now: () => Date.now(),
    });
    vi.advanceTimersByTime(90);
    const release = watch.beginTool();
    watch.stop();
    release();
    watch.activity();
    vi.advanceTimersByTime(1000);
    expect(expired).not.toHaveBeenCalled();
  });
});
