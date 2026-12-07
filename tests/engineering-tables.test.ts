import { it, expect } from "vitest";
import ExcelJS from "exceljs";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { ProjectWorkspace } from "../apps/desktop/main/project-workspace";
import {
  createTable,
  importWorkbook,
  exportWorkbook,
} from "../apps/desktop/main/engineering-tables";
import { calculate } from "../apps/desktop/main/calculations";
it("supports ranges, lazy conditions, explicit literal formulas and quantity conversion across XLSX round trips", async () => {
  const workspace = new ProjectWorkspace(
    mkdtempSync(join(tmpdir(), "table-roundtrip-")),
    randomUUID(),
  );
  const made = await createTable(
    workspace,
    {
      columns: [
        { label: "Input", unit: "mm", source: "Drawing p3" },
        { label: "Derived" },
        { label: "Literal" },
      ],
      rows: [
        [1, "=IF(A1>0, 5, B2)", { literal: "=1+2" }],
        [2, "=1/0", true],
        [3, "=SUM(A1:A3)", "=AVERAGE(A1:A3)"],
      ],
    },
    "Formula qualification",
  );
  expect(made.evaluation.cells[0][1].result).toBe("5");
  expect(made.evaluation.cells[0][2].result).toBe("=1+2");
  expect(made.evaluation.cells[2][1].result).toBe("6");
  expect(made.evaluation.cells[2][2].result).toBe("2");
  const output = await exportWorkbook(workspace, made.artifact.id),
    again = await importWorkbook(
      workspace,
      readFileSync(output.path),
      "Round trip",
    );
  expect(again.table.rows).toEqual(made.table.rows);
  expect(again.table.columns[0]!.unit).toBe("mm");
  expect(again.table.columns[0]!.source).toBe("Drawing p3");
  expect(again.evaluation.cells[0][1].result).toBe("5");
  expect(again.evaluation.cells[1][1].result).toBeUndefined();
  expect(
    (await calculate({ expression: "100 N / (100 mm^2) to MPa" })).result,
  ).toBe("1 MPa");
  await expect(calculate({ expression: "2 mm to s" })).rejects.toThrow();
}, 30000);
it("calculates dependent unit cells and reports cycles, external/range formulas and missing inputs", async () => {
  const workspace = new ProjectWorkspace(
    mkdtempSync(join(tmpdir(), "tables-")),
    randomUUID(),
  );
  const result = await createTable(
    workspace,
    {
      columns: [
        { label: "Width", unit: "mm", source: "Drawing p2" },
        { label: "Height" },
        { label: "Area" },
      ],
      rows: [
        ["5 mm", "10 mm", "=A1*B1"],
        ["=B2", "=A2", "=A99"],
        [1, 2, "=SUM(A1:B1)"],
      ],
    },
    "Dimensions",
  );
  expect(result.evaluation.cells[0][2].result).toMatch(/50.*mm\^2/);
  expect(
    result.evaluation.cells[1].every(
      (c: any) => c.status === "unsupported_or_error",
    ),
  ).toBe(true);
  expect(result.evaluation.cells[2][2].result).toBe("15 mm");
  const output = await exportWorkbook(workspace, result.artifact.id),
    book = new ExcelJS.Workbook();
  await book.xlsx.load(readFileSync(output.path) as any);
  expect(book.worksheets[0]!.getCell("C2").value).toBe("=A1*B1");
  expect(workspace.read(result.artifact.id).artifact.revision).toBe(1);
}, 45000);
it("imports one bounded worksheet, translates data rows and ignores cached formula values", async () => {
  const workspace = new ProjectWorkspace(
      mkdtempSync(join(tmpdir(), "tables-import-")),
      randomUUID(),
    ),
    book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Input");
  sheet.addRow(["Width", "Height", "Area"]);
  sheet.addRow([3, 4, { formula: "A2*B2", result: 999 }]);
  sheet.addRow([1, 2, { formula: "SUM(A2:B2)", result: 999 }]);
  sheet.addRow([1, 2, { formula: "XLOOKUP(A2,A2,B2)", result: 999 }]);
  const result = await importWorkbook(
    workspace,
    Buffer.from(await book.xlsx.writeBuffer()),
    "Imported",
  );
  expect(result.table.rows[0]![2]).toBe("=A1*B1");
  expect(result.evaluation.cells[0][2].result).toBe("12");
  expect(result.evaluation.cells[1][2].result).toBe("7");
  expect(result.evaluation.cells[2][2].result).toBeUndefined();
  book.addWorksheet("Other");
  await expect(
    importWorkbook(
      workspace,
      Buffer.from(await book.xlsx.writeBuffer()),
      "Multiple",
    ),
  ).rejects.toThrow(/one.*worksheet/);
}, 45000);
it("retains blank tails and source types while visible XLSX edits invalidate old metadata", async () => {
  const workspace = new ProjectWorkspace(
    mkdtempSync(join(tmpdir(), "table-blank-tails-")),
    randomUUID(),
  );
  const made = await createTable(
    workspace,
    {
      columns: [{ label: "Input", unit: "mm" }, { label: "Blank" }],
      rows: [
        ["=1+1", null],
        [{ literal: "=1+1" }, null],
        [2, null],
        ["2", null],
        [false, null],
        [0, null],
        [null, null],
      ],
    },
    "Blank tails",
  );
  const output = await exportWorkbook(workspace, made.artifact.id),
    book = new ExcelJS.Workbook();
  await book.xlsx.load(readFileSync(output.path) as any);
  (
    book.getWorksheet("_CAD_Copilot")! as unknown as { orderNo: number }
  ).orderNo = 0;
  const unchanged = await importWorkbook(
    workspace,
    Buffer.from(await book.xlsx.writeBuffer()),
    "Unchanged blank tails",
  );
  expect(unchanged.table.rows).toEqual(made.table.rows);
  expect(unchanged.table.columns[0]!.unit).toBe("mm");
  const sheet = book.getWorksheet("Engineering table")!;
  sheet.getCell("A2").value = { formula: "1+1", result: 999 };
  sheet.getCell("A4").value = "2";
  sheet.getCell("A5").value = 2;
  sheet.getCell("A9").value = "Appended";
  const edited = await importWorkbook(
    workspace,
    Buffer.from(await book.xlsx.writeBuffer()),
    "Edited",
  );
  expect(edited.table.rows[0]![0]).toBe("=1+1");
  expect(edited.evaluation.cells[0][0].result).toBe("2");
  expect(edited.table.rows[1]![0]).toEqual({ literal: "=1+1" });
  expect(edited.table.rows[2]![0]).toBe("2");
  expect(edited.table.rows[3]![0]).toBe(2);
  expect(edited.table.rows[4]![0]).toBe(false);
  expect(edited.table.rows[5]![0]).toBe(0);
  expect(edited.table.rows[7]![0]).toBe("Appended");
  expect(edited.table.columns[0]!.unit).toBeUndefined();
}, 30000);
