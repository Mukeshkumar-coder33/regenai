import express from 'express';
import {
  requireSalesEnabled,
  requireCompanySalesAdmin,
} from '../middleware/salesAuth.js';
import {
  createSalesEntry,
  updateMySalesEntry,
  getMySales,
  getMySalesById,
  getCompanySalesEmployees,
  getCompanyEmployeeSalesDetails,
  getCompanySalesSummary,
  getCompanySalesReports,
  exportCompanySalesExcel,
} from '../controllers/salesController.js';

const router = express.Router();

// All /api/sales routes enforce company sales module enablement
router.use(requireSalesEnabled);

// Employee routes
router.post('/', createSalesEntry);
router.put('/:id', updateMySalesEntry);
router.get('/my-sales', getMySales);
router.get('/my-sales/:id', getMySalesById);

// Company Owner / Admin routes
router.get('/company/employees', requireCompanySalesAdmin, getCompanySalesEmployees);
router.get('/company/employee/:employeeId', requireCompanySalesAdmin, getCompanyEmployeeSalesDetails);
router.get('/company/summary', requireCompanySalesAdmin, getCompanySalesSummary);
router.get('/company/reports', requireCompanySalesAdmin, getCompanySalesReports);
router.get('/company/export', requireCompanySalesAdmin, exportCompanySalesExcel);

export default router;
