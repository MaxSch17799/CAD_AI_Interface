import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Box,
  Plus,
  Settings,
  Activity,
  ArrowUp,
  Square,
  FolderOpen,
  PanelLeftClose,
  PanelRightClose,
  Sun,
  Moon,
  RefreshCw,
  ShieldCheck,
  Check,
  ChevronRight,
  Layers,
  Terminal,
  Plug,
  Pin,
  Minimize2,
  FileBox,
  AlertTriangle,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import type {
  AppSnapshot,
  DesktopApi,
  AppSettings,
  Operation,
  ToolResult,
  ValidationCheck,
} from "../../../../packages/shared-types/src";
import { ACCEPTANCE_PLATE } from "../../../../packages/shared-types/src";
import "./styles.css";
declare global {
  interface Window {
    cadCopilot: DesktopApi;
    projectPrivacy: {
      setCloudAllowed: (allow: boolean) => Promise<AppSnapshot>;
    };
  }
}
const api = window.cadCopilot;
function ToolOutput({ result }: { result: ToolResult }) {
  const data = result.data as
    | {
        validation?: { checks?: ValidationCheck[] };
        checks?: ValidationCheck[];
        parameters?: Record<string, number>;
        features?: { id: string; name: string; type: string }[];
        path?: string;
      }
    | undefined;
  const checks = data?.validation?.checks ?? data?.checks;
  return (
    <div className="tool-result">
      <h3>{result.ok ? "CAD tool result" : "Tool reported an error"}</h3>
      {!result.ok && <p className="small">{result.error?.message}</p>}
      {data?.parameters && (
        <dl className="parameter-readout">
          {Object.entries(data.parameters).map(([name, value]) => (
            <div key={name}>
              <dt>{name.replace(/([A-Z])/g, " $1")}</dt>
              <dd>{value} mm</dd>
            </div>
          ))}
        </dl>
      )}
      {checks && (
        <div className="validation-checks">
          {checks.map((check, index) => (
            <div key={index} className={`validation-check ${check.status}`}>
              <span>
                {check.status === "passed" ? (
                  <Check size={13} />
                ) : check.status === "failed" ? (
                  <AlertTriangle size={13} />
                ) : (
                  <span className="dot" />
                )}
              </span>
              <div>
                <strong>{check.requirement}</strong>
                <small>
                  {check.status.replace(/_/g, " ")}
                  {typeof check.measured === "number"
                    ? ` · ${Number(check.measured.toFixed(5))}`
                    : ""}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
      {data?.features && (
        <div className="native-features">
          {data.features.map((feature) => (
            <div key={feature.id}>
              <Layers size={12} />
              <span>
                {feature.name}
                <small>{feature.type}</small>
              </span>
            </div>
          ))}
        </div>
      )}
      {data?.path && <p className="small export-path">Saved: {data.path}</p>}
      <details open={!checks && !data?.features}>
        <summary>Detailed tool response</summary>
        <pre>{JSON.stringify(result, null, 2)}</pre>
      </details>
    </div>
  );
}
const acceptance =
  "Create a native parametric mounting plate with dimensions of 100 mm × 80 mm × 5 mm. Use four Ø5.5 mm clearance holes positioned 10 mm from the adjacent edges. Add R5 fillets to the four outer vertical corners. Use a sensible, editable feature tree and constrained sketches. Verify all dimensions, confirm the model is a valid solid and export it as a STEP file.";
function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot>();
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [settings, setSettings] = useState(false);
  const [result, setResult] = useState<ToolResult>();
  const [tab, setTab] = useState<"inspector" | "diagnostics">("inspector");
  const [launchStatus, setLaunchStatus] = useState("");
  const end = useRef<HTMLDivElement>(null);
  async function act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      setError("");
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  useEffect(() => {
    void act(async () => setSnapshot(await api.snapshot()));
    return api.onEvent((event) => {
      if (event.type === "snapshot") setSnapshot(event.snapshot);
      if (event.type === "error") setError(event.message);
      if (event.type === "progress")
        setSnapshot((s) =>
          s ? { ...s, events: [...s.events, event].slice(-80) } : s,
        );
      if (event.type === "text")
        setSnapshot((s) => {
          if (!s) return s;
          return {
            ...s,
            projects: s.projects.map((p) => {
              if (p.id !== event.projectId) return p;
              const messages = p.messages.map((m) => ({ ...m }));
              const m = messages.at(-1);
              if (m?.role === "assistant") m.text += event.delta;
              return { ...p, messages };
            }),
          };
        });
    });
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = snapshot?.settings.theme ?? "dark";
  }, [snapshot?.settings.theme]);
  useEffect(() => {
    // Some Chromium versions return a Promise here; effects must not return it as cleanup.
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [
    snapshot?.projects
      .find((p) => p.id === snapshot.activeProjectId)
      ?.messages.at(-1)?.text,
  ]);
  if (!snapshot)
    return (
      <div className="loading">
        <Box size={32} />
        <h2>Starting CAD Copilot</h2>
        <p>{error || "Opening the local engineering workspace…"}</p>
      </div>
    );
  const project = snapshot.projects.find(
    (p) => p.id === snapshot.activeProjectId,
  )!;
  const config = snapshot.settings;
  const cad = snapshot.diagnostics.sessions.find(
    (s) => s.id === project.binding?.sessionId,
  );
  const hasDocument = cad?.documents.some(
    (d) => d.id === project.binding?.documentId,
  );
  const provider = snapshot.diagnostics.providers.find(
    (p) => p.id === config.provider,
  );
  const model = provider?.models.find((m) => m.id === config.model);
  const latest = snapshot.events.filter((e) => e.type === "progress").at(-1);
  const update = (s: Partial<AppSettings>) =>
    act(async () => setSnapshot(await api.settings(s)));
  const refresh = async () => {
    setChecking(true);
    await act(async () => setSnapshot(await api.diagnose()));
    setChecking(false);
  };
  const tool = async (op: Operation, args: Record<string, unknown> = {}) => {
    const r = await act(() => api.runTool(op, args));
    if (r) setResult(r);
  };
  const send = async () => {
    if (!prompt.trim()) return;
    const text = prompt;
    setPrompt("");
    await act(() => api.send(text));
  };
  return (
    <div className={`app ${config.compact ? "compact" : ""}`}>
      {left && !config.compact && (
        <aside className="sidebar">
          <div className="brand">
            <div className="logo">
              <Box size={21} />
            </div>
            <div>
              CAD Copilot<span>ENGINEERING WORKSPACE</span>
            </div>
          </div>
          <button
            className="new-project"
            onClick={() =>
              act(async () =>
                setSnapshot(
                  await api.createProject(
                    `Engineering project ${snapshot.projects.length + 1}`,
                  ),
                ),
              )
            }
            disabled={snapshot.busy}
          >
            <Plus size={16} /> New project
          </button>
          <div className="section-label">
            PROJECTS <span>{snapshot.projects.length}</span>
          </div>
          <div className="project-list">
            {snapshot.projects.map((p) => (
              <button
                className={`project ${p.id === project.id ? "active" : ""}`}
                key={p.id}
                onClick={() =>
                  act(async () => setSnapshot(await api.selectProject(p.id)))
                }
              >
                <FileBox size={17} />
                <span>
                  {p.name}
                  <small>{new Date(p.updatedAt).toLocaleDateString()}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="section-label">CAD SESSIONS</div>
          <div className="sessions">
            {snapshot.diagnostics.sessions.length ? (
              snapshot.diagnostics.sessions.map((s) => (
                <div className="session" key={s.id}>
                  <i
                    className={`dot ${s.ready ? "green" : s.running ? "amber" : ""}`}
                  />
                  <span>
                    {s.label}
                    <small>
                      {s.ready
                        ? s.capabilities.includes("create_mounting_plate")
                          ? "Ready for modelling"
                          : "Ready for inspection"
                        : s.running
                          ? "Running · bridge unavailable"
                          : s.installed
                            ? "Installed · not connected"
                            : "Not detected"}
                    </small>
                  </span>
                  {s.installed && !s.running && (
                    <button
                      disabled={snapshot.busy}
                      aria-label={`Open ${s.label}`}
                      onClick={() =>
                        act(async () =>
                          setLaunchStatus(await api.launchCad(s.program)),
                        )
                      }
                    >
                      Open
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="muted small">
                Run diagnostics to discover local CAD.
              </p>
            )}
          </div>
          {launchStatus && (
            <p className="muted small" role="status">
              {launchStatus}
            </p>
          )}
          <div className="sidebar-bottom">
            <button onClick={() => act(() => api.openProjectFolder())}>
              <FolderOpen size={16} /> Project files
            </button>
            <button
              onClick={() => {
                setTab("diagnostics");
                setRight(true);
              }}
            >
              <Activity size={16} /> Diagnostics
            </button>
            <button onClick={() => setSettings(true)}>
              <Settings size={16} /> Settings
            </button>
            <div className="local">
              <span className="dot green" /> Local workspace <span>v0.1.0</span>
            </div>
          </div>
        </aside>
      )}
      <div className="workspace">
        <header className="toolbar">
          <button
            className="icon"
            title="Toggle projects"
            aria-label="Toggle projects"
            onClick={() => setLeft(!left)}
          >
            <PanelLeftClose size={18} />
          </button>
          <div className="selector">
            <span>CAD TARGET</span>
            <select
              aria-label="CAD session"
              disabled={snapshot.busy}
              value={cad?.id ?? ""}
              onChange={(e) =>
                act(async () =>
                  setSnapshot(
                    await api.bind({
                      sessionId: e.target.value,
                      documentId:
                        snapshot.diagnostics.sessions.find(
                          (s) => s.id === e.target.value,
                        )?.documents[0]?.id ?? "__new__",
                    }),
                  ),
                )
              }
            >
              <option value="">Select CAD session</option>
              {snapshot.diagnostics.sessions
                .filter((s) => s.ready)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
            </select>
          </div>
          <div className="selector document">
            <span>DOCUMENT</span>
            <select
              aria-label="CAD document"
              disabled={snapshot.busy || !cad}
              value={project.binding?.documentId ?? "__new__"}
              onChange={(e) =>
                cad &&
                act(async () =>
                  setSnapshot(
                    await api.bind({
                      sessionId: cad.id,
                      documentId: e.target.value,
                    }),
                  ),
                )
              }
            >
              <option value="__new__">
                {cad?.capabilities.includes("create_mounting_plate")
                  ? "New document"
                  : "Open a document in CAD"}
              </option>
              {cad?.documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-spacer" />
          <button
            className="status"
            onClick={refresh}
            disabled={checking || snapshot.busy}
          >
            <RefreshCw size={13} className={checking ? "spin" : ""} />
            {checking
              ? "Checking"
              : cad?.ready
                ? "Connected"
                : "Check connections"}
          </button>
          <button
            className={`icon ${config.alwaysOnTop ? "selected" : ""}`}
            aria-label="Always on top"
            title="Always on top"
            onClick={() => update({ alwaysOnTop: !config.alwaysOnTop })}
          >
            <Pin size={16} />
          </button>
          <button
            className="icon"
            aria-label="Compact assistant"
            title="Compact assistant"
            onClick={() => update({ compact: !config.compact })}
          >
            <Minimize2 size={17} />
          </button>
          <button
            className="icon"
            aria-label="Toggle inspector"
            onClick={() => setRight(!right)}
          >
            <PanelRightClose size={18} />
          </button>
        </header>
        <div className="workbody">
          <main className="chat">
            <div className="chat-heading">
              <div>
                <div className="eyebrow">ENGINEERING SESSION</div>
                <h1>{project.name}</h1>
              </div>
              <span className="badge">
                <ShieldCheck size={13} />
                {config.mode === "ask"
                  ? "Ask only"
                  : config.mode === "plan"
                    ? "Plan first"
                    : config.mode === "automatic"
                      ? "Automatic"
                      : "Advanced"}
              </span>
            </div>
            <div className="messages">
              {!project.messages.length ? (
                <div className="welcome">
                  <div className="welcome-icon">
                    <Layers size={30} />
                  </div>
                  <div className="eyebrow">
                    FROM REQUIREMENT TO NATIVE GEOMETRY
                  </div>
                  <h2>Let’s build something precise.</h2>
                  <p>
                    Connect your CAD session, describe the part, and inspect the
                    measured result. Your CAD application remains the source of
                    truth.
                  </p>
                  <div className="quick-cards">
                    <button onClick={() => setPrompt(acceptance)}>
                      <Box size={19} />
                      <strong>Build the reference plate</strong>
                      <span>100 × 80 × 5 mm · 4 holes · R5 corners</span>
                      <ChevronRight size={16} />
                    </button>
                    <button
                      onClick={() =>
                        setPrompt(
                          "Inspect the bound CAD document. Report its native feature tree, actual dimensions, rebuild state, and any validation checks you cannot perform.",
                        )
                      }
                    >
                      <Layers size={19} />
                      <strong>Inspect an existing model</strong>
                      <span>Features, dimensions and selected geometry</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="setup-note">
                    <Plug size={18} />
                    <div>
                      <strong>
                        {provider?.authenticated
                          ? "Codex sign-in detected"
                          : "Start with a connection check"}
                      </strong>
                      <p>
                        {cad?.ready
                          ? "Select a document in the toolbar. New documents are created only by an approved modelling tool."
                          : "Run diagnostics to check installed CAD applications and your official Codex sign-in."}
                      </p>
                      <button
                        className="text-button"
                        onClick={refresh}
                        disabled={checking || snapshot.busy}
                      >
                        {checking ? "Checking…" : "Run diagnostics"}{" "}
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                project.messages.map((m) => (
                  <article key={m.id} className={`message ${m.role}`}>
                    <div className="avatar">
                      {m.role === "user" ? "You" : <Box size={16} />}
                    </div>
                    <div className="message-content">
                      <div className="message-meta">
                        {m.role === "user" ? "You" : "CAD Copilot"}
                        <span>
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <div className="prose">
                        {m.text ||
                          (snapshot.busy ? (
                            <span className="muted">Working…</span>
                          ) : (
                            "No response was returned."
                          ))}
                      </div>
                    </div>
                  </article>
                ))
              )}
              <div ref={end} />
            </div>
            {snapshot.approvals.map((a) => (
              <div className="approval" key={a.id}>
                <strong>
                  <ShieldCheck size={17} /> Review CAD operation
                </strong>
                <p>
                  {a.operation} → {a.binding.documentId}
                </p>
                <pre>{JSON.stringify(a.arguments, null, 2)}</pre>
                <div>
                  <button onClick={() => act(() => api.approve(a.id, false))}>
                    Decline
                  </button>
                  <button
                    className="primary"
                    onClick={() => act(() => api.approve(a.id, true))}
                  >
                    Approve once
                  </button>
                </div>
              </div>
            ))}
            {error && (
              <div className="error" role="alert">
                <AlertTriangle size={16} />
                <span>{error}</span>
                <button aria-label="Dismiss error" onClick={() => setError("")}>
                  ×
                </button>
              </div>
            )}
            <div className="composer-wrap">
              <div className="privacy">
                <label>
                  <input
                    type="checkbox"
                    checked={project.cloudAllowed}
                    disabled={snapshot.busy}
                    onChange={(e) =>
                      act(async () =>
                        setSnapshot(
                          await window.projectPrivacy.setCloudAllowed(
                            e.target.checked,
                          ),
                        ),
                      )
                    }
                  />{" "}
                  Allow this project’s prompt, context and CAD tool results to
                  be sent to the selected cloud AI
                </label>
              </div>
              <div className="composer">
                <textarea
                  aria-label="Engineering instruction"
                  placeholder="Describe a part, ask about geometry, or refine a dimension…"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <div className="composer-controls">
                  <div className="provider-pickers">
                    <select
                      aria-label="AI provider"
                      value={config.provider}
                      onChange={(e) => update({ provider: e.target.value })}
                    >
                      <option value="codex">OpenAI Codex</option>
                      <option disabled>Claude Code · planned</option>
                    </select>
                    <select
                      aria-label="AI model"
                      value={config.model}
                      onChange={(e) =>
                        update({ model: e.target.value, effort: "" })
                      }
                    >
                      <option value="">Account default model</option>
                      {provider?.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    {model?.efforts.length ? (
                      <select
                        aria-label="Reasoning effort"
                        value={config.effort}
                        onChange={(e) => update({ effort: e.target.value })}
                      >
                        <option value="">Default effort</option>
                        {model.efforts.map((e) => (
                          <option key={e}>{e}</option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                  {snapshot.busy ? (
                    <button
                      className="send stop"
                      aria-label="Stop task"
                      onClick={() => act(() => api.cancel())}
                    >
                      <Square size={15} />
                    </button>
                  ) : (
                    <button
                      className="send"
                      aria-label="Send instruction"
                      disabled={
                        !prompt.trim() ||
                        !project.cloudAllowed ||
                        !provider?.authenticated
                      }
                      onClick={send}
                    >
                      <ArrowUp size={19} />
                    </button>
                  )}
                </div>
              </div>
              <div className="composer-footer">
                <span>
                  {snapshot.busy
                    ? "Operation target locked"
                    : cad?.ready
                      ? `${cad.label} · ${project.binding?.documentId}`
                      : "No CAD session bound"}
                </span>
                <span>Ctrl + Enter to send</span>
              </div>
            </div>
          </main>
          {right && !config.compact && (
            <aside className="inspector">
              <div className="tabs">
                <button
                  className={tab === "inspector" ? "active" : ""}
                  onClick={() => setTab("inspector")}
                >
                  Inspector
                </button>
                <button
                  className={tab === "diagnostics" ? "active" : ""}
                  onClick={() => setTab("diagnostics")}
                >
                  Diagnostics
                </button>
              </div>
              {tab === "diagnostics" ? (
                <div className="inspector-content">
                  <h3>Connection health</h3>
                  <button
                    className="wide"
                    onClick={refresh}
                    disabled={checking || snapshot.busy}
                  >
                    <RefreshCw size={14} /> Refresh diagnostics
                  </button>
                  {snapshot.diagnostics.providers.map((p) => (
                    <div className="diagnostic" key={p.id}>
                      <strong>
                        <span
                          className={`dot ${p.authenticated ? "green" : ""}`}
                        />
                        {p.name}
                      </strong>
                      <p>{p.detail}</p>
                      <small>{p.models.length} models discovered</small>
                    </div>
                  ))}
                  {snapshot.diagnostics.sessions.map((s) => (
                    <div className="diagnostic" key={s.id}>
                      <strong>{s.label}</strong>
                      <div className="states">
                        {(
                          [
                            "installed",
                            "running",
                            "connected",
                            "ready",
                          ] as const
                        ).map((k) => (
                          <span key={k} className={s[k] ? "on" : ""}>
                            {s[k] ? <Check size={10} /> : null}
                            {k}
                          </span>
                        ))}
                      </div>
                      <p>{s.detail}</p>
                      <small>{s.version ?? "Version unavailable"}</small>
                    </div>
                  ))}
                  <div className="diagnostic">
                    <strong>FreeCAD setup</strong>
                    <p>
                      Install the included addon into your FreeCAD user Mod
                      directory. Configuration contains a local bridge token.
                    </p>
                    <button
                      onClick={() =>
                        act(async () => {
                          const text = await api.installFreecadBridge();
                          setError(text);
                        })
                      }
                    >
                      Install local bridge
                    </button>
                  </div>
                  <p className="muted small">
                    Checked:{" "}
                    {snapshot.diagnostics.timestamp
                      ? new Date(
                          snapshot.diagnostics.timestamp,
                        ).toLocaleString()
                      : "Not yet"}
                  </p>
                </div>
              ) : (
                <div className="inspector-content">
                  <h3>
                    Document tools <span>mm / deg</span>
                  </h3>
                  <p className="muted small">
                    Results come from the connected native CAD model. No preview
                    geometry is simulated.
                  </p>
                  <div className="tool-grid">
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("get_model_state") ||
                        snapshot.busy
                      }
                      onClick={() => tool("get_model_state")}
                    >
                      <Layers size={15} /> Inspect
                    </button>
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("get_selection") ||
                        snapshot.busy
                      }
                      onClick={() => tool("get_selection")}
                    >
                      <Box size={15} /> Selection
                    </button>
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("validate_plate") ||
                        snapshot.busy
                      }
                      onClick={() => tool("validate_plate")}
                    >
                      <ShieldCheck size={15} /> Validate
                    </button>
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("create_checkpoint") ||
                        snapshot.busy
                      }
                      onClick={() => tool("create_checkpoint")}
                    >
                      <FileBox size={15} /> Checkpoint
                    </button>
                  </div>
                  <details>
                    <summary>Reference benchmark controls</summary>
                    <p className="muted small">
                      Direct structured tools work without cloud AI. Permission
                      mode still applies.
                    </p>
                    <button
                      className="wide"
                      disabled={
                        !cad?.capabilities.includes("create_mounting_plate") ||
                        snapshot.busy
                      }
                      onClick={() =>
                        tool("create_mounting_plate", { ...ACCEPTANCE_PLATE })
                      }
                    >
                      Create 100 mm plate
                    </button>
                    <button
                      className="wide"
                      disabled={
                        !cad?.capabilities.includes("set_plate_length") ||
                        snapshot.busy
                      }
                      onClick={() => tool("set_plate_length", { length: 120 })}
                    >
                      Set length to 120 mm
                    </button>
                    <button
                      className="wide"
                      disabled={
                        !cad?.capabilities.includes("export_step") ||
                        snapshot.busy
                      }
                      onClick={() =>
                        tool("export_step", {
                          filename: `mounting-plate-${Date.now()}.step`,
                        })
                      }
                    >
                      Export STEP
                    </button>
                  </details>
                  {result && <ToolOutput result={result} />}
                  <div className="rule" />
                  <h3>Recovery checkpoints</h3>
                  {project.operations
                    .filter((o) => o.result.checkpointId)
                    .slice(-5)
                    .reverse()
                    .map((o) => (
                      <button
                        key={o.id}
                        className="checkpoint"
                        disabled={snapshot.busy}
                        onClick={() =>
                          tool("restore_checkpoint", {
                            checkpointId: o.result.checkpointId,
                          })
                        }
                      >
                        <FileBox size={14} />
                        <span>
                          {o.operation}
                          <small>
                            {new Date(o.startedAt).toLocaleTimeString()}
                          </small>
                        </span>
                        <ChevronRight size={13} />
                      </button>
                    ))}
                  {!project.operations.some((o) => o.result.checkpointId) && (
                    <p className="muted small">
                      Checkpoints appear after native operations create them.
                    </p>
                  )}
                  <div className="rule" />
                  <h3>
                    Observable activity <Terminal size={13} />
                  </h3>
                  <div className="activity-list">
                    {snapshot.events
                      .filter((e) => e.type === "progress")
                      .slice(-14)
                      .reverse()
                      .map((e, i) => (
                        <div key={i}>
                          <span className="dot" />
                          <p>{e.type === "progress" ? e.message : ""}</p>
                        </div>
                      ))}
                    {!snapshot.events.length && (
                      <p className="muted small">
                        Tool calls and measured results will appear here.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
        <footer className="statusbar">
          <span>
            <span className={`dot ${snapshot.busy ? "amber" : "green"}`} />
            {snapshot.busy ? "Working" : "Ready"}
          </span>
          <span>
            {latest?.type === "progress"
              ? latest.message
              : "Local-first CAD engineering workspace"}
          </span>
          <span>Native CAD is authoritative</span>
        </footer>
      </div>
      <Dialog.Root open={settings} onOpenChange={setSettings}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog">
            <Dialog.Title>Workspace settings</Dialog.Title>
            <Dialog.Description>
              Preferences are local. AI providers and CAD sessions connect
              independently.
            </Dialog.Description>
            <label>
              Permission mode
              <select
                value={config.mode}
                onChange={(e) =>
                  update({ mode: e.target.value as AppSettings["mode"] })
                }
              >
                <option value="ask">Ask only — inspection</option>
                <option value="plan">Plan first — approve each write</option>
                <option value="automatic">
                  Automatic — allow structured CAD operations
                </option>
                <option value="advanced">
                  Advanced — approved structured tools only
                </option>
              </select>
            </label>
            <p className="muted small">
              Custom Python execution is not exposed. Automatic mode allows
              native changes and new exports in the configured folder. Started
              CAD operations finish before cancellation takes effect.
            </p>
            <label>
              Codex executable
              <input
                defaultValue={config.codexPath}
                onBlur={(e) => update({ codexPath: e.target.value })}
              />
            </label>
            <label>
              FreeCAD bridge origin
              <input
                defaultValue={config.freecadUrl}
                onBlur={(e) => update({ freecadUrl: e.target.value })}
              />
            </label>
            <label>
              Bridge token (blank keeps current)
              <input
                type="password"
                autoComplete="off"
                onBlur={(e) => {
                  if (e.target.value)
                    void update({ freecadToken: e.target.value });
                }}
              />
            </label>
            <div className="appearance">
              <button onClick={() => update({ theme: "dark" })}>
                <Moon size={16} /> Dark
              </button>
              <button onClick={() => update({ theme: "light" })}>
                <Sun size={16} /> Light
              </button>
            </div>
            <p className="muted small">
              Voice, drawing attachments, 3D preview, and general SolidWorks
              modelling are planned. This version exposes the reference FreeCAD
              workflow.
            </p>
            <Dialog.Close asChild>
              <button className="primary wide">Done</button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
