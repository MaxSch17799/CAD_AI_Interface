import type {
  CadProgram,
  CadSession,
} from "../../../packages/shared-types/src";
export function defaultCad(
  preference: CadProgram | undefined,
  sessions: CadSession[],
) {
  if (preference) return sessions.find((s) => s.program === preference);
  return (
    sessions.find((s) => s.program === "solidworks" && s.installed) ??
    sessions.find((s) => s.program === "freecad" && s.installed)
  );
}
/** One startup attempt per program; never adopts a document or replays an operation. */
export class CadLifecycle {
  private inflight = new Map<CadProgram, Promise<CadSession[]>>();
  constructor(
    private probe: (program: CadProgram) => Promise<CadSession[]>,
    private launch: (program: CadProgram) => Promise<string>,
    private progress: (message: string) => void,
    private timeoutMs = 90_000,
    private pollMs = 1000,
  ) {}
  ensure(program: CadProgram) {
    const existing = this.inflight.get(program);
    if (existing) return existing;
    const task = this.start(program).finally(() =>
      this.inflight.delete(program),
    );
    this.inflight.set(program, task);
    return task;
  }
  private async start(program: CadProgram) {
    const deadline = Date.now() + this.timeoutMs;
    const bounded = <T>(run: () => Promise<T>) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("CAD startup probe timed out.")),
          Math.max(1, deadline - Date.now()),
        );
        run()
          .then(resolve, reject)
          .finally(() => clearTimeout(timer));
      });
    const boundedProbe = () => bounded(() => this.probe(program));
    let sessions = await boundedProbe();
    if (sessions.filter((s) => s.ready && s.connected).length > 1)
      throw new Error(
        "Multiple ready CAD sessions are ambiguous. Select one instance explicitly.",
      );
    if (sessions.some((s) => s.ready && s.connected)) return sessions;
    if (!sessions.some((s) => s.installed))
      throw new Error(`${program} is not installed.`);
    if (!sessions.some((s) => s.running))
      this.progress(await bounded(() => this.launch(program)));
    else
      this.progress(
        `Waiting for ${program} to become ready; retaining its existing process.`,
      );
    while (Date.now() < deadline) {
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(this.pollMs, deadline - Date.now())),
      );
      sessions = await boundedProbe();
      if (sessions.filter((s) => s.ready && s.connected).length > 1)
        throw new Error("Multiple ready CAD sessions are ambiguous.");
      if (sessions.some((s) => s.ready && s.connected)) return sessions;
    }
    throw new Error(
      `${program} did not become ready. Check its startup dialogs and connection settings, then retry.`,
    );
  }
}
