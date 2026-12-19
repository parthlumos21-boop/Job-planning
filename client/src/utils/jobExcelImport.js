import * as XLSX from 'xlsx';

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function cleanCell(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function normHeader(val) {
  return cleanCell(val).toLowerCase().replace(/[._:\-\s]+/g, '');
}

function isSummaryRow(jobNoText, panelText) {
  const combined = `${jobNoText} ${panelText}`.toLowerCase();
  return (
    combined.includes('total qty') ||
    combined.includes('total quantity') ||
    combined.includes('grand total') ||
    /^total$/i.test(panelText.trim()) ||
    /^total$/i.test(jobNoText.trim())
  );
}

/**
 * Generates and downloads a fixed-format .xlsx template matching:
 * Job No. | Name of Panel | Qty.
 * with a project/customer banner row and Total Qty summary row.
 */
export function downloadFixedJobTemplate() {
  const rows = [
    ['Job No.', 'Name of Panel', 'Qty.'],
    ['Sample Customer / Project Name', '', ''],
    ['RA101/0406/01', 'Main Distribution panel for 4000KVA TR', 1],
    ['RA102/0406/01', '600KVAR APFCR Panel', 0],
    ['RA103/0406/01', '300KVAR Fix Capacitor Bank Panel x 2Nos.', 1],
    ['', 'Total Qty', 2],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 48 }, { wch: 10 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jobs Template');
  XLSX.writeFile(wb, 'Job_Planning_Fixed_Template.xlsx');
}

/**
 * Parses an uploaded .xlsx or .xls file using the fixed 3-column format:
 *   Job No. | Name of Panel | Qty.
 * Handles project/customer banner rows and Total Qty footer rows automatically.
 */
export async function parseFixedJobExcel(file) {
  if (!file) {
    throw new Error('No file selected.');
  }
  const lowerName = String(file.name || '').toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    throw new Error('Unsupported file format. Please upload a .xlsx, .xls, or .pdf file.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File size exceeds the 10 MB limit.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames?.[0];
  if (!firstSheetName) {
    throw new Error('The uploaded Excel file has no sheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });

  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new Error('The uploaded Excel sheet is empty.');
  }

  // Locate header row containing Job No., Name of Panel, Qty.
  let headerRowIdx = -1;
  let colJobNo = 0;
  let colPanel = 1;
  let colQty = 2;

  for (let i = 0; i < Math.min(matrix.length, 15); i += 1) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const normalized = row.map(normHeader);
    const jIdx = normalized.findIndex((h) => h === 'jobno' || h === 'jobnumber' || h.startsWith('jobno'));
    const pIdx = normalized.findIndex((h) => h.includes('nameofpanel') || h.includes('panelname') || h === 'panel');
    const qIdx = normalized.findIndex((h) => h === 'qty' || h === 'quantity' || h.startsWith('qty'));

    if (jIdx !== -1 && pIdx !== -1) {
      headerRowIdx = i;
      colJobNo = jIdx;
      colPanel = pIdx;
      colQty = qIdx !== -1 ? qIdx : pIdx + 1;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Invalid Excel format. Expected columns: "Job No.", "Name of Panel", and "Qty.".'
    );
  }

  let currentProject = '';
  let footerTotalQty = null;
  const records = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const jobNoText = cleanCell(row[colJobNo]);
    const panelText = cleanCell(row[colPanel]);
    const rawQty = row[colQty];
    const qtyText = cleanCell(rawQty);

    if (!jobNoText && !panelText && !qtyText) continue;

    // Footer summary row (e.g., Total Qty | 22)
    if (isSummaryRow(jobNoText, panelText)) {
      const parsedFooter = Number(String(qtyText).replace(/[^\d.-]/g, ''));
      if (Number.isFinite(parsedFooter)) {
        footerTotalQty = parsedFooter;
      }
      continue;
    }

    // Project / Customer banner row (text only in col 1, blank panel & qty)
    if (jobNoText && !panelText && !qtyText) {
      currentProject = jobNoText;
      continue;
    }

    const parsedQty = qtyText === '' ? 1 : Number(String(qtyText).replace(/[^\d.-]/g, ''));
    const qty = Number.isFinite(parsedQty) ? Math.max(0, parsedQty) : 0;

    records.push({
      id: `row-${r}-${jobNoText || records.length}`,
      selected: qty > 0,
      jobNo: jobNoText,
      panelName: panelText,
      qty,
      projectName: currentProject,
      customerName: currentProject,
    });
  }

  if (records.length === 0) {
    throw new Error('No job rows found below the header row.');
  }

  const computedTotalQty = records.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

  return {
    fileName: file.name,
    fileSize: file.size,
    sheetName: firstSheetName,
    projectName: currentProject || records.find((r) => r.projectName)?.projectName || '',
    records,
    computedTotalQty,
    footerTotalQty,
  };
}

export function formatFileSize(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}
