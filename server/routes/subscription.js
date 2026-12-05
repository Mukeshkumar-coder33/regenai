import express from 'express';
import { requireCompanyBillingRole } from '../middleware/subscriptionAuth.js';
import {
  getMySubscriptionStatus,
  getPlansCatalog,
  calculateMonthlyPricingController,
  activateTrialController,
  createSubscriptionOrderController,
  verifySubscriptionPaymentController,
  recordPaymentFailureController,
  getMySubscriptionHistory,
  getMyTransactions,
  getMyInvoices,
  getMyBillingCycles,
} from '../controllers/subscriptionController.js';

const router = express.Router();

// Accessible to authenticated company users (including employees checking entitlement status)
router.get('/status', getMySubscriptionStatus);
router.get('/plans', getPlansCatalog);
router.get('/monthly-quote', calculateMonthlyPricingController);

// Company owner / admin billing actions
router.post('/activate-trial', requireCompanyBillingRole, activateTrialController);
router.post('/create-order', requireCompanyBillingRole, createSubscriptionOrderController);
router.post('/verify-payment', requireCompanyBillingRole, verifySubscriptionPaymentController);
router.post('/payment-failed', requireCompanyBillingRole, recordPaymentFailureController);
router.get('/history', requireCompanyBillingRole, getMySubscriptionHistory);
router.get('/transactions', requireCompanyBillingRole, getMyTransactions);
router.get('/invoices', requireCompanyBillingRole, getMyInvoices);
router.get('/billing-cycles', requireCompanyBillingRole, getMyBillingCycles);

export default router;
