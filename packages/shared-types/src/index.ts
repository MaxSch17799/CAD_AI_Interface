export const PROTOCOL_VERSION = "1.0" as const;
export type CadProgram = "freecad" | "solidworks";
export type PermissionMode = "ask" | "plan" | "automatic" | "advanced";
export type Operation =
  | "list_documents"
  | "get_model_state"
  | "get_selection"
  | "get_viewport"
  | "pick_face"
  | "inspect_reference"
  | "measure_references"
  | "sketch_face"
  | "get_assembly_structure"
  | "create_mounting_plate"
  | "set_plate_length"
  | "validate_plate"
  | "export_step"
  | "create_checkpoint"
  | "restore_checkpoint"
  | "build_part"
  | "modify_part"
  | "inspect_geometry"
  | "validate_model"
  | "save_native"
  | "list_project_parts"
  | "open_project_part"
  | "import_part"
  | "import_reference_step"
  | "save_project_part"
  | "list_checkpoints";
export interface CadDocument {
  id: string;
  name: string;
  path?: string;
  modified?: boolean;
  writable?: boolean;
  projectId?: string;
  modelId?: string;
  assetId?: string;
  kind?: "part" | "assembly" | "drawing";
}
export type Vec3 = [number, number, number];
export interface PlaneFrame {
  origin: Vec3;
  normal: Vec3;
  u: Vec3;
  v: Vec3;
}
export interface ViewFace {
  solidBodyCount?: number;
  id: string;
  bodyId: string;
  label: string;
  kind: string;
  areaMm2: number;
  positions: number[];
  normals?: number[];
  frame?: PlaneFrame;
  feature?: string;
}
export interface ViewEdge {
  id: string;
  bodyId: string;
  label: string;
  points: number[];
  lengthMm?: number;
}
export interface ViewBody {
  id: string;
  label: string;
  faceIds: string[];
  edgeIds: string[];
  component?: string;
}
export interface CadViewport {
  configuration?: string;
  detail?: "overview" | "detailed";
  snapshotId: string;
  documentId: string;
  updateStamp: number;
  readAt: string;
  units: "mm";
  bounds: { min: Vec3; max: Vec3 };
  faces: ViewFace[];
  edges: ViewEdge[];
  bodies: ViewBody[];
  triangleCount: number;
  source: string;
  warnings: string[];
}
export type FaceProfile =
  | { kind: "circle"; center: [number, number]; diameter: number }
  | { kind: "rectangle"; corner1: [number, number]; corner2: [number, number] };
export interface CadSession {
  id: string;
  program: CadProgram;
  label: string;
  installed: boolean;
  running: boolean;
  connected: boolean;
  ready: boolean;
  version?: string;
  capabilities: Operation[];
  documents: CadDocument[];
  detail: string;
  simulated?: boolean;
}
export interface CadBinding {
  sessionId: string;
  documentId: string;
}
export interface ToolRequest {
  operation: Operation;
  arguments: Record<string, unknown>;
  binding: CadBinding;
  taskId: string;
  projectId?: string;
  expectedUpdateStamp?: number;
  expectedConfiguration?: string;
}
export interface ToolResult {
  ok: boolean;
  data?: unknown;
  /** Transient vision inputs. Never persist in project history or logs. */
  images?: { imageUrl: string }[];
  error?: { code: string; message: string };
  checkpointId?: string;
}
export interface ProjectReference {
  id: string;
  name: string;
  kind: "image" | "pdf" | "step" | "zip";
  filename: string;
  bytes: number;
  sha256: string;
  createdAt: string;
  sourceUrl?: string;
  finalUrl?: string;
  archiveSource?: { assetId: string; sha256: string; entryPath: string };
  markupSource?: ViewportMarkupSource;
}
export interface ViewportMarkupSource {
  binding: CadBinding;
  snapshotId: string;
  updateStamp: number;
  configuration?: string;
  selection?: Record<string, unknown>;
  camera: { position: Vec3; target: Vec3; up: Vec3; fov: number };
  note: string;
  capturedAt: string;
}
export interface ViewportMarkupInput {
  snapshotId: string;
  reference?: string;
  pngDataUrl: string;
  camera: ViewportMarkupSource["camera"];
  note: string;
}
export interface CadAdapter {
  id: CadProgram;
  availableOperations?(): Operation[];
  probe(): Promise<CadSession[]>;
  execute(request: ToolRequest, signal?: AbortSignal): Promise<ToolResult>;
  dispose?(): Promise<void>;
}
export interface PlateParameters {
  length: number;
  width: number;
  thickness: number;
  holeDiameter: number;
  holeOffset: number;
  cornerRadius: number;
}
export const ACCEPTANCE_PLATE: PlateParameters = {
  length: 100,
  width: 80,
  thickness: 5,
  holeDiameter: 5.5,
  holeOffset: 10,
  cornerRadius: 5,
};
export interface ValidationCheck {
  requirement: string;
  status: "passed" | "failed" | "warning" | "not_evaluated" | "not_supported";
  measured?: number | string | boolean;
  expected?: number | string | boolean;
  tolerance?: number;
  method: string;
}
export interface ProviderModel {
  id: string;
  name: string;
  efforts: string[];
  defaultEffort?: string;
}
export interface ProviderStatus {
  id: string;
  name: string;
  executable?: string;
  installed: boolean;
  connected: boolean;
  authenticated: boolean;
  detail: string;
  version?: string;
  models: ProviderModel[];
  capabilities: string[];
}
export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
export interface AgentRequest {
  prompt: string;
  /** Explicitly attached immutable project images, transient at provider boundary. */
  images?: { imageUrl: string }[];
  cwd: string;
  model?: string;
  effort?: string;
  threadId?: string;
  context: string;
  initialContext?: string;
  tools: AgentTool[];
  signal?: AbortSignal;
  onStopping?: () => void;
}
export type AgentEvent =
  | { type: "context_reset" }
  | { type: "text"; delta: string }
  | { type: "progress"; message: string }
  | { type: "thread"; threadId: string }
  | {
      type: "usage";
      tokens: {
        input: number;
        cachedInput: number;
        output: number;
        reasoningOutput: number;
        total: number;
      };
    }
  | { type: "error"; message: string }
  | { type: "completed" };
export type ToolHandler = (
  name: string,
  args: Record<string, unknown>,
) => Promise<ToolResult>;
export interface AiProvider {
  id: string;
  probe(): Promise<ProviderStatus>;
  run(
    request: AgentRequest,
    onEvent: (event: AgentEvent) => void,
    executeTool: ToolHandler,
  ): Promise<void>;
  cancel(): Promise<void>;
  dispose(): Promise<void>;
}
export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  createdAt: string;
  attachments?: { assetId: string; name: string; sha256: string }[];
}
export interface Project {
  nativeDispatches?: Array<{
    id: string;
    taskId: string;
    operation: Operation;
    binding: CadBinding;
    startedAt: string;
    argumentsSha256: string;
    state: "dispatched" | "settled" | "unknown";
    modelId?: string;
    reviewedAt?: string;
    resolution?: "inspected" | "abandoned-new";
  }>;
  recoveryRequired?: {
    dispatchId: string;
    message: string;
    since: string;
    modelId?: string;
  };
  id: string;
  name: string;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
  binding?: CadBinding;
  threadId?: string;
  messages: Message[];
  requirements: string[];
  decisions: string[];
  operations: OperationRecord[];
  cloudAllowed: boolean;
  cadPlans?: CadPlan[];
  cadWorkflows?: CadWorkflow[];
  preferredCad?: CadProgram;
  targetModelId?: string;
  questions?: ProjectQuestion[];
  usage?: {
    input: number;
    cachedInput: number;
    output: number;
    reasoningOutput: number;
    total: number;
  };
}
export interface ProjectQuestion {
  id: string;
  question: string;
  details?: string;
  options: string[];
  allowOther: boolean;
  createdAt: string;
  status: "pending" | "answered" | "cancelled";
  answer?: string;
  answeredAt?: string;
  resumedAt?: string;
  action?: {
    kind: "peli-download";
    sourceUrl: string;
    downloadUrl: string;
    terms: string;
    termsSha256: string;
    name: string;
    state: "pending" | "dispatched" | "completed" | "failed";
    referenceId?: string;
    error?: string;
  };
}
export interface CadPlan {
  id: string;
  summary: string;
  operation: Operation;
  arguments: Record<string, unknown>;
  binding: CadBinding;
  createdAt: string;
  status:
    | "pending"
    | "executing"
    | "completed"
    | "declined"
    | "changes_requested"
    | "failed";
  feedback?: string;
  result?: ToolResult;
  expectedUpdateStamp?: number;
}
export interface CadIdentity {
  documentId: string;
  modelId: string;
  configuration: string;
  updateStamp: number;
}
export interface CadWorkflowSpec {
  summary: string;
  pauseBetweenStages: boolean;
  stages: Array<{
    title: string;
    operation: "build_part" | "modify_part";
    arguments: Record<string, unknown>;
    checks: {
      bodyCount: number;
      volumeMm3: { expected: number; tolerance: number };
      sizeMm?: { expected: Vec3; tolerance: number };
    };
  }>;
}
export interface CadWorkflow {
  id: string;
  spec: CadWorkflowSpec;
  binding: CadBinding;
  initialIdentity?: CadIdentity;
  sha256: string;
  createdAt: string;
  approvedSha256?: string;
  approvedAt?: string;
  status:
    | "pending"
    | "running"
    | "paused"
    | "completed"
    | "declined"
    | "changes_requested"
    | "failed"
    | "interrupted";
  feedback?: string;
  currentBinding?: CadBinding;
  lastVerified?: CadIdentity;
  error?: string;
  stages: Array<{
    status: "unstarted" | "running" | "verified" | "failed" | "interrupted";
    write?: ToolResult;
    checks?: ValidationCheck[];
    save?: ToolResult;
  }>;
}
export interface ApprovalDecision {
  allow: boolean;
  feedback?: string;
}
export interface OperationRecord {
  id: string;
  taskId: string;
  operation: Operation;
  binding: CadBinding;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  result: ToolResult;
}
export interface AppSettings {
  theme: "dark" | "light";
  mode: PermissionMode;
  model: string;
  effort: string;
  provider: string;
  freecadUrl: string;
  freecadToken: string;
  codexPath: string;
  alwaysOnTop: boolean;
  compact: boolean;
}
export interface Diagnostics {
  sessions: CadSession[];
  providers: ProviderStatus[];
  platform: string;
  appVersion: string;
  python: string;
  timestamp: string;
}
export interface Approval {
  id: string;
  operation: Operation;
  arguments: Record<string, unknown>;
  binding: CadBinding;
}
export interface AppSnapshot {
  projects: Project[];
  activeProjectId: string;
  settings: Omit<AppSettings, "freecadToken">;
  diagnostics: Diagnostics;
  busy: boolean;
  events: AppEvent[];
  approvals: Approval[];
  task?: {
    id: string;
    projectId: string;
    kind: "ai" | "cad" | "workspace";
    operation?: Operation;
    label: string;
    startedAt: string;
    stopping: boolean;
  };
}
export type AppEvent =
  | { type: "snapshot"; snapshot: AppSnapshot }
  | { type: "text"; projectId: string; delta: string }
  | { type: "progress"; message: string; timestamp: string; taskId?: string }
  | { type: "error"; message: string };
export interface DesktopApi {
  saveViewportMarkup(input: ViewportMarkupInput): Promise<ProjectReference>;
  openWindowsVoiceTyping(): Promise<void>;
  acknowledgeRecovery(mode?: "inspected" | "abandon-new"): Promise<void>;
  importWorkbook(): Promise<ToolResult>;
  answerQuestion(id: string, answer: string): Promise<void>;
  workbench(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  listReferences(projectId: string): Promise<ProjectReference[]>;
  attachReferences(projectId: string): Promise<ProjectReference[]>;
  previewReference(
    projectId: string,
    assetId: string,
    page?: number,
  ): Promise<ToolResult>;
  openReferenceSource(projectId: string, assetId: string): Promise<void>;
  snapshot(): Promise<AppSnapshot>;
  diagnose(): Promise<AppSnapshot>;
  launchCad(program: CadProgram): Promise<string>;
  createProject(name: string): Promise<AppSnapshot>;
  selectProject(id: string): Promise<AppSnapshot>;
  renameProject(id: string, name: string): Promise<AppSnapshot>;
  archiveProject(id: string, archived: boolean): Promise<AppSnapshot>;
  bind(binding: CadBinding): Promise<AppSnapshot>;
  settings(settings: Partial<AppSettings>): Promise<AppSnapshot>;
  send(prompt: string, attachments?: string[]): Promise<void>;
  cancel(): Promise<void>;
  runTool(
    operation: Operation,
    args: Record<string, unknown>,
  ): Promise<ToolResult>;
  approve(id: string, allow: boolean, feedback?: string): Promise<void>;
  clearGeometrySelection(): Promise<void>;
  reviewPlan(
    id: string,
    decision: "approve" | "decline" | "changes",
    feedback?: string,
  ): Promise<void>;
  reviewWorkflow(
    id: string,
    decision: "approve" | "continue" | "decline" | "changes",
    feedback?: string,
    expectedStage?: number,
  ): Promise<void>;
  onEvent(listener: (event: AppEvent) => void): () => void;
  openProjectFolder(): Promise<void>;
  installFreecadBridge(): Promise<string>;
}
