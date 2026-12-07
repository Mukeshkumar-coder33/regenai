import { evaluateEmployeePolicyCompliance } from '../controllers/policyController.js';

/**
 * Backend enforcement middleware: prevents employees from accessing protected workspace APIs
 * while mandatory published company policies (exact version) remain unaccepted or declined.
 */
export const requirePolicyCompliance = async (req, res, next) => {
  try {
    if (!req.user || !req.companyId) return next();
    const role = String(req.user.role || '').toLowerCase().trim();
    if (['owner', 'admin', 'param', 'superadmin'].includes(role)) {
      return next();
    }

    const compliance = await evaluateEmployeePolicyCompliance(req.companyId, req.user);
    if (!compliance.compliant) {
      return res.status(403).json({
        code: 'POLICY_ACCEPTANCE_REQUIRED',
        policyCompliance: false,
        hasBlockedPolicy: compliance.hasBlockedPolicy,
        pendingCount: compliance.pendingPolicies.length,
        blockedCount: compliance.blockedPolicies.length,
        message: 'Mandatory company policy acceptance is required before accessing workspace features.',
      });
    }
    return next();
  } catch (err) {
    console.error('[POLICY-AUTH-ERROR]', err?.message || err);
    return next();
  }
};
