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
