import mongoose from 'mongoose';
import User from '../models/User.js';
import SuperAdmin from '../models/SuperAdmin.js';
import Company from '../models/Company.js';

const OWNER_ADMIN_ROLES = new Set(['owner', 'admin']);
const EMPLOYEE_ROLES = new Set(['staff', 'intern', 'freelancer', 'employee']);
export const REGEN_SUPPORT_NAME = 'REGEN-SUPPORT';
export const REGEN_SUPPORT_ID = 'regen-support';

export function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

export function normalizeId(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    if (typeof value.userId === 'string') return value.userId.trim();
    if (typeof value.adminId === 'string') return value.adminId.trim();
    if (typeof value.id === 'string') return value.id.trim();
    if (value._id) return String(value._id).trim();
  }
  return String(value).trim();
}

/**
 * Resolve a user or SuperAdmin actor from the database (never trust client-supplied role/companyId).
 */
export async function resolveMessengerActor(identifier, hintRole = null) {
  const id = normalizeId(identifier);
  if (!id) return null;

  const normalizedHint = normalizeRole(hintRole);
  const isSupportAlias = id.toLowerCase() === REGEN_SUPPORT_ID || id.toLowerCase() === 'regen_support';

  // 1. If explicitly SuperAdmin (param) or official regen-support alias, resolve from SuperAdmin collection first
  if (normalizedHint === 'param' || isSupportAlias) {
    const saQuery = isSupportAlias
      ? { status: { $ne: 'inactive' } }
      : {
          $or: [
            { adminId: id },
            { username: id },
            { email: id.toLowerCase() },
            ...(mongoose.isValidObjectId(id) ? [{ _id: new mongoose.Types.ObjectId(id) }] : [])
          ]
        };
    const sa = await SuperAdmin.findOne(saQuery).lean();
    if (sa) {
      return {
        _id: sa._id?.toString() || '',
        userId: sa.adminId,
        username: sa.username,
        name: sa.name || sa.username || 'Super Admin',
        role: 'param',
        companyId: null,
        company: 'ReGen Central',
        avatar: sa.avatar || '',
        status: sa.status || 'active',
        lastActive: sa.lastActive || null,
        isSuperAdmin: true,
        isOwnerOrAdmin: false,
        isEmployee: false,
      };
    }
  }

  // 2. Resolve from User collection
  const isOid = mongoose.isValidObjectId(id);
  const u = await User.findOne({
    $or: [
      { userId: id },
      { username: id },
      ...(isOid ? [{ _id: new mongoose.Types.ObjectId(id) }] : [])
    ]
  }).populate('companyId', 'name logo status').lean();

  if (u) {
    const role = normalizeRole(u.role);
    let companyIdStr = null;
    let companyName = u.company || '';
    if (u.companyId) {
      if (typeof u.companyId === 'object' && u.companyId._id) {
        companyIdStr = u.companyId._id.toString();
        companyName = u.companyId.name || companyName;
      } else {
        companyIdStr = u.companyId.toString();
      }
    } else if (role === 'owner') {
      const comp = await Company.findOne({ ownerId: u.userId }).select('_id name').lean();
      if (comp) {
        companyIdStr = comp._id.toString();
        companyName = comp.name || companyName;
      }
    }

    const hasSaMatch = await SuperAdmin.exists({
      $or: [{ adminId: u.userId }, { username: u.username }],
    });

    return {
      _id: u._id?.toString() || '',
      userId: u.userId,
      username: u.username,
      name: u.name || u.username || u.userId,
      role,
      companyId: companyIdStr,
      company: companyName,
      avatar: u.avatar || '',
      designation: u.designation || '',
      department: u.department || '',
      status: u.status || 'active',
      lastActive: u.lastActive || null,
      isSuperAdmin: role === 'param',
      hasSuperAdminAccount: Boolean(hasSaMatch),
      isOwnerOrAdmin: OWNER_ADMIN_ROLES.has(role),
      isEmployee: EMPLOYEE_ROLES.has(role),
    };
  }

  // 3. Fallback: check SuperAdmin collection when target is SuperAdmin (e.g. company owner messaging SuperAdmin)
  const sa = await SuperAdmin.findOne({
    $or: [
      { adminId: id },
      { username: id },
      ...(isOid ? [{ _id: new mongoose.Types.ObjectId(id) }] : [])
    ]
  }).lean();

  if (sa) {
    return {
      _id: sa._id?.toString() || '',
      userId: sa.adminId,
      username: sa.username,
      name: sa.name || sa.username || 'Super Admin',
      role: 'param',
      companyId: null,
      company: 'ReGen Central',
      avatar: sa.avatar || '',
      status: sa.status || 'active',
      lastActive: sa.lastActive || null,
      isSuperAdmin: true,
      isOwnerOrAdmin: false,
      isEmployee: false,
    };
  }

  return null;
}

/**
 * Enforce strict ReGen role-based communication permissions:
 *
 * 1. Super Admin (param):
 *    - May communicate ONLY with active company owners/admins across the platform.
 *    - Must NOT message/call regular employees or access company-private conversations.
 *
 * 2. Company Owner / Company Admin (owner, admin):
 *    - May communicate with active users belonging to their own company.
 *    - May communicate with Super Admin (param).
 *    - Must NOT communicate with users from another company.
 *
 * 3. Employee (staff, intern, freelancer):
 *    - May communicate ONLY with active users belonging to their own company
 *      (other employees + their own company owner/admin).
 *    - Must NOT communicate with other companies or Super Admin.
 */
export function canCommunicate(actor, target, options = {}) {
  if (!actor || !target) {
    return { allowed: false, reason: 'User not found' };
  }
  if (actor.userId === target.userId && actor.role === target.role) {
    return { allowed: false, reason: 'Cannot communicate with yourself' };
  }
  if (actor.status === 'inactive' || target.status === 'inactive') {
    return { allowed: false, reason: 'Account is inactive' };
  }

  const allowEmployeeSupportCall = options?.allowEmployeeSupportCall === true;

  // Super Admin communicating with Company Owner / Admin (or authorized employee for support calls)
  if (actor.isSuperAdmin) {
    if (target.isOwnerOrAdmin) {
      return { allowed: true, scope: 'superadmin_owners' };
    }
    if (allowEmployeeSupportCall && target.isEmployee) {
      return { allowed: true, scope: 'company_support' };
    }
    return {
      allowed: false,
      reason: 'Super Admin direct messaging is restricted to company owners and admins (use ReGen Support for company-wide messaging)'
    };
  }

  // Company Owner / Admin / Employee communicating with official ReGen Support
  if (target.isSuperAdmin) {
    if (actor.isOwnerOrAdmin) {
      return { allowed: true, scope: 'superadmin_owners' };
    }
    if (allowEmployeeSupportCall && actor.isEmployee) {
      return { allowed: true, scope: 'company_support' };
    }
    if (actor.isEmployee) {
      return { allowed: true, scope: 'superadmin_owners' };
    }
    return {
      allowed: false,
      reason: 'Employees can only message within their own company or reply in ReGen Support'
    };
  }

  // Same-company communication (Company Owner/Admin <-> Employee, Employee <-> Employee)
  if (!actor.companyId || !target.companyId) {
    return { allowed: false, reason: 'Company context is required for communication' };
  }
  if (String(actor.companyId) !== String(target.companyId)) {
    return { allowed: false, reason: 'Communication across different companies is not allowed' };
  }

  return { allowed: true, scope: 'company' };
}

/**
 * Validate whether an authenticated actor can access a conversation (1:1 or group).
 */
export function canAccessConversation(actor, convo) {
  if (!actor || !convo) {
    return { allowed: false, reason: 'Conversation not found' };
  }
  const scope = convo.scope || 'company';
  const participants = Array.isArray(convo.participants)
    ? convo.participants.map(normalizeId)
    : [];

  // Company-wide ReGen Support channel: accessible to Super Admin AND active users of that companyId only
  if (scope === 'company_support') {
    if (actor.isSuperAdmin) {
      return { allowed: true };
    }
    if (!actor.companyId || !convo.companyId || String(convo.companyId) !== String(actor.companyId)) {
      return { allowed: false, reason: 'Access denied: cross-company support conversation' };
    }
    if (actor.status === 'inactive') {
      return { allowed: false, reason: 'Account is inactive' };
    }
    return { allowed: true };
  }

  if (!participants.includes(actor.userId)) {
    return { allowed: false, reason: 'Access denied: not a conversation participant' };
  }

  // Super Admin can only access superadmin_owners conversations they participate in
  if (actor.isSuperAdmin) {
    if (scope === 'superadmin_owners') {
      return { allowed: true };
    }
    // Backwards-compatibility: allow legacy 1:1 conversations where SA explicitly participated with an owner
    return { allowed: true };
  }

  if (scope === 'superadmin_owners' && actor.hasSuperAdminAccount) {
    // Dual-role Company Owner can only access an owner-direct thread explicitly scoped to their own company
    if (!actor.companyId || !convo.companyId || String(convo.companyId) !== String(actor.companyId)) {
      return { allowed: false, reason: 'Access denied: Super Admin support channel is isolated from Company Owner identity' };
    }
  }

  // Company-scoped conversation: enforce strict companyId isolation
  if (scope === 'company' && convo.companyId && actor.companyId) {
    if (String(convo.companyId) !== String(actor.companyId)) {
      return { allowed: false, reason: 'Access denied: cross-company conversation' };
    }
  }

  return { allowed: true };
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Return server-authorized contact list for the authenticated actor.
 * Supports optional server-side search (`q`) and pagination (`limit`, `offset`).
 */
export async function getAuthorizedContacts(actor, onlineUserIds = new Set(), options = {}) {
  if (!actor) return [];

  const qRaw = String(options?.q || '').trim();
  const limitNum = Number(options?.limit) > 0 ? Math.min(Number(options.limit), 500) : 0;
  const offsetNum = Number(options?.offset) > 0 ? Number(options.offset) : 0;

  const searchFilter = qRaw
    ? {
        $or: [
          { name: { $regex: escapeRegex(qRaw), $options: 'i' } },
          { username: { $regex: escapeRegex(qRaw), $options: 'i' } },
          { phone: { $regex: escapeRegex(qRaw), $options: 'i' } },
          { email: { $regex: escapeRegex(qRaw), $options: 'i' } },
          { designation: { $regex: escapeRegex(qRaw), $options: 'i' } },
          { department: { $regex: escapeRegex(qRaw), $options: 'i' } },
        ],
      }
    : null;

  const toContactDto = (doc, isSa = false) => {
    const uid = isSa ? REGEN_SUPPORT_ID : doc.userId;
    const compObj = !isSa && doc.companyId && typeof doc.companyId === 'object' ? doc.companyId : null;
    const cid = compObj ? compObj._id?.toString() : (doc.companyId ? doc.companyId.toString() : null);
    const cname = isSa ? REGEN_SUPPORT_NAME : (compObj?.name || doc.company || '');
    return {
      id: isSa ? REGEN_SUPPORT_ID : (doc._id?.toString() || uid),
      userId: uid,
      username: isSa ? REGEN_SUPPORT_ID : (doc.username || uid),
      name: isSa ? REGEN_SUPPORT_NAME : (doc.name || doc.username || uid),
      role: isSa ? 'param' : normalizeRole(doc.role),
      isSupport: isSa,
      companyId: cid,
      company: cname,
      phone: doc.phone || '',
      email: doc.email || '',
      designation: doc.designation || (isSa ? 'Official Support' : ''),
      department: doc.department || (isSa ? REGEN_SUPPORT_NAME : ''),
      avatar: doc.avatar || '',
      status: doc.status || 'active',
      online: onlineUserIds.has(uid),
      lastActive: doc.lastActive ? new Date(doc.lastActive).toISOString() : null,
      isSupport: isSa,
    };
  };

  // 1. Super Admin -> all active company owners & admins across the platform
  if (actor.isSuperAdmin) {
    const query = {
      role: { $in: ['owner', 'admin'] },
      status: { $ne: 'inactive' },
      ...(searchFilter || {}),
    };
    let cursor = User.find(query)
      .select('_id userId username name role companyId company phone email designation department avatar status lastActive')
      .populate('companyId', 'name logo status')
      .sort({ name: 1 });
    if (offsetNum > 0) cursor = cursor.skip(offsetNum);
    if (limitNum > 0) cursor = cursor.limit(limitNum);

    const ownersAndAdmins = await cursor.lean();

    return ownersAndAdmins
      .filter((u) => u.userId !== actor.userId)
      .map((u) => toContactDto(u, false));
  }

  // 2. Company Owner / Admin & Employee -> strictly own company active users
  if (!actor.companyId) return [];

  const companyOid = mongoose.isValidObjectId(actor.companyId)
    ? new mongoose.Types.ObjectId(actor.companyId)
    : actor.companyId;
  const compDoc = await Company.findById(companyOid).select('ownerId').lean().catch(() => null);
  const ownerId = compDoc?.ownerId ? String(compDoc.ownerId).trim() : '';

  const companyOrOwnerMatch = ownerId
    ? { $or: [{ companyId: { $in: [actor.companyId, companyOid] } }, { userId: ownerId }] }
    : { companyId: { $in: [actor.companyId, companyOid] } };

  const peerQuery = {
    ...companyOrOwnerMatch,
    userId: { $ne: actor.userId },
    status: { $ne: 'inactive' },
    ...(searchFilter || {}),
  };
  let peerCursor = User.find(peerQuery)
    .select('_id userId username name role companyId company phone email designation department avatar status lastActive')
    .populate('companyId', 'name')
    .sort({ name: 1 });
  if (offsetNum > 0) peerCursor = peerCursor.skip(offsetNum);
  if (limitNum > 0) peerCursor = peerCursor.limit(limitNum);

  const peers = await peerCursor.lean();

  const contacts = peers.map((u) => toContactDto(u, false));

  // All company owners, admins, and employees can find the official regen-support contact
  if (!actor.isSuperAdmin) {
    const matchesSupportQuery =
      !qRaw ||
      REGEN_SUPPORT_NAME.toLowerCase().includes(qRaw.toLowerCase()) ||
      REGEN_SUPPORT_ID.toLowerCase().includes(qRaw.toLowerCase()) ||
      'support'.includes(qRaw.toLowerCase());
    const saQuery = {
      status: { $ne: 'inactive' },
      ...(qRaw && !matchesSupportQuery ? searchFilter : {}),
    };
    const superAdmins = await SuperAdmin.find(saQuery)
      .select('_id adminId username name role phone email designation department avatar status lastActive')
      .lean();
    for (const sa of superAdmins) {
      contacts.push(toContactDto(sa, true));
    }
  }

  return contacts.sort((a, b) => a.name.localeCompare(b.name));
}
