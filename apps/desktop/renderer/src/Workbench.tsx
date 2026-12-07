import React, { useEffect, useState } from "react";
import type {
  DesktopApi,
  ToolResult,
} from "../../../../packages/shared-types/src";
type Doc = {
  id: string;
  title: string;
  kind: "markdown" | "json" | "csv";
  revision: number;
};
function readDraft(projectId: string): {
  selected?: Doc;
  content?: string;
  title?: string;
  kind?: Doc["kind"];
  expression?: string;
} {
  try {
    const value = JSON.parse(
      localStorage.getItem(`cad-workbench-draft:${projectId}`) ?? "{}",
    );
    if (
      typeof value.content === "string" &&
      value.content.length <= 1_000_000 &&
      typeof value.title === "string" &&
      value.title.length <= 120 &&
      ["markdown", "json", "csv"].includes(value.kind) &&
      typeof value.expression === "string" &&
      value.expression.length <= 2000
    )
      return value;
  } catch {
    /* Missing or invalid drafts do not block the workbench. */
  }
  return {};
}
export function Workbench({
  api,
  projectId,
  busy,
  archived,
}: {
  api: DesktopApi;
  projectId: string;
  busy: boolean;
  archived: boolean;
}) {
  const [draft] = useState(() => readDraft(projectId));
  const [docs, setDocs] = useState<Doc[]>([]),
    [expanded, setExpanded] = useState(false),
    [selected, setSelected] = useState<Doc | undefined>(draft.selected),
    [content, setContent] = useState(draft.content ?? ""),
    [title, setTitle] = useState(draft.title ?? ""),
    [kind, setKind] = useState<Doc["kind"]>(draft.kind ?? "markdown"),
    [expression, setExpression] = useState(draft.expression ?? ""),
    [result, setResult] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const locked = busy || archived || loading;
  useEffect(() => {
    try {
      localStorage.setItem(
        `cad-workbench-draft:${projectId}`,
        JSON.stringify({ selected, content, title, kind, expression }),
      );
    } catch {
      setError(
        "Local draft storage is full. Save a document revision before leaving this editor.",
      );
    }
  }, [projectId, selected, content, title, kind, expression]);
  let engineering: any;
  try {
    const value = JSON.parse(content);
    if (
      value.format === "engineering-table-v1" &&
      Array.isArray(value.table?.columns) &&
      value.table.columns.length <= 26 &&
      Array.isArray(value.table?.rows) &&
      value.table.rows.length <= 100
    )
      engineering = value;
  } catch {}
  const changeCell = (r: number, c: number, value: string) => {
    const copy = structuredClone(engineering);
    copy.table.rows[r][c] = value.startsWith("'")
      ? { literal: value.slice(1) }
      : value === ""
        ? null
        : /^(true|false)$/.test(value)
          ? value === "true"
          : /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
            ? Number(value)
            : value;
    delete copy.evaluation;
    setContent(JSON.stringify(copy, null, 2));
  };
  const invoke = async (name: string, args: Record<string, unknown>) => {
    const r = await api.workbench(name, args);
    if (!r.ok) throw Error(r.error?.message ?? "Workbench operation failed.");
    return r.data as any;
  };
  const refresh = async () => {
    try {
      setDocs((await invoke("list_project_documents", {})).documents);
    } catch (e) {
      setError(String(e));
    }
  };
  useEffect(() => {
    if (!busy) void refresh();
  }, [projectId, busy]);
  async function act(fn: () => Promise<void>) {
    if (locked) return;
    setLoading(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }
  return (
    <div
      className={`inspector-content workbench ${expanded ? "expanded-workbench" : ""}`}
      role="region"
      aria-label="Engineering workbench editor"
      onKeyDown={(e) => {
        if (e.key === "Escape") setExpanded(false);
      }}
    >
      <button
        className="expand-workbench"
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? "Close expanded workbench" : "Expand workbench"}
      </button>
      <h3>Engineering workbench</h3>
      <p className="small muted">
        Local notes, specifications, CSV tables and calculation records. The
        agent can use these tools when project cloud processing is enabled.
      </p>
      <h4>Calculate with units</h4>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            const r = await invoke("calculate", { expression });
            setResult(r.result);
            await refresh();
          });
        }}
      >
        <label>
          Expression
          <input
            aria-label="Calculation expression"
            placeholder="100 N / (5 mm * 10 mm)"
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            maxLength={2000}
            disabled={locked}
          />
        </label>
        <button disabled={locked || !expression.trim()}>Calculate</button>
      </form>
      {result && <output aria-label="Calculation result">{result}</output>}
      <h4>Project documents</h4>
      <div className="reference-actions">
        <button
          disabled={locked}
          onClick={() => {
            setSelected(undefined);
            setTitle("Engineering dimensions");
            setKind("json");
            setContent(
              JSON.stringify(
                {
                  format: "engineering-table-v1",
                  table: {
                    columns: [
                      { label: "Width", unit: "mm" },
                      { label: "Height", unit: "mm" },
                      { label: "Area", unit: "mm²" },
                    ],
                    rows: [["5 mm", "10 mm", "=A1*B1"]],
                  },
                },
                null,
                2,
              ),
            );
          }}
        >
          New engineering table
        </button>
        <button
          disabled={locked}
          onClick={() =>
            void act(async () => {
              const r = await api.importWorkbook();
              if (!r.ok) throw Error(r.error?.message);
              const data = r.data as any;
              setSelected(data.artifact);
              setTitle(data.artifact.title);
              setKind("json");
              const document = await invoke("read_project_document", {
                id: data.artifact.id,
              });
              setContent(document.content);
              await refresh();
            })
          }
        >
          Import XLSX…
        </button>
        <button
          disabled={locked}
          onClick={() => {
            setSelected(undefined);
            setTitle("");
            setContent("");
            setKind("markdown");
          }}
        >
          New document
        </button>
        <button disabled={locked} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
      <div className="reference-list">
        {docs.map((d) => (
          <button
            key={d.id}
            disabled={locked}
            className={selected?.id === d.id ? "active" : ""}
            onClick={() =>
              void act(async () => {
                const data = await invoke("read_project_document", {
                  id: d.id,
                });
                setSelected(data.artifact);
                setTitle(data.artifact.title);
                setKind(data.artifact.kind);
                setContent(data.content);
              })
            }
          >
            <strong>{d.title}</strong>
            <small>
              {d.kind.toUpperCase()} · revision {d.revision}
            </small>
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            const data = await invoke(
              engineering
                ? "create_engineering_table"
                : "write_project_document",
              {
                title,
                ...(engineering
                  ? { table: engineering.table }
                  : { kind, content }),
                ...(selected
                  ? { id: selected.id, expectedRevision: selected.revision }
                  : {}),
              },
            );
            setSelected(data.artifact);
            if (engineering) {
              const doc = await invoke("read_project_document", {
                id: data.artifact.id,
              });
              setContent(doc.content);
            }
            await refresh();
          });
        }}
      >
        <label>
          Document title
          <input
            aria-label="Document title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            disabled={locked}
          />
        </label>
        {!engineering && (
          <label>
            Format
            <select
              aria-label="Document format"
              value={kind}
              onChange={(e) => setKind(e.target.value as Doc["kind"])}
              disabled={locked || !!selected}
            >
              <option value="markdown">Markdown notes</option>
              <option value="json">JSON specification</option>
              <option value="csv">CSV engineering table</option>
            </select>
          </label>
        )}
        {engineering ? (
          <div className="engineering-grid">
            <p className="small muted">
              A1 refers to the first data row. Unit labels do not convert
              values; enter physical values such as “5 mm”.{" "}
              {engineering.evaluation
                ? "Results match this saved revision."
                : "Edited · recalculate to update results."}
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th></th>
                    {engineering.table.columns.map((column: any, c: number) => (
                      <th key={c}>
                        {String.fromCharCode(65 + c)} · {column.label}
                        {column.unit ? ` [${column.unit}]` : ""}
                        {column.source && <small>{column.source}</small>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {engineering.table.rows.map((row: any[], r: number) => (
                    <tr key={r}>
                      <th>{r + 1}</th>
                      {row.map((cell, c) => {
                        const evaluated =
                          engineering.evaluation?.cells?.[r]?.[c];
                        return (
                          <td key={c}>
                            <input
                              aria-label={`Cell ${String.fromCharCode(65 + c)}${r + 1}`}
                              disabled={locked}
                              value={
                                cell && typeof cell === "object"
                                  ? "'" + cell.literal
                                  : typeof cell === "boolean"
                                    ? String(cell)
                                    : (cell ?? "")
                              }
                              onChange={(e) => changeCell(r, c, e.target.value)}
                              maxLength={2000}
                            />
                            {evaluated?.result && (
                              <output>{evaluated.result}</output>
                            )}
                            {evaluated?.error && (
                              <small className="table-error">
                                {evaluated.status === "text"
                                  ? "Text"
                                  : evaluated.error}
                              </small>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              disabled={
                locked ||
                engineering.table.rows.length >= 100 ||
                (engineering.table.rows.length + 1) *
                  engineering.table.columns.length >
                  1000
              }
              onClick={() => {
                const copy = structuredClone(engineering);
                copy.table.rows.push(copy.table.columns.map(() => null));
                delete copy.evaluation;
                setContent(JSON.stringify(copy, null, 2));
              }}
            >
              Add row
            </button>
            {selected && (
              <button
                type="button"
                disabled={locked || !engineering.evaluation}
                onClick={() =>
                  void act(async () => {
                    const r = await invoke("export_engineering_table", {
                      id: selected.id,
                    });
                    setResult(`XLSX saved in project tables: ${r.filename}`);
                  })
                }
              >
                Export XLSX
              </button>
            )}
          </div>
        ) : (
          <label>
            Contents
            <textarea
              aria-label="Document contents"
              value={content}
              maxLength={1_000_000}
              onChange={(e) => setContent(e.target.value)}
              disabled={locked}
              rows={12}
            />
          </label>
        )}
        <button disabled={locked || !title.trim()}>
          {engineering
            ? "Save and recalculate"
            : selected
              ? "Save new revision"
              : "Create document"}
        </button>
      </form>
      {loading && <p role="status">Working locally…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
