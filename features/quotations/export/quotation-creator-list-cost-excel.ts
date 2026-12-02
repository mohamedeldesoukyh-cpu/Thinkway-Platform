import { Workbook } from "exceljs";
import sharp from "sharp";
import { neutralizeSpreadsheetFormula } from "@/lib/security/csv-formula";
import type { QuotationDetail } from "../types";
import type { QuotationDocument } from "./quotation-document";

type CostLine = { creator: string; description: string; currency: string; cost: number | null; photo: string | null };

/** Use the application's Excel export engine; numeric costs stay editable and sortable. */
export async function buildCreatorListCostExcel(doc: QuotationDocument, detail: QuotationDetail): Promise<Buffer> {
  if (doc.audience !== "internal") throw new Error("Creator list cost requires an internal quotation document.");
  const items = new Map(detail.items.map(item => [item.id, item]));
  const lines: CostLine[] = [];
  const groups = [...doc.creatorGroups, ...(doc.otherServiceRows ?? []).map(row => ({ creator: row.creator || "Other service", handle: "", avatarUrl: null, itemIds: [], rows: [row] }))];
  for (const group of groups) {
    group.rows.forEach((row, index) => {
      const item = items.get(row.itemId ?? group.itemIds?.[index] ?? "");
      const description = `${row.option}\n${row.serviceDescription || row.deliverables}${row.isCollapsePackageFollower ? "\nIncluded in shared package" : ""}`;
      const wrapped = description.replace(/\r/g, "").split("\n").flatMap(line => line.match(/.{1,55}(?:\s|$)|.{1,55}/gu) ?? [""]);
      for (let offset = 0; offset < wrapped.length; offset += 20) {
        lines.push({ creator: `${group.creator}${group.handle ? `\n${group.handle}` : ""}`, description: `${offset ? "Continued\n" : ""}${wrapped.slice(offset, offset + 20).join("\n")}`,
          currency: item?.cost_currency ?? row.currency, cost: offset || row.isCollapsePackageFollower || !Number.isFinite(item?.cost) ? null : item!.cost,
          photo: offset ? null : group.avatarUrl });
      }
    });
  }
  const currencies = [...new Set(lines.map(line => line.currency))].sort();
  const workbook = new Workbook();
  workbook.creator = "Thinkway";
  workbook.calcProperties.fullCalcOnLoad = true;
  const sheet = workbook.addWorksheet("Creator list cost");
  [12, 30, 64, 12, 23].forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
  const title = (row: number, value: string, size: number, fill?: string) => {
    sheet.mergeCells(row, 1, row, 5);
    const cell = sheet.getCell(row, 1);
    cell.value = neutralizeSpreadsheetFormula(value);
    cell.font = { name: "Calibri", size, bold: row === 1, color: { argb: fill ? "FFFFFFFF" : "FF080642" } };
    cell.alignment = { vertical: "middle", wrapText: true };
    if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    sheet.getRow(row).height = row === 1 ? 32 : 27;
  };
  title(1, "THINKWAY  |  Creator list cost", 18, "FF080642");
  title(2, doc.name, 13);
  title(3, `${doc.serial}  |  ${doc.issueDateLabel}  |  ${doc.version}`, 10);
  title(4, "INTERNAL USE ONLY. Agreed costs for selected services. Totals are separate for each currency.", 10);
  sheet.getCell('D6').value = "Currency";
  sheet.getCell('E6').value = "Total internal cost";
  const headerRow = 9 + currencies.length;
  const start = headerRow + 1;
  const end = headerRow + lines.length;
  const headers = ["Photo", "Creator", "Deliverables", "Currency", "Agreed internal cost"];
  sheet.getRow(headerRow).values = headers;
  sheet.getRow(headerRow).height = 30;
  for (const row of [6, headerRow]) sheet.getRow(row).eachCell(cell => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF080642" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  const moneyFormat = '#,##0.00;[Red](#,##0.00);0.00';
  currencies.forEach((currency, index) => {
    const row = 7 + index;
    sheet.getCell(row, 4).value = neutralizeSpreadsheetFormula(currency);
    sheet.getCell(row, 5).value = { formula: `SUMIFS(E${start}:E${end},D${start}:D${end},D${row})`, result: lines.filter(line => line.currency === currency).reduce((sum, line) => sum + (line.cost ?? 0), 0) };
    sheet.getCell(row, 5).numFmt = moneyFormat;
    for (const col of [4,5]) {
      sheet.getCell(row,col).font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF080642" } };
      sheet.getCell(row,col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0EEF9" } };
    }
    sheet.getRow(row).height = 22;
  });
  const photos = new Map<string, number>();
  for (const [index, line] of lines.entries()) {
    const row = sheet.getRow(start + index);
    row.values = ["", neutralizeSpreadsheetFormula(line.creator), neutralizeSpreadsheetFormula(line.description), neutralizeSpreadsheetFormula(line.currency), line.cost];
    row.height = Math.max(68, (line.description.split("\n").length + 1) * 14, Math.ceil(line.creator.length / 28) * 14 + 14);
    for (let col = 1; col <= 5; col++) {
      const cell = row.getCell(col);
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF080642" }, bold: col === 5 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: index % 2 ? "FFF5F4FA" : "FFFFFFFF" } };
      cell.border = { bottom: { style: "hair", color: { argb: "FFDAD7E8" } } };
      cell.alignment = { vertical: "middle", horizontal: col === 5 ? "right" : "left", wrapText: true };
    }
    row.getCell(5).numFmt = moneyFormat;
    if (line.photo?.startsWith("data:image/")) {
      try {
        let id = photos.get(line.photo);
        if (id === undefined) {
          const buffer = await sharp(Buffer.from(line.photo.split(",")[1], "base64")).resize(80,80,{fit:"cover"}).png().toBuffer();
          id = workbook.addImage({ base64: `data:image/png;base64,${buffer.toString("base64")}`, extension: "png" });
          photos.set(line.photo, id);
        }
        sheet.addImage(id, { tl: { col: .1, row: start + index - 1 + .05 }, ext: { width: 72, height: 72 }, editAs: "oneCell" });
      } catch { row.getCell(1).value = "No photo"; }
    } else if (!line.description.startsWith("Continued")) row.getCell(1).value = "No photo";
  }
  if (lines.length) sheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: end, column: 5 } };
  sheet.views = [{ state: "frozen", ySplit: headerRow, xSplit: 2, showGridLines: false, zoomScale: 85 }];
  sheet.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    printTitlesRow: `${headerRow}:${headerRow}`, printArea: `A1:E${Math.max(headerRow,end)}`, margins: { left: .25, right: .25, top: .35, bottom: .35, header: .15, footer: .15 } };
  sheet.headerFooter.oddFooter = "&LINTERNAL USE ONLY&C" + doc.serial.replace(/&/g,"&&") + "&RPage &P of &N";
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
