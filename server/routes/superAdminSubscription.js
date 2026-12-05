import express from 'express';
import { requireSuperAdminRole } from '../middleware/subscriptionAuth.js';
import {
  getSuperAdminSubscriptionDashboard,
  getSuperAdminCompaniesSubscriptions,
  getSuperAdminAllTransactions,
  getSuperAdminTransactionDetails,
  getSuperAdminCompanyHistory,
  getSuperAdminRevenueReports,
  exportSuperAdminTransactions,
  recordSuperAdminRefund,
} from '../controllers/superAdminSubscriptionController.js';

const router = express.Router();

router.use(requireSuperAdminRole);

router.get('/dashboard', getSuperAdminSubscriptionDashboard);
router.get('/companies', getSuperAdminCompaniesSubscriptions);
router.get('/company/:companyId', getSuperAdminCompanyHistory);
router.get('/transactions', getSuperAdminAllTransactions);
router.get('/transactions/export', exportSuperAdminTransactions);
router.get('/transactions/:id', getSuperAdminTransactionDetails);
router.post('/transactions/:id/refund', recordSuperAdminRefund);
router.get('/reports/revenue', getSuperAdminRevenueReports);

export default router;
