import React, { useEffect, useRef, useState, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import Markdown from "react-markdown";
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
  Mic,
  FileBox,
  AlertTriangle,
  MoreHorizontal,
  Archive,
  Pencil,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import type {
  AppSnapshot,
  DesktopApi,
  AppSettings,
  Operation,
  ToolResult,
  ValidationCheck,
  CadPlan,
} from "../../../../packages/shared-types/src";
import { ACCEPTANCE_PLATE } from "../../../../packages/shared-types/src";
import "./styles.css";
const CadModelView = lazy(() =>
  import("./CadModelView").then((module) => ({ default: module.CadModelView })),
);
import { AssemblyStructure } from "./AssemblyStructure";
import { ReferenceLibrary } from "./ReferenceLibrary";
import { Workbench } from "./Workbench";
import { QuestionCard } from "./QuestionCard";
import { WorkflowCard } from "./WorkflowCard";
import { promptBlocker } from "../../../../packages/core/src/prompt-readiness";
import { useProjectDraft } from "./useProjectDraft";
import {
  useModelAttachments,
  ModelAttachmentPreview,
} from "./ModelAttachments";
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
        documentName?: string;
        readAt?: string;
        modified?: boolean;
        massProperties?: {
          volume_mm3: number;
          bounding_box_mm?: { size_mm?: number[] };
        };
      }
    | undefined;
  const checks = data?.validation?.checks ?? data?.checks;
  return (
    <div className="tool-result">
      <h3>{result.ok ? "CAD tool result" : "Tool reported an error"}</h3>
      {!result.ok && <p className="small">{result.error?.message}</p>}
      {data?.documentName && (
        <p className="small">
          <strong>{data.documentName}</strong>
          {data.modified
            ? " · Unsaved changes in CAD"
            : data.path
              ? " · Native file saved"
              : " · Open in CAD"}
        </p>
      )}
      {data?.massProperties && (
        <dl className="parameter-readout">
          {data.massProperties.bounding_box_mm?.size_mm?.map((value, index) => (
            <div key={index}>
              <dt>{["X size", "Y size", "Z size"][index]}</dt>
              <dd>{Number(value.toFixed(5))} mm</dd>
            </div>
          ))}
          <div>
            <dt>Volume</dt>
            <dd>
              {Number(
                data.massProperties.volume_mm3.toFixed(3),
              ).toLocaleString()}{" "}
              mm³
            </dd>
          </div>
        </dl>
      )}
      {data?.readAt && (
        <p className="muted small">
          Read from CAD at {new Date(data.readAt).toLocaleTimeString()}
        </p>
      )}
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
function ReviewCard({
  title,
  summary,
  arguments: args,
  disabled,
  onApprove,
  onDecline,
  onChanges,
  stale,
}: {
  title: string;
  summary: string;
  arguments: Record<string, unknown>;
  disabled?: boolean;
  onApprove: () => void;
  onDecline: () => void;
  onChanges: (feedback: string) => void;
  stale?: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const [feedback, setFeedback] = useState("");
  return (
    <section className="approval" aria-label="CAD plan review">
      <strong>
        <ShieldCheck size={17} />
        {title}
      </strong>
      <p>{summary}</p>
      {stale && (
        <p className="muted">
          The selected CAD target changed. Decline this plan and request a
          replacement.
        </p>
      )}
      <p className="muted">
        {Array.isArray(args.steps)
          ? `${args.steps.length} native feature steps. `
          : ""}
        No changes start until you approve this exact operation.
      </p>
      <details>
        <summary>Dimensions and operation details</summary>
        <pre>{JSON.stringify(args, null, 2)}</pre>
      </details>
      {changing && (
        <label className="plan-feedback">
          Changes to this plan
          <textarea
            aria-label="Changes to this plan"
            maxLength={5000}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Describe the changes before any modelling starts…"
          />
        </label>
      )}
      <div className="review-actions">
        <button disabled={disabled} onClick={onDecline}>
          Decline
        </button>
        {changing ? (
          <button
            disabled={disabled || stale || !feedback.trim()}
            onClick={() => onChanges(feedback.trim())}
          >
            Submit changes
          </button>
        ) : (
          <button
            disabled={disabled || stale}
            onClick={() => setChanging(true)}
          >
            Request changes
          </button>
        )}
        <button
          className="primary"
          disabled={disabled || stale || changing}
          onClick={onApprove}
        >
          Approve plan
        </button>
      </div>
    </section>
  );
}
function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot>();
  const [prompt, setPrompt] = useProjectDraft(snapshot?.activeProjectId ?? "");
  const [attachments, setAttachments] = useModelAttachments(
    snapshot?.activeProjectId ?? "",
  );
  const [attachmentPreview, setAttachmentPreview] = useState<{
    projectId: string;
    assetId: string;
  }>();
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [showModel, setShowModel] = useState(false);
  const [modelFocus, setModelFocus] = useState(false);
  const [settings, setSettings] = useState(false);
  const [result, setResult] = useState<ToolResult>();
  const [tab, setTab] = useState<
    "inspector" | "diagnostics" | "references" | "workbench"
  >("inspector");
  const [launchStatus, setLaunchStatus] = useState("");
  const [voiceOpening, setVoiceOpening] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [projectDialog, setProjectDialog] = useState<{
    id?: string;
    archived?: boolean;
  } | null>(null);
  const [projectName, setProjectName] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [files, setFiles] = useState<
    Array<{
      id: string;
      modelId: string;
      filename: string;
      kind: string;
      label: string;
      createdAt: string;
      available: boolean;
    }>
  >([]);
  const [checkpoints, setCheckpoints] = useState<
    Array<{
      id: string;
      kind: string;
      label: string;
      createdAt: string;
      available: boolean;
    }>
  >([]);
  const chatScroll = useRef<HTMLDivElement>(null);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const followTail = useRef(true);
  const scrollProject = useRef<string | undefined>(undefined);
  async function act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      setError("");
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  useEffect(() => {
    void act(async () => {
      setSnapshot(await api.snapshot());
      setChecking(true);
      try {
        setSnapshot(await api.diagnose());
      } finally {
        setChecking(false);
      }
    });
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
    if (!snapshot?.busy) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [snapshot?.busy]);
  const currentProject = snapshot?.projects.find(
    (p) => p.id === snapshot.activeProjectId,
  );
  const currentCad = snapshot?.diagnostics.sessions.find(
    (s) => s.id === currentProject?.binding?.sessionId,
  );
  const previewAvailable = Boolean(
    currentCad?.capabilities.includes("get_viewport") &&
    currentCad.documents.some(
      (d) => d.id === currentProject?.binding?.documentId,
    ),
  );
  useEffect(() => {
    setShowModel(previewAvailable);
    setModelFocus(previewAvailable);
  }, [
    currentProject?.id,
    currentProject?.binding?.sessionId,
    currentProject?.binding?.documentId,
    previewAvailable,
  ]);
  useEffect(() => {
    setResult(undefined);
    setFiles([]);
    setCheckpoints([]);
  }, [
    currentProject?.id,
    currentProject?.binding?.sessionId,
    currentProject?.binding?.documentId,
  ]);
  useEffect(() => {
    const scroll = chatScroll.current;
    if (!scroll) return;
    if (scrollProject.current !== currentProject?.id) {
      scrollProject.current = currentProject?.id;
      followTail.current = true;
    }
    // Scroll this pane only. scrollIntoView can move overflow-hidden ancestors and hide the composer.
    if (followTail.current) scroll.scrollTop = scroll.scrollHeight;
  }, [
    currentProject?.id,
    currentProject?.messages.at(-1)?.text,
    currentProject?.cadWorkflows,
    currentProject?.cadPlans,
    currentProject?.questions,
    snapshot?.approvals,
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
  const nativeDocument = cad?.documents.find(
    (d) => d.id === project.binding?.documentId,
  );
  const createsParts = cad?.capabilities.includes("build_part");
  const targetMismatch =
    cad?.program === "freecad" &&
    /\b(?:in|using|use|switch\s+to)\s+(?:solid\s?works)\b/i.test(prompt);
  const solidworks = snapshot.diagnostics.sessions.find(
    (s) => s.program === "solidworks" && s.ready,
  );
  const chooseCad = (id: string) => {
    const target = snapshot.diagnostics.sessions.find((s) => s.id === id);
    if (!target?.ready) return;
    if (target.id === cad?.id) return;
    return act(async () =>
      setSnapshot(
        await api.bind({
          sessionId: id,
          documentId: target.capabilities.some(
            (c) => c === "build_part" || c === "create_mounting_plate",
          )
            ? "__new__"
            : (target.documents[0]?.id ?? "__new__"),
        }),
      ),
    );
  };
  const lastDocumentResult = [...project.operations]
    .reverse()
    .find(
      (o) =>
        o.binding.sessionId === project.binding?.sessionId &&
        (o.result.data as { documentId?: string })?.documentId ===
          project.binding?.documentId &&
        Array.isArray((o.result.data as { features?: unknown[] })?.features),
    )?.result;
  const provider = snapshot.diagnostics.providers.find(
    (p) => p.id === config.provider,
  );
  const blocker = promptBlocker({
    prompt,
    busy: snapshot.busy,
    archived: Boolean(project.archivedAt),
    cloudAllowed: project.cloudAllowed,
    provider,
    targetMismatch,
  });
  const model = provider?.models.find((m) => m.id === config.model);
  const latest = snapshot.events
    .filter(
      (e) =>
        e.type === "progress" &&
        (!snapshot.task?.id || e.taskId === snapshot.task.id),
    )
    .at(-1);
  const pendingPlans = (project.cadPlans ?? []).filter(
    (plan) => plan.status === "pending",
  );
  const elapsed = snapshot.task
    ? Math.max(
        0,
        Math.floor((clock - Date.parse(snapshot.task.startedAt)) / 1000),
      )
    : 0;
  const localCad = snapshot.task?.kind === "cad";
  const localWork = localCad || snapshot.task?.kind === "workspace";
  const activityLabel = snapshot.task?.label ?? "Working";
  const elapsedText = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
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
    if (blocker) return;
    followTail.current = true;
    const text = prompt;
    const views = attachments;
    setPrompt("");
    setAttachments([]);
    try {
      await api.send(
        text,
        views.map((v) => v.id),
      );
    } catch (error) {
      setPrompt((current) => current || text);
      setAttachments((current) =>
        [
          ...current,
          ...views.filter((v) => !current.some((c) => c.id === v.id)),
        ].slice(0, 4),
      );
      setError(error instanceof Error ? error.message : String(error));
    }
  };
  const refreshFiles = async () => {
    const r = await act(() => api.runTool("list_project_parts", {}));
    if (r?.ok) setFiles((r.data as { files: typeof files }).files);
  };
  const refreshCheckpoints = async () => {
    const r = await act(() => api.runTool("list_checkpoints", {}));
    if (r?.ok)
      setCheckpoints(
        (r.data as { checkpoints: typeof checkpoints }).checkpoints,
      );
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
            onClick={() => {
              setProjectName("");
              setProjectDialog({});
            }}
            disabled={snapshot.busy}
          >
            <Plus size={16} /> New project
          </button>
          <div className="section-label">
            {showArchived ? "ARCHIVED PROJECTS" : "PROJECTS"}{" "}
            <span>
              {
                snapshot.projects.filter(
                  (p) => Boolean(p.archivedAt) === showArchived,
                ).length
              }
            </span>
          </div>
          <div className="project-list">
            {snapshot.projects
              .filter((p) => Boolean(p.archivedAt) === showArchived)
              .map((p) => (
                <div className="project-row" key={p.id}>
                  <button
                    className={`project ${p.id === project.id ? "active" : ""}`}
                    key={p.id}
                    disabled={snapshot.busy}
                    onClick={() =>
                      act(async () =>
                        setSnapshot(await api.selectProject(p.id)),
                      )
                    }
                  >
                    <FileBox size={17} />
                    <span>
                      {p.name}
                      <small>
                        {new Date(p.updatedAt).toLocaleDateString()}
                      </small>
                    </span>
                  </button>
                  <button
                    className="project-menu icon"
                    aria-label={`Project actions: ${p.name}`}
                    disabled={snapshot.busy}
                    onClick={() => {
                      setProjectName(p.name);
                      setProjectDialog({
                        id: p.id,
                        archived: Boolean(p.archivedAt),
                      });
                    }}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </div>
              ))}
          </div>
          <button
            className="text-button archive-toggle"
            onClick={() => setShowArchived(!showArchived)}
          >
            <Archive size={13} />
            {showArchived ? "Back to projects" : "Archived projects"}
          </button>
          <div className="section-label">CAD APPLICATION</div>
          <div className="sessions">
            {snapshot.diagnostics.sessions.length ? (
              snapshot.diagnostics.sessions.map((s) => (
                <div
                  className={`session ${s.id === cad?.id ? "active" : ""}`}
                  key={s.id}
                >
                  <button
                    className="session-choice"
                    aria-label={`Work in ${s.label}`}
                    aria-pressed={s.id === cad?.id}
                    disabled={
                      !s.ready || snapshot.busy || Boolean(project.archivedAt)
                    }
                    onClick={() => chooseCad(s.id)}
                  >
                    <i
                      className={`dot ${s.ready ? "green" : s.running ? "amber" : ""}`}
                    />
                    <span>
                      {s.label}
                      <small>
                        {s.ready
                          ? s.capabilities.includes("build_part")
                            ? "Create parts and features"
                            : s.capabilities.includes("create_mounting_plate")
                              ? "Mounting-plate tools"
                              : "View models only"
                          : s.running
                            ? "Running · bridge unavailable"
                            : s.installed
                              ? "Installed · not connected"
                              : "Not detected"}
                      </small>
                    </span>
                    {s.id === cad?.id && (
                      <Check size={14} className="target-check" />
                    )}
                  </button>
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
                {checking
                  ? "Finding installed CAD applications..."
                  : "Check connections to choose CAD."}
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
              <span className="dot green" /> Local workspace{" "}
              <span>v{snapshot.diagnostics.appVersion}</span>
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
              onChange={(e) => chooseCad(e.target.value)}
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
                {createsParts
                  ? "Create a new part"
                  : cad?.capabilities.includes("create_mounting_plate")
                    ? "New mounting plate"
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
            aria-label="Toggle model details"
            onClick={() => setRight(!right)}
          >
            <PanelRightClose size={18} />
          </button>
        </header>
        <div className="workbody">
          <main
            className={`chat ${modelFocus && showModel ? "model-focused" : ""}`}
          >
            <div
              className="chat-scroll"
              ref={chatScroll}
              onScroll={(e) => {
                const s = e.currentTarget;
                followTail.current =
                  s.scrollHeight - s.clientHeight - s.scrollTop < 80;
              }}
            >
              <div className="chat-heading">
                <div>
                  <div className="eyebrow">ENGINEERING SESSION</div>
                  <h1>{project.name}</h1>
                  <button
                    className="text-button"
                    aria-label="Manage current project"
                    disabled={snapshot.busy}
                    onClick={() => {
                      setProjectName(project.name);
                      setProjectDialog({
                        id: project.id,
                        archived: Boolean(project.archivedAt),
                      });
                    }}
                  >
                    <Pencil size={12} /> Rename / archive
                  </button>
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
              <div className={`target-summary ${!cad ? "needs-target" : ""}`}>
                <div>
                  <small>THIS REQUEST WILL WORK IN</small>
                  <strong>
                    {cad
                      ? `${cad.label} · ${nativeDocument?.name ?? (createsParts ? "New part" : "New mounting plate")}`
                      : "Choose a CAD application"}
                  </strong>
                  <p>
                    {project.archivedAt
                      ? "Archived project. Restore it to continue work."
                      : !cad
                        ? "Select an application on the left, then choose a new part or an open document above."
                        : createsParts
                          ? hasDocument
                            ? nativeDocument?.writable &&
                              nativeDocument.projectId === project.id
                              ? "Editable project model. Feature plans create a recovery checkpoint before changes."
                              : "View-only document for this project. Create a new part here, or select the project that owns this model to edit it."
                            : "Describe the part. Review the complete feature plan before it creates a native file in this project."
                          : cad.program === "freecad"
                            ? "FreeCAD currently supports mounting plates. Choose SOLIDWORKS for other new parts."
                            : "This connection can view models. Modelling tools are unavailable."}
                  </p>
                </div>
                {cad?.program === "freecad" &&
                  solidworks?.capabilities.includes("build_part") && (
                    <button
                      onClick={() => chooseCad(solidworks.id)}
                      disabled={snapshot.busy}
                    >
                      Use SOLIDWORKS
                    </button>
                  )}
              </div>
              <div className="workspace-view-tabs">
                <button
                  className={showModel ? "active" : ""}
                  onClick={() => setShowModel(true)}
                >
                  <Box size={13} /> Model &amp; chat
                </button>
                <button
                  className={!showModel ? "active" : ""}
                  onClick={() => setShowModel(false)}
                >
                  Conversation
                </button>
                {showModel && (
                  <button
                    className="focus-model"
                    onClick={() => setModelFocus((v) => !v)}
                  >
                    {modelFocus ? "Show conversation" : "Focus model"}
                  </button>
                )}
              </div>
              {showModel && (
                <Suspense
                  fallback={
                    <div className="cad-view-placeholder">
                      Opening the 3D workspace…
                    </div>
                  }
                >
                  <CadModelView
                    key={`${project.id}:${project.binding?.sessionId}:${project.binding?.documentId}`}
                    target={`${project.id}:${project.binding?.sessionId}:${project.binding?.documentId}`}
                    documentId={project.binding?.documentId ?? ""}
                    enabled={Boolean(
                      hasDocument && cad?.capabilities.includes("get_viewport"),
                    )}
                    busy={snapshot.busy}
                    editable={Boolean(
                      nativeDocument?.writable &&
                      nativeDocument.projectId === project.id &&
                      !project.archivedAt &&
                      config.mode !== "ask",
                    )}
                    canSketch={Boolean(
                      cad?.capabilities.includes("sketch_face") &&
                      nativeDocument?.kind !== "assembly",
                    )}
                    assembly={nativeDocument?.kind === "assembly"}
                    canPickNative={Boolean(
                      cad?.capabilities.includes("pick_face"),
                    )}
                    saveMarkup={(input) => api.saveViewportMarkup(input)}
                    attached={(asset) => {
                      if (attachments.length >= 4)
                        throw new Error(
                          "Four model views are already attached. Remove one before attaching another.",
                        );
                      setAttachments((items) => [
                        ...items,
                        { id: asset.id, name: asset.name },
                      ]);
                      setPrompt(
                        (current) =>
                          current ||
                          asset.markupSource?.note ||
                          "Use the attached model view as a reference.",
                      );
                      setModelFocus(false);
                      requestAnimationFrame(() =>
                        promptInput.current?.focus({ preventScroll: true }),
                      );
                    }}
                    unavailableReason={
                      hasDocument && !cad?.capabilities.includes("get_viewport")
                        ? "Embedded 3D viewing is currently available through the SOLIDWORKS modelling connection. The selected connection's inspection tools remain available in Model details."
                        : undefined
                    }
                    clearSelection={() => api.clearGeometrySelection()}
                    refreshKey={
                      project.operations
                        .filter((o) =>
                          [
                            "build_part",
                            "modify_part",
                            "sketch_face",
                            "get_model_state",
                            "open_project_part",
                            "restore_checkpoint",
                            "import_part",
                          ].includes(o.operation),
                        )
                        .at(-1)?.id ?? ""
                    }
                    run={async (op, args = {}) => {
                      const r = await api.runTool(op, args);
                      if (
                        ![
                          "get_viewport",
                          "inspect_reference",
                          "pick_face",
                        ].includes(op)
                      )
                        setResult(r);
                      return r;
                    }}
                  />
                </Suspense>
              )}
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
                      Connect your CAD session, describe the part, and inspect
                      the measured result. Your CAD application remains the
                      source of truth.
                    </p>
                    <div className="quick-cards">
                      <button
                        onClick={() =>
                          setPrompt(
                            createsParts
                              ? "Create a 20 mm dice cube in a new part, with R1.5 outer edges, recessed circular pips on all six faces, small chamfers on the pip rims, and opposite sides summing to seven. Save the editable native part and check the geometry."
                              : acceptance,
                          )
                        }
                      >
                        <Box size={19} />
                        <strong>
                          {createsParts
                            ? "Make a die with recessed pips"
                            : "Build the reference plate"}
                        </strong>
                        <span>
                          {createsParts
                            ? "Native features · rounded edges · bevelled pips"
                            : "100 × 80 × 5 mm · 4 holes · R5 corners"}
                        </span>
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
                          {!!m.attachments?.length && (
                            <div className="model-attachments">
                              {m.attachments.map((a) => (
                                <button
                                  key={a.assetId}
                                  onClick={() =>
                                    setAttachmentPreview({
                                      projectId: project.id,
                                      assetId: a.assetId,
                                    })
                                  }
                                >
                                  {a.name}
                                </button>
                              ))}
                            </div>
                          )}
                          {m.text ? (
                            <Markdown
                              skipHtml
                              components={{
                                img: () => null,
                                a: ({ children }) => <span>{children}</span>,
                              }}
                            >
                              {m.text}
                            </Markdown>
                          ) : snapshot.busy && !localWork ? (
                            <span className="muted">Working…</span>
                          ) : (
                            "No response was returned."
                          )}
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
              {snapshot.busy && (
                <div
                  className="working-live"
                  role="status"
                  aria-label="Task activity"
                >
                  <span className="working-orb" aria-hidden="true" />
                  <div>
                    <strong>
                      {snapshot.task?.stopping
                        ? "Stopping safely"
                        : snapshot.approvals.length ||
                            project.questions?.some(
                              (q) => q.status === "pending",
                            )
                          ? "Waiting for your review"
                          : checking
                            ? "Checking connections"
                            : activityLabel}
                    </strong>
                    <span>
                      {localCad && "Local CAD operation · AI idle · "}
                      {snapshot.task?.kind === "workspace" &&
                        "Local project operation · AI idle · "}
                      {latest?.type === "progress"
                        ? latest.message
                        : "Preparing the CAD request…"}
                    </span>
                  </div>
                  <time aria-label="Task elapsed time">{elapsedText}</time>
                </div>
              )}
              {pendingPlans.map((plan) => (
                <ReviewCard
                  key={plan.id}
                  title="Review CAD plan"
                  summary={plan.summary}
                  arguments={plan.arguments}
                  stale={
                    JSON.stringify(plan.binding) !==
                    JSON.stringify(project.binding)
                  }
                  disabled={snapshot.busy || Boolean(project.archivedAt)}
                  onApprove={() =>
                    act(() => api.reviewPlan(plan.id, "approve"))
                  }
                  onDecline={() =>
                    act(() => api.reviewPlan(plan.id, "decline"))
                  }
                  onChanges={(feedback) =>
                    act(() => api.reviewPlan(plan.id, "changes", feedback))
                  }
                />
              ))}
              {(project.cadWorkflows ?? []).slice(-3).map((workflow) => (
                <WorkflowCard
                  key={workflow.id}
                  workflow={workflow}
                  disabled={snapshot.busy || Boolean(project.archivedAt)}
                  stale={
                    JSON.stringify(
                      workflow.currentBinding ?? workflow.binding,
                    ) !== JSON.stringify(project.binding)
                  }
                  review={(id, decision, feedback, expectedStage) =>
                    act(() =>
                      api.reviewWorkflow(id, decision, feedback, expectedStage),
                    )
                  }
                />
              ))}
              {project.recoveryRequired && (
                <section
                  className="approval"
                  aria-label="Native recovery review"
                >
                  <strong>Review interrupted native work</strong>
                  <p>{project.recoveryRequired.message}</p>
                  <p className="small muted">
                    Select the affected project part and read its native model
                    state in Model details. This acknowledgement permits fresh
                    plans and never replays the interrupted operation.
                  </p>
                  <button
                    disabled={snapshot.busy}
                    onClick={() => act(() => api.acknowledgeRecovery())}
                  >
                    I reviewed the model; allow new plans
                  </button>
                  {project.nativeDispatches?.some(
                    (d) =>
                      d.id === project.recoveryRequired?.dispatchId &&
                      d.binding.documentId === "__new__",
                  ) && (
                    <>
                      <p className="small muted">
                        If the partial part cannot be inspected here, review it
                        in SOLIDWORKS first. Starting fresh retains that part
                        and does not restore or replay it.
                      </p>
                      <button
                        disabled={snapshot.busy}
                        onClick={() =>
                          act(() => api.acknowledgeRecovery("abandon-new"))
                        }
                      >
                        I reviewed native CAD; start a fresh part
                      </button>
                    </>
                  )}
                </section>
              )}
              {(project.questions ?? [])
                .filter(
                  (q) =>
                    q.status === "pending" ||
                    (q.status === "answered" && !q.resumedAt),
                )
                .map((q) => (
                  <QuestionCard
                    key={q.id}
                    question={q}
                    answer={(value) => api.answerQuestion(q.id, value)}
                    disabled={!!project.archivedAt || !!snapshot.task?.stopping}
                  />
                ))}
              {!!project.questions?.some(
                (q) => q.status !== "pending" && q.resumedAt,
              ) && (
                <details className="question-history">
                  <summary>Recorded decisions</summary>
                  {project.questions
                    .filter((q) => q.status !== "pending" && q.resumedAt)
                    .slice(-20)
                    .map((q) => (
                      <div key={q.id}>
                        <strong>{q.question}</strong>
                        <p>{q.answer ?? q.status}</p>
                        {q.action && (
                          <p>
                            {q.action.state}
                            {q.action.error ? `: ${q.action.error}` : ""} ·
                            terms {q.action.termsSha256}
                          </p>
                        )}
                        <details>
                          <summary>Full question and source</summary>
                          <pre className="question-details">{q.details}</pre>
                        </details>
                      </div>
                    ))}
                </details>
              )}
              {snapshot.approvals.map((a) => (
                <ReviewCard
                  key={a.id}
                  title="Review CAD operation"
                  summary={a.operation.replaceAll("_", " ")}
                  arguments={a.arguments}
                  onApprove={() => act(() => api.approve(a.id, true))}
                  onDecline={() => act(() => api.approve(a.id, false))}
                  onChanges={(feedback) =>
                    act(() => api.approve(a.id, false, feedback))
                  }
                />
              ))}
              {!snapshot.busy &&
                !pendingPlans.length &&
                config.mode === "plan" &&
                /(?:need(?:s)?|require(?:s)?|waiting for|awaiting)\s+(?:your\s+|an?\s+)?approval|\bapprove\b[^?\n]{0,80}\?/i.test(
                  project.messages.at(-1)?.text ?? "",
                ) &&
                project.messages.at(-1)?.role === "assistant" && (
                  <div className="plan-followup">
                    <span>A concrete plan is needed before approval.</span>
                    <button
                      disabled={
                        !project.cloudAllowed || !provider?.authenticated
                      }
                      onClick={() =>
                        act(() =>
                          api.send(
                            "Turn your proposed design into a concrete CAD plan using propose_cad_plan. Do not start modelling; show the application review buttons.",
                          ),
                        )
                      }
                    >
                      Prepare reviewable plan
                    </button>
                  </div>
                )}
              {error && (
                <div className="error" role="alert">
                  <AlertTriangle size={16} />
                  <span>{error}</span>
                  <button
                    aria-label="Dismiss error"
                    onClick={() => setError("")}
                  >
                    ×
                  </button>
                </div>
              )}
              {targetMismatch && (
                <div className="target-mismatch" role="alert">
                  <span>
                    Your request names SOLIDWORKS. This project currently
                    targets FreeCAD.
                  </span>
                  <button
                    disabled={snapshot.busy || !solidworks}
                    onClick={() => solidworks && chooseCad(solidworks.id)}
                  >
                    Select SOLIDWORKS for this request
                  </button>
                </div>
              )}
            </div>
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
                  Allow this project’s prompts, context, inspected references
                  and CAD tool results to be sent to the selected cloud AI
                </label>
              </div>
              <div className="composer">
                {!!attachments.length && (
                  <div
                    className="model-attachments"
                    aria-label="Attached model views"
                  >
                    {attachments.map((a) => (
                      <div className="model-attachment" key={a.id}>
                        <button
                          onClick={() =>
                            setAttachmentPreview({
                              projectId: project.id,
                              assetId: a.id,
                            })
                          }
                        >
                          {a.name}
                        </button>
                        <button
                          aria-label={`Remove ${a.name}`}
                          onClick={() =>
                            setAttachments((items) =>
                              items.filter((i) => i.id !== a.id),
                            )
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <textarea
                  ref={promptInput}
                  disabled={Boolean(project.archivedAt)}
                  aria-label="Engineering instruction"
                  placeholder="Describe a part, ask about geometry, or refine a dimension…"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      !e.repeat
                    ) {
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
                  <button
                    className="voice-typing"
                    aria-label="Dictate with Windows voice typing"
                    title="Windows voice typing (Win+H). Windows processes speech online. Dictated text stays in your draft."
                    disabled={
                      voiceOpening ||
                      Boolean(project.archivedAt) ||
                      snapshot.diagnostics.platform !== "win32"
                    }
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={async () => {
                      promptInput.current?.focus({ preventScroll: true });
                      setVoiceOpening(true);
                      try {
                        await api.openWindowsVoiceTyping();
                        setVoiceHint(
                          "Use the Windows voice typing panel to start/stop. Speech is processed by Windows online; review your draft before sending.",
                        );
                      } catch {
                        setVoiceHint(
                          "Windows voice typing could not be opened. Keep this window focused, release modifier keys, or click the prompt and press Win+H.",
                        );
                      } finally {
                        setVoiceOpening(false);
                      }
                    }}
                  >
                    <Mic size={15} />{" "}
                    <span>{voiceOpening ? "Opening…" : "Dictate"}</span>
                  </button>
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
                      disabled={Boolean(blocker)}
                      title={blocker?.reason ?? "Send instruction"}
                      onClick={send}
                    >
                      <ArrowUp size={19} />
                    </button>
                  )}
                </div>
              </div>
              {voiceHint && (
                <p className="voice-hint" role="status">
                  {voiceHint}
                </p>
              )}
              <div
                className={`prompt-readiness ${blocker ? "blocked" : "ready"}`}
                role="status"
                aria-live="polite"
                data-testid="prompt-readiness"
              >
                <span>
                  {blocker?.reason ?? "Ready to send · Codex connected"}
                </span>
                {blocker?.action === "connections" && (
                  <>
                    <button
                      disabled={checking || snapshot.busy}
                      onClick={refresh}
                    >
                      Retry AI connection
                    </button>
                    <button
                      onClick={() => {
                        setRight(true);
                        setTab("diagnostics");
                      }}
                    >
                      Connection details
                    </button>
                    <button onClick={() => setSettings(true)}>
                      AI settings
                    </button>
                  </>
                )}
              </div>
              <div className="composer-footer">
                <span>
                  {snapshot.busy
                    ? "Operation target locked"
                    : cad?.ready
                      ? `${cad.label} · ${nativeDocument?.name ?? (project.binding?.documentId === "__new__" ? (createsParts ? "New part" : "New mounting plate") : "Choose a document")}`
                      : "No CAD session bound"}
                </span>
                <span>Enter to send · Shift + Enter for a new line</span>
              </div>
            </div>
          </main>
          {right && !config.compact && (
            <aside className="inspector">
              <div className="tabs">
                <button
                  className={tab === "workbench" ? "active" : ""}
                  onClick={() => setTab("workbench")}
                >
                  Workbench
                </button>
                <button
                  className={tab === "inspector" ? "active" : ""}
                  onClick={() => setTab("inspector")}
                >
                  Model details
                </button>
                <button
                  className={tab === "references" ? "active" : ""}
                  onClick={() => setTab("references")}
                >
                  References
                </button>
                <button
                  className={tab === "diagnostics" ? "active" : ""}
                  onClick={() => setTab("diagnostics")}
                >
                  Connections
                </button>
              </div>
              {tab === "workbench" ? (
                <Workbench
                  key={project.id}
                  api={api}
                  projectId={project.id}
                  busy={snapshot.busy}
                  archived={!!project.archivedAt}
                />
              ) : tab === "references" ? (
                <ReferenceLibrary
                  key={project.id}
                  api={api}
                  projectId={project.id}
                  busy={snapshot.busy}
                  archived={!!project.archivedAt}
                />
              ) : tab === "diagnostics" ? (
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
                      {p.executable && (
                        <small className="resolved-executable">
                          Executable: {p.executable}
                        </small>
                      )}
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
                    {nativeDocument?.name ?? "No open document selected"}{" "}
                    <span>mm / deg</span>
                  </h3>
                  <p className="muted small">
                    {hasDocument
                      ? "The 3D view shows the selected native model. Refresh details for native features, measurements and checks."
                      : "Choose an open document above, or describe a new part in the chat. Details appear after a native part is created."}
                  </p>
                  {nativeDocument?.kind === "assembly" &&
                    cad?.capabilities.includes("get_assembly_structure") && (
                      <AssemblyStructure
                        key={nativeDocument.id}
                        busy={snapshot.busy}
                        run={(op, args = {}) => api.runTool(op, args)}
                      />
                    )}
                  <div className="tool-grid">
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("get_model_state") ||
                        snapshot.busy
                      }
                      onClick={() => tool("get_model_state")}
                    >
                      <Layers size={15} /> Refresh model
                    </button>
                    {cad?.program === "solidworks" &&
                      nativeDocument?.kind !== "assembly" && (
                        <button
                          disabled={!hasDocument || snapshot.busy}
                          onClick={() =>
                            tool("inspect_geometry", { kind: "bodies" })
                          }
                        >
                          Read solid bodies
                        </button>
                      )}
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
                        nativeDocument?.kind === "assembly" ||
                        !(
                          cad?.capabilities.includes("validate_plate") ||
                          cad?.capabilities.includes("validate_model")
                        ) ||
                        snapshot.busy
                      }
                      onClick={() =>
                        tool(
                          cad?.capabilities.includes("validate_model")
                            ? "validate_model"
                            : "validate_plate",
                        )
                      }
                    >
                      <ShieldCheck size={15} /> Check model
                    </button>
                    <button
                      disabled={
                        !hasDocument ||
                        !cad?.capabilities.includes("create_checkpoint") ||
                        nativeDocument?.kind === "assembly" ||
                        snapshot.busy
                      }
                      onClick={() => tool("create_checkpoint")}
                    >
                      <FileBox size={15} /> Checkpoint
                    </button>
                  </div>
                  {cad?.capabilities.includes("create_mounting_plate") && (
                    <details>
                      <summary>Mounting-plate tools</summary>
                      <p className="muted small">
                        Direct structured tools work without cloud AI.
                        Permission mode still applies.
                      </p>
                      <button
                        className="wide"
                        disabled={
                          !cad?.capabilities.includes(
                            "create_mounting_plate",
                          ) || snapshot.busy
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
                        onClick={() =>
                          tool("set_plate_length", { length: 120 })
                        }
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
                  )}
                  {hasDocument &&
                    nativeDocument?.kind !== "assembly" &&
                    cad?.capabilities.includes("export_step") && (
                      <button
                        className="wide"
                        disabled={snapshot.busy}
                        onClick={() =>
                          tool("export_step", {
                            filename: `part-${Date.now()}.step`,
                          })
                        }
                      >
                        <FolderOpen size={14} /> Export STEP to project
                      </button>
                    )}
                  {hasDocument &&
                    nativeDocument?.kind !== "assembly" &&
                    cad?.capabilities.includes("save_native") && (
                      <button
                        className="wide"
                        disabled={snapshot.busy || Boolean(project.archivedAt)}
                        onClick={() =>
                          tool("save_native", {
                            filename: `part-${Date.now()}.sldprt`,
                          })
                        }
                      >
                        <FolderOpen size={14} /> Save native copy to project
                      </button>
                    )}
                  {hasDocument &&
                    nativeDocument?.kind !== "assembly" &&
                    cad?.capabilities.includes("import_part") &&
                    !(
                      nativeDocument?.writable &&
                      nativeDocument.projectId === project.id
                    ) && (
                      <button
                        className="wide"
                        disabled={snapshot.busy || Boolean(project.archivedAt)}
                        onClick={() =>
                          tool("import_part", {
                            name: (
                              "Copy of " +
                              (nativeDocument?.name ?? "Part")
                                .replace(/\.[^.]+$/, "")
                                .replace(/[^A-Za-z0-9 _-]/g, " ")
                            ).slice(0, 79),
                          })
                        }
                      >
                        <FileBox size={14} /> Make editable project copy
                      </button>
                    )}
                  {hasDocument &&
                    nativeDocument?.writable &&
                    nativeDocument.projectId === project.id &&
                    cad?.capabilities.includes("save_project_part") && (
                      <button
                        className="wide"
                        disabled={snapshot.busy || Boolean(project.archivedAt)}
                        onClick={() =>
                          tool("save_project_part", {
                            label: `Revision ${new Date().toLocaleString()}`,
                          })
                        }
                      >
                        <FileBox size={14} /> Save working part and revision
                      </button>
                    )}
                  {(result ?? lastDocumentResult) && (
                    <ToolOutput result={(result ?? lastDocumentResult)!} />
                  )}
                  <div className="rule" />
                  {cad?.capabilities.includes("list_project_parts") && (
                    <section
                      className="project-native-files"
                      aria-label="Project native parts"
                    >
                      <h3>Saved project parts</h3>
                      <p className="muted small">
                        Reopen an editable working part from this project after
                        restarting the app.
                      </p>
                      <button
                        className="wide"
                        disabled={snapshot.busy || Boolean(project.archivedAt)}
                        onClick={refreshFiles}
                      >
                        <RefreshCw size={13} /> Refresh saved parts
                      </button>
                      {files
                        .filter((file) => file.kind === "working")
                        .map((file) => (
                          <button
                            key={file.id}
                            className="checkpoint"
                            disabled={snapshot.busy || !file.available}
                            onClick={() =>
                              tool("open_project_part", { assetId: file.id })
                            }
                          >
                            <FileBox size={14} />
                            <span>
                              {file.label}
                              <small>
                                {file.filename.replace("exports/", "")}
                              </small>
                            </span>
                            <ChevronRight size={13} />
                          </button>
                        ))}
                    </section>
                  )}
                  <h3>Recovery checkpoints</h3>
                  {cad?.capabilities.includes("list_checkpoints") ? (
                    <>
                      <p className="muted small">
                        Saved snapshots survive restart. Restore opens a
                        separate working copy.
                      </p>
                      <button
                        className="wide"
                        disabled={snapshot.busy || Boolean(project.archivedAt)}
                        onClick={refreshCheckpoints}
                      >
                        <RefreshCw size={13} /> Refresh recovery copies
                      </button>
                      {checkpoints
                        .slice()
                        .reverse()
                        .map((item) => (
                          <button
                            key={item.id}
                            className="checkpoint"
                            disabled={snapshot.busy || !item.available}
                            onClick={() =>
                              tool("restore_checkpoint", {
                                checkpointId: `${item.kind}:${item.id}`,
                              })
                            }
                          >
                            <FileBox size={14} />
                            <span>
                              {item.label}
                              <small>
                                {new Date(item.createdAt).toLocaleString()}
                                {!item.available ? " · Unavailable" : ""}
                              </small>
                            </span>
                            <ChevronRight size={13} />
                          </button>
                        ))}
                    </>
                  ) : (
                    project.operations
                      .filter(
                        (o) =>
                          o.result.checkpointId &&
                          o.binding.sessionId === project.binding?.sessionId &&
                          (o.binding.documentId ===
                            project.binding?.documentId ||
                            (o.result.data as { documentId?: string })
                              ?.documentId === project.binding?.documentId),
                      )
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
                      ))
                  )}
                  {!cad?.capabilities.includes("list_checkpoints") &&
                    !project.operations.some((o) => o.result.checkpointId) && (
                      <p className="muted small">
                        Checkpoints appear after native operations create them.
                      </p>
                    )}
                  <div className="rule" />
                  <h3>
                    Observable activity <Terminal size={13} />
                  </h3>
                  {project.usage && (
                    <p className="small muted">
                      Latest turn: {project.usage.total.toLocaleString()} tokens
                      · input {project.usage.input.toLocaleString()} (
                      {project.usage.cachedInput.toLocaleString()} cached) ·
                      output {project.usage.output.toLocaleString()} (
                      {project.usage.reasoningOutput.toLocaleString()}{" "}
                      reasoning)
                    </p>
                  )}
                  <div
                    className={`activity-current ${snapshot.busy ? "active" : ""}`}
                  >
                    <span
                      className={snapshot.busy ? "working-orb" : "dot green"}
                      aria-hidden="true"
                    />
                    <p>
                      {latest?.type === "progress"
                        ? latest.message
                        : "Ready for your next instruction."}
                    </p>
                  </div>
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
            <span
              className={`dot ${snapshot.busy ? "amber busy-pulse" : "green"}`}
            />
            {snapshot.busy ? activityLabel : "Ready"}
          </span>
          <span>
            {latest?.type === "progress"
              ? latest.message
              : "Local-first CAD engineering workspace"}
          </span>
          <span>Native CAD is authoritative</span>
        </footer>
      </div>
      <Dialog.Root
        open={projectDialog !== null}
        onOpenChange={(open) => {
          if (!open) setProjectDialog(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog project-dialog">
            <Dialog.Title>
              {projectDialog?.id ? "Manage project" : "New engineering project"}
            </Dialog.Title>
            <Dialog.Description>
              Name the work you are doing. Archiving keeps its conversation,
              operation history and CAD files; restore it from Archived
              projects.
            </Dialog.Description>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void act(async () => {
                  const next = projectDialog?.id
                    ? await api.renameProject(projectDialog.id, projectName)
                    : await api.createProject(projectName);
                  setSnapshot(next);
                  setShowArchived(false);
                  setProjectDialog(null);
                });
              }}
            >
              <label>
                Project name
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  aria-label="Project name"
                />
              </label>
              <div className="project-dialog-actions">
                {projectDialog?.id && (
                  <button
                    type="button"
                    disabled={snapshot.busy}
                    onClick={() =>
                      act(async () => {
                        setSnapshot(
                          await api.archiveProject(
                            projectDialog.id!,
                            !projectDialog.archived,
                          ),
                        );
                        setProjectDialog(null);
                        setShowArchived(false);
                      })
                    }
                  >
                    <Archive size={14} />
                    {projectDialog.archived
                      ? "Restore project"
                      : "Archive project"}
                  </button>
                )}
                <button
                  type="submit"
                  className="primary"
                  disabled={snapshot.busy || !projectName.trim()}
                >
                  {projectDialog?.id ? "Save name" : "Create project"}
                </button>
                <Dialog.Close asChild>
                  <button type="button">Cancel</button>
                </Dialog.Close>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={settings} onOpenChange={setSettings}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog">
            <Dialog.Title>Workspace settings</Dialog.Title>
            <Dialog.Description>
              Preferences are local. AI providers and CAD sessions connect
              independently.
            </Dialog.Description>
            {snapshot.busy && (
              <p className="muted small">
                Settings unlock when the current task finishes.
              </p>
            )}
            <fieldset className="settings-fields" disabled={snapshot.busy}>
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
              <p className="muted small">
                Keep <code>codex</code> for automatic discovery of an installed
                native CLI or official OpenAI VS Code extension. An explicit
                path overrides discovery.
              </p>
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
            </fieldset>
            <p className="muted small">
              SOLIDWORKS supports native part modelling, embedded 3D viewing and
              planar face sketches. Right-click a face to reference it or draw
              instructions. Dictate uses Windows voice typing. Assembly viewing
              is read-only.
            </p>
            <Dialog.Close asChild>
              <button className="primary wide">Done</button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {attachmentPreview?.projectId === project.id && (
        <ModelAttachmentPreview
          key={attachmentPreview.assetId}
          api={api}
          projectId={project.id}
          assetId={attachmentPreview.assetId}
          close={() => setAttachmentPreview(undefined)}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
