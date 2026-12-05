import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import Company from './models/Company.js';
import User from './models/User.js';
import CompanySubscription from './models/CompanySubscription.js';
import SubscriptionRecord from './models/SubscriptionRecord.js';
import SubscriptionTransaction from './models/SubscriptionTransaction.js';
import SubscriptionBillingCycle from './models/SubscriptionBillingCycle.js';
import PaymentWebhookEvent from './models/PaymentWebhookEvent.js';
import SubscriptionAuditLog from './models/SubscriptionAuditLog.js';
import Notification from './models/Notification.js';
import {
  addYearsCalendar,
  computePeriodEnd,
  calculatePlanPricing,
} from './services/subscriptionPlanService.js';
import {
  verifyPaymentSignature,
  verifyWebhookSignature,
} from './services/razorpayService.js';
import {
  getCompanySubscriptionState,
  activateFreeTrial,
  verifyAndActivatePaidSubscription,
  processRazorpayWebhook,
} from './services/subscriptionService.js';
import { runSubscriptionExpiryJob } from './services/subscriptionExpiryJob.js';
import {
  buildTransactionsExcelBuffer,
  buildTransactionsCsv,
} from './services/subscriptionExcelService.js';

dotenv.config();

async function runUnitTests() {
  console.log('1. Testing leap-year calendar arithmetic & duration calculations...');
  const leapStart = new Date('2024-02-29T10:00:00.000Z');
  const leapEnd = addYearsCalendar(leapStart, 3);
  assert.equal(leapEnd.toISOString().slice(0, 10), '2027-02-28');

  const normalStart = new Date('2025-03-15T00:00:00.000Z');
  const trialEnd = computePeriodEnd('trial', normalStart);
  assert.equal(Math.round((trialEnd - normalStart) / 86400000), 30);

  const yearlyEnd = computePeriodEnd('yearly', normalStart);
  assert.equal(Math.round((yearlyEnd - normalStart) / 86400000), 365);

  const threeYearEnd = computePeriodEnd('three_year', normalStart);
  assert.equal(threeYearEnd.toISOString().slice(0, 10), '2028-03-15');

  console.log('2. Testing Razorpay HMAC signature verification...');
  const prevKey = process.env.RAZORPAY_KEY_ID;
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWhSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  process.env.RAZORPAY_KEY_ID = 'rzp_test_unit';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret_123';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'wh_secret_456';

  const validSig = crypto
    .createHmac('sha256', 'test_secret_123')
    .update('order_abc|pay_xyz')
    .digest('hex');
  assert.equal(
    verifyPaymentSignature({ orderId: 'order_abc', paymentId: 'pay_xyz', signature: validSig }),
    true
  );
  assert.equal(
    verifyPaymentSignature({ orderId: 'order_abc', paymentId: 'pay_xyz', signature: 'bad_sig' }),
    false
  );

  const rawBody = Buffer.from('{"event":"payment.captured"}', 'utf8');
  const whSig = crypto.createHmac('sha256', 'wh_secret_456').update(rawBody).digest('hex');
  assert.equal(verifyWebhookSignature({ rawBody, signature: whSig }), true);
  assert.equal(verifyWebhookSignature({ rawBody, signature: 'wrong' }), false);

  console.log('3. Testing Super Admin Transactions Excel & CSV export...');
  const sampleTxs = [
    {
      transactionId: 'TXN-1',
      companyNameSnapshot: 'Alpha Co',
      companyId: new mongoose.Types.ObjectId(),
      planName: 'Monthly Plan',
      totalAmount: 1300,
      employeeCountAtPurchase: 10,
      paymentMethod: 'upi',
      razorpayPaymentId: 'pay_1',
      razorpayOrderId: 'order_1',
      transactionAt: new Date('2026-12-01T10:00:00Z'),
      status: 'successful',
      invoiceNumber: 'INV-1',
    },
    {
      transactionId: 'TXN-2',
      companyNameSnapshot: 'Beta Co',
      companyId: new mongoose.Types.ObjectId(),
      planName: 'Yearly Plan',
      totalAmount: 20000,
      employeeCountAtPurchase: 5,
      paymentMethod: 'card',
      razorpayPaymentId: '',
      razorpayOrderId: 'order_2',
      transactionAt: new Date('2026-12-02T10:00:00Z'),
      status: 'failed',
      invoiceNumber: 'INV-2',
    },
  ];
  const xlsxBuf = await buildTransactionsExcelBuffer(sampleTxs);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuf);
  assert.equal(wb.worksheets[0].name, 'Subscription Transactions');
  // Collected total row should only sum successful (1300), NOT failed (20000)
  assert.equal(wb.worksheets[0].getRow(6).getCell(5).value, 1300);

  const csv = buildTransactionsCsv(sampleTxs);
  assert.ok(csv.includes('TXN-1') && csv.includes('Alpha Co'));

  process.env.RAZORPAY_KEY_ID = prevKey || '';
  process.env.RAZORPAY_KEY_SECRET = prevSecret || '';
  process.env.RAZORPAY_WEBHOOK_SECRET = prevWhSecret || '';
  console.log('   Unit tests passed!');
}

async function runMongoIntegrationTests() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('4. Skipping MongoDB integration tests (MONGODB_URI not set).');
    return;
  }

  console.log('4. Connecting to MongoDB for isolated Subscription & Billing integration tests...');
  await mongoose.connect(uri);

  const prevKey = process.env.RAZORPAY_KEY_ID;
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWhSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_integ';
  process.env.RAZORPAY_KEY_SECRET = 'integ_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'integ_wh_secret';

  const tag = `TEST_SUB_${Date.now()}`;
  let company = null;
  try {
    company = await Company.create({
      name: `Sub Test Co ${tag}`,
      ownerId: `OWN_${tag}`,
      city: 'Coimbatore',
      phoneNumber: '9876543210',
      email: 'billing@testco.in',
    });

    // Owner + 10 active employees + 1 inactive employee
    const usersToCreate = [
      {
        userId: `OWN_${tag}`,
        username: `own_${tag}`,
        name: 'Owner',
        role: 'owner',
        companyId: company._id,
        passwordHash: 'h',
      },
      {
        userId: `INACT_${tag}`,
        username: `inact_${tag}`,
        name: 'Inactive',
        role: 'staff',
        status: 'inactive',
        companyId: company._id,
        passwordHash: 'h',
      },
    ];
    for (let i = 1; i <= 10; i++) {
      usersToCreate.push({
        userId: `EMP${i}_${tag}`,
        username: `emp${i}_${tag}`,
        name: `Emp ${i}`,
        role: 'staff',
        companyId: company._id,
        passwordHash: 'h',
      });
    }
    await User.create(usersToCreate);

    // Monthly pricing: 10 active employees (owner & inactive excluded) -> 1000 + 10*30 = 1300
    const quote = await calculatePlanPricing('monthly', company);
    assert.equal(quote.employeeCount, 10);
    assert.equal(quote.totalAmount, 1300);
    assert.equal(quote.eligible, true);

    // Initial state: needsInitialSetup = true, isEntitled = false
    const initState = await getCompanySubscriptionState(company._id);
    assert.equal(initState.subscription.needsInitialSetup, true);
    assert.equal(initState.subscription.isEntitled, false);

    // Concurrent trial activation: exactly 1 succeeds, 1 fails with 409 TRIAL_ALREADY_USED
    const [r1, r2] = await Promise.allSettled([
      activateFreeTrial({ companyId: company._id, actorUser: { userId: `OWN_${tag}`, role: 'owner' } }),
      activateFreeTrial({ companyId: company._id, actorUser: { userId: `OWN_${tag}`, role: 'owner' } }),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(fulfilled[0].value.subscription.status, 'trial');
    assert.equal(fulfilled[0].value.subscription.isEntitled, true);

    // Simulate 5 days remaining -> expiry reminder job sends 1 notification
    await CompanySubscription.updateOne(
      { companyId: company._id },
      { $set: { currentPeriodEnd: new Date(Date.now() + 5 * 86400000 - 1000) } }
    );
    const jobRes1 = await runSubscriptionExpiryJob();
    assert.ok(jobRes1.remindersSent >= 1);
    const notifCount1 = await Notification.countDocuments({ companyId: company._id, type: 'subscription_expiry' });
    assert.equal(notifCount1, 1);

    // Running job again on same day does NOT duplicate notification
    await runSubscriptionExpiryJob();
    const notifCount2 = await Notification.countDocuments({ companyId: company._id, type: 'subscription_expiry' });
    assert.equal(notifCount2, 1);

    // Upgrade from Trial -> Yearly via verified Razorpay payment
    const orderId = `order_${tag}`;
    const paymentId = `pay_${tag}`;
    await SubscriptionTransaction.create({
      transactionId: `TXN_${tag}`,
      companyId: company._id,
      companyNameSnapshot: company.name,
      razorpayOrderId: orderId,
      amount: 20000,
      totalAmount: 20000,
      planCode: 'yearly',
      planName: 'Yearly Plan',
      planType: 'fixed_yearly',
      durationLabel: '365 Days',
      baseFee: 20000,
      employeeCountAtPurchase: 10,
      perEmployeeFee: 0,
      status: 'created',
      invoiceNumber: `INV_${tag}`,
    });

    const sig = crypto
      .createHmac('sha256', 'integ_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const activated = await verifyAndActivatePaidSubscription({
      companyId: company._id,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: sig,
      paymentMethod: 'upi',
      actorUser: { userId: `OWN_${tag}`, role: 'owner' },
    });
    assert.equal(activated.subscription.status, 'active');
    assert.equal(activated.subscription.activePlanCode, 'yearly');

    // Old trial record should be marked 'upgraded', new yearly record 'active'
    const records = await SubscriptionRecord.find({ companyId: company._id }).sort({ createdAt: 1 }).lean();
    assert.equal(records.length, 2);
    assert.equal(records[0].status, 'upgraded');
    assert.equal(records[1].status, 'active');

    // Duplicate webhook idempotency check
    const whPayload = Buffer.from(
      JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: paymentId, order_id: orderId, method: 'upi' } } },
      }),
      'utf8'
    );
    const whSig = crypto.createHmac('sha256', 'integ_wh_secret').update(whPayload).digest('hex');
    const wh1 = await processRazorpayWebhook({
      rawBody: whPayload,
      signature: whSig,
      eventIdHeader: `evt_${tag}`,
    });
    const wh2 = await processRazorpayWebhook({
      rawBody: whPayload,
      signature: whSig,
      eventIdHeader: `evt_${tag}`,
    });
    assert.equal(wh1.deduplicated, false);
    assert.equal(wh2.deduplicated, true);

    console.log('   MongoDB integration tests passed!');
  } finally {
    process.env.RAZORPAY_KEY_ID = prevKey || '';
    process.env.RAZORPAY_KEY_SECRET = prevSecret || '';
    process.env.RAZORPAY_WEBHOOK_SECRET = prevWhSecret || '';
    if (company?._id) {
      await Promise.all([
        CompanySubscription.deleteMany({ companyId: company._id }),
        SubscriptionRecord.deleteMany({ companyId: company._id }),
        SubscriptionTransaction.deleteMany({ companyId: company._id }),
        SubscriptionBillingCycle.deleteMany({ companyId: company._id }),
        SubscriptionAuditLog.deleteMany({ companyId: company._id }),
        Notification.deleteMany({ companyId: company._id }),
        PaymentWebhookEvent.deleteMany({ eventId: `evt_${tag}` }),
        User.deleteMany({ companyId: company._id }),
        Company.deleteOne({ _id: company._id }),
      ]);
    }
    await mongoose.disconnect();
  }
}

(async () => {
  await runUnitTests();
  await runMongoIntegrationTests();
  console.log('ALL BACKEND SUBSCRIPTION TESTS PASSED.');
})().catch((err) => {
  console.error('SUBSCRIPTION TEST FAILED:', err);
  process.exit(1);
});
