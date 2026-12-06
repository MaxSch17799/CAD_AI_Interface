import React, { useState } from "react";
import type {
  Operation,
  ToolResult,
} from "../../../../packages/shared-types/src";
type Component = {
  id: string;
  parentId?: string;
  label: string;
  path: string;
  configuration: string;
  suppressed: boolean;
  resolved: boolean;
  fixed: boolean;
  transform?: number[];
};
type Mate = {
  name: string;
  type: string;
  error?: unknown;
  dimensions?: { name: string; value: number; unit: string }[];
};
export function AssemblyStructure({
  busy,
  run,
}: {
  busy: boolean;
  run: (
    operation: Operation,
    args?: Record<string, unknown>,
  ) => Promise<ToolResult>;
}) {
  const [data, setData] = useState<{
      components: Component[];
      mates: Mate[];
    }>(),
    [error, setError] = useState("");
  async function refresh() {
    try {
      setError("");
      const r = await run("get_assembly_structure", {});
      if (!r.ok) throw new Error(r.error?.message);
      setData(r.data as typeof data);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }
  function depth(item: Component) {
    let n = 0,
      parent = item.parentId;
    while (parent && n < 30) {
      n++;
      parent = data?.components.find((row) => row.id === parent)?.parentId;
    }
    return n;
  }
  return (
    <section
      className="assembly-structure"
      aria-label="Native assembly structure"
    >
      <div className="feature-editor-heading">
        <strong>Assembly structure</strong>
        <button disabled={busy} onClick={() => void refresh()}>
          Read components and mates
        </button>
      </div>
      <p className="muted small">
        Inspect native component instances, configurations and mates. Assembly
        editing is not enabled yet.
      </p>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p className="small">
            {data.components.length} component instances · {data.mates.length}{" "}
            native mates
          </p>
          <div className="assembly-component-list">
            {data.components.map((row) => (
              <details key={row.id} style={{ marginLeft: depth(row) * 12 }}>
                <summary>
                  {row.label}
                  <span>
                    {row.suppressed
                      ? "Suppressed"
                      : !row.resolved
                        ? "Unresolved / lightweight"
                        : row.fixed
                          ? "Fixed"
                          : "Free"}
                  </span>
                </summary>
                <dl>
                  <dt>Configuration</dt>
                  <dd>{row.configuration || "Not reported"}</dd>
                  <dt>Position</dt>
                  <dd>
                    {row.transform
                      ? row.transform
                          .slice(9, 12)
                          .map((v) => Math.round(v * 1e6) / 1000)
                          .join(", ") + " mm"
                      : "Unavailable"}
                  </dd>
                  <dt>Native file</dt>
                  <dd>{row.path || "No external file"}</dd>
                </dl>
              </details>
            ))}
          </div>
          <h4>Mates</h4>
          {data.mates.length ? (
            data.mates.map((m) => (
              <div key={m.name} className="assembly-mate">
                <strong>{m.name}</strong>
                <span>{m.type}</span>
                {m.dimensions?.map((d) => (
                  <small key={d.name}>
                    {d.value} {d.unit}
                  </small>
                ))}
                {Boolean(m.error) && <p>{JSON.stringify(m.error)}</p>}
              </div>
            ))
          ) : (
            <p className="muted small">
              No native mates were reported. Component fixed/free states do not
              establish a constrained assembly.
            </p>
          )}
        </>
      )}
    </section>
  );
}
