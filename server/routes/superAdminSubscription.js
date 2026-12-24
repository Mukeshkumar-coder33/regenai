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
  extendCompanySubscription,
  recordSuperAdminRefund,
} from '../controllers/superAdminSubscriptionController.js';
import {
  getSuperAdminOverview,
  getSuperAdminCompaniesDirectory,
  getSuperAdminCompanyDetail,
  getSuperAdminPayments,
  getSuperAdminPeriodReport,
  exportSuperAdminPeriodReportExcel,
  getSuperAdminPlans,
  previewSuperAdminPlanPrice,
  updateSuperAdminPlan,
  getSuperAdminAnalytics,
} from '../controllers/superAdminPortalController.js';
import {
  previewCompanyDeletionEndpoint,
  deleteCompanyEndpoint,
  previewEmployeeRemovalEndpoint,
  removeEmployeeBySuperAdminEndpoint,
  getDeletionAuditHistoryEndpoint,
} from '../controllers/deletionController.js';

const router = express.Router();

router.use(requireSuperAdminRole);

router.get('/overview', getSuperAdminOverview);
router.get('/companies-directory', getSuperAdminCompaniesDirectory);
router.get('/companies-directory/:companyId', getSuperAdminCompanyDetail);
router.get('/companies-directory/:companyId/delete-preview', previewCompanyDeletionEndpoint);
router.delete('/companies-directory/:companyId', deleteCompanyEndpoint);
router.get('/companies-directory/:companyId/employees/:employeeId/remove-preview', previewEmployeeRemovalEndpoint);
router.delete('/companies-directory/:companyId/employees/:employeeId', removeEmployeeBySuperAdminEndpoint);
router.get('/deletion-audit', getDeletionAuditHistoryEndpoint);
router.get('/payments', getSuperAdminPayments);
router.get('/reports/period', getSuperAdminPeriodReport);
router.get('/reports/export', exportSuperAdminPeriodReportExcel);
router.get('/plans', getSuperAdminPlans);
router.get('/plans/preview', previewSuperAdminPlanPrice);
router.put('/plans/:planCode', updateSuperAdminPlan);
router.get('/analytics', getSuperAdminAnalytics);

router.get('/dashboard', getSuperAdminSubscriptionDashboard);
router.get('/companies', getSuperAdminCompaniesSubscriptions);
router.get('/company/:companyId', getSuperAdminCompanyHistory);
router.post('/companies/:companyId/extend', extendCompanySubscription);
router.get('/transactions', getSuperAdminAllTransactions);
router.get('/transactions/export', exportSuperAdminTransactions);
router.get('/transactions/:id', getSuperAdminTransactionDetails);
router.post('/transactions/:id/refund', recordSuperAdminRefund);
router.get('/reports/revenue', getSuperAdminRevenueReports);

export default router;
