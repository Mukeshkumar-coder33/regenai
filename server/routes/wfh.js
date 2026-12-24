import express from 'express';
import {
  approveWfhExtension,
  approveWfhRequest,
  assignWfhByOwner,
  extendWfhByOwner,
  getCompanyActiveWfh,
  getCompanyUpcomingWfh,
  getCompanyWfhHistory,
  getCompanyWfhRequests,
  getMyWfhRequests,
  getMyWfhStatus,
  getWfhSettings,
  rejectWfhExtension,
  rejectWfhRequest,
  submitWfhExtension,
  submitWfhRequest,
  updateWfhSettings,
} from '../controllers/wfhController.js';

const router = express.Router();

// Shared settings
router.get('/settings', getWfhSettings);
router.put('/settings', updateWfhSettings);

// Employee routes
router.post('/request', submitWfhRequest);
router.get('/my-requests', getMyWfhRequests);
router.get('/my-status', getMyWfhStatus);
router.post('/:requestId/extension', submitWfhExtension);

// Company Owner / Admin routes
router.get('/company/requests', getCompanyWfhRequests);
router.get('/company/active', getCompanyActiveWfh);
router.get('/company/upcoming', getCompanyUpcomingWfh);
router.get('/company/history', getCompanyWfhHistory);
router.post('/company/assign', assignWfhByOwner);
router.put('/:requestId/company/extend', extendWfhByOwner);
router.put('/:requestId/approve', approveWfhRequest);
router.put('/:requestId/reject', rejectWfhRequest);
router.put('/:requestId/extension/approve', approveWfhExtension);
router.put('/:requestId/extension/reject', rejectWfhExtension);

export default router;
