import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import Company from './models/Company.js';
import User from './models/User.js';
import Sales from './models/Sales.js';
import {
  getCompanyDateParts,
  parseMonthYearQuery,
  resolveCompanyStartDate,
  validateSalesPayload,
  getExcludedOwnerIds,
  buildSalesReportAggregation,
} from './services/salesService.js';
import {
  buildSalesExcelBuffer,
  buildSalesExportFilename,
} from './services/salesExcelService.js';

dotenv.config();

async function runUnitTests() {
  console.log('1. Testing validateSalesPayload...');
  const valid = validateSalesPayload({
    productName: 'Solar Inverter 5kW',
    configuration: '48V Hybrid',
    quantity: 3,
    customerName: 'Apex Industries',
    customerNumber: '+91 9876543210',
    customerAddress: '12 MG Road, Bengaluru',
    salesDate: '2026-12-05',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.clean.quantity, 3);
  assert.equal(valid.clean.salesDate, '2026-12-05');
  assert.equal(valid.clean.customerNumber, '+91 9876543210');

  const badPhone = validateSalesPayload({
    productName: 'Panel',
    configuration: '550W',
    quantity: 1,
    customerName: 'Test',
    customerNumber: '123',
    customerAddress: 'Addr',
    salesDate: '2026-12-05',
  });
  assert.equal(badPhone.valid, false);

  const badQty = validateSalesPayload({
    productName: 'Panel',
    configuration: '550W',
    quantity: 0,
    customerName: 'Test',
    customerAddress: 'Addr',
  });
  assert.equal(badQty.valid, false);

  const floatQty = validateSalesPayload({
    productName: 'Panel',
    configuration: '550W',
    quantity: 1.5,
    customerName: 'Test',
    customerAddress: 'Addr',
  });
  assert.equal(floatQty.valid, false);

  const partial = validateSalesPayload({ quantity: 5 }, { isPartial: true });
  assert.equal(partial.valid, true);
  assert.deepEqual(partial.clean, { quantity: 5 });

  console.log('2. Testing date & company start-date helpers...');
  const parts = getCompanyDateParts('Asia/Kolkata', new Date('2026-12-05T10:00:00Z'));
  assert.equal(parts.year, 2026);
  assert.equal(parts.month, 12);
  assert.equal(parts.daysInMonth, 31);

  const qMonth = parseMonthYearQuery({ month: '2', year: '2024' });
  assert.equal(qMonth.allTime, false);
  assert.equal(qMonth.startDate, '2024-02-01');
  assert.equal(qMonth.endDate, '2024-02-29');

  const qAll = parseMonthYearQuery({ allTime: 'true' });
  assert.equal(qAll.allTime, true);

  const startExplicit = resolveCompanyStartDate({
    establishmentYear: 2021,
    establishmentMonth: 4,
    createdAt: new Date('2025-01-15T00:00:00Z'),
  });
  assert.deepEqual(startExplicit, { year: 2021, month: 4 });

  const startFallback = resolveCompanyStartDate({
    createdAt: new Date('2024-07-10T00:00:00Z'),
  });
  assert.deepEqual(startFallback, { year: 2024, month: 7 });

  console.log('3. Testing ExcelJS 2-worksheet workbook generation...');
  const buf = await buildSalesExcelBuffer({
    companyName: 'Krishub Test Co',
    periodLabel: 'December 2026',
    employeeSummary: [
      {
        employeeId: 'EMP001',
        employeeName: 'Asha Rao',
        totalEntries: 2,
        totalProducts: 7,
        totalPrice: 75000,
      },
    ],
    entries: [
      {
        salesDate: '2026-12-05',
        employeeId: 'EMP001',
        employeeName: 'Asha Rao',
        productName: 'Solar Inverter 5kW',
        configuration: '48V Hybrid',
        quantity: 4,
        price: 50000,
        customerName: 'Apex Industries',
        customerAddress: '12 MG Road',
        createdAt: new Date('2026-12-05T08:00:00Z'),
      },
      {
        salesDate: '2026-12-04',
        employeeId: 'EMP001',
        employeeName: 'Asha Rao',
        productName: 'Battery 100Ah',
        configuration: 'LiFePO4',
        quantity: 3,
        price: 25000,
        customerName: 'Zenith Homes',
        customerAddress: '45 Park Ave',
        createdAt: new Date('2026-12-04T09:00:00Z'),
      },
    ],
    summary: { totalEntries: 2, totalProducts: 7, totalPrice: 75000 },
  });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  assert.equal(wb.worksheets.length, 2);
  assert.equal(wb.worksheets[0].name, 'Sales Summary');
  assert.equal(wb.worksheets[1].name, 'Detailed Sales');

  const summarySheet = wb.worksheets[0];
  assert.equal(summarySheet.getRow(4).getCell(1).value, 'Employee Name');
  assert.equal(summarySheet.getRow(4).getCell(2).value, 'Employee ID');
  assert.equal(summarySheet.getRow(4).getCell(5).value, 'Total Price');
  assert.equal(summarySheet.getRow(5).getCell(4).value, 7);
  assert.equal(summarySheet.getRow(5).getCell(5).value, 75000);
  assert.equal(summarySheet.getRow(6).getCell(1).value, 'TOTAL');
  assert.equal(summarySheet.getRow(6).getCell(4).value, 7);
  assert.equal(summarySheet.getRow(6).getCell(5).value, 75000);

  const detailSheet = wb.worksheets[1];
  assert.equal(detailSheet.getRow(4).getCell(4).value, 'Product Name');
  assert.equal(detailSheet.getRow(4).getCell(7).value, 'Price');
  assert.equal(detailSheet.getRow(4).getCell(9).value, 'Customer Mobile Number');
  assert.equal(detailSheet.getRow(5).getCell(6).value, 3);
  assert.equal(detailSheet.getRow(5).getCell(7).value, 25000);
  assert.equal(detailSheet.getRow(7).getCell(1).value, 'TOTAL');
  assert.equal(detailSheet.getRow(7).getCell(6).value, 7);
  assert.equal(detailSheet.getRow(7).getCell(7).value, 75000);

  const fname = buildSalesExportFilename({ month: 12, year: 2026, allTime: false });
  assert.equal(fname, 'ReGen_All_Employees_Sales_December_2026.xlsx');
  const empFname = buildSalesExportFilename(
    { month: 12, year: 2026, allTime: false },
    { employeeName: 'Employee A' }
  );
  assert.equal(empFname, 'ReGen_Employee_A_Sales_December_2026.xlsx');
  console.log('   Unit tests passed!');
}

async function runMongoIntegrationTests() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('4. Skipping MongoDB integration test (MONGODB_URI not set).');
    return;
  }

  console.log('4. Connecting to MongoDB for isolated Sales integration test...');
  await mongoose.connect(uri);

  const tag = `TEST_SALES_${Date.now()}`;
  let testCompany = null;
  try {
    testCompany = await Company.create({
      name: `Test Sales Co ${tag}`,
      ownerId: `OWN_${tag}`,
      city: 'Bengaluru',
      phoneNumber: '9999999999',
      establishmentYear: 2023,
      establishmentMonth: 5,
      salesSettings: { enabled: true, allowEmployeeEdit: true, timezone: 'Asia/Kolkata' },
    });

    await User.create([
      {
        userId: `OWN_${tag}`,
        username: `own_${tag}`,
        name: 'Owner User',
        role: 'owner',
        companyId: testCompany._id,
        passwordHash: 'test-hash-not-used',
      },
      {
        userId: `EMP1_${tag}`,
        username: `emp1_${tag}`,
        name: 'Employee One',
        role: 'staff',
        companyId: testCompany._id,
        passwordHash: 'test-hash-not-used',
      },
    ]);

    await Sales.create([
      {
        companyId: testCompany._id,
        employeeId: `OWN_${tag}`,
        employeeName: 'Owner User',
        salesDate: '2026-12-05',
        productName: 'Owner Sale Should Exclude',
        configuration: 'N/A',
        quantity: 99,
        customerName: 'Internal',
        customerAddress: 'HQ',
      },
      {
        companyId: testCompany._id,
        employeeId: `EMP1_${tag}`,
        employeeName: 'Employee One',
        salesDate: '2026-12-05',
        productName: 'Inverter Pro',
        configuration: '10kW',
        quantity: 2,
        customerName: 'Client A',
        customerAddress: 'Address A',
        idempotencyKey: `idem_${tag}_1`,
      },
      {
        companyId: testCompany._id,
        employeeId: `EMP1_${tag}`,
        employeeName: 'Employee One',
        salesDate: '2025-11-10',
        productName: 'Old Panel',
        configuration: '400W',
        quantity: 5,
        customerName: 'Client B',
        customerAddress: 'Address B',
      },
    ]);

    const excluded = await getExcludedOwnerIds(testCompany);
    assert.ok(excluded.includes(`OWN_${tag}`));

    const decReport = await buildSalesReportAggregation({
      company: testCompany,
      monthQuery: parseMonthYearQuery({ month: '12', year: '2026' }),
    });
    assert.equal(decReport.summary.totalEntries, 1);
    assert.equal(decReport.summary.totalProducts, 2);
    assert.equal(decReport.employeeSummary.length, 1);
    assert.equal(decReport.employeeSummary[0].employeeId, `EMP1_${tag}`);

    const allTimeReport = await buildSalesReportAggregation({
      company: testCompany,
      monthQuery: parseMonthYearQuery({ allTime: 'true' }),
    });
    assert.equal(allTimeReport.summary.totalEntries, 2);
    assert.equal(allTimeReport.summary.totalProducts, 7);

    console.log('   MongoDB integration test passed!');
  } finally {
    if (testCompany?._id) {
      await Sales.deleteMany({ companyId: testCompany._id });
      await User.deleteMany({ companyId: testCompany._id });
      await Company.deleteOne({ _id: testCompany._id });
    }
    await mongoose.disconnect();
  }
}

(async () => {
  await runUnitTests();
  await runMongoIntegrationTests();
  console.log('ALL BACKEND SALES TESTS PASSED.');
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
