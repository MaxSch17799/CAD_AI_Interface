export type RunTimeoutReason = "idle" | "active-budget";
/** Monotonic provider deadlines. Accepted CAD/approval waits consume neither budget. */
export class RunWatchdog {
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private stopped = false;
  private pendingTools = 0;
  private activeElapsed = 0;
  private runningSince: number;
  private lastActivity: number;
  private idleMs: number;
  private activeMs: number;
  private now: () => number;
  constructor(
    private expireCallback: (reason: RunTimeoutReason) => void,
    options: { idleMs?: number; activeMs?: number; now?: () => number } = {},
  ) {
    this.idleMs = options.idleMs ?? 600_000;
    this.activeMs = options.activeMs ?? 3_600_000;
    this.now = options.now ?? (() => performance.now());
    if (![this.idleMs, this.activeMs].every((n) => Number.isFinite(n) && n > 0))
      throw new Error("Invalid provider deadline.");
    this.runningSince = this.lastActivity = this.now();
    this.arm();
  }
  activity() {
    if (this.stopped || this.pendingTools) return;
    const now = this.now();
    if (this.check(now)) return;
    this.lastActivity = now;
    this.arm();
  }
  beginTool(): () => void {
    if (this.stopped) return () => {};
    if (!this.pendingTools) {
      const now = this.now();
      if (this.check(now)) return () => {};
      this.activeElapsed += Math.max(0, now - this.runningSince);
      this.clear();
    }
    this.pendingTools++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (this.stopped) return;
      if (!--this.pendingTools) {
        this.runningSince = this.lastActivity = this.now();
        this.arm();
      }
    };
  }
  stop() {
    this.stopped = true;
    this.clear();
  }
  private clear() {
    this.generation++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
  private check(now: number): boolean {
    const reason =
      this.activeElapsed + Math.max(0, now - this.runningSince) >= this.activeMs
        ? "active-budget"
        : Math.max(0, now - this.lastActivity) >= this.idleMs
          ? "idle"
          : undefined;
    if (!reason) return false;
    this.stop();
    this.expireCallback(reason);
    return true;
  }
  private arm() {
    this.clear();
    if (this.stopped || this.pendingTools) return;
    const now = this.now();
    if (this.check(now)) return;
    const generation = this.generation;
    this.timer = setTimeout(
      () => {
        if (
          !this.stopped &&
          !this.pendingTools &&
          generation === this.generation
        )
          this.arm();
      },
      Math.max(
        1,
        Math.ceil(
          Math.min(
            this.idleMs - (now - this.lastActivity),
            this.activeMs - this.activeElapsed - (now - this.runningSince),
          ),
        ),
      ),
    );
  }
}
