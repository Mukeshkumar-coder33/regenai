import DeletionAudit from '../models/DeletionAudit.js';
import {
  previewCompanyDeletion,
  executeCompanyDeletion,
  previewEmployeeRemoval,
  executeEmployeeRemoval,
} from '../services/deletionCascadeService.js';

export const previewCompanyDeletionEndpoint = async (req, res) => {
  try {
    if (!req.user || String(req.user.role || '').toLowerCase() !== 'param') {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    const preview = await previewCompanyDeletion(req.params.companyId);
    return res.status(200).json(preview);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to preview company deletion' });
  }
};

export const deleteCompanyEndpoint = async (req, res) => {
  try {
    if (!req.user || String(req.user.role || '').toLowerCase() !== 'param') {
      return res.status(403).json({ message: 'Only Super Admin can permanently delete companies' });
    }
    const result = await executeCompanyDeletion({
      companyId: req.params.companyId,
      actorId: req.user.userId || req.user.username || 'superadmin',
      actorRole: req.user.role,
      confirmationName: req.body?.confirmationName || req.body?.confirmCompanyName || '',
      reason: req.body?.reason || '',
    });
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to delete company' });
  }
};

export const previewEmployeeRemovalEndpoint = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    if (!['param', 'owner', 'admin'].includes(role)) {
      return res.status(403).json({ message: 'Only Super Admin, Company Owners, or Administrators can preview employee removal' });
    }
    const preview = await previewEmployeeRemoval({
      companyId: req.params.companyId || (role === 'param' ? null : req.companyId),
      employeeId: req.params.employeeId || req.params.id,
      actor: req.user,
    });
    return res.status(200).json(preview);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to preview employee removal' });
  }
};

export const removeEmployeeBySuperAdminEndpoint = async (req, res) => {
  try {
    if (!req.user || String(req.user.role || '').toLowerCase() !== 'param') {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    const result = await executeEmployeeRemoval({
      companyId: req.params.companyId,
      employeeId: req.params.employeeId,
      reason: req.body?.reason || '',
      actorId: req.user.userId || req.user.username || 'superadmin',
      actorRole: req.user.role,
      actorCompanyId: null,
    });
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to remove employee' });
  }
};

export const getDeletionAuditHistoryEndpoint = async (req, res) => {
  try {
    if (!req.user || String(req.user.role || '').toLowerCase() !== 'param') {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '30'), 10) || 30));
    const actionType = String(req.query.actionType || '').trim();
    const filter = {};
    if (actionType === 'company_delete' || actionType === 'employee_remove') {
      filter.actionType = actionType;
    }

    const [items, total] = await Promise.all([
      DeletionAudit.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      DeletionAudit.countDocuments(filter),
    ]);

    return res.status(200).json({
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Failed to load deletion audit history' });
  }
};
