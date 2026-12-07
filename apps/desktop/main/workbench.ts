import { z } from "zod";
import { ProjectWorkspace, artifactInput } from "./project-workspace";
import { calculate, calculationInput } from "./calculations";
import { createTable, tableSchema, exportWorkbook } from "./engineering-tables";
import type { AgentTool, ToolResult } from "../../../packages/shared-types/src";
export const questionInput = z
  .object({
    question: z.string().trim().min(1).max(1000),
    details: z.string().max(12000).optional(),
    options: z
      .array(z.string().trim().min(1).max(120))
      .min(2)
      .max(6)
      .default(["Yes", "No"]),
    allowOther: z.boolean().default(true),
  })
  .strict();
const schemas = {
  list_project_documents: z.object({}).strict(),
  read_project_document: z.object({ id: z.string().uuid() }).strict(),
  write_project_document: artifactInput
    .extend({
      id: z.string().uuid().optional(),
      expectedRevision: z.number().int().positive().optional(),
    })
    .superRefine((v, c) => {
      if (Boolean(v.id) !== Boolean(v.expectedRevision))
        c.addIssue({
          code: "custom",
          message: "Updates require both id and expectedRevision.",
        });
    }),
  calculate: calculationInput.extend({
    title: z.string().trim().min(1).max(160).optional(),
  }),
  request_decision: questionInput,
  download_agreement_reference: z
    .object({
      sourceUrl: z.string().url().max(4096),
      downloadUrl: z.string().url().max(4096),
      name: z.string().trim().min(1).max(160).optional(),
    })
    .strict(),
  create_engineering_table: z
    .object({
      title: z.string().trim().min(1).max(160),
      table: tableSchema,
      id: z.string().uuid().optional(),
      expectedRevision: z.number().int().positive().optional(),
    })
    .strict()
    .superRefine((v, c) => {
      if (Boolean(v.id) !== Boolean(v.expectedRevision))
        c.addIssue({
          code: "custom",
          message: "Updates require id and expectedRevision.",
        });
    }),
  export_engineering_table: z.object({ id: z.string().uuid() }).strict(),
  import_reference_table: z
    .object({
      assetId: z.string().uuid(),
      title: z.string().trim().min(1).max(160),
    })
    .strict(),
};
const descriptions: Record<keyof typeof schemas, string> = {
  list_project_documents:
    "List revisioned project notes, specifications, calculations and CSV engineering tables. Works without a CAD target.",
  read_project_document:
    "Read a project text document by ID, including current revision and hash. No arbitrary filesystem access.",
  write_project_document:
    "Create or update a bounded project Markdown, JSON or CSV document. For updates first read its id and expectedRevision. JSON must parse. Preserve dimension sources and assumptions. This is not permission to change native CAD.",
  calculate:
    "Evaluate scalar arithmetic and physical units in a bounded isolated worker; persist expression, inputs and result as a calculation record. Functions: abs sqrt sin cos tan asin acos atan atan2 log log10 exp min max round floor ceil. Variables are finite numbers or scalar unit expressions (e.g. '5 mm'). No assignments, code, matrices or filesystem. Check engineering assumptions independently.",
  request_decision:
    "Ask a concrete question and display persistent chat buttons (Yes/No, choices, or changes/free text). Include exact agreement text, source URL and intended action in details if relevant. Wait for the answer. An answer only records the stated decision: it does not grant CAD approval, credentials, or bypass a download gate. Do not ask prose-only approval questions.",
  download_agreement_reference:
    "Download one file listed by Pelican's manufacturer CAD-download page, after a host-generated card captures the COMPLETE actual agreement, source, terms hash and exact file. Pass the manufacturer downloads sourceUrl and a listed downloadUrl. Pauses for Accept and download / Decline / Request changes; rechecks terms before retrieval. Supports only the qualified Pelican checkbox workflow, not generic forms, accounts or anti-bot challenges. Never substitute request_decision as a download authorization.",
  create_engineering_table:
    "Create/recalculate a persistent engineering table (max 1,000 cells). Columns have label, optional unit and source. Cells contain numbers, booleans, text, unit expressions, null or =formulas; {literal:text} preserves explicit text starting =. A1 references address DATA rows, not headers. Supports scalar arithmetic, unit conversion with to, A1:B3 ranges, SUM/MIN/MAX/AVERAGE, lazy IF comparisons and listed calculation functions. No macros or external links. Cycles, unsupported formulas and missing inputs are explicit errors, never trusted cached values. Column unit is a label, not implicit conversion. Read current id/expectedRevision before updating.",
  export_engineering_table:
    "Export a versioned engineering table to a project-local XLSX. Formula inputs stay text; no Excel code or macros are generated. Returns the immutable output path and source revision.",
  import_reference_table:
    "Import a downloaded XLSX (ZIP assetId) as one bounded engineering worksheet. Header row becomes column labels; data rows start at A1 in the app. Same-sheet arithmetic formulas are translated and recalculated; external links, ranges and unsupported Excel formulas remain explicit errors and cached values are discarded. No macros execute.",
};
export const workbenchTools: AgentTool[] = Object.entries(schemas).map(
  ([name, schema]) => ({
    name,
    description: descriptions[name as keyof typeof schemas],
    inputSchema: z.toJSONSchema(schema),
  }),
);
export const isWorkbenchTool = (name: string) => Object.hasOwn(schemas, name);
export function parseWorkbenchArgs(name: string, raw: unknown) {
  if (!isWorkbenchTool(name)) throw new Error("Unknown workbench tool.");
  return schemas[name as keyof typeof schemas].parse(raw) as Record<
    string,
    unknown
  >;
}
export async function executeWorkbench(
  workspace: ProjectWorkspace,
  name: string,
  raw: unknown,
  signal?: AbortSignal,
): Promise<ToolResult> {
  try {
    signal?.throwIfAborted();
    if (!isWorkbenchTool(name) || name === "request_decision")
      throw new Error("Unavailable workspace operation.");
    const args = schemas[name as keyof typeof schemas].parse(raw) as any;
    if (name === "list_project_documents")
      return { ok: true, data: { documents: workspace.list() } };
    if (name === "read_project_document")
      return { ok: true, data: workspace.read(args.id) };
    if (name === "write_project_document") {
      const { id, expectedRevision, ...input } = args;
      return {
        ok: true,
        data: { artifact: workspace.write(input, id, expectedRevision) },
      };
    }
    if (name === "create_engineering_table")
      return {
        ok: true,
        data: await createTable(
          workspace,
          args.table,
          args.title,
          signal,
          args.id,
          args.expectedRevision,
        ),
      };
    if (name === "export_engineering_table")
      return { ok: true, data: await exportWorkbook(workspace, args.id) };
    const { title, ...input } = args,
      result = await calculate(input, signal);
    signal?.throwIfAborted();
    const artifact = workspace.write({
      kind: "json",
      title: title ?? "Engineering calculation",
      content: JSON.stringify(
        {
          input,
          result,
          method: "mathjs scalar/unit worker",
          createdAt: new Date().toISOString(),
          qualification:
            "Calculated result; engineering assumptions require review.",
        },
        null,
        2,
      ),
    });
    return { ok: true, data: { ...result, artifact } };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "WORKBENCH_ERROR",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
