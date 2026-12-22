import { csvGrid, MAX_FILE_BYTES, parseWorkbook, type Grid, type ParsedFile } from "@/domain/import/b3";

// Reads the files the person picked, in the browser: the spreadsheet library loads only when a file arrives.

/** What the file input accepts. */
export const IMPORT_ACCEPT = ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const extension = (name: string) => name.toLowerCase().split(".").pop() ?? "";

/** The sheets of an .xlsx, each as a grid of cells. */
async function xlsxSheets(file: Blob): Promise<Grid[]> {
  const { default: readXlsxFile } = await import("read-excel-file/universal-single-thread");
  return (await readXlsxFile(file)).map((s) => s.data);
}

/** One file read into rows. Throws an Error whose message is for the person. */
export async function readImportFile(file: File): Promise<ParsedFile> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: o arquivo passa de 10 MB.`);
  const ext = extension(file.name);
  let sheets: Grid[];
  if (ext === "xlsx") {
    try {
      sheets = await xlsxSheets(file);
    } catch {
      throw new Error(`${file.name}: não foi possível abrir a planilha.`);
    }
  } else if (ext === "csv" || ext === "txt") sheets = [csvGrid(await file.text())];
  else if (ext === "xls") throw new Error(`${file.name}: abra no Excel e salve como .xlsx.`);
  else throw new Error(`${file.name}: envie um arquivo .xlsx ou .csv.`);
  const parsed = parseWorkbook(file.name, sheets);
  if (!parsed) throw new Error(`${file.name}: não parece um extrato de Movimentação, Negociação ou Posição da B3, nem um CSV com data, ticker, tipo, quantidade, preço e total.`);
  if (!parsed.rows.length && !parsed.positions.length) throw new Error(`${file.name}: nenhuma linha com data e valores.`);
  return parsed;
}
