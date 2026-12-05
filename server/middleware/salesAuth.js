import Company from '../models/Company.js';
import { resolveCompanyId } from '../utils/resolveCompanyId.js';

const COMPANY_ADMIN_ROLES = new Set(['owner', 'admin', 'param']);

export function isCompanyAdminRole(role) {
  return COMPANY_ADMIN_ROLES.has(String(role || '').toLowerCase());
}

/**
 * Resolves the authenticated user's company and verifies Sales module enablement.
 * Never trusts client-supplied companyId for non-SuperAdmin users.
 */
export async function requireSalesEnabled(req, res, next) {
  try {
    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }

    const company = await Company.findById(companyId)
      .select('name ownerId salesSettings establishmentYear establishmentMonth createdAt')
      .lean();
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    if (company.salesSettings?.enabled !== true) {
      return res.status(403).json({
        message: 'Sales module is currently disabled by your company administrator.',
        code: 'SALES_MODULE_DISABLED',
      });
    }

    req.salesCompanyId = company._id;
    req.salesCompany = company;
    next();
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export function requireCompanySalesAdmin(req, res, next) {
  if (!req.user || !isCompanyAdminRole(req.user.role)) {
    return res.status(403).json({
      message: 'Only company owners and administrators can access company sales data.',
    });
  }
  next();
}
