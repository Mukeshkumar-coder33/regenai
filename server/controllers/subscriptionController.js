import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import SubscriptionTransaction from '../models/SubscriptionTransaction.js';
import SubscriptionBillingCycle from '../models/SubscriptionBillingCycle.js';
import {
  SUBSCRIPTION_PLANS,
  calculatePlanPricing,
} from '../services/subscriptionPlanService.js';
import {
  getCompanySubscriptionState,
  activateFreeTrial,
  createPaidOrder,
  verifyAndActivatePaidSubscription,
  recordFailedPayment,
  processRazorpayWebhook,
} from '../services/subscriptionService.js';

export const getMySubscriptionStatus = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const state = await getCompanySubscriptionState(companyId);
    return res.status(200).json(state);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const getPlansCatalog = async (_req, res) => {
  return res.status(200).json({ plans: Object.values(SUBSCRIPTION_PLANS) });
};

export const calculateMonthlyPricingController = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const quote = await calculatePlanPricing('monthly', companyId);
    return res.status(200).json(quote);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const activateTrialController = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const state = await activateFreeTrial({ companyId, actorUser: req.user });
    return res.status(200).json({
      message: '30-day Free Trial activated successfully.',
      ...state,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      message: error.message,
      code: error.code,
    });
  }
};

export const createSubscriptionOrderController = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const planCode = String(req.body?.planCode || '').trim();
    const result = await createPaidOrder({
      companyId,
      planCode,
      actorUser: req.user,
    });
    return res.status(201).json(result);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      message: error.message,
      code: error.code,
    });
  }
};

export const verifySubscriptionPaymentController = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      paymentMethod,
    } = req.body || {};

    const result = await verifyAndActivatePaidSubscription({
      companyId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      paymentMethod,
      actorUser: req.user,
    });
    return res.status(200).json({
      message: 'Payment verified and subscription activated.',
      ...result,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      message: error.message,
      code: error.code,
    });
  }
};

export const recordPaymentFailureController = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const { razorpayOrderId, razorpayPaymentId, reason } = req.body || {};
    const tx = await recordFailedPayment({
      companyId,
      razorpayOrderId,
      razorpayPaymentId,
      reason,
      actorUser: req.user,
    });
    return res.status(200).json({ recorded: Boolean(tx), transaction: tx });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getMySubscriptionHistory = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const records = await SubscriptionRecord.find({ companyId })
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({ records });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const getMyTransactions = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));

    const [transactions, total] = await Promise.all([
      SubscriptionTransaction.find({ companyId })
        .sort({ transactionAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SubscriptionTransaction.countDocuments({ companyId }),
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

export const getMyInvoices = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));

    const [invoices, total] = await Promise.all([
      SubscriptionTransaction.find({ companyId, invoiceNumber: { $ne: '' } })
        .select(
          'transactionId invoiceId invoiceNumber invoiceCreatedAt invoiceDueDate invoiceStatus planName planCode employeeCountAtPurchase baseFee perEmployeeFee amountBeforeTax totalAmount totalPaid outstandingAmount status transactionAt'
        )
        .sort({ invoiceCreatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SubscriptionTransaction.countDocuments({ companyId, invoiceNumber: { $ne: '' } }),
    ]);

    return res.status(200).json({
      invoices,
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

export const getMyBillingCycles = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const cycles = await SubscriptionBillingCycle.find({ companyId })
      .sort({ cycleKey: -1 })
      .lean();
    return res.status(200).json({ cycles });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const razorpayWebhookHandler = async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const eventIdHeader = req.headers['x-razorpay-event-id'];
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}));

    const result = await processRazorpayWebhook({
      rawBody,
      signature: String(signature || ''),
      eventIdHeader: eventIdHeader ? String(eventIdHeader) : '',
    });
    return res.status(200).json({ received: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ message: error.message });
  }
};
