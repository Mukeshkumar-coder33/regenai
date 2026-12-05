import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import { getCompanySubscriptionState } from '../services/subscriptionService.js';

const BILLING_ROLES = new Set(['owner', 'admin', 'param']);

export function requireSuperAdminRole(req, res, next) {
  if (!req.user || String(req.user.role || '').toLowerCase() !== 'param') {
    return res.status(403).json({
      message: 'Forbidden: Super Admin access required.',
    });
  }
  next();
}

export function requireCompanyBillingRole(req, res, next) {
  if (!req.user || !BILLING_ROLES.has(String(req.user.role || '').toLowerCase())) {
    return res.status(403).json({
      message: 'Only company owners and administrators can manage subscriptions and billing.',
    });
  }
  next();
}

/**
 * Enforces active subscription (Free Trial or Paid Plan) on protected business endpoints.
 * Never blocks Super Admin (`param`), authentication, health checks, or billing/subscription routes.
 */
export async function requireActiveSubscription(req, res, next) {
  try {
    if (String(req.user?.role || '').toLowerCase() === 'param') {
      return next();
    }

    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return next();
    }

    const state = await getCompanySubscriptionState(companyId);
    if (state.subscription.isEntitled) {
      req.subscriptionState = state.subscription;
      return next();
    }

    return res.status(402).json({
      message: state.subscription.needsInitialSetup
        ? 'Please activate your 30-day Free Trial or choose a subscription plan to continue.'
        : 'Your company subscription has expired. Please renew or upgrade to restore access.',
      code: state.subscription.needsInitialSetup
        ? 'SUBSCRIPTION_REQUIRED'
        : 'SUBSCRIPTION_EXPIRED',
      subscriptionStatus: state.subscription.status,
      trialUsed: state.subscription.trialUsed,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
}
