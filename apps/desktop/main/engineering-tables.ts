import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { ProjectWorkspace, digest } from "./project-workspace";
import { runCalculationWorker } from "./calculations";
import { extractArchive } from "./project-archive";
const importSource = String.raw`
const {parentPort,workerData}=require('node:worker_threads');
(async()=>{try{
 const ExcelJS=require(workerData.module),workbook=new ExcelJS.Workbook();
 parentPort.postMessage({ready:true});
 await workbook.xlsx.load(Buffer.from(workerData.bytes));
 const meta=workbook.getWorksheet('_CAD_Copilot'),sheets=workbook.worksheets.filter(s=>s!==meta);
 if(sheets.length!==1)throw Error('Import a workbook containing one data worksheet.');
 const sheet=sheets[0];
 if(sheet.rowCount>101||sheet.columnCount>26||sheet.rowCount*sheet.columnCount>1026)throw Error('Workbook exceeds the engineering table size limit.');
 if(meta){
   if(meta.getCell('A1').value!=='CAD Copilot engineering table v1'||meta.rowCount>40)throw Error('Invalid CAD table metadata.');
   let json='';for(let r=3;r<=meta.rowCount;r++){const chunk=meta.getCell(r,1).value;if(typeof chunk!=='string')throw Error('Invalid CAD table metadata chunk.');json+=chunk;if(json.length>1000000)throw Error('Table metadata exceeds 1 MB.');}
   if(require('node:crypto').createHash('sha256').update(json).digest('hex')!==meta.getCell('A2').value)throw Error('Table metadata checksum failed.');
   const saved=JSON.parse(json),t=saved.table;
   if(saved.format!=='engineering-table-v1'||!Array.isArray(t?.columns)||!Array.isArray(t?.rows)||t.columns.length>26||t.rows.length>100)throw Error('Invalid CAD table metadata dimensions.');
   const plain=v=>v&&typeof v==='object'?v.literal:v;
   // Excel omits trailing blank cells/rows, or retains formatting beyond the data.
   // Compare source values (including types), never display text or cached formula results.
   let outside=false;sheet.eachRow((row,r)=>row.eachCell((cell,c)=>{if((r>t.rows.length+1||c>t.columns.length)&&cell.value!=null)outside=true;}));
   const matches=!outside&&t.columns.every((c,i)=>sheet.getCell(1,i+1).value===c.label+(c.unit?' ['+c.unit+']':''))&&t.rows.every((row,r)=>Array.isArray(row)&&row.length===t.columns.length&&row.every((v,c)=>JSON.stringify(sheet.getCell(r+2,c+1).value??null)===JSON.stringify(plain(v)??null)));
   if(matches){parentPort.postMessage({ok:true,table:t,notice:'Recovered original formula/literal intent and unit/source metadata; recalculated without trusting cached results.'});return;}
 }
 const columns=Array.from({length:sheet.columnCount},(_,i)=>({label:sheet.getCell(1,i+1).text.slice(0,100)||String.fromCharCode(65+i)}));
 const rows=Array.from({length:Math.max(0,sheet.rowCount-1)},(_,r)=>columns.map((_,c)=>{
   const cell=sheet.getCell(r+2,c+1),v=cell.value;
   if(v==null)return null;
   if(typeof v==='number'||typeof v==='boolean')return v;
   if(typeof v==='string')return v.startsWith('=')?{literal:v}:v;
   if(typeof v==='object'&&'formula' in v){
     const formula=String(v.formula);
     if(/[!\[\]]/.test(formula))return '=UNSUPPORTED_IMPORTED('+formula+')';
     return '='+formula.replace(/\$/g,'').replace(/<>/g,'!=').replace(/(?<![<>=!])=(?!=)/g,'==').replace(/\b([A-Za-z])([1-9][0-9]*)\b/g,(_,col,row)=>Number(row)>1?col+(Number(row)-1):'HEADER_REFERENCE');
   }
   if(typeof v==='object'&&'sharedFormula' in v)return '=UNSUPPORTED_SHARED_FORMULA';
   return cell.text;
 }));
 parentPort.postMessage({ok:true,table:{columns,rows},notice:meta?'Visible worksheet changed; discarded old app metadata and imported current cells.':'Imported current worksheet; cached Excel formula results were discarded.'});
}catch(e){parentPort.postMessage({ok:false,error:String(e.message||e)});}})();`;
export const tableSchema = z
  .object({
    columns: z
      .array(
        z
          .object({
            label: z.string().min(1).max(100),
            unit: z.string().max(40).optional(),
            source: z.string().max(500).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(26),
    rows: z
      .array(
        z
          .array(
            z.union([
              z.number().finite(),
              z.boolean(),
              z.string().max(2000),
              z.object({ literal: z.string().max(2000) }).strict(),
              z.null(),
            ]),
          )
          .max(26),
      )
      .max(100),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      v.rows.some((r) => r.length !== v.columns.length) ||
      v.rows.length * v.columns.length > 1000
    )
      c.addIssue({
        code: "custom",
        message: "Rows must match columns, with at most 1,000 cells.",
      });
  });
export async function createTable(
  workspace: ProjectWorkspace,
  raw: unknown,
  title: string,
  signal?: AbortSignal,
  id?: string,
  expectedRevision?: number,
  sourceWorkbook?: {
    filename: string;
    originalName: string;
    sha256: string;
    bytes: number;
    notice: string;
  },
) {
  const table = tableSchema.parse(raw),
    evaluation = await runCalculationWorker({ table, variables: {} }, signal);
  signal?.throwIfAborted();
  const artifact = workspace.write(
    {
      title,
      kind: "json",
      content: JSON.stringify(
        {
          format: "engineering-table-v1",
          table,
          evaluation,
          sourceWorkbook,
          formulaPolicy:
            "Scalar arithmetic, unit literals/conversion, A1 references/ranges, SUM/MIN/MAX/AVERAGE and lazy IF comparisons within this table. Rows are 1-based data rows; headers are not cells. Strings starting = are formulas; {literal:text} explicitly preserves text. Unsupported formulas have no trusted cached value. Column units label values without implicit conversion.",
          evaluatedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    },
    id,
    expectedRevision,
  );
  return { artifact, table, evaluation };
}
export async function importWorkbook(
  workspace: ProjectWorkspace,
  bytes: Buffer,
  title: string,
  signal?: AbortSignal,
) {
  // XLSX is a ZIP: validate its complete expansion before ExcelJS sees it.
  await extractArchive(bytes, signal);
  signal?.throwIfAborted();
  const moduleRequire = createRequire(
    typeof __filename !== "undefined"
      ? __filename
      : join(process.cwd(), "package.json"),
  );
  const worker = new Worker(importSource, {
    eval: true,
    workerData: { bytes, module: moduleRequire.resolve("exceljs") },
    resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 2 },
  });
  const imported = await new Promise<{ table: unknown; notice: string }>(
    (resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, value?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        void worker.terminate();
        error
          ? reject(error)
          : resolve(value as { table: unknown; notice: string });
      };
      const abort = () => finish(new Error("Workbook import cancelled."));
      let timer = setTimeout(
        () =>
          finish(
            new Error("Workbook reader initialization exceeded 15 seconds."),
          ),
        15000,
      );
      worker.on("message", (v) => {
        if (settled) return;
        if (v.ready) {
          clearTimeout(timer);
          timer = setTimeout(
            () => finish(new Error("Workbook import exceeded five seconds.")),
            5000,
          );
          return;
        }
        v.ok
          ? finish(undefined, { table: v.table, notice: v.notice })
          : finish(new Error(v.error));
      });
      worker.once("error", (e) => finish(new Error(String(e))));
      worker.once("exit", () => finish(new Error("Workbook reader stopped.")));
      signal?.addEventListener("abort", abort, { once: true });
    },
  );
  const parsed = tableSchema.parse(imported.table),
    sha256 = digest(bytes),
    sourceFilename = `${randomUUID()}.xlsx`;
  parsed.columns.forEach((column, index) => {
    column.source ??= `Imported XLSX ${sha256}, column ${String.fromCharCode(65 + index)}; app data row 1 is workbook row 2.`;
  });
  signal?.throwIfAborted();
  writeFileSync(join(workspace.root, "downloads", sourceFilename), bytes, {
    flag: "wx",
    flush: true,
  });
  return createTable(workspace, parsed, title, signal, undefined, undefined, {
    filename: sourceFilename,
    originalName: title,
    sha256,
    bytes: bytes.length,
    notice: imported.notice,
  });
}
export async function exportWorkbook(workspace: ProjectWorkspace, id: string) {
  const { default: ExcelJS } = await import("exceljs");
  const { artifact, content } = workspace.read(id),
    saved = JSON.parse(content);
  if (saved.format !== "engineering-table-v1")
    throw new Error("Select an engineering table document.");
  const table = tableSchema.parse(saved.table),
    workbook = new ExcelJS.Workbook(),
    sheet = workbook.addWorksheet("Engineering table");
  sheet.addRow(
    table.columns.map((c) => c.label + (c.unit ? ` [${c.unit}]` : "")),
  );
  // Export formula text as text. Never trust a stale cached result or turn imported text into executable Excel formulas.
  for (const row of table.rows)
    sheet.addRow(
      row.map((cell) =>
        cell && typeof cell === "object" ? cell.literal : cell,
      ),
    );
  const meta = workbook.addWorksheet("_CAD_Copilot", { state: "veryHidden" }),
    json = JSON.stringify({ format: "engineering-table-v1", table });
  meta.getCell("A1").value = "CAD Copilot engineering table v1";
  meta.getCell("A2").value = digest(json);
  for (let offset = 0, row = 3; offset < json.length; offset += 30000, row++)
    meta.getCell(row, 1).value = json.slice(offset, offset + 30000);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((c) => (c.width = 24));
  const filename = `${artifact.id}.r${artifact.revision}.${randomUUID()}.xlsx`,
    path = join(workspace.root, "tables", filename);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  writeFileSync(path, bytes, { flag: "wx", flush: true });
  return {
    filename,
    path,
    sourceRevision: artifact.revision,
    notice:
      "Formula inputs are exported as text; calculated results remain in the versioned table record.",
  };
}
