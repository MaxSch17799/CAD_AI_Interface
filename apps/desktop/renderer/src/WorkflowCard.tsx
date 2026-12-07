import { useState } from "react";
import type {
  CadWorkflow,
  DesktopApi,
} from "../../../../packages/shared-types/src";

export function WorkflowCard({
  workflow: w,
  disabled,
  stale,
  review,
}: {
  workflow: CadWorkflow;
  disabled: boolean;
  stale: boolean;
  review: (
    id: string,
    decision: Parameters<DesktopApi["reviewWorkflow"]>[1],
    feedback?: string,
    expectedStage?: number,
  ) => void;
}) {
  const [feedback, setFeedback] = useState("");
  const waiting = w.status === "pending" || w.status === "paused";
  const next = w.stages.findIndex((s) => s.status === "unstarted") + 1;
  return (
    <section
      className="approval workflow-card"
      aria-label="CAD stage workflow"
      data-status={w.status}
    >
      <strong>
        {w.status === "pending"
          ? "Review staged CAD workflow"
          : `CAD workflow · ${w.status}`}
      </strong>
      <p>{w.spec.summary}</p>
      <p className="small muted">
        Each stage checks whole-part geometry and saves a native revision.{" "}
        {w.spec.pauseBetweenStages
          ? "Review each saved milestone before continuing."
          : "Approved stages run consecutively until completion or a failed check."}{" "}
        These checks do not establish strength or manufacturing suitability.
      </p>
      <ol className="workflow-stages">
        {w.spec.stages.map((s, i) => (
          <li key={i}>
            <strong>{s.title}</strong>{" "}
            <span className="small">
              —{" "}
              {w.stages[i]?.status === "verified"
                ? "Verified and saved"
                : w.stages[i]?.status}
            </span>
            <p className="small muted">
              {s.checks.bodyCount} solid(s) ·{" "}
              {s.checks.volumeMm3.expected.toLocaleString()} ±{" "}
              {s.checks.volumeMm3.tolerance} mm³
              {s.checks.sizeMm &&
                ` · ${s.checks.sizeMm.expected.join(" × ")} ± ${s.checks.sizeMm.tolerance} mm`}
            </p>
            {w.stages[i]?.write && (
              <p className="small">
                Native edit:{" "}
                {w.stages[i]!.write!.ok
                  ? "completed"
                  : w.stages[i]!.write!.error?.code === "OUTCOME_UNKNOWN"
                    ? "outcome unknown — inspect model"
                    : "stopped"}{" "}
                · Native save:{" "}
                {w.stages[i]?.save?.ok ? "confirmed" : "not confirmed"}
              </p>
            )}
            {!!w.stages[i]?.checks?.length && (
              <details open={w.stages[i]?.status === "failed"}>
                <summary>Measured checks</summary>
                {w.stages[i]?.checks?.map((c) => (
                  <p className="small" key={c.requirement}>
                    {c.status === "passed" ? "✓" : "!"} {c.requirement}
                    {c.measured !== undefined && `: ${c.measured}`}
                  </p>
                ))}
              </details>
            )}
            <details>
              <summary>Reviewed commands</summary>
              <pre>{JSON.stringify(s.arguments, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ol>
      {w.error && <p role="alert">{w.error}</p>}
      {waiting && (
        <>
          {stale && <p>The CAD target changed. Request a revised workflow.</p>}
          <div className="button-row">
            <button
              disabled={disabled || stale}
              onClick={() =>
                review(
                  w.id,
                  w.status === "paused" ? "continue" : "approve",
                  undefined,
                  next - 1,
                )
              }
            >
              {w.status === "paused"
                ? `Continue with stage ${next}`
                : "Approve workflow"}
            </button>
            <button disabled={disabled} onClick={() => review(w.id, "decline")}>
              {w.status === "paused" ? "Stop remaining stages" : "Decline"}
            </button>
          </div>
          <label className="small">
            Changes before continuing
            <textarea
              aria-label="Workflow changes"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              maxLength={5000}
            />
          </label>
          <button
            disabled={disabled || !feedback.trim()}
            onClick={() => review(w.id, "changes", feedback)}
          >
            Request revised workflow
          </button>
        </>
      )}
    </section>
  );
}
