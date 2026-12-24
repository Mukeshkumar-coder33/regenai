import Leave from '../models/Leave.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import Holiday from '../models/Holiday.js';
import Notification from '../models/Notification.js';
import Payroll from '../models/Payroll.js';
import PayrollSetting from '../models/PayrollSetting.js';
import { getWeeklyOffDays } from '../utils/payrollCalculator.js';
import mongoose from 'mongoose';
import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import { emitToCompany } from '../socket.js';
import { syncCompanyCompliancePolicyFromSettings } from './policyController.js';
import { createAndSendNotification } from './notificationController.js';

import Attendance from '../models/Attendance.js';

export const DEFAULT_LEAVE_POLICY = {
  carryForwardEnabled: true,
  maxCarryForwardBalance: 4,
  casualLeave: {
    enabled: true,
    monthlyEntitlement: 1,
    carryForward: true,
    maxCarryForward: 4,
    requiresApproval: true,
    unapprovedDeductionRate: 100
  },
  sickLeave: {
    enabled: true,
    monthlyEntitlement: 1,
    carryForward: true,
    maxCarryForward: 4,
    requiresApproval: true,
    unapprovedDeductionRate: 100
  },
  earnedLeave: {
    enabled: true,
    monthlyEntitlement: 1,
    carryForward: true,
    maxCarryForward: 24,
    requiresApproval: true,
    unapprovedDeductionRate: 100
  },
  unpaidLeave: {
    enabled: true,
    approvedDeductionRate: 100,
    unapprovedDeductionRate: 100,
    sameDeductionRate: true
  }
};

export const mergeCompanyLeavePolicy = (raw) => {
  const src = raw || {};
  const carryForwardEnabled = src.carryForwardEnabled !== undefined
    ? Boolean(src.carryForwardEnabled)
    : (src.casualLeave?.carryForward !== undefined ? Boolean(src.casualLeave.carryForward) : DEFAULT_LEAVE_POLICY.carryForwardEnabled);
  const rawMaxCap = src.maxCarryForwardBalance ?? src.casualLeave?.maxCarryForward ?? DEFAULT_LEAVE_POLICY.maxCarryForwardBalance;
  const maxCarryForwardBalance = Math.max(0, Number(rawMaxCap ?? DEFAULT_LEAVE_POLICY.maxCarryForwardBalance));
  return {
    carryForwardEnabled,
    maxCarryForwardBalance,
    casualLeave: { ...DEFAULT_LEAVE_POLICY.casualLeave, ...(src.casualLeave || {}), carryForward: carryForwardEnabled },
    sickLeave: { ...DEFAULT_LEAVE_POLICY.sickLeave, ...(src.sickLeave || {}), carryForward: carryForwardEnabled },
    earnedLeave: { ...DEFAULT_LEAVE_POLICY.earnedLeave, ...(src.earnedLeave || {}) },
    unpaidLeave: { ...DEFAULT_LEAVE_POLICY.unpaidLeave, ...(src.unpaidLeave || {}), enabled: true }
  };
};

const parseLocalDateOnly = (dateStr) => {
  if (!dateStr) return null;
  const clean = String(dateStr).trim().split('T')[0];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

const formatLocalDateOnly = (dt) => {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Calculates working days between start and end date excluding weekly offs and company holidays.
 */
export const calculateWorkingDaysBetween = async (companyId, startDateStr, endDateStr) => {
  if (!startDateStr || !endDateStr) return 0;
  const start = parseLocalDateOnly(startDateStr);
  const end = parseLocalDateOnly(endDateStr);
  if (!start || !end || start > end) return 0;

  let holidaySet = new Set();
  try {
    const holidays = await Holiday.find(companyId ? { companyId } : {}).lean();
    holidaySet = new Set(holidays.map(h => (h.date || '').split('T')[0]));
  } catch (_) {}

  // Dynamically resolve weekly off days from company work schedule / payroll settings
  let weeklyOffs = [0, 6]; // Default Sat/Sun (5 days/week)
  try {
    if (companyId) {
      const settings = await PayrollSetting.findOne({ companyId }).lean();
      if (settings) {
        weeklyOffs = getWeeklyOffDays(settings.workingDaysPerWeek, settings.weeklyOffDays);
      }
    }
  } catch (_) {}

  let workingDays = 0;
  const curr = new Date(start.getTime());
  while (curr <= end) {
    const dayOfWeek = curr.getDay(); // 0 = Sunday
    const isoDate = formatLocalDateOnly(curr);
    if (!weeklyOffs.includes(dayOfWeek) && !holidaySet.has(isoDate)) {
      workingDays++;
    }
    curr.setDate(curr.getDate() + 1);
  }
  return workingDays;
};

/**
 * Derives current leave balance for a given user based on company policy and approved leaves.
 */
export const computeUserLeaveBalance = async (companyId, userId) => {
  let policy = mergeCompanyLeavePolicy(null);
  if (companyId) {
    try {
      const comp = await Company.findById(companyId).lean();
      if (comp?.leavePolicy) {
        policy = mergeCompanyLeavePolicy(comp.leavePolicy);
      }
    } catch (_) {}
  }

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0 to 11

  const startOfYear = `${currentYear}-01-01`;
  const endOfYear = `${currentYear}-12-31`;

  let userIdCandidates = [userId];
  let startMonthIdx = 0;
  try {
    const u = await User.findOne({
      $or: [{ userId }, { StaffId: userId }, ...(mongoose.isValidObjectId(userId) ? [{ _id: userId }] : [])],
      ...(companyId ? { companyId } : {})
    }).select('userId StaffId _id joiningDate').lean();
    if (u) {
      userIdCandidates = [...new Set([u.userId, u.StaffId, String(u._id)].filter(Boolean))];
      if (u.joiningDate) {
        const jd = parseLocalDateOnly(u.joiningDate);
        if (jd) {
          if (jd.getFullYear() > currentYear) {
            startMonthIdx = currentMonth + 1; // Not joined yet in current year
          } else if (jd.getFullYear() === currentYear) {
            startMonthIdx = Math.min(currentMonth, Math.max(0, jd.getMonth()));
          }
        }
      }
    }
  } catch (_) {}

  const approvedLeaves = await Leave.find({
    userId: { $in: userIdCandidates },
    ...(companyId ? { companyId } : {}),
    status: 'approved',
    startDate: { $gte: startOfYear, $lte: endOfYear }
  }).lean();

  const casualEnabled = policy.casualLeave.enabled !== false;
  const sickEnabled = policy.sickLeave.enabled !== false;
  const casualMonthly = casualEnabled ? Math.max(0, Number(policy.casualLeave.monthlyEntitlement ?? 1)) : 0;
  const sickMonthly = sickEnabled ? Math.max(0, Number(policy.sickLeave.monthlyEntitlement ?? 1)) : 0;
  const carryForwardEnabled = policy.carryForwardEnabled !== false;
  const maxCombinedCap = Math.max(0, Number(policy.maxCarryForwardBalance ?? 4));

  // Group approved usage by month (0..11) for casual and sick
  const casualUsedByMonth = Array(12).fill(0);
  const sickUsedByMonth = Array(12).fill(0);
  let casualTotalUsed = 0;
  let sickTotalUsed = 0;
  let earnedUsed = 0;
  let unpaidUsed = 0;

  for (const l of approvedLeaves) {
    const d = parseLocalDateOnly(l.startDate);
    const m = d && d.getFullYear() === currentYear ? Math.min(11, Math.max(0, d.getMonth())) : currentMonth;
    const days = Math.max(0, Number(l.workingDays) || 1);
    if (l.type === 'combined') {
      const cAlloc = Math.max(0, Number(l.allocations?.casual) || 0);
      const sAlloc = Math.max(0, Number(l.allocations?.sick) || 0);
      casualUsedByMonth[m] += cAlloc;
      sickUsedByMonth[m] += sAlloc;
      casualTotalUsed += cAlloc;
      sickTotalUsed += sAlloc;
    } else if (l.type === 'casual') {
      casualUsedByMonth[m] += days;
      casualTotalUsed += days;
    } else if (l.type === 'sick') {
      sickUsedByMonth[m] += days;
      sickTotalUsed += days;
    } else if (l.type === 'earned') {
      earnedUsed += days;
    } else if (l.type === 'unpaid') {
      unpaidUsed += days;
    }
  }

  let casualBal = 0;
  let sickBal = 0;
  let casualCarriedForward = 0;
  let sickCarriedForward = 0;

  if (startMonthIdx <= currentMonth) {
    if (!carryForwardEnabled) {
      casualBal = Math.max(0, casualMonthly - casualUsedByMonth[currentMonth]);
      sickBal = Math.max(0, sickMonthly - sickUsedByMonth[currentMonth]);
    } else {
      for (let m = startMonthIdx; m <= currentMonth; m++) {
        if (m === currentMonth) {
          casualCarriedForward = casualBal;
          sickCarriedForward = sickBal;
        }
        casualBal += casualMonthly;
        sickBal += sickMonthly;

        // Enforce combined maximum balance cap across Casual + Sick
        const totalBeforeUsage = casualBal + sickBal;
        if (totalBeforeUsage > maxCombinedCap) {
          let excess = totalBeforeUsage - maxCombinedCap;
          // Trim excess proportionally / from larger balance first so neither drops below 0
          while (excess > 0 && (casualBal > 0 || sickBal > 0)) {
            if (casualBal >= sickBal && casualBal > 0) {
              const cut = Math.min(excess, casualBal - sickBal > 0 ? Math.min(excess, casualBal - sickBal) : 1);
              casualBal -= cut;
              excess -= cut;
            } else if (sickBal > 0) {
              const cut = Math.min(excess, sickBal - casualBal > 0 ? Math.min(excess, sickBal - casualBal) : 1);
              sickBal -= cut;
              excess -= cut;
            }
          }
          if (m === currentMonth) {
            casualCarriedForward = Math.max(0, casualBal - casualMonthly);
            sickCarriedForward = Math.max(0, sickBal - sickMonthly);
          }
        }

        casualBal = Math.max(0, casualBal - casualUsedByMonth[m]);
        sickBal = Math.max(0, sickBal - sickUsedByMonth[m]);
      }
    }
  }

  const earnedEntitlement = Number(policy.earnedLeave.monthlyEntitlement ?? 1);
  const earnedCarryForward = policy.earnedLeave.carryForward !== false;
  const earnedMaxCarry = Number(policy.earnedLeave.maxCarryForward ?? 24);
  const earnedCarriedForward = earnedCarryForward ? Math.min(currentMonth * earnedEntitlement, earnedMaxCarry) : 0;
  const earnedRemaining = Math.max(0, (earnedEntitlement + earnedCarriedForward) - earnedUsed);

  return {
    carryForwardEnabled,
    maxCarryForwardBalance: maxCombinedCap,
    totalPaidRemaining: casualBal + sickBal,
    casual: {
      enabled: casualEnabled,
      entitlement: casualMonthly,
      allowance: casualMonthly + casualCarriedForward,
      carriedForward: casualCarriedForward,
      used: casualTotalUsed,
      remaining: casualBal,
      requiresApproval: policy.casualLeave.requiresApproval !== false,
      unapprovedDeductionRate: Number(policy.casualLeave.unapprovedDeductionRate ?? 100)
    },
    sick: {
      enabled: sickEnabled,
      entitlement: sickMonthly,
      allowance: sickMonthly + sickCarriedForward,
      carriedForward: sickCarriedForward,
      used: sickTotalUsed,
      remaining: sickBal,
      requiresApproval: policy.sickLeave.requiresApproval !== false,
      unapprovedDeductionRate: Number(policy.sickLeave.unapprovedDeductionRate ?? 100)
    },
    earned: {
      enabled: policy.earnedLeave.enabled !== false,
      entitlement: earnedEntitlement,
      allowance: earnedEntitlement + earnedCarriedForward,
      carriedForward: earnedCarriedForward,
      used: earnedUsed,
      remaining: earnedRemaining,
      requiresApproval: policy.earnedLeave.requiresApproval !== false,
      unapprovedDeductionRate: Number(policy.earnedLeave.unapprovedDeductionRate ?? 100)
    },
    unpaid: {
      enabled: true,
      used: unpaidUsed,
      approvedDeductionRate: Number(policy.unpaidLeave.approvedDeductionRate ?? 100),
      unapprovedDeductionRate: Number(policy.unpaidLeave.unapprovedDeductionRate ?? 100),
      sameDeductionRate: policy.unpaidLeave.sameDeductionRate !== false
    }
  };
};

export const getLeavePolicy = async (req, res) => {
  try {
    let companyId = await resolveCompanyId(req, req.query);
    if (!companyId && req.user?.companyId) companyId = req.user.companyId;
    if (!companyId && (req.user?.username || req.user?.userId)) {
      const comp = await Company.findOne({
        $or: [{ ownerId: req.user.userId }, { ownerId: req.user.username }]
      }).select('_id').lean();
      if (comp) companyId = comp._id;
    }
    if (!companyId) {
      const firstComp = await Company.findOne({}).select('_id').lean();
      if (firstComp) companyId = firstComp._id;
    }

    if (!companyId) {
      return res.status(200).json(DEFAULT_LEAVE_POLICY);
    }
    const comp = await Company.findById(companyId).lean();
    const policy = mergeCompanyLeavePolicy(comp?.leavePolicy);
    res.status(200).json(policy);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateLeavePolicy = async (req, res) => {
  try {
    let companyId = await resolveCompanyId(req, req.body);
    if (!companyId && req.user?.companyId) companyId = req.user.companyId;
    if (!companyId && (req.user?.username || req.user?.userId)) {
      const comp = await Company.findOne({
        $or: [{ ownerId: req.user.userId }, { ownerId: req.user.username }]
      }).select('_id').lean();
      if (comp) companyId = comp._id;
    }
    if (!companyId) {
      const firstComp = await Company.findOne({}).select('_id').lean();
      if (firstComp) companyId = firstComp._id;
    }

    if (!companyId) {
      return res.status(400).json({ message: 'Company ID is required to configure leave policy' });
    }
    const existingComp = await Company.findById(companyId).lean();
    const currentMerged = mergeCompanyLeavePolicy(existingComp?.leavePolicy);
    const { carryForwardEnabled, maxCarryForwardBalance, casualLeave, sickLeave, earnedLeave, unpaidLeave } = req.body;

    const nextCarry = carryForwardEnabled !== undefined
      ? Boolean(carryForwardEnabled)
      : (casualLeave?.carryForward !== undefined ? Boolean(casualLeave.carryForward) : currentMerged.carryForwardEnabled);
    const nextMaxCap = maxCarryForwardBalance !== undefined
      ? Math.max(0, Number(maxCarryForwardBalance))
      : currentMerged.maxCarryForwardBalance;

    const nextPolicy = {
      carryForwardEnabled: nextCarry,
      maxCarryForwardBalance: nextMaxCap,
      casualLeave: { ...currentMerged.casualLeave, ...(casualLeave || {}), carryForward: nextCarry, maxCarryForward: nextMaxCap },
      sickLeave: { ...currentMerged.sickLeave, ...(sickLeave || {}), carryForward: nextCarry, maxCarryForward: nextMaxCap },
      earnedLeave: { ...currentMerged.earnedLeave, ...(earnedLeave || {}) },
      unpaidLeave: { ...currentMerged.unpaidLeave, ...(unpaidLeave || {}), enabled: true }
    };

    const comp = await Company.findByIdAndUpdate(
      companyId,
      { $set: { leavePolicy: nextPolicy } },
      { new: true, upsert: true }
    ).lean();
    const fullPolicy = mergeCompanyLeavePolicy(comp.leavePolicy);
    await syncCompanyCompliancePolicyFromSettings(companyId, req.user);
    emitToCompany('payroll:change', companyId, { action: 'leave_policy_updated' });
    res.status(200).json(fullPolicy);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getLeaveBalance = async (req, res) => {
  try {
    const targetUserId = req.params.userId || req.query.userId || req.user?.userId || req.user?.id;
    if (!targetUserId) {
      return res.status(400).json({ message: 'User ID required' });
    }
    let companyId = await resolveCompanyId(req, req.query);
    if (!companyId && req.user?.companyId) companyId = req.user.companyId;
    if (!companyId && (req.user?.username || req.user?.userId)) {
      const comp = await Company.findOne({
        $or: [{ ownerId: req.user.userId }, { ownerId: req.user.username }]
      }).select('_id').lean();
      if (comp) companyId = comp._id;
    }
    if (!companyId) {
      const firstComp = await Company.findOne({}).select('_id').lean();
      if (firstComp) companyId = firstComp._id;
    }
    const balance = await computeUserLeaveBalance(companyId, targetUserId);
    res.status(200).json(balance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createLeave = async (req, res) => {
  try {
    const body = { ...req.body };
    if (!body.id) body.id = new mongoose.Types.ObjectId().toString();
    if (!body.createdAt) body.createdAt = new Date().toISOString();
    if (!body.appliedAt) body.appliedAt = new Date().toISOString();
    if (!body.status) body.status = 'pending';
    body.companyId = await resolveCompanyId(req, body);

    const leaveType = (body.type || 'casual').toLowerCase();
    body.type = leaveType;

    // Resolve User Details
    if (body.userId) {
      const user = await User.findOne({
        $or: [
          { userId: body.userId },
          { id: body.userId },
          { _id: mongoose.isValidObjectId(body.userId) ? body.userId : null }
        ]
      }).lean();
      if (user) {
        body.employeeName = body.employeeName || user.name || user.username;
        body.department = body.department || user.department || user.designation || 'Staff';
        body.displayId = body.displayId || user.userId || user.id;
      }
    }

    // 1. Policy validation: Is category enabled?
    let policy = mergeCompanyLeavePolicy(null);
    if (body.companyId) {
      const comp = await Company.findById(body.companyId).lean();
      if (comp?.leavePolicy) {
        policy = mergeCompanyLeavePolicy(comp.leavePolicy);
      }
    }

    const casualReq = leaveType === 'combined' ? Math.max(0, Number(body.allocations?.casual) || 0) : 0;
    const sickReq = leaveType === 'combined' ? Math.max(0, Number(body.allocations?.sick) || 0) : 0;

    if (leaveType === 'casual' && policy.casualLeave.enabled === false) {
      return res.status(400).json({ message: 'Casual Leave is currently disabled by your company policy.' });
    }
    if (leaveType === 'sick' && policy.sickLeave.enabled === false) {
      return res.status(400).json({ message: 'Sick Leave is currently disabled by your company policy.' });
    }
    if (leaveType === 'earned' && policy.earnedLeave.enabled === false) {
      return res.status(400).json({ message: 'Earned Leave is currently disabled by your company policy.' });
    }
    if (leaveType === 'combined') {
      if (casualReq > 0 && policy.casualLeave.enabled === false) {
        return res.status(400).json({ message: 'Casual Leave is currently disabled by your company policy.' });
      }
      if (sickReq > 0 && policy.sickLeave.enabled === false) {
        return res.status(400).json({ message: 'Sick Leave is currently disabled by your company policy.' });
      }
      if (casualReq <= 0 && sickReq <= 0) {
        return res.status(400).json({ message: 'Please allocate at least 1 day to Casual or Sick Leave.' });
      }
    }
    // Unpaid leave is always available regardless of policy flags.

    // 2. Date validation & working days calculation
    if (body.startDate > body.endDate) {
      return res.status(400).json({ message: 'End date must be greater than or equal to start date.' });
    }

    // Lock check: block creating leaves inside an already finalized/paid payroll month
    if (body.companyId && body.userId) {
      const startMonth = String(body.startDate).slice(0, 7);
      const endMonth = String(body.endDate).slice(0, 7);
      const targetMonths = [...new Set([startMonth, endMonth].filter(Boolean))];
      const lockedPayroll = await Payroll.findOne({
        companyId: body.companyId,
        userId: body.userId,
        month: { $in: targetMonths },
        $or: [{ status: 'finalized' }, { isClosed: true }, { paymentStatus: { $in: ['paid', 'partially_paid'] } }]
      }).lean();
      if (lockedPayroll) {
        return res.status(400).json({ message: `Payroll for ${lockedPayroll.month} is already finalized/closed. Cannot alter leaves for this period.` });
      }
    }

    const workingDays = await calculateWorkingDaysBetween(body.companyId, body.startDate, body.endDate);
    if (workingDays === 0) {
      return res.status(400).json({ message: 'The selected date range contains no scheduled working days (weekends or public holidays).' });
    }
    body.workingDays = workingDays;

    // 3. Prevent overlapping active/pending requests
    const overlapping = await Leave.findOne({
      userId: body.userId,
      ...(body.companyId ? { companyId: body.companyId } : {}),
      status: { $in: ['pending', 'approved'] },
      startDate: { $lte: body.endDate },
      endDate: { $gte: body.startDate }
    });
    if (overlapping) {
      return res.status(400).json({
        message: `You already have an existing ${overlapping.status} leave request from ${overlapping.startDate} to ${overlapping.endDate}.`
      });
    }

    // 4. Balance check for paid leaves (balance is NOT deducted until approval)
    if (leaveType === 'combined') {
      if (casualReq + sickReq !== workingDays) {
        return res.status(400).json({
          message: `Casual (${casualReq}) + Sick (${sickReq}) days must equal ${workingDays} working day(s).`
        });
      }
      const balance = await computeUserLeaveBalance(body.companyId, body.userId);
      if (casualReq > balance.casual.remaining) {
        return res.status(400).json({
          message: `Insufficient Casual Leave balance. Requested ${casualReq} day(s), remaining ${balance.casual.remaining}.`
        });
      }
      if (sickReq > balance.sick.remaining) {
        return res.status(400).json({
          message: `Insufficient Sick Leave balance. Requested ${sickReq} day(s), remaining ${balance.sick.remaining}.`
        });
      }
      body.allocations = { casual: casualReq, sick: sickReq };
      body.balanceAtRequest = balance.casual.remaining + balance.sick.remaining;
    } else if (leaveType === 'casual' || leaveType === 'sick' || leaveType === 'earned') {
      const balance = await computeUserLeaveBalance(body.companyId, body.userId);
      const remaining = leaveType === 'casual'
        ? balance.casual.remaining
        : (leaveType === 'sick' ? balance.sick.remaining : balance.earned.remaining);
      if (workingDays > remaining) {
        return res.status(400).json({
          message: `Insufficient leave balance. You requested ${workingDays} working day(s), but only have ${remaining} day(s) remaining.`
        });
      }
      body.allocations = {
        casual: leaveType === 'casual' ? workingDays : 0,
        sick: leaveType === 'sick' ? workingDays : 0
      };
      body.balanceAtRequest = remaining;
    }
    // Force pending on submission so balances never reduce before company approval
    body.status = 'pending';

    const leave = new Leave(body);
    await leave.save();
    emitToCompany('payroll:change', leave.companyId, { action: 'leave_created', userId: leave.userId });

    // Send real-time notification to Company Owner
    try {
      if (leave.companyId) {
        const comp = await Company.findById(leave.companyId).lean();
        if (comp && comp.ownerId) {
          const ownerUser = await User.findOne({
            $or: [
              { userId: comp.ownerId },
              { username: comp.ownerId },
              { _id: mongoose.isValidObjectId(comp.ownerId) ? comp.ownerId : null }
            ]
          }).select('userId username').lean();

          const targetOwnerId = ownerUser?.userId || comp.ownerId;
          await createAndSendNotification({
            id: `leave-apply-${leave.id}`,
            companyId: leave.companyId,
            userId: targetOwnerId,
            targetRole: 'user',
            title: 'Leave Application',
            message: `${leave.employeeName || 'An employee'} applied for ${leave.workingDays} working day(s) ${leave.type} leave (${leave.startDate} to ${leave.endDate}).`,
            type: 'leave',
            senderId: leave.userId,
            senderName: leave.employeeName || '',
            metadata: {
              leaveId: leave.id,
              userId: leave.userId,
              type: leave.type,
              workingDays: leave.workingDays,
              startDate: leave.startDate,
              endDate: leave.endDate
            }
          });
        }
      }
    } catch (e) {
      console.error('Leave creation notification error:', e.message);
    }

    res.status(201).json(leave);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getAllLeaves = async (req, res) => {
  try {
    const isSuperAdminView = req.headers['x-portal-view'] === 'superadmin' || req.query.portalView === 'superadmin';
    const isEmsView = req.headers['x-portal-view'] === 'ems' || req.query.portalView === 'ems';
    const isSuperAdmin = req.user?.role === 'param' || req.user?.role === 'admin' || isSuperAdminView;
    const filter = (isSuperAdmin && !isEmsView) ? {} : (req.companyId ? { companyId: req.companyId } : {});

    if (req.query.status) {
      filter.status = req.query.status;
    }
    if (req.query.type) {
      filter.type = req.query.type;
    }
    if (req.query.userId) {
      filter.userId = req.query.userId;
    }
    if (req.query.date) {
      const targetDate = String(req.query.date).trim().split('T')[0];
      filter.startDate = { $lte: targetDate };
      filter.endDate = { $gte: targetDate };
    } else if (req.query.startDate || req.query.endDate) {
      if (req.query.endDate) filter.startDate = { $lte: String(req.query.endDate).trim().split('T')[0] };
      if (req.query.startDate) filter.endDate = { $gte: String(req.query.startDate).trim().split('T')[0] };
    }

    // Optional pagination
    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    if (page && limit) {
      const skip = (page - 1) * limit;
      const [leaves, total] = await Promise.all([
        Leave.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        Leave.countDocuments(filter)
      ]);
      return res.status(200).json({
        leaves,
        total,
        page,
        totalPages: Math.ceil(total / limit)
      });
    }

    const leaves = await Leave.find(filter).sort({ createdAt: -1 });
    res.status(200).json(leaves);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getUserLeaves = async (req, res) => {
  try {
    const filter = { userId: req.params.userId };
    if (req.companyId) filter.companyId = req.companyId;

    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    if (page && limit) {
      const skip = (page - 1) * limit;
      const [leaves, total] = await Promise.all([
        Leave.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        Leave.countDocuments(filter)
      ]);
      return res.status(200).json({
        leaves,
        total,
        page,
        totalPages: Math.ceil(total / limit)
      });
    }

    const leaves = await Leave.find(filter).sort({ createdAt: -1 });
    res.status(200).json(leaves);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateLeaveStatus = async (req, res) => {
  try {
    const id = req.params.id;
    const filter = mongoose.isValidObjectId(id) ? { $or: [{ id }, { _id: id }] } : { id };
    if (req.companyId) filter.companyId = req.companyId;

    const updateFields = {
      status: req.body.status,
      approvalDate: new Date().toISOString(),
      approvedBy: req.user?.userId || req.user?.id || 'admin',
      approvedByName: req.user?.name || req.user?.username || 'Company Owner'
    };
    if (req.body.remarks || req.body.rejectionReason) {
      updateFields.remarks = req.body.remarks || req.body.rejectionReason;
      updateFields.rejectionReason = updateFields.remarks;
    }

    const nextStatus = String(req.body.status || '').toLowerCase();
    if (nextStatus !== 'approved' && nextStatus !== 'rejected') {
      return res.status(400).json({ message: 'Status must be either approved or rejected.' });
    }

    const existingLeave = await Leave.findOne(filter).lean();
    if (!existingLeave) return res.status(404).json({ message: 'Leave not found' });

    // Idempotency / duplicate-approval guard
    if (existingLeave.status === nextStatus) {
      return res.status(200).json({ ...existingLeave, alreadyProcessed: true });
    }
    if (existingLeave.status !== 'pending') {
      return res.status(409).json({
        message: `Leave request is already ${existingLeave.status} and cannot be changed to ${nextStatus}.`
      });
    }

    if (existingLeave.companyId && existingLeave.userId && existingLeave.startDate) {
      const startMonth = String(existingLeave.startDate).slice(0, 7);
      const endMonth = String(existingLeave.endDate || existingLeave.startDate).slice(0, 7);
      const lockedPayroll = await Payroll.findOne({
        companyId: existingLeave.companyId,
        userId: existingLeave.userId,
        month: { $in: [...new Set([startMonth, endMonth])] },
        $or: [{ status: 'finalized' }, { isClosed: true }, { paymentStatus: { $in: ['paid', 'partially_paid'] } }]
      }).lean();
      if (lockedPayroll) {
        return res.status(400).json({ message: `Payroll for ${lockedPayroll.month} is already finalized/closed and cannot be modified.` });
      }
    }

    // Re-verify paid leave balance right before approving to prevent overdraw from concurrent pending requests
    if (nextStatus === 'approved' && existingLeave.type !== 'unpaid') {
      const balance = await computeUserLeaveBalance(existingLeave.companyId, existingLeave.userId);
      const days = Math.max(0, Number(existingLeave.workingDays) || 1);
      if (existingLeave.type === 'combined') {
        const cReq = Math.max(0, Number(existingLeave.allocations?.casual) || 0);
        const sReq = Math.max(0, Number(existingLeave.allocations?.sick) || 0);
        if (cReq > balance.casual.remaining || sReq > balance.sick.remaining) {
          return res.status(400).json({
            message: `Insufficient paid leave balance to approve. Casual remaining: ${balance.casual.remaining}, Sick remaining: ${balance.sick.remaining}.`
          });
        }
      } else if (existingLeave.type === 'casual' && days > balance.casual.remaining) {
        return res.status(400).json({ message: `Insufficient Casual Leave balance (${balance.casual.remaining} remaining).` });
      } else if (existingLeave.type === 'sick' && days > balance.sick.remaining) {
        return res.status(400).json({ message: `Insufficient Sick Leave balance (${balance.sick.remaining} remaining).` });
      } else if (existingLeave.type === 'earned' && days > balance.earned.remaining) {
        return res.status(400).json({ message: `Insufficient Earned Leave balance (${balance.earned.remaining} remaining).` });
      }
    }

    const leave = await Leave.findOneAndUpdate(
      { ...filter, status: 'pending' },
      updateFields,
      { new: true }
    );
    if (!leave) {
      return res.status(409).json({ message: 'Leave request was already processed.' });
    }

    // Remove any conflicting unapproved absence records in the approved leave range
    if (nextStatus === 'approved' && leave.companyId && leave.userId && leave.startDate && leave.endDate) {
      await Attendance.deleteMany({
        companyId: leave.companyId,
        userId: leave.userId,
        status: 'absent',
        date: { $gte: String(leave.startDate).split('T')[0], $lte: String(leave.endDate).split('T')[0] }
      }).catch(() => {});
    }
    emitToCompany('payroll:change', leave.companyId, { action: 'leave_updated', userId: leave.userId });

    // Send notification to employee
    try {
      if (leave.userId) {
        const isApproved = req.body.status === 'approved';
        await createAndSendNotification({
          id: `leave-status-${leave.id}-${leave.status}`,
          companyId: leave.companyId,
          userId: leave.userId,
          targetRole: 'user',
          title: `Leave Application ${isApproved ? 'Approved' : 'Declined'}`,
          message: `Your leave request for ${leave.startDate} to ${leave.endDate} (${leave.workingDays || 1} day(s)) has been ${isApproved ? 'approved' : 'declined'}.${updateFields.remarks ? ' Remarks: ' + updateFields.remarks : ''}`,
          type: 'leave',
          senderId: req.user?.userId || '',
          senderName: req.user?.name || req.user?.username || 'Management',
          metadata: {
            leaveId: leave.id,
            status: leave.status,
            workingDays: leave.workingDays,
            remarks: updateFields.remarks
          }
        });
      }
    } catch (e) {
      console.error('Leave update notification error:', e.message);
    }

    res.status(200).json(leave);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteLeave = async (req, res) => {
  try {
    const id = req.params.id;
    const filter = mongoose.isValidObjectId(id) ? { $or: [{ id }, { _id: id }] } : { id };
    if (req.companyId) filter.companyId = req.companyId;
    const existingLeave = await Leave.findOne(filter).lean();
    if (!existingLeave) return res.status(404).json({ message: 'Leave not found' });

    if (existingLeave.companyId && existingLeave.userId && existingLeave.startDate) {
      const startMonth = String(existingLeave.startDate).slice(0, 7);
      const endMonth = String(existingLeave.endDate || existingLeave.startDate).slice(0, 7);
      const lockedPayroll = await Payroll.findOne({
        companyId: existingLeave.companyId,
        userId: existingLeave.userId,
        month: { $in: [...new Set([startMonth, endMonth])] },
        $or: [{ status: 'finalized' }, { isClosed: true }, { paymentStatus: { $in: ['paid', 'partially_paid'] } }]
      }).lean();
      if (lockedPayroll) {
        return res.status(400).json({ message: `Payroll for ${lockedPayroll.month} is already finalized/closed and cannot be deleted.` });
      }
    }

    const leave = await Leave.findOneAndDelete(filter);
    if (!leave) return res.status(404).json({ message: 'Leave not found' });
    emitToCompany('payroll:change', leave.companyId, { action: 'leave_deleted', userId: leave.userId });
    res.status(200).json({ success: true, message: 'Leave removed successfully' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
