import * as XLSX from 'xlsx';

export function exportRowsToExcel(rows = [], fileName = 'export.xlsx', sheetName = 'Data') {
  const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Info: 'No records available' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, String(sheetName || 'Data').slice(0, 31));
  const outName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, outName);
}
