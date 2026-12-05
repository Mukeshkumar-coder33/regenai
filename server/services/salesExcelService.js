import ExcelJS from 'exceljs';
import { getMonthName } from './salesService.js';

function styleHeaderRow(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF14532D' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

function autoFitColumns(sheet, minWidth = 14, maxWidth = 42) {
  sheet.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell({ includeEmpty: true }, (cell) => {
      const val = cell.value == null ? '' : String(cell.value);
      const lineMax = val
        .split('\n')
        .reduce((m, part) => Math.max(m, part.length), 0);
      if (lineMax + 4 > maxLen) maxLen = lineMax + 4;
    });
    col.width = Math.min(maxWidth, Math.max(minWidth, maxLen));
  });
}

/**
 * Generates a two-worksheet ExcelJS workbook buffer for Company Sales Reports:
 * - Worksheet 1: Sales Summary (Employee totals + Monthly product totals when available)
 * - Worksheet 2: Detailed Sales (sorted chronologically by salesDate asc, employeeName asc, createdAt asc)
 */
export async function buildSalesExcelBuffer({
  companyName,
  periodLabel,
  employeeLabel = '',
  employeeSummary = [],
  monthlySummary = [],
  entries = [],
  summary = { totalEntries: 0, totalProducts: 0 },
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ReGen Workforce Management';
  workbook.created = new Date();

  const sortedEntries = [...entries].sort((a, b) => {
    const dCmp = String(a.salesDate || '').localeCompare(String(b.salesDate || ''));
    if (dCmp !== 0) return dCmp;
    const eCmp = String(a.employeeName || a.employeeId || '').localeCompare(
      String(b.employeeName || b.employeeId || '')
    );
    if (eCmp !== 0) return eCmp;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });

  // ---------------------------------------------------------------------------
  // Worksheet 1: Sales Summary
  // ---------------------------------------------------------------------------
  const summarySheet = workbook.addWorksheet('Sales Summary', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  summarySheet.mergeCells('A1:E1');
  summarySheet.getCell('A1').value = `${companyName || 'ReGen'} — Sales Summary Report`;
  summarySheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  summarySheet.getRow(1).height = 24;

  summarySheet.mergeCells('A2:E2');
  const scopeMeta = employeeLabel ? ` • Employee: ${employeeLabel}` : ' • All Employees';
  summarySheet.getCell('A2').value = `Period: ${periodLabel}${scopeMeta} • Generated: ${new Date().toISOString().slice(0, 10)}`;
  summarySheet.getCell('A2').font = { size: 10, color: { argb: 'FF475569' } };
  summarySheet.getRow(2).height = 18;

  summarySheet.addRow([]);
  const sHeader = summarySheet.addRow([
    'Employee Name',
    'Employee ID',
    'Number of Sales Entries',
    'Total Products Sold',
    'Total Price',
  ]);
  styleHeaderRow(sHeader);

  employeeSummary.forEach((emp, idx) => {
    const r = summarySheet.addRow([
      emp.employeeName,
      emp.employeeId,
      Number(emp.totalEntries || 0),
      Number(emp.totalProducts || 0),
      Number(emp.totalPrice || 0),
    ]);
    r.getCell(3).numFmt = '#,##0';
    r.getCell(4).numFmt = '#,##0';
    r.getCell(5).numFmt = '#,##0.00';
    if (idx % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    }
  });

  const sTotal = summarySheet.addRow([
    'TOTAL',
    `${employeeSummary.length} Employee(s)`,
    Number(summary.totalEntries || 0),
    Number(summary.totalProducts || 0),
    Number(summary.totalPrice || 0),
  ]);
  sTotal.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    cell.border = { top: { style: 'medium', color: { argb: 'FF14532D' } } };
  });
  sTotal.getCell(3).numFmt = '#,##0';
  sTotal.getCell(4).numFmt = '#,##0';
  sTotal.getCell(5).numFmt = '#,##0.00';

  if (monthlySummary.length > 0) {
    summarySheet.addRow([]);
    const mTitleRow = summarySheet.addRow(['Monthly Product Totals']);
    mTitleRow.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };

    const mHeader = summarySheet.addRow([
      'Month',
      'Period Key',
      'Number of Sales Entries',
      'Total Products Sold',
      'Total Price',
    ]);
    styleHeaderRow(mHeader);

    monthlySummary.forEach((m, idx) => {
      const r = summarySheet.addRow([
        m.monthLabel || m.yearMonth,
        m.yearMonth,
        Number(m.totalEntries || 0),
        Number(m.totalProducts || 0),
        Number(m.totalPrice || 0),
      ]);
      r.getCell(3).numFmt = '#,##0';
      r.getCell(4).numFmt = '#,##0';
      r.getCell(5).numFmt = '#,##0.00';
      if (idx % 2 === 1) {
        r.eachCell((c) => {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        });
      }
    });
  }

  summarySheet.autoFilter = 'A4:E4';
  autoFitColumns(summarySheet);

  // ---------------------------------------------------------------------------
  // Worksheet 2: Detailed Sales
  // ---------------------------------------------------------------------------
  const detailSheet = workbook.addWorksheet('Detailed Sales', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  detailSheet.mergeCells('A1:J1');
  detailSheet.getCell('A1').value = `${companyName || 'ReGen'} — Detailed Sales Records`;
  detailSheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  detailSheet.getRow(1).height = 24;

  detailSheet.mergeCells('A2:J2');
  detailSheet.getCell('A2').value = `Period: ${periodLabel}${scopeMeta} • Total Entries: ${sortedEntries.length}`;
  detailSheet.getCell('A2').font = { size: 10, color: { argb: 'FF475569' } };
  detailSheet.getRow(2).height = 18;

  detailSheet.addRow([]);
  const dHeader = detailSheet.addRow([
    'Sales Date',
    'Employee Name',
    'Employee ID',
    'Product Name',
    'Configuration',
    'Quantity',
    'Price',
    'Customer Name',
    'Customer Mobile Number',
    'Customer Address',
  ]);
  styleHeaderRow(dHeader);

  let detailQtySum = 0;
  let detailPriceSum = 0;
  sortedEntries.forEach((item, idx) => {
    const qty = Number(item.quantity || 0);
    const price = Number(item.price || 0);
    detailQtySum += qty;
    detailPriceSum += price;
    let dateCellVal = item.salesDate || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(item.salesDate))) {
      const [y, m, d] = String(item.salesDate).split('-').map((n) => parseInt(n, 10));
      dateCellVal = new Date(Date.UTC(y, m - 1, d));
    }
    const r = detailSheet.addRow([
      dateCellVal,
      item.employeeName || item.employeeId || '',
      item.employeeId || '',
      item.productName || '',
      item.configuration || '',
      qty,
      price,
      item.customerName || '',
      item.customerNumber || '',
      item.customerAddress || '',
    ]);
    if (dateCellVal instanceof Date) {
      r.getCell(1).numFmt = 'yyyy-mm-dd';
    }
    r.getCell(6).numFmt = '#,##0';
    r.getCell(7).numFmt = '#,##0.00';
    if (idx % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    }
  });

  const dTotal = detailSheet.addRow([
    'TOTAL',
    '',
    '',
    '',
    `${sortedEntries.length} Entry(s)`,
    detailQtySum,
    detailPriceSum,
    '',
    '',
    '',
  ]);
  dTotal.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    cell.border = { top: { style: 'medium', color: { argb: 'FF14532D' } } };
  });
  dTotal.getCell(6).numFmt = '#,##0';
  dTotal.getCell(7).numFmt = '#,##0.00';

  detailSheet.autoFilter = 'A4:J4';
  autoFitColumns(detailSheet);

  return workbook.xlsx.writeBuffer();
}

export function buildSalesExportFilename(monthQuery, { employeeName = '', employeeId = '' } = {}) {
  const periodPart = monthQuery.allTime
    ? 'All_Time'
    : monthQuery.fullYear
      ? `${monthQuery.year}`
      : `${getMonthName(monthQuery.month).replace(/\s+/g, '_')}_${monthQuery.year}`;

  const rawEmp = (employeeName || employeeId || '').trim();
  if (rawEmp && rawEmp.toLowerCase() !== 'all') {
    const safeEmp = rawEmp.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Employee';
    return `ReGen_${safeEmp}_Sales_${periodPart}.xlsx`;
  }
  return `ReGen_All_Employees_Sales_${periodPart}.xlsx`;
}
