import mongoose from 'mongoose';
import Company from '../models/Company.js';
import CompanySubscription from '../models/CompanySubscription.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import SubscriptionTransaction from '../models/SubscriptionTransaction.js';
import SubscriptionBillingCycle from '../models/SubscriptionBillingCycle.js';
import SubscriptionAuditLog from '../models/SubscriptionAuditLog.js';
import {
  buildTransactionsExcelBuffer,
  buildTransactionsCsv,
} from '../services/subscriptionExcelService.js';

function buildTransactionMatch(query) {
  const match = {};
  const search = String(query.search || '').trim();
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: escaped, $options: 'i' };
    const orConds = [
      { companyNameSnapshot: regex },
      { transactionId: regex },
      { razorpayPaymentId: regex },
      { razorpayOrderId: regex },
      { invoiceNumber: regex },
    ];
    if (mongoose.isValidObjectId(search)) {
      orConds.push({ companyId: new mongoose.Types.ObjectId(search) });
    }
    match.$or = orConds;
  }

  if (query.planCode && query.planCode !== 'all') {
    match.planCode = String(query.planCode).trim();
  }
  if (query.status && query.status !== 'all') {
    match.status = String(query.status).trim();
  }
  if (query.companyId && mongoose.isValidObjectId(query.companyId)) {
    match.companyId = new mongoose.Types.ObjectId(query.companyId);
  }

  if (query.startDate || query.endDate) {
    match.transactionAt = {};
    if (query.startDate) {
      match.transactionAt.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
    }
    if (query.endDate) {
      match.transactionAt.$lte = new Date(`${query.endDate}T23:59:59.999Z`);
    }
  }

  if (query.minAmount || query.maxAmount) {
    match.totalAmount = {};
    if (query.minAmount !== undefined && query.minAmount !== '') {
      match.totalAmount.$gte = Number(query.minAmount);
    }
    if (query.maxAmount !== undefined && query.maxAmount !== '') {
      match.totalAmount.$lte = Number(query.maxAmount);
    }
  }

  return match;
}

export const getSuperAdminSubscriptionDashboard = async (_req, res) => {
  try {
    const now = new Date();
    const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

    const [
      totalCompanies,
      subAgg,
      expiringSoonCount,
      txStatusAgg,
      monthRevAgg,
      yearRevAgg,
      planRevAgg,
      pendingCompanyIds,
      failedCompanyIds,
    ] = await Promise.all([
      Company.countDocuments({}),
      CompanySubscription.aggregate([
        {
          $group: {
            _id: { status: '$status', plan: '$activePlanCode' },
            count: { $sum: 1 },
          },
        },
      ]),
      CompanySubscription.countDocuments({
        status: { $in: ['trial', 'active'] },
        currentPeriodEnd: { $gt: now, $lte: sevenDaysAhead },
      }),
      SubscriptionTransaction.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$totalAmount' },
            refundAmount: { $sum: '$refundAmount' },
          },
        },
      ]),
      SubscriptionTransaction.aggregate([
        {
          $match: {
            status: 'successful',
            transactionAt: { $gte: monthStart },
          },
        },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]),
      SubscriptionTransaction.aggregate([
        {
          $match: {
            status: 'successful',
            transactionAt: { $gte: yearStart },
          },
        },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]),
      SubscriptionTransaction.aggregate([
        { $match: { status: 'successful' } },
        { $group: { _id: '$planCode', total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      ]),
      SubscriptionTransaction.distinct('companyId', { status: { $in: ['created', 'pending', 'authorized'] } }),
      SubscriptionTransaction.distinct('companyId', { status: 'failed' }),
    ]);

    let freeTrialCount = 0;
    let monthlyCount = 0;
    let yearlyCount = 0;
    let threeYearCount = 0;
    let expiredCount = 0;
    let activeCount = 0;

    for (const row of subAgg) {
      const st = row._id?.status;
      const pl = row._id?.plan;
      if (st === 'trial') {
        freeTrialCount += row.count;
        activeCount += row.count;
      } else if (st === 'active') {
        activeCount += row.count;
        if (pl === 'monthly') monthlyCount += row.count;
        else if (pl === 'yearly') yearlyCount += row.count;
        else if (pl === 'three_year') threeYearCount += row.count;
      } else if (st === 'expired') {
        expiredCount += row.count;
      }
    }

    const txByStatus = new Map(txStatusAgg.map((r) => [r._id, r]));
    const successfulTx = txByStatus.get('successful') || { count: 0, amount: 0 };
    const failedTx = txByStatus.get('failed') || { count: 0, amount: 0 };
    const createdTx = txByStatus.get('created') || { count: 0, amount: 0 };
    const pendingTx = txByStatus.get('pending') || { count: 0, amount: 0 };
    const refundedTx = txByStatus.get('refunded') || { count: 0, amount: 0, refundAmount: 0 };
    const partRefundTx = txByStatus.get('partially_refunded') || { count: 0, amount: 0, refundAmount: 0 };

    const planRevMap = new Map(planRevAgg.map((r) => [r._id, r.total]));

    return res.status(200).json({
      subscriptions: {
        totalCompanies,
        freeTrialCount,
        monthlyCount,
        yearlyCount,
        threeYearCount,
        expiredCount,
        activeCount,
        expiringWithin7Days: expiringSoonCount,
        companiesWithPendingPayments: pendingCompanyIds.length,
        companiesWithFailedPayments: failedCompanyIds.length,
      },
      transactions: {
        totalSuccessful: successfulTx.count,
        totalFailed: failedTx.count,
        totalPending: createdTx.count + pendingTx.count,
        totalRefunded: refundedTx.count + partRefundTx.count,
        collectedRevenue: successfulTx.amount,
        currentMonthRevenue: monthRevAgg[0]?.total || 0,
        currentYearRevenue: yearRevAgg[0]?.total || 0,
        monthlyPlanRevenue: planRevMap.get('monthly') || 0,
        yearlyPlanRevenue: planRevMap.get('yearly') || 0,
        threeYearPlanRevenue: planRevMap.get('three_year') || 0,
        pendingAmount: createdTx.amount + pendingTx.amount,
        failedAmount: failedTx.amount,
        refundedAmount: (refundedTx.refundAmount || refundedTx.amount || 0) + (partRefundTx.refundAmount || 0),
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getSuperAdminCompaniesSubscriptions = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
    const search = String(req.query.search || '').trim();
    const statusFilter = String(req.query.status || 'all').trim();

    const companyFilter = {};
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      companyFilter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [companies, totalCompanies] = await Promise.all([
      Company.find(companyFilter)
        .select('name email phoneNumber status ownerId createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Company.countDocuments(companyFilter),
    ]);

    const companyIds = companies.map((c) => c._id);
    const subs = await CompanySubscription.find({ companyId: { $in: companyIds } }).lean();
    const subMap = new Map(subs.map((s) => [s.companyId.toString(), s]));

    let rows = companies.map((c) => {
      const s = subMap.get(c._id.toString());
      return {
        companyId: c._id.toString(),
        companyName: c.name,
        email: c.email || '',
        phoneNumber: c.phoneNumber || '',
        companyStatus: c.status,
        subscriptionStatus: s?.status || 'none',
        activePlanCode: s?.activePlanCode || null,
        activePlanName: s?.activePlanName || 'Not Activated',
        trialUsed: Boolean(s?.trialUsed),
        currentPeriodStart: s?.currentPeriodStart || null,
        currentPeriodEnd: s?.currentPeriodEnd || null,
        enrolledEmployeeCountSnapshot: s?.enrolledEmployeeCountSnapshot || 0,
        totalAmount: s?.totalAmount || 0,
      };
    });

    if (statusFilter !== 'all') {
      rows = rows.filter((r) => r.subscriptionStatus === statusFilter);
    }

    return res.status(200).json({
      companies: rows,
      pagination: {
        page,
        limit,
        total: totalCompanies,
        totalPages: Math.max(1, Math.ceil(totalCompanies / limit)),
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getSuperAdminAllTransactions = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
    const match = buildTransactionMatch(req.query || {});

    const [transactions, total] = await Promise.all([
      SubscriptionTransaction.find(match)
        .sort({ transactionAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SubscriptionTransaction.countDocuments(match),
    ]);

    return res.status(200).json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getSuperAdminTransactionDetails = async (req, res) => {
  try {
    const key = String(req.params.id || '').trim();
    const tx = await SubscriptionTransaction.findOne(
      mongoose.isValidObjectId(key) ? { $or: [{ _id: key }, { transactionId: key }] } : { transactionId: key }
    ).lean();
    if (!tx) {
      return res.status(404).json({ message: 'Transaction not found' });
    }

    const [company, subscription] = await Promise.all([
      Company.findById(tx.companyId).select('name email phoneNumber city state gst status').lean(),
      tx.subscriptionId ? SubscriptionRecord.findById(tx.subscriptionId).lean() : null,
    ]);

    return res.status(200).json({ transaction: tx, company, subscription });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getSuperAdminCompanyHistory = async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!mongoose.isValidObjectId(companyId)) {
      return res.status(400).json({ message: 'Invalid companyId' });
    }

    const [company, currentSubscription, records, transactions, billingCycles, auditLogs] =
      await Promise.all([
        Company.findById(companyId).select('name email phoneNumber city state gst status ownerId createdAt').lean(),
        CompanySubscription.findOne({ companyId }).lean(),
        SubscriptionRecord.find({ companyId }).sort({ createdAt: -1 }).lean(),
        SubscriptionTransaction.find({ companyId }).sort({ transactionAt: -1 }).lean(),
        SubscriptionBillingCycle.find({ companyId }).sort({ cycleKey: -1 }).lean(),
        SubscriptionAuditLog.find({ companyId }).sort({ createdAt: -1 }).limit(100).lean(),
      ]);

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    return res.status(200).json({
      company,
      currentSubscription,
      subscriptionHistory: records,
      transactions,
      billingCycles,
      auditLogs,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getSuperAdminRevenueReports = async (req, res) => {
  try {
    const granularity = String(req.query.granularity || 'monthly').toLowerCase();
    const match = buildTransactionMatch({ ...req.query, status: req.query.status || 'successful' });

    let groupStage;
    if (granularity === 'daily') {
      groupStage = { _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionAt' } } };
    } else if (granularity === 'weekly') {
      groupStage = { _id: { $dateToString: { format: '%G-W%V', date: '$transactionAt' } } };
    } else if (granularity === 'yearly') {
      groupStage = { _id: { $dateToString: { format: '%Y', date: '$transactionAt' } } };
    } else if (granularity === 'company') {
      groupStage = { _id: '$companyId', companyName: { $last: '$companyNameSnapshot' } };
    } else if (granularity === 'plan') {
      groupStage = { _id: '$planCode', planName: { $last: '$planName' } };
    } else if (granularity === 'status') {
      delete match.status;
      groupStage = { _id: '$status' };
    } else if (granularity === 'refunds') {
      match.status = { $in: ['refunded', 'partially_refunded'] };
      groupStage = { _id: '$planCode', refundTotal: { $sum: '$refundAmount' } };
    } else {
      groupStage = { _id: { $dateToString: { format: '%Y-%m', date: '$transactionAt' } } };
    }

    const rows = await SubscriptionTransaction.aggregate([
      { $match: match },
      {
        $group: {
          ...groupStage,
          count: { $sum: 1 },
          totalAmount: { $sum: '$totalAmount' },
          refundAmount: { $sum: '$refundAmount' },
        },
      },
      { $sort: { _id: -1 } },
    ]);

    return res.status(200).json({ granularity, rows });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const exportSuperAdminTransactions = async (req, res) => {
  try {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const match = buildTransactionMatch(req.query || {});
    const transactions = await SubscriptionTransaction.find(match)
      .sort({ transactionAt: -1 })
      .lean();

    await SubscriptionAuditLog.create({
      actorId: String(req.user?.userId || 'superadmin'),
      actorRole: 'param',
      action: `export_transactions_${format}`,
      details: { count: transactions.length, filters: req.query },
    });

    if (format === 'csv') {
      const csv = buildTransactionsCsv(transactions);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ReGen_Subscription_Transactions.csv"');
      return res.status(200).send(csv);
    }

    const buffer = await buildTransactionsExcelBuffer(transactions);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="ReGen_Subscription_Transactions.xlsx"');
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const recordSuperAdminRefund = async (req, res) => {
  try {
    const key = String(req.params.id || '').trim();
    const { refundAmount, reason } = req.body || {};
    const tx = await SubscriptionTransaction.findOne(
      mongoose.isValidObjectId(key) ? { $or: [{ _id: key }, { transactionId: key }] } : { transactionId: key }
    );
    if (!tx) {
      return res.status(404).json({ message: 'Transaction not found' });
    }
    if (tx.status !== 'successful' && tx.status !== 'partially_refunded') {
      return res.status(400).json({ message: 'Only successful transactions can be refunded.' });
    }
    const amt = Number(refundAmount || tx.totalAmount);
    if (!Number.isFinite(amt) || amt <= 0 || tx.refundAmount + amt > tx.totalAmount) {
      return res.status(400).json({ message: 'Invalid refund amount.' });
    }

    tx.refundAmount = (tx.refundAmount || 0) + amt;
    tx.refundReason = String(reason || 'Super Admin recorded refund');
    const isFull = tx.refundAmount >= tx.totalAmount;
    tx.status = isFull ? 'refunded' : 'partially_refunded';
    tx.invoiceStatus = isFull ? 'refunded' : tx.invoiceStatus;
    tx.statusHistory.push({
      status: tx.status,
      changedAt: new Date(),
      note: `Refund ₹${amt}: ${tx.refundReason}`,
      actorId: String(req.user?.userId || 'superadmin'),
    });
    await tx.save();

    await SubscriptionAuditLog.create({
      actorId: String(req.user?.userId || 'superadmin'),
      actorRole: 'param',
      companyId: tx.companyId,
      action: 'refund_recorded',
      targetType: 'SubscriptionTransaction',
      targetId: tx.transactionId,
      details: { refundAmount: amt, reason: tx.refundReason },
    });

    return res.status(200).json({ transaction: tx });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const PLAN_LABELS = {
  trial: 'Free Trial',
  monthly: 'Monthly',
  yearly: 'Yearly',
  three_year: 'Three-Year Plan',
};

export const extendCompanySubscription = async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!companyId || !mongoose.isValidObjectId(companyId)) {
      return res.status(400).json({ message: 'Valid companyId is required' });
    }

    const company = await Company.findById(companyId).select('name').lean();
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    const requestedPlan = String(req.body?.planCode || '').trim().toLowerCase();
    if (requestedPlan && !['trial', 'monthly', 'yearly', 'three_year'].includes(requestedPlan)) {
      return res.status(400).json({ message: 'Invalid subscription plan code' });
    }

    const durationValue = Number(req.body?.durationValue);
    const durationUnit = String(req.body?.durationUnit || 'days').trim().toLowerCase();
    const note = String(req.body?.note || '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey || '').trim();

    if (!Number.isFinite(durationValue) || durationValue <= 0 || durationValue > 3650 || !Number.isInteger(durationValue)) {
      return res.status(400).json({ message: 'Duration must be a positive whole number' });
    }
    if (!['days', 'months', 'years'].includes(durationUnit)) {
      return res.status(400).json({ message: 'Duration unit must be days, months, or years' });
    }

    if (idempotencyKey) {
      const existingAudit = await SubscriptionAuditLog.findOne({
        companyId,
        action: 'superadmin_subscription_extended',
        'details.idempotencyKey': idempotencyKey,
      }).lean();
      if (existingAudit) {
        const currentSub = await CompanySubscription.findOne({ companyId }).lean();
        return res.status(200).json({
          deduplicated: true,
          companyName: company.name,
          subscription: currentSub,
        });
      }
    }

    let sub = await CompanySubscription.findOne({ companyId });
    if (!sub) {
      sub = new CompanySubscription({
        companyId,
        activePlanCode: requestedPlan || 'trial',
        activePlanName: PLAN_LABELS[requestedPlan || 'trial'],
        status: (requestedPlan || 'trial') === 'trial' ? 'trial' : 'active',
      });
    }

    const effectivePlan = requestedPlan || sub.activePlanCode || 'trial';
    const now = new Date();
    const existingEnd =
      effectivePlan === 'trial'
        ? (sub.trialExpiresAt || sub.currentPeriodEnd)
        : (sub.currentPeriodEnd || sub.trialExpiresAt);

    // Extend from current expiry if still in future, otherwise from now
    const baseDate = existingEnd && new Date(existingEnd) > now ? new Date(existingEnd) : new Date(now);
    const nextExpiry = new Date(baseDate);
    if (durationUnit === 'days') {
      nextExpiry.setDate(nextExpiry.getDate() + durationValue);
    } else if (durationUnit === 'months') {
      nextExpiry.setMonth(nextExpiry.getMonth() + durationValue);
    } else if (durationUnit === 'years') {
      nextExpiry.setFullYear(nextExpiry.getFullYear() + durationValue);
    }

    const prevExpiry = existingEnd ? new Date(existingEnd) : null;
    sub.activePlanCode = effectivePlan;
    sub.activePlanName = PLAN_LABELS[effectivePlan] || sub.activePlanName || effectivePlan;
    sub.status = effectivePlan === 'trial' ? 'trial' : 'active';
    if (!sub.currentPeriodStart) sub.currentPeriodStart = now;
    sub.currentPeriodEnd = nextExpiry;
    if (effectivePlan === 'trial') {
      sub.trialUsed = true;
      if (!sub.trialActivatedAt) sub.trialActivatedAt = now;
      sub.trialExpiresAt = nextExpiry;
    }
    await sub.save();

    if (sub.currentRecordId) {
      await SubscriptionRecord.updateOne(
        { _id: sub.currentRecordId, companyId },
        {
          $set: {
            planCode: effectivePlan,
            planName: sub.activePlanName,
            status: sub.status,
            endDate: nextExpiry,
          },
        }
      ).catch(() => {});
    }

    await SubscriptionAuditLog.create({
      actorId: String(req.user?.userId || 'superadmin'),
      actorRole: 'param',
      companyId,
      action: 'superadmin_subscription_extended',
      targetType: 'CompanySubscription',
      targetId: String(sub._id),
      details: {
        planCode: effectivePlan,
        planName: sub.activePlanName,
        durationValue,
        durationUnit,
        previousExpiry: prevExpiry ? prevExpiry.toISOString() : null,
        newExpiry: nextExpiry.toISOString(),
        note: note || `Extended by ${durationValue} ${durationUnit}`,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      },
    });

    return res.status(200).json({
      companyId,
      companyName: company.name,
      planCode: sub.activePlanCode,
      planName: sub.activePlanName,
      status: sub.status,
      previousExpiry: prevExpiry ? prevExpiry.toISOString() : null,
      newExpiry: nextExpiry.toISOString(),
      subscription: sub,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};
