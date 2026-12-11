import User from '../models/User.js';

/**
 * Resolve the companyId to stamp on a new record.
 *
 * - Non-SuperAdmin: always returns req.companyId (enforced by middleware).
 * - SuperAdmin (req.companyId === null):
 *     1. If body already has a valid companyId, use it (frontend-supplied).
 *     2. Otherwise, look up a target user (assignedTo / userId / senderId)
 *        and return their companyId.
 *     3. Falls back to null if nothing can be resolved.
 *
 * @param {object} req   - Express request (must have req.companyId set by companyScope)
 * @param {object} body  - The request body for the record being created
 * @returns {Promise<import('mongoose').Types.ObjectId|null>}
 */
export async function resolveCompanyId(req, body) {
  // Regular users: always enforce their own company
  if (req.companyId) return req.companyId;

  // SuperAdmin path (req.companyId === null)
  // 1. Trust an explicitly-provided companyId from the body
  if (body.companyId) return body.companyId;

  // 2. Try to derive from a user reference in the body
  const targetUserId = body.assignedTo || body.userId || body.senderId || body.recipientId;
  if (targetUserId) {
    const user = await User.findOne({ userId: targetUserId }).select('companyId').lean();
    if (user?.companyId) return user.companyId;
  }

  // 3. If caller is Super Admin (param), associate with their inbuild company
  if (req.user?.role === 'param') {
    const { default: Company } = await import('../models/Company.js');
    const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
    const sa = await SuperAdmin.findOne({
      $or: [{ adminId: req.user?.userId }, { username: req.user?.username }]
    }).select('adminId username').lean();
    const ownerCandidates = [req.user?.userId, req.user?.username, sa?.adminId, sa?.username].filter(Boolean);
    if (ownerCandidates.length > 0) {
      const saCompany = await Company.findOne({ ownerId: { $in: ownerCandidates } }).select('_id').lean();
      if (saCompany?._id) return saCompany._id;
    }
  }

  // 4. Nothing found – return null (record stays global / SuperAdmin-only)
  return null;
}
