// Export Excel (.xlsx) commun : historique des paiements (F-34) et commandes (F-55).
import ExcelJS from 'exceljs';

/**
 * @param {import('express').Response} res
 * @param {string} filename sans extension
 * @param {{ name: string, columns: { header: string, key: string, width?: number }[], rows: object[] }[]} sheets
 */
export async function sendWorkbook(res, filename, sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LaTchopLaLa';
  workbook.created = new Date();
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name);
    ws.columns = sheet.columns.map((c) => ({ width: 18, ...c }));
    ws.getRow(1).font = { bold: true };
    ws.addRows(sheet.rows);
  }
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}
