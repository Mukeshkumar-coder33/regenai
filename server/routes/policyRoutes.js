import express from 'express';
import {
  getEmployeePolicyStatus,
  acceptPolicy,
  acceptAllPendingPolicies,
  declinePolicy,
  getCompanyPolicyReviews,
  allowEmployeeWorkForward,
  getCompanyPolicies,
  getCompanyPolicyById,
  createCompanyPolicy,
  updateCompanyPolicy,
  publishCompanyPolicy,
  deleteCompanyPolicy,
  getCompanyPolicyHistory,
  getPublishedCompanyPolicies,
  getPublishedCompanyPolicyById,
  downloadCompanyPolicyPdf,
  downloadCompleteCompanyPolicyPdf,
} from '../controllers/policyController.js';

const router = express.Router();

// Existing policy acknowledgment routes
router.get('/employee-status', getEmployeePolicyStatus);
router.post('/accept-all', acceptAllPendingPolicies);
router.post('/:policyId/accept', acceptPolicy);
router.post('/:policyId/decline', declinePolicy);
router.get('/reviews', getCompanyPolicyReviews);
router.post('/acknowledgments/:id/allow', allowEmployeeWorkForward);

// Employee published policy routes (strictly published & company-scoped)
router.get('/published', getPublishedCompanyPolicies);
router.get('/published/complete-pdf', downloadCompleteCompanyPolicyPdf);
router.get('/published/:policyId', getPublishedCompanyPolicyById);
router.get('/published/:policyId/pdf', downloadCompanyPolicyPdf);

// Company Owner centralized policy management routes
router.get('/complete-pdf', downloadCompleteCompanyPolicyPdf);
router.get('/', getCompanyPolicies);
router.post('/', createCompanyPolicy);
router.get('/:policyId', getCompanyPolicyById);
router.put('/:policyId', updateCompanyPolicy);
router.delete('/:policyId', deleteCompanyPolicy);
router.post('/:policyId/publish', publishCompanyPolicy);
router.get('/:policyId/history', getCompanyPolicyHistory);
router.get('/:policyId/pdf', downloadCompanyPolicyPdf);

export default router;
