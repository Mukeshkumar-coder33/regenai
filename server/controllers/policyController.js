import PolicyAcknowledgment from '../models/PolicyAcknowledgment.js';
import CompanyPolicy from '../models/CompanyPolicy.js';
import Company from '../models/Company.js';
import PayrollSetting from '../models/PayrollSetting.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { mergeCompanyLeavePolicy } from './leaveController.js';
import { createAndSendNotification } from './notificationController.js';
import { safeRandomUUID } from '../utils/safeRandomUUID.js';
import { generatePolicyPdfBuffer } from '../utils/policyPdf.js';

/**
 * Sync / Initialize Policy Acknowledgment records for all active employees of a company
 */
export const syncPolicyAcknowledgmentsForCompany = async (companyId, io) => {
  try {
    const company = await Company.findById(companyId);
    if (!company || !company.companyPolicies || company.companyPolicies.length === 0) return;

    // Get all employees of the company (excluding superadmin and owner)
    const employees = await User.find({
      companyId: company._id,
      role: { $in: ['staff', 'employee', 'intern', 'freelancer', 'admin'] }
    });

    for (const policy of company.companyPolicies) {
      const policyIdStr = policy._id ? policy._id.toString() : String(policy.title);

      for (const emp of employees) {
        const uId = emp.userId || emp.StaffId || emp._id.toString();

        const existing = await PolicyAcknowledgment.findOne({
          companyId: company._id,
          policyId: policyIdStr,
          userId: uId
        });

        if (!existing) {
          // Create pending acknowledgment
          await PolicyAcknowledgment.create({
            companyId: company._id,
            policyId: policyIdStr,
            policyTitle: policy.title,
            policyContent: policy.content,
            effectiveDate: policy.effectiveDate || '',
            userId: uId,
            userName: emp.name || emp.username || uId,
            userEmail: emp.email || '',
            department: emp.department || 'General',
            status: 'pending'
          });

          // Create notification & dispatch Socket.IO + FCM for employee
          await createAndSendNotification({
            id: safeRandomUUID(),
            companyId: company._id,
            userId: uId,
            title: `New Policy: ${policy.title}`,
            message: `Company policy "${policy.title}" has been published. Please review and acknowledge.`,
            type: 'policy',
            senderName: company.name,
            metadata: {
              policyId: policyIdStr,
              policyTitle: policy.title
            }
          });

          if (io) {
            io.to(`company:${company._id}`).emit('policy:new', {
              policyId: policyIdStr,
              title: policy.title,
              userId: uId
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('[POLICY-SYNC-ERROR]', err);
  }
};

/**
 * Controller: Get Employee Policy Status
 * Returns whether user is blocked by any declined policy, plus pending policies.
 */
export const getEmployeePolicyStatus = async (req, res) => {
  try {
    const companyId = req.companyId;
    const user = req.user;
    if (!companyId || !user) {
      return res.status(200).json({ hasBlockedPolicy: false, blockedPolicies: [], pendingPolicies: [] });
    }

    const uId = user.userId || user.StaffId || user._id?.toString() || user.id;

    // Fetch company to ensure we only evaluate policies that currently exist
    const company = await Company.findById(companyId);
    if (!company || !company.companyPolicies || company.companyPolicies.length === 0) {
      return res.status(200).json({ hasBlockedPolicy: false, blockedPolicies: [], pendingPolicies: [] });
    }

    const activePolicyIds = new Set(company.companyPolicies.map(p => p._id ? p._id.toString() : String(p.title)));

    // Find all acknowledgments for this employee
    const acks = await PolicyAcknowledgment.find({
      companyId,
      userId: uId
    });

    const ackMap = new Map();
    acks.forEach(a => ackMap.set(a.policyId, a));

    const blockedPolicies = [];
    const pendingPolicies = [];

    for (const policy of company.companyPolicies) {
      const pId = policy._id ? policy._id.toString() : String(policy.title);
      const ack = ackMap.get(pId);

      if (!ack) {
        // Pending response
        pendingPolicies.push({
          policyId: pId,
          title: policy.title,
          content: policy.content,
          effectiveDate: policy.effectiveDate || '',
          status: 'pending'
        });
      } else if (ack.status === 'declined') {
        // User declined this policy and owner has not allowed yet -> BLOCKED!
        blockedPolicies.push({
          ackId: ack._id,
          policyId: pId,
          title: policy.title,
          content: policy.content,
          effectiveDate: policy.effectiveDate || '',
          status: 'declined',
          declineReason: ack.declineReason,
          declinedAt: ack.declinedAt
        });
      } else if (ack.status === 'pending') {
        pendingPolicies.push({
          ackId: ack._id,
          policyId: pId,
          title: policy.title,
          content: policy.content,
          effectiveDate: policy.effectiveDate || '',
          status: 'pending'
        });
      }
    }

    const hasBlockedPolicy = blockedPolicies.length > 0;

    res.status(200).json({
      hasBlockedPolicy,
      blockedPolicies,
      pendingPolicies
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Employee Accepts Policy
 */
export const acceptPolicy = async (req, res) => {
  try {
    const companyId = req.companyId;
    const user = req.user;
    const { policyId } = req.params;

    if (!companyId || !user) {
      return res.status(400).json({ message: 'Authentication and company context required' });
    }

    const uId = user.userId || user.StaffId || user._id?.toString() || user.id;
    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const policy = (company.companyPolicies || []).find(
      p => (p._id ? p._id.toString() : String(p.title)) === policyId
    );

    const policyTitle = policy?.title || 'Company Policy';
    const policyContent = policy?.content || '';

    let ack = await PolicyAcknowledgment.findOne({
      companyId,
      policyId,
      userId: uId
    });

    if (ack) {
      ack.status = 'accepted';
      ack.acceptedAt = new Date();
      ack.policyTitle = policyTitle;
      ack.policyContent = policyContent;
      await ack.save();
    } else {
      ack = await PolicyAcknowledgment.create({
        companyId,
        policyId,
        policyTitle,
        policyContent,
        effectiveDate: policy?.effectiveDate || '',
        userId: uId,
        userName: user.name || user.username || uId,
        userEmail: user.email || '',
        department: user.department || 'General',
        status: 'accepted',
        acceptedAt: new Date()
      });
    }

    // Notify owner
    const owner = await User.findOne({
      $or: [{ userId: company.ownerId }, { companyId: company._id, role: 'owner' }]
    });

    if (owner) {
      const ownerId = owner.userId || owner.StaffId || owner._id.toString();
      await createAndSendNotification({
        id: safeRandomUUID(),
        companyId,
        userId: ownerId,
        title: `Policy Accepted: ${policyTitle}`,
        message: `${user.name || user.username} accepted company policy "${policyTitle}".`,
        type: 'policy',
        senderId: uId,
        senderName: user.name || user.username,
        metadata: { policyId, employeeId: uId }
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('policy:status-updated', {
        policyId,
        userId: uId,
        status: 'accepted'
      });
    }

    res.status(200).json({
      message: 'Policy accepted successfully. You may continue working.',
      acknowledgment: ack
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Employee Declines Policy with Reason
 */
export const declinePolicy = async (req, res) => {
  try {
    const companyId = req.companyId;
    const user = req.user;
    const { policyId } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: 'A reason for declining the policy is required' });
    }

    if (!companyId || !user) {
      return res.status(400).json({ message: 'Authentication and company context required' });
    }

    const uId = user.userId || user.StaffId || user._id?.toString() || user.id;
    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const policy = (company.companyPolicies || []).find(
      p => (p._id ? p._id.toString() : String(p.title)) === policyId
    );

    const policyTitle = policy?.title || 'Company Policy';
    const policyContent = policy?.content || '';

    let ack = await PolicyAcknowledgment.findOne({
      companyId,
      policyId,
      userId: uId
    });

    if (ack) {
      ack.status = 'declined';
      ack.declineReason = reason.trim();
      ack.declinedAt = new Date();
      ack.policyTitle = policyTitle;
      ack.policyContent = policyContent;
      await ack.save();
    } else {
      ack = await PolicyAcknowledgment.create({
        companyId,
        policyId,
        policyTitle,
        policyContent,
        effectiveDate: policy?.effectiveDate || '',
        userId: uId,
        userName: user.name || user.username || uId,
        userEmail: user.email || '',
        department: user.department || 'General',
        status: 'declined',
        declineReason: reason.trim(),
        declinedAt: new Date()
      });
    }

    // Send high-priority notification to Company Owner with the reason
    const owner = await User.findOne({
      $or: [{ userId: company.ownerId }, { companyId: company._id, role: 'owner' }]
    });

    if (owner) {
      const ownerId = owner.userId || owner.StaffId || owner._id.toString();
      await createAndSendNotification({
        id: safeRandomUUID(),
        companyId,
        userId: ownerId,
        title: `Policy Declined: ${policyTitle}`,
        message: `${user.name || user.username} declined policy "${policyTitle}". Reason: "${reason.trim()}"`,
        type: 'policy',
        senderId: uId,
        senderName: user.name || user.username,
        metadata: {
          policyId,
          employeeId: uId,
          employeeName: user.name || user.username,
          declineReason: reason.trim(),
          ackId: ack._id
        }
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('policy:status-updated', {
        policyId,
        userId: uId,
        status: 'declined',
        reason: reason.trim()
      });
    }

    res.status(200).json({
      message: 'Policy declined. Your reason has been submitted to the company owner for review. Access to workspace actions is paused until reviewed.',
      acknowledgment: ack,
      hasBlockedPolicy: true
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Get all Policy Acknowledgments / Reviews for Company Owner / Admin
 */
export const getCompanyPolicyReviews = async (req, res) => {
  try {
    const companyId = req.companyId;
    if (!companyId) return res.status(400).json({ message: 'Company context required' });

    const acks = await PolicyAcknowledgment.find({ companyId })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json(acks);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Owner Allows Employee to Work Forward
 */
export const allowEmployeeWorkForward = async (req, res) => {
  try {
    const companyId = req.companyId;
    const { id } = req.params; // ackId
    const { notes } = req.body;
    const reviewer = req.user;

    const ack = await PolicyAcknowledgment.findById(id);
    if (!ack) return res.status(404).json({ message: 'Policy response record not found' });

    if (ack.companyId.toString() !== companyId.toString()) {
      return res.status(403).json({ message: 'Unauthorized for this company' });
    }

    ack.status = 'allowed';
    ack.allowedAt = new Date();
    ack.allowedBy = reviewer?.name || reviewer?.username || 'Company Owner';
    ack.ownerNotes = notes ? notes.trim() : 'Exemption approved by company owner';
    await ack.save();

    // Send notification & FCM push to the employee that they are allowed to work forward
    await createAndSendNotification({
      id: safeRandomUUID(),
      companyId,
      userId: ack.userId,
      title: `Policy Review: Allowed to Work`,
      message: `The company owner has reviewed your reason for "${ack.policyTitle}" and approved you to work forward.`,
      type: 'policy',
      senderName: reviewer?.name || 'Company Owner',
      metadata: {
        policyId: ack.policyId,
        status: 'allowed'
      }
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('policy:status-updated', {
        policyId: ack.policyId,
        userId: ack.userId,
        status: 'allowed'
      });
    }

    res.status(200).json({
      message: `Employee ${ack.userName} has been allowed to work forward.`,
      acknowledgment: ack
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ============================================================================
// CENTRALIZED COMPANY POLICY MANAGEMENT (Company Owner + Employee Read-Only)
// ============================================================================

const VALID_POLICY_CATEGORIES = ['leave', 'work', 'payroll', 'general'];

const isPolicyManager = (user) =>
  ['owner', 'admin', 'param'].includes(String(user?.role || '').toLowerCase().trim());

const normalizeCategory = (raw) => {
  const c = String(raw || '').toLowerCase().trim();
  if (c === 'leave' || c === 'leave policy') return 'leave';
  if (c === 'work' || c === 'work policy') return 'work';
  if (c === 'payroll' || c === 'payroll policy') return 'payroll';
  if (c === 'general' || c === 'other') return 'general';
  return null;
};

const categoryLabel = (cat) => {
  switch (cat) {
    case 'leave': return 'Leave';
    case 'work': return 'Work';
    case 'payroll': return 'Payroll';
    default: return 'Company';
  }
};

async function migrateLegacyPoliciesIfEmpty(companyId) {
  const count = await CompanyPolicy.countDocuments({ companyId });
  if (count > 0) return;

  const company = await Company.findById(companyId).select('companyPolicies ownerId ownerName').lean();
  const legacy = company?.companyPolicies || [];
  if (!legacy.length) return;

  for (const item of legacy) {
    const title = String(item.title || '').trim();
    const content = String(item.content || '').trim();
    if (!title || !content) continue;
    const lower = `${title} ${content}`.toLowerCase();
    const cat = lower.includes('leave')
      ? 'leave'
      : lower.includes('payroll') || lower.includes('salary')
        ? 'payroll'
        : lower.includes('work') || lower.includes('shift') || lower.includes('attendance')
          ? 'work'
          : 'general';
    const pubDate = item.createdAt ? new Date(item.createdAt) : new Date();
    const pid = `POL-LEG-${item._id ? String(item._id) : safeRandomUUID().slice(0, 8)}`;
    await CompanyPolicy.create({
      policyId: pid,
      companyId,
      policyCategory: cat,
      policyTitle: title,
      policyContent: content,
      status: 'published',
      version: 1,
      createdBy: company.ownerId || '',
      createdByName: company.ownerName || 'Company Owner',
      updatedBy: company.ownerId || '',
      updatedByName: company.ownerName || 'Company Owner',
      publishedBy: company.ownerId || '',
      publishedByName: company.ownerName || 'Company Owner',
      publishedAt: pubDate,
      versionHistory: [{
        version: 1,
        policyCategory: cat,
        policyTitle: title,
        policyContent: content,
        status: 'published',
        publishedAt: pubDate,
        updatedAt: pubDate,
        updatedBy: company.ownerId || '',
        updatedByName: company.ownerName || 'Company Owner',
        note: 'Initial published policy',
      }],
    }).catch(() => {});
  }
}

async function notifyEmployeesOnPublish({ companyId, policy, publisherId, publisherName }) {
  const company = await Company.findById(companyId).select('name').lean();
  const companyName = company?.name || 'Your Company';
  const employees = await User.find({
    companyId,
    status: 'active',
    role: { $in: ['staff', 'employee', 'intern', 'freelancer', 'admin'] },
  }).select('userId StaffId _id').lean();

  const catName = categoryLabel(policy.policyCategory);
  const title = 'New Company Policy Published';
  const message = `The company has published a new ${catName} Policy: "${policy.policyTitle}" (v${policy.version}). Please review the updated policy.`;

  let sentCount = 0;
  for (const emp of employees) {
    const empId = emp.userId || emp.StaffId || String(emp._id);
    if (!empId || (publisherId && empId === publisherId)) continue;

    // Deterministic ID prevents duplicate notifications for the same policy & version
    const notifId = `policy-${policy.policyId}-v${policy.version}-${empId}`;
    await createAndSendNotification({
      id: notifId,
      companyId,
      userId: empId,
      title,
      message,
      type: 'policy',
      senderId: publisherId || '',
      senderName: publisherName || companyName,
      metadata: {
        policyId: policy.policyId,
        policyTitle: policy.policyTitle,
        policyCategory: policy.policyCategory,
        version: policy.version,
        companyName,
        publishedAt: policy.publishedAt ? new Date(policy.publishedAt).toISOString() : new Date().toISOString(),
        actionLabel: 'View Policy',
      },
    });
    sentCount++;
  }
  return sentCount;
}

const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function buildLiveCompanyPolicySections(companyId, { includeDrafts = false } = {}) {
  const [company, payrollSetting, customPolicies] = await Promise.all([
    Company.findById(companyId).select('name leavePolicy updatedAt').lean(),
    PayrollSetting.findOne({ companyId }).lean(),
    CompanyPolicy.find(includeDrafts ? { companyId } : { companyId, status: 'published' })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  const companyName = company?.name || 'Company';
  const ps = payrollSetting || {};
  const lp = mergeCompanyLeavePolicy(company?.leavePolicy);

  const offDays = Array.isArray(ps.weeklyOffDays) && ps.weeklyOffDays.length
    ? ps.weeklyOffDays.map((d) => WEEKDAY_LABELS[Number(d)] || '').filter(Boolean).join(', ')
    : 'Sunday, Saturday';

  const workLines = [
    `• Shift Timing: ${ps.checkInTime || '09:30'} to ${ps.checkOutTime || '18:30'}`,
    `• Working Hours per Day: ${ps.workingHoursPerDay ?? 8} hours`,
    `• Working Days per Week: ${ps.workingDaysPerWeek ?? 5} days (Weekly Off: ${offDays})`,
    `• Grace Period: ${ps.graceMinutes ?? 0} minutes`,
    `• Official / Lunch Break: ${ps.breakTime ?? 60} minutes`,
    `• Casual / Tea Break: ${ps.casualBreakTime ?? 15} minutes`,
  ];

  const leaveLines = [
    `• Casual Leave: ${lp.casualLeave?.enabled ? `${lp.casualLeave.monthlyEntitlement} day(s)/month` : 'Disabled'}${lp.casualLeave?.carryForward ? ` (Carry forward up to ${lp.casualLeave.maxCarryForward})` : ''}`,
    `• Sick Leave: ${lp.sickLeave?.enabled ? `${lp.sickLeave.monthlyEntitlement} day(s)/month` : 'Disabled'}${lp.sickLeave?.carryForward ? ` (Carry forward up to ${lp.sickLeave.maxCarryForward})` : ''}`,
    `• Earned Leave: ${lp.earnedLeave?.enabled ? `${lp.earnedLeave.monthlyEntitlement} day(s)/month` : 'Disabled'}${lp.earnedLeave?.carryForward ? ` (Carry forward up to ${lp.earnedLeave.maxCarryForward})` : ''}`,
    `• Approved Unpaid Leave Deduction: ${lp.unpaidLeave?.approvedDeductionRate ?? 100}% of daily salary`,
    `• Unapproved Absence Deduction: ${lp.unpaidLeave?.unapprovedDeductionRate ?? 100}% of daily salary`,
  ];

  const payrollLines = [
    `• Daily Salary Basis: ${ps.dailyBasisType === 'calendar_days' ? 'Calendar Days' : 'Scheduled Working Days'}`,
    `• Approved Unpaid Leave Deduction: ${ps.approvedLeaveDeductionEnabled !== false ? `${ps.approvedLeaveDeductionPct ?? 100}%` : 'Disabled'}`,
    `• Late Coming Deduction: ${ps.lateDeductionEnabled !== false ? `${ps.lateDeductionRate ?? 100}% (${ps.lateDeductionMode || 'hourly_occurrence'}), Free Lates/Month: ${ps.freeLateOccurrencesPerMonth ?? 0}` : 'Disabled'}`,
    `• Overtime Pay: ${ps.overtimeEnabled !== false ? `${ps.hourlyOvertimePct ?? 75}% hourly rate (Approval Required: ${ps.overtimeRequiresApproval !== false ? 'Yes' : 'No'})` : 'Disabled'}`,
    `• Break Delay Deduction: Lunch (${ps.lunchBreakDeductionEnabled !== false ? 'Enabled' : 'Disabled'}), Casual (${ps.casualBreakDeductionEnabled !== false ? 'Enabled' : 'Disabled'})`,
    `• Provident Fund (PF): ${ps.pfEnabled ? `Enabled (Employee ${ps.pfEmployeeRate ?? 12}%, Employer EPF ${ps.pfEmployerEpfRate ?? 3.67}%)` : 'Not Applicable'}`,
  ];

  const appendCustom = (cat, lines) => {
    const items = customPolicies.filter((p) => p.policyCategory === cat);
    for (const p of items) {
      const tag = p.status === 'draft' ? ' [DRAFT]' : ` (v${p.version || 1})`;
      lines.push(`\n${p.policyTitle}${tag}:\n${p.policyContent}`);
    }
  };
  appendCustom('work', workLines);
  appendCustom('leave', leaveLines);
  appendCustom('payroll', payrollLines);

  return {
    companyName,
    workPolicyText: workLines.join('\n'),
    leavePolicyText: leaveLines.join('\n'),
    payrollPolicyText: payrollLines.join('\n'),
    workUpdatedAt: ps.updatedAt || company?.updatedAt || null,
    leaveUpdatedAt: company?.updatedAt || null,
    payrollUpdatedAt: ps.updatedAt || company?.updatedAt || null,
    policies: customPolicies,
  };
}

/**
 * Company Owner: Get all policies for authenticated company
 */
export const getCompanyPolicies = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can manage company policies' });
    }
    await migrateLegacyPoliciesIfEmpty(req.companyId);

    const data = await buildLiveCompanyPolicySections(req.companyId, { includeDrafts: true });
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Company Owner: Get single policy details (with version history)
 */
export const getCompanyPolicyById = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can view draft or managed policies' });
    }
    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({ companyId: req.companyId, policyId }).lean();
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    const company = await Company.findById(req.companyId).select('name').lean();
    res.status(200).json({ companyName: company?.name || 'Company', policy });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Company Owner: Create a new policy (draft or published)
 */
export const createCompanyPolicy = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can create policies' });
    }

    const policyCategory = normalizeCategory(req.body?.policyCategory || req.body?.category);
    const policyTitle = String(req.body?.policyTitle || req.body?.title || '').trim();
    const policyContent = String(req.body?.policyContent || req.body?.content || '').trim();
    const requestedStatus = String(req.body?.status || 'draft').toLowerCase().trim();
    const status = requestedStatus === 'published' ? 'published' : 'draft';

    if (!policyCategory) {
      return res.status(400).json({ message: 'Valid policyCategory (leave, work, payroll, general) is required' });
    }
    if (!policyTitle || !policyContent) {
      return res.status(400).json({ message: 'policyTitle and policyContent are required' });
    }

    const actorId = req.user?.userId || String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Company Owner';
    const now = new Date();
    const policyId = `POL-${Date.now().toString(36).toUpperCase()}-${safeRandomUUID().slice(0, 6).toUpperCase()}`;

    const policy = await CompanyPolicy.create({
      policyId,
      companyId: req.companyId,
      policyCategory,
      policyTitle,
      policyContent,
      status,
      version: 1,
      createdBy: actorId,
      createdByName: actorName,
      updatedBy: actorId,
      updatedByName: actorName,
      publishedBy: status === 'published' ? actorId : undefined,
      publishedByName: status === 'published' ? actorName : undefined,
      publishedAt: status === 'published' ? now : undefined,
      versionHistory: [{
        version: 1,
        policyCategory,
        policyTitle,
        policyContent,
        status,
        publishedAt: status === 'published' ? now : undefined,
        updatedAt: now,
        updatedBy: actorId,
        updatedByName: actorName,
        note: status === 'published' ? 'Published v1' : 'Saved draft v1',
      }],
    });

    let notifiedCount = 0;
    if (status === 'published') {
      notifiedCount = await notifyEmployeesOnPublish({
        companyId: req.companyId,
        policy,
        publisherId: actorId,
        publisherName: actorName,
      });
    }

    res.status(201).json({
      message: status === 'published'
        ? `Policy published and ${notifiedCount} employee(s) notified.`
        : 'Policy saved as draft.',
      policy,
      notifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Company Owner: Update an existing policy (preserves version history)
 */
export const updateCompanyPolicy = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can edit policies' });
    }

    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({ companyId: req.companyId, policyId });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const nextCategory = req.body?.policyCategory !== undefined || req.body?.category !== undefined
      ? normalizeCategory(req.body?.policyCategory || req.body?.category)
      : policy.policyCategory;
    if (!nextCategory) {
      return res.status(400).json({ message: 'Invalid policyCategory' });
    }

    const nextTitle = req.body?.policyTitle !== undefined || req.body?.title !== undefined
      ? String(req.body?.policyTitle || req.body?.title || '').trim()
      : policy.policyTitle;
    const nextContent = req.body?.policyContent !== undefined || req.body?.content !== undefined
      ? String(req.body?.policyContent || req.body?.content || '').trim()
      : policy.policyContent;

    if (!nextTitle || !nextContent) {
      return res.status(400).json({ message: 'policyTitle and policyContent cannot be empty' });
    }

    const publishNow = req.body?.publish === true || String(req.body?.status || '').toLowerCase() === 'published';
    const actorId = req.user?.userId || String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Company Owner';
    const now = new Date();

    const wasPublished = policy.status === 'published';
    const contentChanged =
      nextTitle !== policy.policyTitle ||
      nextContent !== policy.policyContent ||
      nextCategory !== policy.policyCategory;

    if ((wasPublished && contentChanged) || (publishNow && wasPublished)) {
      policy.version = Number(policy.version || 1) + 1;
    }

    policy.policyCategory = nextCategory;
    policy.policyTitle = nextTitle;
    policy.policyContent = nextContent;
    policy.updatedBy = actorId;
    policy.updatedByName = actorName;

    if (publishNow) {
      policy.status = 'published';
      policy.publishedBy = actorId;
      policy.publishedByName = actorName;
      policy.publishedAt = now;
    }

    policy.versionHistory.push({
      version: policy.version,
      policyCategory: policy.policyCategory,
      policyTitle: policy.policyTitle,
      policyContent: policy.policyContent,
      status: policy.status,
      publishedAt: policy.status === 'published' ? (policy.publishedAt || now) : undefined,
      updatedAt: now,
      updatedBy: actorId,
      updatedByName: actorName,
      note: publishNow ? `Published v${policy.version}` : `Updated v${policy.version}`,
    });

    await policy.save();

    let notifiedCount = 0;
    if (policy.status === 'published' && (publishNow || contentChanged)) {
      notifiedCount = await notifyEmployeesOnPublish({
        companyId: req.companyId,
        policy,
        publisherId: actorId,
        publisherName: actorName,
      });
    }

    res.status(200).json({
      message: policy.status === 'published'
        ? `Policy updated (v${policy.version}) and synced to employees.`
        : 'Policy draft updated.',
      policy,
      notifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Company Owner: Publish a policy version and notify active company employees
 */
export const publishCompanyPolicy = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can publish policies' });
    }

    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({ companyId: req.companyId, policyId });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const actorId = req.user?.userId || String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Company Owner';
    const now = new Date();

    const alreadyPublishedSameVersion =
      policy.status === 'published' &&
      policy.publishedAt &&
      req.body?.bumpVersion !== true;

    if (policy.status === 'published' && req.body?.bumpVersion === true) {
      policy.version = Number(policy.version || 1) + 1;
    }

    policy.status = 'published';
    policy.publishedBy = actorId;
    policy.publishedByName = actorName;
    policy.publishedAt = now;
    policy.updatedBy = actorId;
    policy.updatedByName = actorName;

    if (!alreadyPublishedSameVersion) {
      policy.versionHistory.push({
        version: policy.version,
        policyCategory: policy.policyCategory,
        policyTitle: policy.policyTitle,
        policyContent: policy.policyContent,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        updatedBy: actorId,
        updatedByName: actorName,
        note: `Published v${policy.version}`,
      });
    }

    await policy.save();

    const notifiedCount = await notifyEmployeesOnPublish({
      companyId: req.companyId,
      policy,
      publisherId: actorId,
      publisherName: actorName,
    });

    res.status(200).json({
      message: `Policy "${policy.policyTitle}" (v${policy.version}) published. Notified ${notifiedCount} active employee(s).`,
      policy,
      notifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Company Owner: Get version history for a policy
 */
export const getCompanyPolicyHistory = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can view policy history' });
    }
    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({ companyId: req.companyId, policyId }).lean();
    if (!policy) return res.status(404).json({ message: 'Policy not found' });
    res.status(200).json({
      policyId: policy.policyId,
      policyTitle: policy.policyTitle,
      currentVersion: policy.version,
      history: [...(policy.versionHistory || [])].reverse(),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Employee (and Owner): Get all PUBLISHED policies for authenticated user's company
 */
export const getPublishedCompanyPolicies = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    await migrateLegacyPoliciesIfEmpty(req.companyId);

    const data = await buildLiveCompanyPolicySections(req.companyId, { includeDrafts: false });
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Download Complete Company Policy Handbook PDF (Work + Leave + Payroll + Published Custom Policies)
 */
export const downloadCompleteCompanyPolicyPdf = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    await migrateLegacyPoliciesIfEmpty(req.companyId);
    const data = await buildLiveCompanyPolicySections(req.companyId, { includeDrafts: false });

    const sections = [
      'WORK POLICY',
      '------------------------------------------------------------',
      data.workPolicyText,
      '',
      'LEAVE POLICY',
      '------------------------------------------------------------',
      data.leavePolicyText,
      '',
      'PAYROLL POLICY',
      '------------------------------------------------------------',
      data.payrollPolicyText,
    ];

    const generalPolicies = (data.policies || []).filter((p) => p.policyCategory === 'general');
    if (generalPolicies.length > 0) {
      sections.push('', 'ADDITIONAL COMPANY POLICIES', '------------------------------------------------------------');
      for (const p of generalPolicies) {
        sections.push(`${p.policyTitle} (v${p.version || 1}):`, p.policyContent, '');
      }
    }

    const buffer = generatePolicyPdfBuffer({
      companyName: data.companyName,
      policyTitle: `${data.companyName} - Company Policy Handbook`,
      policyCategory: 'general',
      policyContent: sections.join('\n'),
      version: 1,
      status: 'published',
      publishedAt: new Date(),
      updatedAt: data.payrollUpdatedAt || data.leaveUpdatedAt || new Date(),
    });

    const safeName = String(data.companyName || 'ReGen').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 30);
    const filename = `ReGen_Company_Policy_${safeName}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Employee (and Owner): Get single PUBLISHED policy details for authenticated user's company
 */
export const getPublishedCompanyPolicyById = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({
      companyId: req.companyId,
      policyId,
      status: 'published',
    }).select('-versionHistory').lean();
    if (!policy) return res.status(404).json({ message: 'Published policy not found' });
    const company = await Company.findById(req.companyId).select('name').lean();
    res.status(200).json({ companyName: company?.name || 'Company', policy });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Download Policy PDF (Company Owner: any status; Employee: published only)
 */
export const downloadCompanyPolicyPdf = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    const { policyId } = req.params;
    const isOwner = isPolicyManager(req.user);

    const filter = { companyId: req.companyId, policyId };
    if (!isOwner) filter.status = 'published';

    const policy = await CompanyPolicy.findOne(filter).lean();
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const company = await Company.findById(req.companyId).select('name').lean();
    const companyName = company?.name || 'Company';

    const buffer = generatePolicyPdfBuffer({
      companyName,
      policyTitle: policy.policyTitle,
      policyCategory: policy.policyCategory,
      policyContent: policy.policyContent,
      version: policy.version || 1,
      status: policy.status,
      publishedAt: policy.publishedAt,
      updatedAt: policy.updatedAt,
    });

    const safeTitle = String(policy.policyTitle || 'Policy')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);
    const filename = `ReGen_Policy_${safeTitle}_v${policy.version || 1}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
