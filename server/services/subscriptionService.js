import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Company from '../models/Company.js';
import CompanySubscription from '../models/CompanySubscription.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import SubscriptionTransaction from '../models/SubscriptionTransaction.js';
import SubscriptionBillingCycle from '../models/SubscriptionBillingCycle.js';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.js';
import SubscriptionAuditLog from '../models/SubscriptionAuditLog.js';
import { emitToCompany } from '../socket.js';
import {
  SUBSCRIPTION_PLANS,
  computePeriodEnd,
  addMonthsCalendar,
  calculatePlanPricing,
  getActivePlanConfig,
  getAllActivePlanConfigs,
} from './subscriptionPlanService.js';
import {
  getRazorpayConfig,
  createRazorpayOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from './razorpayService.js';

function genRef(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function getCycleKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function ensureCompanySubscriptionDoc(company) {
  const companyId = company._id;
  let sub = await CompanySubscription.findOne({ companyId });
  if (!sub) {
    try {
      sub = await CompanySubscription.create({
        companyId,
        companyNameSnapshot: company.name || '',
        status: 'none',
        trialUsed: false,
      });
    } catch (err) {
      if (err?.code === 11000) {
        sub = await CompanySubscription.findOne({ companyId });
      } else {
        throw err;
      }
    }
  }
  return sub;
}

/**
 * Authoritative subscription state check using server UTC time.
 * Automatically transitions expired trial/paid subscriptions to 'expired'.
 */
export async function getCompanySubscriptionState(companyId) {
  const company = await Company.findById(companyId)
    .select('name email phoneNumber gst ownerId status')
    .lean();
  if (!company) {
    throw new Error('Company not found');
  }

  let sub = await ensureCompanySubscriptionDoc(company);
  const now = new Date();

  if (
    (sub.status === 'trial' || sub.status === 'active') &&
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd.getTime() <= now.getTime()
  ) {
    sub = await CompanySubscription.findOneAndUpdate(
      { _id: sub._id, status: { $in: ['trial', 'active'] } },
      { $set: { status: 'expired' } },
      { new: true }
    );
    if (sub?.currentRecordId) {
      await SubscriptionRecord.updateOne(
        { _id: sub.currentRecordId, status: 'active' },
        { $set: { status: 'expired', endedAt: sub.currentPeriodEnd || now } }
      );
    }
  }

  const monthlyQuote = await calculatePlanPricing('monthly', company);
  const rz = getRazorpayConfig();

  const isEntitled =
    (sub.status === 'trial' || sub.status === 'active') &&
    Boolean(sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() > now.getTime());

  const remainingDays = isEntitled
    ? Math.max(0, Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
    : 0;

  const needsInitialSetup = !sub.trialUsed && sub.status === 'none';
  const isExpired = !isEntitled && (sub.status === 'expired' || sub.trialUsed);

  return {
    company: {
      id: company._id.toString(),
      name: company.name,
      email: company.email || '',
      phoneNumber: company.phoneNumber || '',
    },
    subscription: {
      status: sub.status,
      activePlanCode: sub.activePlanCode,
      activePlanName: sub.activePlanName || (sub.activePlanCode ? SUBSCRIPTION_PLANS[sub.activePlanCode]?.name : ''),
      trialUsed: Boolean(sub.trialUsed),
      trialActivatedAt: sub.trialActivatedAt,
      trialExpiresAt: sub.trialExpiresAt,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      remainingDays,
      enrolledEmployeeCountSnapshot: sub.enrolledEmployeeCountSnapshot || 0,
      baseFee: sub.baseFee || 0,
      perEmployeeFee: sub.perEmployeeFee || 0,
      totalAmount: sub.totalAmount || 0,
      isEntitled,
      needsInitialSetup,
      isExpired,
      showExpiryWarning: isEntitled && remainingDays > 0 && remainingDays <= 7,
    },
    monthlyQuote: {
      employeeCount: monthlyQuote.employeeCount,
      baseFee: monthlyQuote.baseFee,
      perEmployeeFee: monthlyQuote.perEmployeeFee,
      employeeCharge: monthlyQuote.employeeCharge,
      totalAmount: monthlyQuote.totalAmount,
      eligible: monthlyQuote.eligible,
      ineligibleReason: monthlyQuote.ineligibleReason,
    },
    plans: await getAllActivePlanConfigs(),
    razorpay: {
      configured: rz.configured,
      mode: rz.mode,
      keyId: rz.configured ? rz.keyId : '',
    },
  };
}

/**
 * Atomic, one-time-per-company 30-day Free Trial activation.
 */
export async function activateFreeTrial({ companyId, actorUser }) {
  const company = await Company.findById(companyId).select('name email phoneNumber gst').lean();
  if (!company) {
    const err = new Error('Company not found');
    err.statusCode = 404;
    throw err;
  }

  await ensureCompanySubscriptionDoc(company);
  const trialPlan = await getActivePlanConfig('trial');
  const now = new Date();
  const expiresAt = computePeriodEnd('trial', now, trialPlan);

  const updatedSub = await CompanySubscription.findOneAndUpdate(
    {
      companyId: company._id,
      trialUsed: { $ne: true },
      status: 'none',
    },
    {
      $set: {
        companyNameSnapshot: company.name || '',
        trialUsed: true,
        trialActivatedAt: now,
        trialExpiresAt: expiresAt,
        activePlanCode: 'trial',
        activePlanName: SUBSCRIPTION_PLANS.trial.name,
        status: 'trial',
        currentPeriodStart: now,
        currentPeriodEnd: expiresAt,
        enrolledEmployeeCountSnapshot: 0,
        baseFee: 0,
        perEmployeeFee: 0,
        totalAmount: 0,
        lastNotifiedDaysRemaining: null,
      },
    },
    { new: true }
  );

  if (!updatedSub) {
    const err = new Error('Free trial has already been used or an active subscription already exists.');
    err.code = 'TRIAL_ALREADY_USED';
    err.statusCode = 409;
    throw err;
  }

  const record = await SubscriptionRecord.create({
    companyId: company._id,
    companyNameSnapshot: company.name || '',
    planCode: 'trial',
    planName: SUBSCRIPTION_PLANS.trial.name,
    planType: SUBSCRIPTION_PLANS.trial.planType,
    status: 'active',
    startDate: now,
    expiryDate: expiresAt,
    durationLabel: SUBSCRIPTION_PLANS.trial.durationLabel,
    baseFee: 0,
    employeeCountAtPurchase: 0,
    perEmployeeFee: 0,
    totalAmount: 0,
    isUpgrade: false,
    activatedByUserId: String(actorUser?.userId || ''),
  });

  updatedSub.currentRecordId = record._id;
  await updatedSub.save();

  await SubscriptionAuditLog.create({
    actorId: String(actorUser?.userId || 'company'),
    actorRole: String(actorUser?.role || 'owner'),
    companyId: company._id,
    action: 'trial_activated',
    targetType: 'SubscriptionRecord',
    targetId: record._id.toString(),
    details: { startDate: now, expiryDate: expiresAt },
  });

  emitToCompany('subscription:updated', company._id, {
    status: 'trial',
    planCode: 'trial',
    currentPeriodEnd: expiresAt,
  });

  return getCompanySubscriptionState(company._id);
}

/**
 * Creates a Razorpay order + immutable 'created' transaction ledger entry.
 */
export async function createPaidOrder({ companyId, planCode, actorUser }) {
  if (!['monthly', 'yearly', 'three_year'].includes(planCode)) {
    const err = new Error('Please choose a valid paid plan (monthly, yearly, or three_year).');
    err.statusCode = 400;
    throw err;
  }

  const company = await Company.findById(companyId)
    .select('name email phoneNumber gst ownerId')
    .lean();
  if (!company) {
    const err = new Error('Company not found');
    err.statusCode = 404;
    throw err;
  }

  const pricing = await calculatePlanPricing(planCode, company);
  if (!pricing.eligible) {
    const err = new Error(pricing.ineligibleReason || 'Company is not eligible for this plan.');
    err.statusCode = 400;
    throw err;
  }

  const currentSub = await ensureCompanySubscriptionDoc(company);
  const now = new Date();
  const cycleKey = planCode === 'monthly' ? getCycleKey(now) : '';

  if (planCode === 'monthly') {
    const existingPaidCycle = await SubscriptionBillingCycle.findOne({
      companyId: company._id,
      cycleKey,
      invoiceStatus: 'paid',
    }).lean();
    if (existingPaidCycle) {
      const err = new Error(`Billing cycle ${cycleKey} has already been paid.`);
      err.code = 'CYCLE_ALREADY_PAID';
      err.statusCode = 409;
      throw err;
    }
  }

  const transactionId = genRef('TXN');
  const invoiceNumber = genRef('INV');

  // Call Razorpay first — throws 503 RAZORPAY_NOT_CONFIGURED if credentials aren't set
  const order = await createRazorpayOrder({
    amountInr: pricing.totalAmount,
    currency: 'INR',
    receipt: transactionId,
    notes: {
      companyId: company._id.toString(),
      planCode,
      employeeCount: String(pricing.employeeCount),
      transactionId,
    },
  });

  let billingCycleDoc = null;
  if (planCode === 'monthly') {
    const cycleEnd = addMonthsCalendar(now, 1);
    billingCycleDoc = await SubscriptionBillingCycle.findOneAndUpdate(
      { companyId: company._id, cycleKey },
      {
        $set: {
          companyNameSnapshot: company.name || '',
          cycleStart: now,
          cycleEnd,
          dueDate: cycleEnd,
          enrolledEmployeeCount: pricing.employeeCount,
          baseFee: pricing.baseFee,
          perEmployeeFee: pricing.perEmployeeFee,
          totalAmount: pricing.totalAmount,
          invoiceStatus: 'pending',
        },
        $setOnInsert: {
          invoiceNumber,
        },
      },
      { upsert: true, new: true }
    );
  }

  const isUpgrade = Boolean(
    currentSub.currentRecordId &&
      (currentSub.status === 'trial' || currentSub.status === 'active')
  );

  const tx = await SubscriptionTransaction.create({
    transactionId,
    companyId: company._id,
    companyNameSnapshot: company.name || '',
    companyEmail: company.email || '',
    companyPhone: company.phoneNumber || '',
    companyGstSnapshot: company.gst || '',
    paymentGateway: 'razorpay',
    razorpayOrderId: order.id,
    signatureVerified: false,
    amount: pricing.totalAmount,
    currency: 'INR',
    status: 'created',
    transactionAt: now,
    gatewayResponse: { orderStatus: order.status, orderId: order.id },
    planCode: pricing.plan.code,
    planName: pricing.plan.name,
    planType: pricing.plan.planType,
    durationLabel: pricing.plan.durationLabel,
    baseFee: pricing.baseFee,
    employeeCountAtPurchase: pricing.employeeCount,
    perEmployeeFee: pricing.perEmployeeFee,
    totalAmount: pricing.totalAmount,
    isUpgrade,
    previousSubscriptionId: currentSub.currentRecordId || null,
    billingCycleId: billingCycleDoc?._id || null,
    billingCycleKey: cycleKey,
    invoiceId: invoiceNumber,
    invoiceNumber: billingCycleDoc?.invoiceNumber || invoiceNumber,
    invoiceCreatedAt: now,
    invoiceDueDate: now,
    amountBeforeTax: pricing.totalAmount,
    taxBreakdown: null,
    totalPaid: 0,
    outstandingAmount: pricing.totalAmount,
    invoiceStatus: 'issued',
    statusHistory: [
      {
        status: 'created',
        changedAt: now,
        note: `Order created for ${pricing.plan.name}`,
        actorId: String(actorUser?.userId || 'company'),
      },
    ],
  });

  const rz = getRazorpayConfig();
  return {
    keyId: rz.keyId,
    mode: rz.mode,
    order: {
      id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
    },
    transaction: {
      transactionId: tx.transactionId,
      invoiceNumber: tx.invoiceNumber,
      amount: tx.totalAmount,
      planCode: tx.planCode,
      planName: tx.planName,
      employeeCount: tx.employeeCountAtPurchase,
    },
  };
}

/**
 * Verifies Razorpay HMAC signature and atomically activates the paid subscription.
 */
export async function verifyAndActivatePaidSubscription({
  companyId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  paymentMethod = '',
  actorUser,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    const err = new Error('razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.');
    err.statusCode = 400;
    throw err;
  }

  const tx = await SubscriptionTransaction.findOne({
    companyId,
    razorpayOrderId: String(razorpayOrderId).trim(),
  });
  if (!tx) {
    const err = new Error('Matching payment order was not found for this company.');
    err.statusCode = 404;
    throw err;
  }

  // Idempotent return if already verified and activated
  if (tx.status === 'successful' && tx.razorpayPaymentId === razorpayPaymentId) {
    const state = await getCompanySubscriptionState(companyId);
    return { deduplicated: true, transaction: tx, ...state };
  }

  const sigValid = verifyPaymentSignature({
    orderId: razorpayOrderId,
    paymentId: razorpayPaymentId,
    signature: razorpaySignature,
  });

  const now = new Date();
  if (!sigValid) {
    tx.status = 'failed';
    tx.signatureVerified = false;
    tx.failureReason = 'Invalid Razorpay payment signature';
    tx.invoiceStatus = 'failed';
    tx.statusHistory.push({
      status: 'failed',
      changedAt: now,
      note: 'Signature verification failed',
      actorId: String(actorUser?.userId || 'system'),
    });
    await tx.save();

    const err = new Error('Payment signature verification failed.');
    err.code = 'INVALID_PAYMENT_SIGNATURE';
    err.statusCode = 400;
    throw err;
  }

  return _activatePaidTransaction({
    tx,
    razorpayPaymentId,
    paymentMethod,
    signatureVerified: true,
    actorId: String(actorUser?.userId || 'company'),
    actorRole: String(actorUser?.role || 'owner'),
  });
}

async function _activatePaidTransaction({
  tx,
  razorpayPaymentId,
  paymentMethod = '',
  signatureVerified = true,
  actorId = 'system',
  actorRole = 'system',
}) {
  const now = new Date();
  const activePlanCfg = await getActivePlanConfig(tx.planCode);
  const expiryDate = computePeriodEnd(tx.planCode, now, activePlanCfg);
  const currentSub = await CompanySubscription.findOne({ companyId: tx.companyId });
  const prevRecordId = currentSub?.currentRecordId || null;

  // Terminate any active/trial previous subscription cleanly (no concurrent active subscriptions)
  if (prevRecordId) {
    await SubscriptionRecord.updateOne(
      { _id: prevRecordId, status: 'active' },
      { $set: { status: 'upgraded', endedAt: now } }
    );
  }

  const newRecord = await SubscriptionRecord.create({
    companyId: tx.companyId,
    companyNameSnapshot: tx.companyNameSnapshot,
    planCode: tx.planCode,
    planName: tx.planName,
    planType: tx.planType,
    status: 'active',
    startDate: now,
    expiryDate,
    durationLabel: tx.durationLabel,
    baseFee: tx.baseFee,
    employeeCountAtPurchase: tx.employeeCountAtPurchase,
    perEmployeeFee: tx.perEmployeeFee,
    totalAmount: tx.totalAmount,
    isUpgrade: Boolean(prevRecordId),
    previousSubscriptionId: prevRecordId,
    transactionId: tx.transactionId,
    activatedByUserId: actorId,
  });

  await CompanySubscription.findOneAndUpdate(
    { companyId: tx.companyId },
    {
      $set: {
        companyNameSnapshot: tx.companyNameSnapshot,
        activePlanCode: tx.planCode,
        activePlanName: tx.planName,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: expiryDate,
        enrolledEmployeeCountSnapshot: tx.employeeCountAtPurchase,
        baseFee: tx.baseFee,
        perEmployeeFee: tx.perEmployeeFee,
        totalAmount: tx.totalAmount,
        currentRecordId: newRecord._id,
        lastNotifiedDaysRemaining: null,
      },
    },
    { upsert: true, new: true }
  );

  if (tx.billingCycleId) {
    await SubscriptionBillingCycle.updateOne(
      { _id: tx.billingCycleId },
      {
        $set: {
          subscriptionId: newRecord._id,
          invoiceStatus: 'paid',
          transactionId: tx.transactionId,
          paidAt: now,
        },
      }
    );
  }

  tx.razorpayPaymentId = razorpayPaymentId;
  tx.signatureVerified = signatureVerified;
  if (paymentMethod) tx.paymentMethod = paymentMethod;
  tx.status = 'successful';
  tx.verifiedAt = now;
  tx.subscriptionId = newRecord._id;
  tx.subscriptionStartDate = now;
  tx.subscriptionExpiryDate = expiryDate;
  tx.totalPaid = tx.totalAmount;
  tx.outstandingAmount = 0;
  tx.invoiceStatus = 'paid';
  tx.statusHistory.push({
    status: 'successful',
    changedAt: now,
    note: `Activated ${tx.planName} until ${expiryDate.toISOString().slice(0, 10)}`,
    actorId,
  });
  await tx.save();

  await SubscriptionAuditLog.create({
    actorId,
    actorRole,
    companyId: tx.companyId,
    action: prevRecordId ? 'subscription_upgraded' : 'subscription_activated',
    targetType: 'SubscriptionTransaction',
    targetId: tx.transactionId,
    details: {
      planCode: tx.planCode,
      amount: tx.totalAmount,
      employeeCount: tx.employeeCountAtPurchase,
      expiryDate,
    },
  });

  emitToCompany('subscription:updated', tx.companyId, {
    status: 'active',
    planCode: tx.planCode,
    currentPeriodEnd: expiryDate,
  });

  const state = await getCompanySubscriptionState(tx.companyId);
  return { deduplicated: false, transaction: tx, ...state };
}

export async function recordFailedPayment({
  companyId,
  razorpayOrderId,
  razorpayPaymentId = '',
  reason = 'Payment failed',
  actorUser,
}) {
  const tx = await SubscriptionTransaction.findOne({
    companyId,
    razorpayOrderId: String(razorpayOrderId || '').trim(),
  });
  if (!tx) return null;

  // Never overwrite a successful payment record
  if (tx.status === 'successful') {
    return tx;
  }

  const now = new Date();
  if (razorpayPaymentId) tx.razorpayPaymentId = razorpayPaymentId;
  tx.status = 'failed';
  tx.failureReason = String(reason || 'Payment failed');
  tx.invoiceStatus = 'failed';
  tx.statusHistory.push({
    status: 'failed',
    changedAt: now,
    note: tx.failureReason,
    actorId: String(actorUser?.userId || 'company'),
  });
  await tx.save();

  if (tx.billingCycleId) {
    await SubscriptionBillingCycle.updateOne(
      { _id: tx.billingCycleId, invoiceStatus: { $ne: 'paid' } },
      { $set: { invoiceStatus: 'failed' } }
    );
  }

  return tx;
}

export async function processRazorpayWebhook({ rawBody, signature, eventIdHeader }) {
  const cfg = getRazorpayConfig();
  if (!cfg.webhookConfigured) {
    const err = new Error('Razorpay webhook secret is not configured');
    err.statusCode = 503;
    throw err;
  }

  const validSig = verifyWebhookSignature({ rawBody, signature });
  if (!validSig) {
    const err = new Error('Invalid Razorpay webhook signature');
    err.statusCode = 400;
    throw err;
  }

  const payload = JSON.parse(rawBody.toString('utf8'));
  const eventType = String(payload?.event || '');
  const paymentEntity = payload?.payload?.payment?.entity || {};
  const refundEntity = payload?.payload?.refund?.entity || {};

  const orderId = String(paymentEntity.order_id || '');
  const paymentId = String(paymentEntity.id || refundEntity.payment_id || '');
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const eventId = String(eventIdHeader || `${eventType}:${paymentId || orderId}:${payloadHash.slice(0, 16)}`);

  try {
    await PaymentWebhookEvent.create({
      eventId,
      eventType,
      orderId,
      paymentId,
      payloadHash,
      status: 'processed',
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { deduplicated: true, eventId };
    }
    throw err;
  }

  if (eventType === 'payment.captured' && orderId) {
    const tx = await SubscriptionTransaction.findOne({ razorpayOrderId: orderId });
    if (tx && tx.status !== 'successful') {
      await _activatePaidTransaction({
        tx,
        razorpayPaymentId: paymentId,
        paymentMethod: String(paymentEntity.method || ''),
        signatureVerified: true,
        actorId: 'razorpay_webhook',
        actorRole: 'webhook',
      });
    }
  } else if (eventType === 'payment.failed' && orderId) {
    const tx = await SubscriptionTransaction.findOne({ razorpayOrderId: orderId });
    if (tx && tx.status !== 'successful') {
      await recordFailedPayment({
        companyId: tx.companyId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        reason: paymentEntity.error_description || 'Gateway reported payment failure',
      });
    }
  } else if ((eventType === 'refund.created' || eventType === 'refund.processed') && paymentId) {
    const tx = await SubscriptionTransaction.findOne({ razorpayPaymentId: paymentId });
    if (tx) {
      const refInr = Number(refundEntity.amount || 0) / 100;
      const isFull = refInr >= tx.totalAmount;
      tx.refundAmount = (tx.refundAmount || 0) + refInr;
      tx.status = isFull ? 'refunded' : 'partially_refunded';
      tx.invoiceStatus = isFull ? 'refunded' : tx.invoiceStatus;
      tx.statusHistory.push({
        status: tx.status,
        changedAt: new Date(),
        note: `Webhook ${eventType}: ₹${refInr}`,
        actorId: 'razorpay_webhook',
      });
      await tx.save();
    }
  }

  return { deduplicated: false, eventId, eventType };
}
