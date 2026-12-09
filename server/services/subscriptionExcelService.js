import ExcelJS from 'exceljs';

export async function buildTransactionsExcelBuffer(transactions = []) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ReGen Super Admin Financial Ledger';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Subscription Transactions', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  sheet.mergeCells('A1:L1');
  sheet.getCell('A1').value = 'ReGen — Subscription & Payment Transaction Ledger';
  sheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  sheet.getRow(1).height = 24;

  sheet.addRow([]);
  const header = sheet.addRow([
    'Transaction ID',
    'Company Name',
    'Company ID',
    'Plan',
    'Amount (INR)',
    'Employee Count',
    'Payment Method',
    'Razorpay Payment ID',
    'Razorpay Order ID',
    'Date',
    'Status',
    'Invoice Number',
  ]);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
  });

  let collectedTotal = 0;
  for (const tx of transactions) {
    if (tx.status === 'successful') {
      collectedTotal += Number(tx.totalAmount || tx.amount || 0);
    }
    const dt = tx.transactionAt ? new Date(tx.transactionAt).toISOString().slice(0, 19).replace('T', ' ') : '';
    const row = sheet.addRow([
      tx.transactionId || '',
      tx.companyNameSnapshot || '',
      tx.companyId ? String(tx.companyId) : '',
      tx.planName || tx.planCode || '',
      Number(tx.totalAmount ?? tx.amount ?? 0),
      Number(tx.employeeCountAtPurchase || 0),
      tx.paymentMethod || '',
      tx.razorpayPaymentId || '',
      tx.razorpayOrderId || '',
      dt,
      tx.status || '',
      tx.invoiceNumber || '',
    ]);
    row.getCell(5).numFmt = '#,##0';
    row.getCell(6).numFmt = '#,##0';
  }

  const totalRow = sheet.addRow([
    'COLLECTED TOTAL',
    '',
    '',
    `${transactions.length} Transaction(s)`,
    collectedTotal,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ]);
  totalRow.eachCell((c) => {
    c.font = { bold: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  });
  totalRow.getCell(5).numFmt = '#,##0';

  sheet.columns.forEach((col) => {
    let max = 14;
    col.eachCell({ includeEmpty: true }, (cell) => {
      const len = String(cell.value ?? '').length + 4;
      if (len > max) max = len;
    });
    col.width = Math.min(38, max);
  });

  return workbook.xlsx.writeBuffer();
}

export function buildTransactionsCsv(transactions = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Transaction ID',
    'Company Name',
    'Company ID',
    'Plan',
    'Amount',
    'Employee Count',
    'Payment Method',
    'Payment ID',
    'Order ID',
    'Date',
    'Status',
    'Invoice',
  ];
  const rows = transactions.map((tx) =>
    [
      tx.transactionId,
      tx.companyNameSnapshot,
      tx.companyId ? String(tx.companyId) : '',
      tx.planName || tx.planCode,
      tx.totalAmount ?? tx.amount ?? 0,
      tx.employeeCountAtPurchase ?? 0,
      tx.paymentMethod || '',
      tx.razorpayPaymentId || '',
      tx.razorpayOrderId || '',
      tx.transactionAt ? new Date(tx.transactionAt).toISOString() : '',
      tx.status,
      tx.invoiceNumber || '',
    ]
      .map(esc)
      .join(',')
  );
  return [headers.map(esc).join(','), ...rows].join('\n');
}

function formatIstDateTime(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace('T', ' ');
}

function styleSheetHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF096544' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
}

function autoFitSheetColumns(sheet) {
  sheet.columns.forEach((col) => {
    let max = 14;
    col.eachCell({ includeEmpty: true }, (cell) => {
      const len = String(cell.value ?? '').length + 4;
      if (len > max) max = len;
    });
    col.width = Math.min(42, max);
  });
}

export async function buildPeriodReportExcelBuffer({
  summary = {},
  companyPayments = [],
  plans = [],
  transactions = [],
  periodMeta = {},
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ReGen Super Admin Financial Portal';
  workbook.created = new Date();
  const inrFmt = '₹#,##0.00';

  // 1. Revenue Summary
  const s1 = workbook.addWorksheet('Revenue Summary', { views: [{ state: 'frozen', ySplit: 3 }] });
  s1.mergeCells('A1:C1');
  s1.getCell('A1').value = `ReGen Revenue Summary — ${periodMeta.periodLabel || 'Selected Period'}`;
  s1.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF096544' } };
  s1.getRow(1).height = 24;
  s1.addRow([]);
  styleSheetHeader(s1.addRow(['Metric', 'Value', 'Notes']));
  const summaryRows = [
    ['Total Net Revenue (INR)', Number(summary.totalRevenue || 0), 'Successful/captured minus refunds', true],
    ['Successful Payments Count', Number(summary.successfulPaymentsCount || 0), 'Verified paid transactions', false],
    ['Purchasing Companies Count', Number(summary.purchasingCompaniesCount || 0), 'Distinct companies with successful payments', false],
    ['Monthly Plan Revenue (INR)', Number(summary.monthlyRevenue || 0), 'Monthly plan net revenue', true],
    ['One-Year Plan Revenue (INR)', Number(summary.yearlyRevenue || 0), 'One-year plan net revenue', true],
    ['Three-Year Plan Revenue (INR)', Number(summary.threeYearRevenue || 0), 'Three-year plan net revenue', true],
    ['New Subscriptions Count', Number(summary.newSubscriptionsCount || 0), 'Initial paid activations', false],
    ['Renewals / Upgrades Count', Number(summary.renewalsCount || 0), 'Subsequent paid renewals/upgrades', false],
    ['Refunded Amount (INR)', Number(summary.refundedAmount || 0), 'Total refunded/reversed in period', true],
    ['Pending Transactions Count', Number(summary.pendingCount || 0), 'Excluded from collected revenue', false],
    ['Failed Transactions Count', Number(summary.failedCount || 0), 'Excluded from collected revenue', false],
  ];
  for (const [label, val, note, isCurrency] of summaryRows) {
    const r = s1.addRow([label, val, note]);
    r.getCell(2).numFmt = isCurrency ? inrFmt : '#,##0';
  }
  autoFitSheetColumns(s1);

  // 2. Company-wise Payments
  const s2 = workbook.addWorksheet('Company-wise Payments', { views: [{ state: 'frozen', ySplit: 3 }] });
  s2.mergeCells('A1:H1');
  s2.getCell('A1').value = `Company-wise Payments — ${periodMeta.periodLabel || 'Selected Period'}`;
  s2.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF096544' } };
  s2.getRow(1).height = 24;
  s2.addRow([]);
  styleSheetHeader(s2.addRow([
    'Company Name',
    'Company Owner',
    'Subscription Plan',
    'Payment Amount (INR)',
    'Payment Date (IST)',
    'Subscription Start',
    'Subscription Expiry',
    'Transaction Status',
  ]));
  let compSum = 0;
  for (const row of companyPayments) {
    const amt = Number(row.amount || 0);
    if (['successful', 'captured', 'refunded', 'partially_refunded'].includes(row.status)) {
      compSum += Math.max(0, amt - Number(row.refundAmount || 0));
    }
    const r = s2.addRow([
      row.companyName || '',
      row.ownerName || '',
      row.planName || row.planCode || '',
      amt,
      formatIstDateTime(row.paymentDate),
      formatIstDateTime(row.subscriptionStartDate),
      formatIstDateTime(row.subscriptionExpiryDate),
      row.status || '',
    ]);
    r.getCell(4).numFmt = inrFmt;
  }
  const s2Total = s2.addRow(['NET COLLECTED TOTAL', '', `${companyPayments.length} Record(s)`, compSum, '', '', '', '']);
  s2Total.eachCell((c) => {
    c.font = { bold: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF5EF' } };
  });
  s2Total.getCell(4).numFmt = inrFmt;
  autoFitSheetColumns(s2);

  // 3. Subscription Plans
  const s3 = workbook.addWorksheet('Subscription Plans', { views: [{ state: 'frozen', ySplit: 3 }] });
  s3.mergeCells('A1:H1');
  s3.getCell('A1').value = 'Active ReGen Subscription Plans & Pricing';
  s3.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF096544' } };
  s3.getRow(1).height = 24;
  s3.addRow([]);
  styleSheetHeader(s3.addRow([
    'Plan Code',
    'Plan Name',
    'Version',
    'Base Fee (INR)',
    'Per-Employee Fee (INR)',
    'Duration',
    'Effective From (IST)',
    'Updated By',
  ]));
  for (const p of plans) {
    const r = s3.addRow([
      p.planCode || p.code || '',
      p.name || '',
      Number(p.version || 1),
      Number(p.baseFee || 0),
      Number(p.perEmployeeFee || 0),
      p.durationLabel || (p.durationDays ? `${p.durationDays} Days` : p.durationYears ? `${p.durationYears} Years` : ''),
      formatIstDateTime(p.effectiveFrom),
      p.updatedByName || p.updatedBy || 'system',
    ]);
    r.getCell(4).numFmt = inrFmt;
    r.getCell(5).numFmt = inrFmt;
  }
  autoFitSheetColumns(s3);

  // 4. Transaction Details
  const s4 = workbook.addWorksheet('Transaction Details', { views: [{ state: 'frozen', ySplit: 3 }] });
  s4.mergeCells('A1:K1');
  s4.getCell('A1').value = `Transaction Details — ${periodMeta.periodLabel || 'Selected Period'}`;
  s4.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF096544' } };
  s4.getRow(1).height = 24;
  s4.addRow([]);
  styleSheetHeader(s4.addRow([
    'Transaction ID',
    'Company Name',
    'Company Owner',
    'Plan',
    'Type',
    'Payment Method',
    'Amount (INR)',
    'Refunded (INR)',
    'Net Amount (INR)',
    'Date (IST)',
    'Status',
  ]));
  for (const tx of transactions) {
    const amt = Number(tx.amount || 0);
    const ref = Number(tx.refundAmount || 0);
    const isCollected = ['successful', 'captured', 'refunded', 'partially_refunded'].includes(tx.status);
    const net = isCollected ? Math.max(0, amt - ref) : 0;
    const r = s4.addRow([
      tx.transactionId || '',
      tx.companyName || '',
      tx.ownerName || '',
      tx.planName || tx.planCode || '',
      tx.isRenewal ? 'Renewal' : 'New',
      tx.paymentMethod || '',
      amt,
      ref,
      net,
      formatIstDateTime(tx.paymentDate),
      tx.status || '',
    ]);
    r.getCell(7).numFmt = inrFmt;
    r.getCell(8).numFmt = inrFmt;
    r.getCell(9).numFmt = inrFmt;
  }
  autoFitSheetColumns(s4);

  // 5. Selected Reporting Period
  const s5 = workbook.addWorksheet('Selected Reporting Period', { views: [{ state: 'frozen', ySplit: 3 }] });
  s5.mergeCells('A1:B1');
  s5.getCell('A1').value = 'Selected Reporting Period & Applied Filters';
  s5.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF096544' } };
  s5.getRow(1).height = 24;
  s5.addRow([]);
  styleSheetHeader(s5.addRow(['Parameter', 'Value']));
  const metaRows = [
    ['Period Label', periodMeta.periodLabel || 'Custom'],
    ['Range Start (ISO)', periodMeta.startIso || ''],
    ['Range End (ISO)', periodMeta.endIso || ''],
    ['Plan Filter', periodMeta.planCode || 'all'],
    ['Status Filter', periodMeta.status || 'all'],
    ['Search Query', periodMeta.search || '(none)'],
    ['Generated At (IST)', formatIstDateTime(new Date())],
    ['Currency', 'INR (₹)'],
  ];
  for (const [k, v] of metaRows) {
    s5.addRow([k, String(v)]);
  }
  autoFitSheetColumns(s5);

  return workbook.xlsx.writeBuffer();
}
