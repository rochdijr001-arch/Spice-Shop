// Excel / CSV files in the browser. The libraries are loaded only when a file is
// read or written, so the till does not get heavier.
import type { Cell } from "./import";
import { parseCsv } from "./import";

/** First sheet of an .xlsx file, or a .csv file, as rows of cells. */
export async function readSpreadsheet(file: File): Promise<Cell[][]> {
  if (/\.(csv|txt)$/i.test(file.name) || file.type === "text/csv")
    return parseCsv(await file.text());
  try {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as Cell[][];
  } catch {
    throw new Error("FILE_UNREADABLE");
  }
}

export interface SheetSpec {
  sheet: string;
  /** First row = column titles (written in bold). */
  rows: Cell[][];
  widths?: number[];
  rightToLeft?: boolean;
}

/** Downloads an .xlsx workbook with one tab per sheet. */
export async function downloadXlsx(fileName: string, sheets: SheetSpec[]): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  await writeXlsxFile(
    sheets.map((s) => ({
      // Excel limits sheet names to 31 characters without : \ / ? * [ ]
      sheet: s.sheet.replace(/[:/?*[\]]/g, " ").slice(0, 31),
      data: s.rows.map((row, i) =>
        row.map((value) =>
          value === null || value === undefined
            ? null
            : i === 0
              ? { value: String(value), fontWeight: "bold" as const }
              : value,
        ),
      ),
      ...(s.widths ? { columns: s.widths.map((width) => ({ width })) } : {}),
      ...(s.rightToLeft ? { rightToLeft: true } : {}),
    })),
  ).toFile(fileName);
}
