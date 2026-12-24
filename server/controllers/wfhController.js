import crypto from 'crypto';
import Company from '../models/Company.js';
import User from '../models/User.js';
import WfhRequest from '../models/WfhRequest.js';
import { createAndSendNotification } from './notificationController.js';
import { emitToCompany } from '../socket.js';
import {
  WFH_ADVANCE_DAYS,
  addCalendarDays,
  computeDisplayStatus,
  computeRemainingDays,
  datesOverlap,
  diffCalendarDays,
  findActiveApprovedWfh,
  formatDisplayDate,
  getCompanyTimezone,
  getCompanyTodayStr,
  getUserIdentifiers,
  normalizeYmd,
} from '../utils/wfhHelpers.js';

const APPROVER_ROLES = new Set(['owner', 'admin', 'param']);

function isApprover(user) {
  return APPROVER_ROLES.has(String(user?.role || '').toLowerCase());
}

async function resolveActorUser(req) {
  const userId = req.user?.userId || req.user?.id || '';
  if (!userId) return null;
  const query = {
    $or: [{ userId }, { StaffId: userId }],
  };
  if (req.companyId) {
    query.companyId = req.companyId;
  }
  return User.findOne(query).lean();
}

async function getCompanyContext(companyId) {
  if (!companyId) return { company: null, todayYmd: getCompanyTodayStr(null), timezone: 'Asia/Kolkata' };
  const company = await Company.findById(companyId).lean();
  const timezone = getCompanyTimezone(company);
  const todayYmd = getCompanyTodayStr(company);
  return { company, todayYmd, timezone };
}

async function getCompanyApprovers(companyId, excludeIds = []) {
  const excludeSet = new Set(excludeIds.filter(Boolean).map(String));
  const users = await User.find({
    companyId,
    role: { $in: ['owner', 'admin'] },
    status: 'active',
  })
    .select('userId StaffId name role')
    .lean();
  return users.filter((u) => !excludeSet.has(String(u.userId)) && (!u.StaffId || !excludeSet.has(String(u.StaffId))));
}

async function enrichWfhDocs(docs, companyId, todayYmd) {
  if (!Array.isArray(docs) || docs.length === 0) return [];
  const empIds = Array.from(new Set(docs.map((d) => d.employeeId).filter(Boolean)));
  const users = empIds.length > 0
    ? await User.find({
        companyId,
        $or: [{ userId: { $in: empIds } }, { StaffId: { $in: empIds } }],
      })
        .select('userId StaffId name avatar department designation')
        .lean()
    : [];

  const userMap = new Map();
  for (const u of users) {
    if (u.userId) userMap.set(String(u.userId), u);
    if (u.StaffId) userMap.set(String(u.StaffId), u);
  }

  return docs.map((raw) => {
    const doc = typeof raw.toObject === 'function' ? raw.toObject() : { ...raw };
    const u = userMap.get(String(doc.employeeId)) || userMap.get(String(doc.staffId));
    const displayStatus = computeDisplayStatus(doc, todayYmd);
    const remainingDays = doc.status === 'approved' ? computeRemainingDays(doc.startDate, doc.endDate, todayYmd) : 0;
    const pendingExtension = Array.isArray(doc.extensionRequests)
      ? doc.extensionRequests.find((e) => e.status === 'pending') || null
      : null;

    const canRequestExtension =
      doc.status === 'approved' &&
      todayYmd <= doc.endDate &&
      !pendingExtension &&
      diffCalendarDays(todayYmd, doc.endDate) >= WFH_ADVANCE_DAYS;

    return {
      ...doc,
      employeeName: u?.name || doc.employeeName || doc.employeeId,
      staffId: u?.StaffId || doc.staffId || doc.employeeId,
      department: u?.department || doc.department || '',
      designation: u?.designation || doc.designation || '',
      avatar: u?.avatar || doc.avatar || '',
      displayStatus,
      remainingDays,
      pendingExtension,
      canRequestExtension,
      extensionDeadline: doc.status === 'approved' ? addCalendarDays(doc.endDate, -WFH_ADVANCE_DAYS) : null,
    };
  });
}

function buildExtensionNotifPayload(employeeName, doc, ext) {
  return {
    title: 'Work From Home Extension Request',
    message: `${employeeName} has requested a WFH extension until ${formatDisplayDate(ext.requestedEndDate)}.`,
    type: 'wfh',
    metadata: {
      module: 'company',
      tab: 'wfh',
      subTab: 'extensions',
      requestId: doc.requestId,
      extensionId: ext.extensionId,
      action: 'wfh_extension_request',
    },
  };
}

export const getWfhSettings = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    const { company, todayYmd, timezone } = await getCompanyContext(req.companyId);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const enabled = company.wfhSettings?.enabled !== false;
    return res.json({
      enabled,
      timezone,
      serverToday: todayYmd,
      minStartDate: addCalendarDays(todayYmd, WFH_ADVANCE_DAYS),
      advanceDaysRequired: WFH_ADVANCE_DAYS,
      updatedAt: company.wfhSettings?.updatedAt || null,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load WFH settings' });
  }
};

export const updateWfhSettings = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can update WFH settings' });
    }
    const enabled = Boolean(req.body?.enabled);
    const updated = await Company.findByIdAndUpdate(
      req.companyId,
      {
        $set: {
          'wfhSettings.enabled': enabled,
          'wfhSettings.updatedAt': new Date(),
          'wfhSettings.updatedBy': req.user?.userId || '',
        },
      },
      { new: true }
    ).lean();

    if (!updated) return res.status(404).json({ message: 'Company not found' });

    emitToCompany('wfh:change', req.companyId, { action: 'settings_updated', enabled });

    return res.json({
      enabled: updated.wfhSettings?.enabled !== false,
      updatedAt: updated.wfhSettings?.updatedAt || null,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to update WFH settings' });
  }
};

export const submitWfhRequest = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });

    const role = String(req.user?.role || '').toLowerCase();
    if (role === 'owner' || role === 'param') {
      return res.status(403).json({ message: 'Only employees can submit Work From Home requests' });
    }

    const { company, todayYmd } = await getCompanyContext(req.companyId);
    if (!company) return res.status(404).json({ message: 'Company not found' });
    if (company.wfhSettings?.enabled === false) {
      return res.status(403).json({ message: 'Work From Home requests are currently disabled by your company' });
    }

    const actor = await resolveActorUser(req);
    if (!actor) return res.status(404).json({ message: 'Employee profile not found' });

    const startDate = normalizeYmd(req.body?.startDate);
    const endDate = normalizeYmd(req.body?.endDate);
    const reason = String(req.body?.reason || '').trim();

    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Valid startDate and endDate (YYYY-MM-DD) are required' });
    }
    if (!reason || reason.length < 3) {
      return res.status(400).json({ message: 'Please provide a valid reason for Work From Home' });
    }
    if (startDate < todayYmd) {
      return res.status(400).json({ message: 'Start date cannot be in the past' });
    }
    if (diffCalendarDays(todayYmd, startDate) < WFH_ADVANCE_DAYS) {
      const minAllowed = addCalendarDays(todayYmd, WFH_ADVANCE_DAYS);
      return res.status(400).json({
        message: `WFH requests must be submitted at least ${WFH_ADVANCE_DAYS} calendar days in advance (earliest allowed: ${formatDisplayDate(minAllowed)})`,
        code: 'WFH_ADVANCE_POLICY_VIOLATION',
        minStartDate: minAllowed,
        serverToday: todayYmd,
      });
    }
    if (endDate < startDate) {
      return res.status(400).json({ message: 'End date must be on or after the start date' });
    }

    const actorIds = getUserIdentifiers(actor);
    const existingActiveOrPending = await WfhRequest.find({
      companyId: req.companyId,
      $or: [{ employeeId: { $in: actorIds } }, { staffId: { $in: actorIds } }],
      status: { $in: ['pending', 'approved'] },
    }).lean();

    const conflict = existingActiveOrPending.find((r) => datesOverlap(startDate, endDate, r.startDate, r.endDate));
    if (conflict) {
      return res.status(409).json({
        message: `You already have a ${conflict.status} WFH request overlapping ${formatDisplayDate(conflict.startDate)} – ${formatDisplayDate(conflict.endDate)}`,
        code: 'WFH_OVERLAP',
      });
    }

    const requestId = `WFH-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const employeeName = actor.name || actor.username || actor.userId;

    const doc = await WfhRequest.create({
      requestId,
      companyId: req.companyId,
      employeeId: actor.userId,
      staffId: actor.StaffId || '',
      employeeName,
      department: actor.department || '',
      designation: actor.designation || '',
      avatar: actor.avatar || '',
      startDate,
      endDate,
      reason,
      status: 'pending',
    });

    // Notify company owner / admins
    try {
      const approvers = await getCompanyApprovers(req.companyId, actorIds);
      const startFmt = formatDisplayDate(startDate);
      const endFmt = formatDisplayDate(endDate);
      await Promise.allSettled(
        approvers.map((approver) =>
          createAndSendNotification({
            id: `wfh-req-${doc.requestId}-${approver.userId}`,
            companyId: req.companyId,
            userId: approver.userId,
            targetRole: 'user',
            title: 'New Work From Home Request',
            message: `${employeeName} has requested Work From Home from ${startFmt} to ${endFmt}.`,
            type: 'wfh',
            senderId: actor.userId,
            senderName: employeeName,
            metadata: {
              module: 'company',
              tab: 'wfh',
              subTab: 'pending',
              requestId: doc.requestId,
              action: 'wfh_request',
              auditSenderId: actor.userId,
            },
          })
        )
      );
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'created', requestId: doc.requestId });

    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.status(201).json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to submit WFH request' });
  }
};

export const getMyWfhRequests = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    const actor = await resolveActorUser(req);
    if (!actor) return res.status(404).json({ message: 'Employee profile not found' });

    const { company, todayYmd, timezone } = await getCompanyContext(req.companyId);
    const actorIds = getUserIdentifiers(actor);

    const docs = await WfhRequest.find({
      companyId: req.companyId,
      $or: [{ employeeId: { $in: actorIds } }, { staffId: { $in: actorIds } }],
    })
      .sort({ createdAt: -1 })
      .lean();

    const requests = await enrichWfhDocs(docs, req.companyId, todayYmd);
    const activeWfh = requests.find((r) => r.status === 'approved' && r.startDate <= todayYmd && todayYmd <= r.endDate) || null;

    return res.json({
      enabled: company?.wfhSettings?.enabled !== false,
      timezone,
      serverToday: todayYmd,
      minStartDate: addCalendarDays(todayYmd, WFH_ADVANCE_DAYS),
      activeWfh,
      requests,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load WFH requests' });
  }
};

export const getMyWfhStatus = async (req, res) => {
  try {
    if (!req.companyId) {
      return res.json({ enabled: false, activeWfh: null, serverToday: getCompanyTodayStr(null) });
    }
    const actor = await resolveActorUser(req);
    const { company, todayYmd, timezone } = await getCompanyContext(req.companyId);
    const enabled = company?.wfhSettings?.enabled !== false;
    const minStartDate = addCalendarDays(todayYmd, WFH_ADVANCE_DAYS);

    if (!actor) {
      return res.json({ enabled, timezone, serverToday: todayYmd, minStartDate, activeWfh: null });
    }

    const activeRaw = await findActiveApprovedWfh({
      companyId: req.companyId,
      user: actor,
      dateYmd: todayYmd,
    });

    if (!activeRaw) {
      return res.json({ enabled, timezone, serverToday: todayYmd, minStartDate, activeWfh: null });
    }

    const [activeWfh] = await enrichWfhDocs([activeRaw], req.companyId, todayYmd);
    return res.json({
      enabled,
      timezone,
      serverToday: todayYmd,
      minStartDate,
      activeWfh,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to check WFH status' });
  }
};

export const submitWfhExtension = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    const actor = await resolveActorUser(req);
    if (!actor) return res.status(404).json({ message: 'Employee profile not found' });

    const { company, todayYmd } = await getCompanyContext(req.companyId);
    if (company?.wfhSettings?.enabled === false) {
      return res.status(403).json({ message: 'Work From Home requests are currently disabled by your company' });
    }

    const { requestId } = req.params;
    const requestedEndDate = normalizeYmd(req.body?.requestedEndDate);
    const reason = String(req.body?.reason || '').trim();

    if (!requestedEndDate) {
      return res.status(400).json({ message: 'Valid requestedEndDate (YYYY-MM-DD) is required' });
    }
    if (!reason || reason.length < 3) {
      return res.status(400).json({ message: 'Please provide a reason for extending WFH' });
    }

    const actorIds = getUserIdentifiers(actor);
    const doc = await WfhRequest.findOne({
      requestId,
      companyId: req.companyId,
      $or: [{ employeeId: { $in: actorIds } }, { staffId: { $in: actorIds } }],
    });

    if (!doc) return res.status(404).json({ message: 'WFH request not found' });
    if (doc.status !== 'approved') {
      return res.status(400).json({ message: 'Only approved WFH periods can be extended' });
    }
    if (todayYmd > doc.endDate) {
      return res.status(400).json({ message: 'Cannot extend an already expired WFH period' });
    }
    if (diffCalendarDays(todayYmd, doc.endDate) < WFH_ADVANCE_DAYS) {
      const deadline = addCalendarDays(doc.endDate, -WFH_ADVANCE_DAYS);
      return res.status(400).json({
        message: `Extension requests must be submitted at least ${WFH_ADVANCE_DAYS} calendar days before the current end date (deadline was ${formatDisplayDate(deadline)})`,
        code: 'WFH_EXTENSION_DEADLINE_PASSED',
      });
    }
    if (requestedEndDate <= doc.endDate) {
      return res.status(400).json({ message: 'Requested extended end date must be after the current approved end date' });
    }

    const hasPendingExt = Array.isArray(doc.extensionRequests) &&
      doc.extensionRequests.some((e) => e.status === 'pending');
    if (hasPendingExt) {
      return res.status(409).json({ message: 'An extension request is already pending for this WFH period' });
    }

    // Check overlap with other pending/approved requests for the extended window
    const otherRequests = await WfhRequest.find({
      companyId: req.companyId,
      requestId: { $ne: doc.requestId },
      $or: [{ employeeId: { $in: actorIds } }, { staffId: { $in: actorIds } }],
      status: { $in: ['pending', 'approved'] },
    }).lean();

    const conflict = otherRequests.find((r) => datesOverlap(doc.startDate, requestedEndDate, r.startDate, r.endDate));
    if (conflict) {
      return res.status(409).json({
        message: `Extended period overlaps another ${conflict.status} WFH schedule (${formatDisplayDate(conflict.startDate)} – ${formatDisplayDate(conflict.endDate)})`,
      });
    }

    const ext = {
      extensionId: `EXT-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      requestedEndDate,
      reason,
      status: 'pending',
      requestedAt: new Date(),
    };

    doc.extensionRequests.push(ext);
    await doc.save();

    const employeeName = actor.name || actor.username || doc.employeeName || actor.userId;
    try {
      const approvers = await getCompanyApprovers(req.companyId, actorIds);
      const notifContent = buildExtensionNotifPayload(employeeName, doc, ext);
      await Promise.allSettled(
        approvers.map((approver) =>
          createAndSendNotification({
            id: `wfh-ext-${ext.extensionId}-${approver.userId}`,
            companyId: req.companyId,
            userId: approver.userId,
            targetRole: 'user',
            ...notifContent,
            senderId: actor.userId,
            senderName: employeeName,
            metadata: {
              ...notifContent.metadata,
              auditSenderId: actor.userId,
            },
          })
        )
      );
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'extension_requested', requestId: doc.requestId });

    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.status(201).json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to submit extension request' });
  }
};

export const getCompanyWfhRequests = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can view company WFH requests' });
    }

    const { company, todayYmd, timezone } = await getCompanyContext(req.companyId);
    const docs = await WfhRequest.find({ companyId: req.companyId })
      .sort({ createdAt: -1 })
      .lean();

    const requests = await enrichWfhDocs(docs, req.companyId, todayYmd);
    const summary = {
      pending: requests.filter((r) => r.status === 'pending').length,
      active: requests.filter((r) => r.status === 'approved' && r.startDate <= todayYmd && todayYmd <= r.endDate).length,
      upcoming: requests.filter((r) => r.status === 'approved' && todayYmd < r.startDate).length,
      extensions: requests.filter((r) => Boolean(r.pendingExtension)).length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
      completed: requests.filter((r) => r.status === 'approved' && todayYmd > r.endDate).length,
    };

    return res.json({
      enabled: company?.wfhSettings?.enabled !== false,
      timezone,
      serverToday: todayYmd,
      summary,
      requests,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load company WFH requests' });
  }
};

export const getCompanyActiveWfh = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) return res.status(403).json({ message: 'Forbidden' });

    const { todayYmd } = await getCompanyContext(req.companyId);
    const docs = await WfhRequest.find({
      companyId: req.companyId,
      status: 'approved',
      startDate: { $lte: todayYmd },
      endDate: { $gte: todayYmd },
    })
      .sort({ startDate: 1 })
      .lean();

    const employees = await enrichWfhDocs(docs, req.companyId, todayYmd);
    return res.json({ serverToday: todayYmd, employees });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load active WFH employees' });
  }
};

export const getCompanyUpcomingWfh = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) return res.status(403).json({ message: 'Forbidden' });

    const { todayYmd } = await getCompanyContext(req.companyId);
    const docs = await WfhRequest.find({
      companyId: req.companyId,
      status: 'approved',
      startDate: { $gt: todayYmd },
    })
      .sort({ startDate: 1 })
      .lean();

    const requests = await enrichWfhDocs(docs, req.companyId, todayYmd);
    return res.json({ serverToday: todayYmd, requests });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load upcoming WFH schedules' });
  }
};

export const getCompanyWfhHistory = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) return res.status(403).json({ message: 'Forbidden' });

    const { todayYmd } = await getCompanyContext(req.companyId);
    const docs = await WfhRequest.find({
      companyId: req.companyId,
      $or: [
        { status: 'rejected' },
        { status: 'approved', endDate: { $lt: todayYmd } },
      ],
    })
      .sort({ updatedAt: -1 })
      .lean();

    const requests = await enrichWfhDocs(docs, req.companyId, todayYmd);
    return res.json({ serverToday: todayYmd, requests });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load WFH history' });
  }
};

export const approveWfhRequest = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can approve WFH requests' });
    }

    const { requestId } = req.params;
    const actorId = String(req.user?.userId || '');
    const { todayYmd } = await getCompanyContext(req.companyId);

    const pendingDoc = await WfhRequest.findOne({ requestId, companyId: req.companyId }).lean();
    if (!pendingDoc) return res.status(404).json({ message: 'WFH request not found' });
    if (pendingDoc.status !== 'pending') {
      return res.status(409).json({ message: `This request has already been ${pendingDoc.status}` });
    }
    if (String(pendingDoc.employeeId) === actorId || (pendingDoc.staffId && String(pendingDoc.staffId) === actorId)) {
      return res.status(403).json({ message: 'Employees cannot approve their own WFH requests' });
    }

    const updated = await WfhRequest.findOneAndUpdate(
      { requestId, companyId: req.companyId, status: 'pending' },
      {
        $set: {
          status: 'approved',
          approvedBy: actorId,
          approvedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ message: 'Request was already processed concurrently' });
    }

    const startFmt = formatDisplayDate(updated.startDate);
    const endFmt = formatDisplayDate(updated.endDate);
    try {
      await createAndSendNotification({
        id: `wfh-approved-${updated.requestId}`,
        companyId: req.companyId,
        userId: updated.employeeId,
        targetRole: 'user',
        title: 'Work From Home Approved',
        message: `Your Work From Home request from ${startFmt} to ${endFmt} has been approved.`,
        type: 'wfh',
        senderId: actorId,
        senderName: req.user?.name || 'Company Admin',
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: updated.requestId,
          action: 'wfh_approved',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'approved', requestId: updated.requestId });

    const [enriched] = await enrichWfhDocs([updated], req.companyId, todayYmd);
    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to approve WFH request' });
  }
};

export const rejectWfhRequest = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can reject WFH requests' });
    }

    const { requestId } = req.params;
    const actorId = String(req.user?.userId || '');
    const rejectionReason = String(req.body?.rejectionReason || req.body?.reason || '').trim();
    const { todayYmd } = await getCompanyContext(req.companyId);

    const existing = await WfhRequest.findOne({ requestId, companyId: req.companyId }).lean();
    if (!existing) return res.status(404).json({ message: 'WFH request not found' });
    if (existing.status !== 'pending') {
      return res.status(409).json({ message: `This request has already been ${existing.status}` });
    }

    const updated = await WfhRequest.findOneAndUpdate(
      { requestId, companyId: req.companyId, status: 'pending' },
      {
        $set: {
          status: 'rejected',
          rejectedBy: actorId,
          rejectedAt: new Date(),
          rejectionReason,
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ message: 'Request was already processed concurrently' });
    }

    const startFmt = formatDisplayDate(updated.startDate);
    const endFmt = formatDisplayDate(updated.endDate);
    try {
      await createAndSendNotification({
        id: `wfh-rejected-${updated.requestId}`,
        companyId: req.companyId,
        userId: updated.employeeId,
        targetRole: 'user',
        title: 'Work From Home Request Rejected',
        message: `Your Work From Home request from ${startFmt} to ${endFmt} has been rejected.`,
        type: 'wfh',
        senderId: actorId,
        senderName: req.user?.name || 'Company Admin',
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: updated.requestId,
          action: 'wfh_rejected',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'rejected', requestId: updated.requestId });

    const [enriched] = await enrichWfhDocs([updated], req.companyId, todayYmd);
    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to reject WFH request' });
  }
};

export const approveWfhExtension = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can approve WFH extensions' });
    }

    const { requestId } = req.params;
    const actorId = String(req.user?.userId || '');
    const { todayYmd } = await getCompanyContext(req.companyId);

    const doc = await WfhRequest.findOne({ requestId, companyId: req.companyId });
    if (!doc) return res.status(404).json({ message: 'WFH request not found' });
    if (String(doc.employeeId) === actorId || (doc.staffId && String(doc.staffId) === actorId)) {
      return res.status(403).json({ message: 'Employees cannot approve their own WFH extensions' });
    }

    const pendingExt = doc.extensionRequests?.find((e) => e.status === 'pending');
    if (!pendingExt) {
      return res.status(404).json({ message: 'No pending extension request found' });
    }

    pendingExt.status = 'approved';
    pendingExt.reviewedBy = actorId;
    pendingExt.reviewedAt = new Date();
    doc.endDate = pendingExt.requestedEndDate;
    await doc.save();

    const endFmt = formatDisplayDate(doc.endDate);
    try {
      await createAndSendNotification({
        id: `wfh-ext-approved-${pendingExt.extensionId}`,
        companyId: req.companyId,
        userId: doc.employeeId,
        targetRole: 'user',
        title: 'Work From Home Extension Approved',
        message: `Your Work From Home extension until ${endFmt} has been approved.`,
        type: 'wfh',
        senderId: actorId,
        senderName: req.user?.name || 'Company Admin',
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: doc.requestId,
          extensionId: pendingExt.extensionId,
          action: 'wfh_extension_approved',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'extension_approved', requestId: doc.requestId });

    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to approve extension' });
  }
};

export const rejectWfhExtension = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can reject WFH extensions' });
    }

    const { requestId } = req.params;
    const actorId = String(req.user?.userId || '');
    const rejectionReason = String(req.body?.rejectionReason || req.body?.reason || '').trim();
    const { todayYmd } = await getCompanyContext(req.companyId);

    const doc = await WfhRequest.findOne({ requestId, companyId: req.companyId });
    if (!doc) return res.status(404).json({ message: 'WFH request not found' });

    const pendingExt = doc.extensionRequests?.find((e) => e.status === 'pending');
    if (!pendingExt) {
      return res.status(404).json({ message: 'No pending extension request found' });
    }

    pendingExt.status = 'rejected';
    pendingExt.reviewedBy = actorId;
    pendingExt.reviewedAt = new Date();
    pendingExt.rejectionReason = rejectionReason;
    await doc.save();

    const reqEndFmt = formatDisplayDate(pendingExt.requestedEndDate);
    try {
      await createAndSendNotification({
        id: `wfh-ext-rejected-${pendingExt.extensionId}`,
        companyId: req.companyId,
        userId: doc.employeeId,
        targetRole: 'user',
        title: 'Work From Home Extension Rejected',
        message: `Your Work From Home extension request until ${reqEndFmt} has been rejected.`,
        type: 'wfh',
        senderId: actorId,
        senderName: req.user?.name || 'Company Admin',
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: doc.requestId,
          extensionId: pendingExt.extensionId,
          action: 'wfh_extension_rejected',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'extension_rejected', requestId: doc.requestId });

    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to reject extension' });
  }
};

export const assignWfhByOwner = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can assign WFH' });
    }

    const { employeeId, startDate: rawStart, endDate: rawEnd, immediate = false, reason: rawReason } = req.body || {};
    const targetEmpId = String(employeeId || '').trim();
    if (!targetEmpId) {
      return res.status(400).json({ message: 'Employee selection is required' });
    }

    const { todayYmd } = await getCompanyContext(req.companyId);
    const startDate = immediate ? todayYmd : normalizeYmd(rawStart);
    const endDate = normalizeYmd(rawEnd);

    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Valid startDate and endDate (YYYY-MM-DD) are required' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ message: 'End date cannot be before start date' });
    }
    if (endDate < todayYmd) {
      return res.status(400).json({ message: 'End date cannot be in the past' });
    }

    const isOid = /^[0-9a-fA-F]{24}$/.test(targetEmpId);
    const empUser = await User.findOne({
      companyId: req.companyId,
      $or: [
        { userId: targetEmpId },
        { StaffId: targetEmpId },
        { username: targetEmpId },
        ...(isOid ? [{ _id: targetEmpId }] : []),
      ],
    }).select('userId StaffId username name department designation avatar role').lean();

    if (!empUser) {
      return res.status(404).json({ message: 'Employee not found in this company' });
    }
    if (['owner', 'param', 'superadmin'].includes(String(empUser.role || '').toLowerCase())) {
      return res.status(400).json({ message: 'WFH cannot be assigned to an owner account' });
    }

    const empIds = Array.from(new Set([
      empUser.userId,
      empUser.StaffId,
      empUser.username,
      String(empUser._id),
    ].map((v) => String(v || '').trim()).filter(Boolean)));
    const canonicalEmpId = String(empUser.userId || empUser.StaffId || empUser._id);

    const overlap = await WfhRequest.findOne({
      companyId: req.companyId,
      employeeId: { $in: empIds },
      status: { $in: ['pending', 'approved'] },
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
    }).lean();

    if (overlap) {
      return res.status(409).json({
        message: `Employee already has a ${overlap.status} WFH record covering ${overlap.startDate} to ${overlap.endDate}. You can extend it instead.`,
      });
    }

    const actorId = String(req.user?.userId || req.user?.StaffId || req.user?.id || '');
    const actorName = String(req.user?.name || req.user?.username || 'Company Owner');
    const reason = String(rawReason || '').trim() || 'Assigned by Company Owner';

    const doc = await WfhRequest.create({
      requestId: `wfh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      companyId: req.companyId,
      employeeId: canonicalEmpId,
      staffId: String(empUser.StaffId || ''),
      employeeName: String(empUser.name || empUser.username || canonicalEmpId),
      department: String(empUser.department || ''),
      designation: String(empUser.designation || ''),
      avatar: String(empUser.avatar || ''),
      startDate,
      endDate,
      reason,
      status: 'approved',
      approvedBy: actorId,
      approvedAt: new Date(),
      assignedByOwner: true,
      assignedBy: actorId,
    });

    try {
      await createAndSendNotification({
        id: `wfh-assigned-${doc.requestId}`,
        companyId: req.companyId,
        userId: canonicalEmpId,
        targetRole: 'user',
        title: 'Work From Home Assigned',
        message: `You have been assigned Work From Home from ${formatDisplayDate(startDate)} to ${formatDisplayDate(endDate)}.`,
        type: 'wfh',
        senderId: actorId,
        senderName: actorName,
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: doc.requestId,
          action: 'wfh_assigned',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'assigned', requestId: doc.requestId });
    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.status(201).json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to assign WFH' });
  }
};

export const extendWfhByOwner = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isApprover(req.user)) {
      return res.status(403).json({ message: 'Only company owners or admins can extend WFH' });
    }

    const { requestId } = req.params;
    const newEndDate = normalizeYmd(req.body?.endDate || req.body?.requestedEndDate);
    const reason = String(req.body?.reason || '').trim() || 'Extended by Company Owner';
    if (!newEndDate) {
      return res.status(400).json({ message: 'Valid new endDate (YYYY-MM-DD) is required' });
    }

    const { todayYmd } = await getCompanyContext(req.companyId);
    const doc = await WfhRequest.findOne({ requestId, companyId: req.companyId });
    if (!doc) return res.status(404).json({ message: 'WFH record not found' });
    if (doc.status !== 'approved') {
      return res.status(400).json({ message: 'Only approved WFH records can be extended' });
    }
    if (newEndDate <= doc.endDate) {
      return res.status(400).json({ message: `New end date must be after current end date (${doc.endDate})` });
    }
    if (newEndDate < todayYmd) {
      return res.status(400).json({ message: 'New end date cannot be in the past' });
    }

    const actorId = String(req.user?.userId || req.user?.StaffId || req.user?.id || '');
    const actorName = String(req.user?.name || req.user?.username || 'Company Owner');
    const extId = `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    doc.endDate = newEndDate;
    doc.extensionRequests = doc.extensionRequests || [];
    doc.extensionRequests.push({
      extensionId: extId,
      requestedEndDate: newEndDate,
      reason,
      status: 'approved',
      requestedAt: new Date(),
      reviewedBy: actorId,
      reviewedAt: new Date(),
    });
    await doc.save();

    try {
      await createAndSendNotification({
        id: `wfh-owner-ext-${extId}`,
        companyId: req.companyId,
        userId: doc.employeeId,
        targetRole: 'user',
        title: 'Work From Home Extended',
        message: `Your Work From Home period has been extended until ${formatDisplayDate(newEndDate)}.`,
        type: 'wfh',
        senderId: actorId,
        senderName: actorName,
        metadata: {
          module: 'profile',
          tab: 'wfh',
          requestId: doc.requestId,
          extensionId: extId,
          action: 'wfh_extended',
          auditSenderId: actorId,
        },
      });
    } catch (_) {}

    emitToCompany('wfh:change', req.companyId, { action: 'extended', requestId: doc.requestId });
    const [enriched] = await enrichWfhDocs([doc], req.companyId, todayYmd);
    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to extend WFH' });
  }
};
