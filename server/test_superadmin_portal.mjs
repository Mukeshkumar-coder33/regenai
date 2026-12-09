import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = __dirname;

const { default: dotenv } = await import(`file:///${serverRoot}/node_modules/dotenv/lib/main.js`);
const { default: mongoose } = await import(`file:///${serverRoot}/node_modules/mongoose/index.js`);
const { default: express } = await import(`file:///${serverRoot}/node_modules/express/index.js`);
const { default: jwt } = await import(`file:///${serverRoot}/node_modules/jsonwebtoken/index.js`);
const { default: ExcelJS } = await import(`file:///${serverRoot}/node_modules/exceljs/exceljs.min.js`).catch(
  () => import(`file:///${serverRoot}/node_modules/exceljs/lib/exceljs.nodejs.js`)
);

dotenv.config({ path: path.join(serverRoot, '.env') });

const { default: Company } = await import(`file:///${serverRoot}/models/Company.js`);
const { default: User } = await import(`file:///${serverRoot}/models/User.js`);
const { default: SuperAdmin } = await import(`file:///${serverRoot}/models/SuperAdmin.js`);
const { default: CompanySubscription } = await import(`file:///${serverRoot}/models/CompanySubscription.js`);
const { default: SubscriptionRecord } = await import(`file:///${serverRoot}/models/SubscriptionRecord.js`);
const { default: SubscriptionTransaction } = await import(`file:///${serverRoot}/models/SubscriptionTransaction.js`);
const { default: SubscriptionPlanConfig } = await import(`file:///${serverRoot}/models/SubscriptionPlanConfig.js`);
const { verifyToken } = await import(`file:///${serverRoot}/middleware/authJwt.js`);
const { companyScope } = await import(`file:///${serverRoot}/middleware/companyScope.js`);
const { default: superAdminSubRoutes } = await import(`file:///${serverRoot}/routes/superAdminSubscription.js`);
const { calculatePlanPricing, updatePlanConfigVersion } = await import(
  `file:///${serverRoot}/services/subscriptionPlanService.js`
);

const app = express();
app.use(express.json());
app.use('/api/superadmin/subscriptions', verifyToken, companyScope, superAdminSubRoutes);

await mongoose.connect(process.env.MONGODB_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const suf = Date.now();
const compAId = new mongoose.Types.ObjectId();
const compBId = new mongoose.Types.ObjectId();
const saId = `SA_PORTAL_${suf}`;
const ownAId = `OWN_PA_${suf}`;
const empA1Id = `EMP_PA1_${suf}`;
const empA2Id = `EMP_PA2_${suf}`;
const ownBId = `OWN_PB_${suf}`;
const empB1Id = `EMP_PB1_${suf}`;

let passed = 0;
let total = 0;
const check = (cond, name, detail = '') => {
  total++;
  if (cond) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    console.error(`FAIL: ${name}`, detail);
  }
};

const sign = (payload) =>
  jwt.sign(
    {
      ...payload,
      tokenVersion: 1,
      env: process.env.NODE_ENV || 'local',
      serverId: process.env.SERVER_ID || 'regen-local-pc',
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

// Backup existing monthly plan config so we restore it in finally
const origMonthly = await SubscriptionPlanConfig.findOne({ planCode: 'monthly', isActive: true }).lean();

try {
  await SuperAdmin.create({
    adminId: saId,
    username: saId,
    name: 'SA Portal Tester',
    role: 'param',
    status: 'active',
    tokenVersion: 1,
  });

  await Company.create({
    _id: compAId,
    name: `Alpha Tech ${suf}`,
    city: 'Chennai',
    phoneNumber: '9000011111',
    email: `alpha${suf}@test.in`,
    ownerId: ownAId,
    ownerName: 'Alpha Owner',
    category: 'IT / Software',
    status: 'active',
  });
  await Company.create({
    _id: compBId,
    name: `Beta Logistics ${suf}`,
    city: 'Coimbatore',
    phoneNumber: '9000022222',
    email: `beta${suf}@test.in`,
    ownerId: ownBId,
    ownerName: 'Beta Owner',
    category: '', // Should map to Uncategorized
    status: 'active',
  });

  await User.insertMany([
    { userId: ownAId, username: ownAId, name: 'Alpha Owner', role: 'owner', companyId: compAId, status: 'active', tokenVersion: 1 },
    { userId: empA1Id, username: empA1Id, name: 'Emp A1', role: 'staff', companyId: compAId, status: 'active', joiningDate: new Date('2033-03-10T10:00:00Z'), tokenVersion: 1 },
    { userId: empA2Id, username: empA2Id, name: 'Emp A2', role: 'staff', companyId: compAId, status: 'active', joiningDate: new Date('2033-03-15T10:00:00Z'), tokenVersion: 1 },
    { userId: ownBId, username: ownBId, name: 'Beta Owner', role: 'owner', companyId: compBId, status: 'active', tokenVersion: 1 },
    { userId: empB1Id, username: empB1Id, name: 'Emp B1', role: 'staff', companyId: compBId, status: 'active', joiningDate: new Date('2033-04-05T10:00:00Z'), tokenVersion: 1 },
  ]);

  await CompanySubscription.insertMany([
    {
      companyId: compAId,
      companyNameSnapshot: `Alpha Tech ${suf}`,
      activePlanCode: 'monthly',
      activePlanName: 'Monthly Plan',
      status: 'active',
      baseFee: 1000,
      perEmployeeFee: 30,
      totalAmount: 1060,
      currentPeriodStart: new Date('2033-03-01T00:00:00Z'),
      currentPeriodEnd: new Date('2033-04-01T00:00:00Z'),
    },
    {
      companyId: compBId,
      companyNameSnapshot: `Beta Logistics ${suf}`,
      activePlanCode: 'trial',
      activePlanName: 'Free Trial',
      status: 'trial',
      baseFee: 0,
      perEmployeeFee: 0,
      totalAmount: 0,
      currentPeriodStart: new Date('2033-03-01T00:00:00Z'),
      currentPeriodEnd: new Date('2033-03-31T00:00:00Z'),
    },
  ]);

  await SubscriptionTransaction.insertMany([
    {
      transactionId: `TX_MAR33_OK_${suf}`,
      companyId: compAId,
      companyNameSnapshot: `Alpha Tech ${suf}`,
      planCode: 'monthly',
      planName: 'Monthly Plan',
      planType: 'recurring_monthly',
      amount: 1060,
      totalAmount: 1060,
      status: 'successful',
      signatureVerified: true,
      transactionAt: new Date('2033-03-10T10:00:00Z'),
      subscriptionStartDate: new Date('2033-03-01T00:00:00Z'),
      subscriptionExpiryDate: new Date('2033-04-01T00:00:00Z'),
    },
    {
      transactionId: `TX_MAR33_FAIL_${suf}`,
      companyId: compBId,
      companyNameSnapshot: `Beta Logistics ${suf}`,
      planCode: 'yearly',
      planName: 'Yearly Plan',
      planType: 'fixed_yearly',
      amount: 20000,
      totalAmount: 20000,
      status: 'failed',
      transactionAt: new Date('2033-03-12T10:00:00Z'),
    },
  ]);

  const tokSA = sign({ userId: saId, username: saId, role: 'param' });
  const tokOwner = sign({ userId: ownAId, username: ownAId, role: 'owner', companyId: compAId.toString() });

  // 1. Auth protection: Owner rejected with 403
  const unauthRes = await fetch(`${base}/api/superadmin/subscriptions/overview`, {
    headers: { Authorization: `Bearer ${tokOwner}` },
  });
  check(unauthRes.status === 403, 'Auth: Non-SuperAdmin rejected with 403', `status=${unauthRes.status}`);

  // 2. Overview counts
  const ovRes = await (await fetch(`${base}/api/superadmin/subscriptions/overview`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  })).json();
  check(
    ovRes.summary?.totalCompanies >= 2 && ovRes.summary?.totalUsers >= 3 && ovRes.summary?.monthlyCompanies >= 1 && ovRes.summary?.freeTrialCompanies >= 1,
    'Overview: Returns dynamic company, employee-only, and plan counts',
    JSON.stringify(ovRes.summary)
  );

  // 3. Companies search & plan filter + strict employee isolation
  const dirRes = await (await fetch(`${base}/api/superadmin/subscriptions/companies-directory?q=Alpha&plan=monthly`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  })).json();
  const detailRes = await (await fetch(`${base}/api/superadmin/subscriptions/companies-directory/${compAId}`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  })).json();
  const empIds = (detailRes.employees || []).map((e) => e.userId);
  check(
    dirRes.companies?.length === 1 &&
      dirRes.companies[0].employeeCount === 2 &&
      detailRes.employeeCount === 2 &&
      empIds.includes(empA1Id) &&
      empIds.includes(empA2Id) &&
      !empIds.includes(ownAId) &&
      !empIds.includes(empB1Id),
    'Companies: Search, plan filter, and strict isolated employee list (excludes owner & Comp B)',
    JSON.stringify({ dirLen: dirRes.companies?.length, empIds })
  );

  // 4. Date-based report (March 2033) excludes failed transactions
  const repRes = await (await fetch(`${base}/api/superadmin/subscriptions/reports/period?year=2033&month=3`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  })).json();
  check(
    repRes.summary?.totalRevenue === 1060 &&
      repRes.summary?.successfulPaymentsCount === 1 &&
      repRes.summary?.failedCount === 1 &&
      repRes.companyPayments?.length === 1 &&
      repRes.pendingAndFailedRecords?.length === 1,
    'Reports: March 2033 calculates exact collected revenue (1060) and separates failed (20000)',
    JSON.stringify(repRes.summary)
  );

  // 5. Excel export (.xlsx with 5 worksheets)
  const xlResp = await fetch(`${base}/api/superadmin/subscriptions/reports/export?year=2033&month=3`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  });
  const xlBuf = Buffer.from(await xlResp.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlBuf);
  const sheetNames = wb.worksheets.map((w) => w.name);
  check(
    xlResp.status === 200 &&
      sheetNames.includes('Revenue Summary') &&
      sheetNames.includes('Company-wise Payments') &&
      sheetNames.includes('Subscription Plans') &&
      sheetNames.includes('Transaction Details') &&
      sheetNames.includes('Selected Reporting Period'),
    'Excel Export: Generates real .xlsx workbook with all 5 required worksheets',
    JSON.stringify(sheetNames)
  );

  // 6. Future pricing update: active subscription retains old price, new calculation uses new price
  const updResp = await fetch(`${base}/api/superadmin/subscriptions/plans/monthly`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ baseFee: 1500, perEmployeeFee: 45, changeReason: 'Regression test price increase' }),
  });
  const updData = await updResp.json();
  const activeSubAfter = await CompanySubscription.findOne({ companyId: compAId }).lean();
  const futureQuote = await calculatePlanPricing('monthly', compAId);
  check(
    updResp.status === 200 &&
      updData.updatedPlan?.baseFee === 1500 &&
      activeSubAfter.baseFee === 1000 &&
      activeSubAfter.totalAmount === 1060 &&
      futureQuote.baseFee === 1500 &&
      futureQuote.perEmployeeFee === 45 &&
      futureQuote.totalAmount === 1590,
    'Subscription Plans: Future price update preserves active sub (1060) while new quote uses 1590',
    JSON.stringify({ activeTotal: activeSubAfter.totalAmount, futureTotal: futureQuote.totalAmount })
  );

  // 7. Analytics for 2033 (Employee Growth, Revenue, Company Categories)
  const anRes = await (await fetch(`${base}/api/superadmin/subscriptions/analytics?year=2033`, {
    headers: { Authorization: `Bearer ${tokSA}` },
  })).json();
  const marEmp = anRes.employeeGrowth?.find((m) => m.month === 3);
  const marRev = anRes.revenueAnalytics?.months?.find((m) => m.month === 3);
  const uncat = anRes.companyCategories?.categories?.find((c) => c.category === 'Uncategorized');
  check(
    anRes.selectedYear === 2033 &&
      anRes.employeeGrowth?.length === 12 &&
      marEmp?.newEmployees >= 2 &&
      marRev?.revenue === 1060 &&
      Boolean(uncat),
    'Analytics: 2033 Employee Growth, March 2033 Revenue (1060), and Uncategorized category present',
    JSON.stringify({ marEmp, marRev, uncat })
  );

  console.log(`\nSUMMARY: ${passed}/${total} checks passed.`);
  if (passed !== total) process.exitCode = 1;
} finally {
  // Restore monthly plan config to original defaults/version
  await SubscriptionPlanConfig.deleteMany({ planCode: 'monthly', version: { $gt: origMonthly?.version || 1 } });
  if (origMonthly) {
    await SubscriptionPlanConfig.updateOne({ _id: origMonthly._id }, { $set: { isActive: true } });
  } else {
    await updatePlanConfigVersion({ planCode: 'monthly', baseFee: 1000, perEmployeeFee: 30, actorId: 'system', changeReason: 'Restore default' });
  }
  await SuperAdmin.deleteMany({ adminId: saId });
  await Company.deleteMany({ _id: { $in: [compAId, compBId] } });
  await User.deleteMany({ userId: { $in: [ownAId, empA1Id, empA2Id, ownBId, empB1Id] } });
  await CompanySubscription.deleteMany({ companyId: { $in: [compAId, compBId] } });
  await SubscriptionRecord.deleteMany({ companyId: { $in: [compAId, compBId] } });
  await SubscriptionTransaction.deleteMany({ companyId: { $in: [compAId, compBId] } });
  server.close();
  await mongoose.disconnect();
}
