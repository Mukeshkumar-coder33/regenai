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
 * Clears all previously accepted/allowed employee acknowledgments for a company
 * whenever a policy is newly published, edited, or deleted so every employee
 * must re-read and agree to the updated company policy set before working.
 */
const resetAcceptedAcknowledgmentsForCompany = async (companyId) => {
  if (!companyId) return;
  await PolicyAcknowledgment.deleteMany({
    companyId,
    status: { $in: ['accepted', 'allowed'] },
  });
};

/**
 * Ensures every active company employee has a pending PolicyAcknowledgment
 * record in MongoDB for each currently published policy requiring acceptance.
 */
const syncPendingAcknowledgmentsForPublishedPolicies = async (companyId) => {
  if (!companyId) return;
  const [publishedPolicies, employees] = await Promise.all([
    CompanyPolicy.find({
      companyId,
      status: 'published',
      requiresAcceptance: { $ne: false },
    }).lean(),
    User.find({
      companyId,
      status: { $ne: 'inactive' },
      role: { $in: ['staff', 'employee', 'intern', 'freelancer'] },
    })
      .select('userId StaffId name username email department')
      .lean(),
  ]);

  for (const p of publishedPolicies) {
    const version = Number(p.version || 1);
    for (const emp of employees) {
      const uId = emp.userId || emp.StaffId || String(emp._id);
      if (!uId) continue;
      const existing = await PolicyAcknowledgment.findOne({
        companyId,
        policyId: p.policyId,
        userId: uId,
        policyVersion: version,
      });
      if (!existing) {
        await PolicyAcknowledgment.create({
          companyId,
          policyId: p.policyId,
          policyVersion: version,
          versionLabel: p.versionLabel || `${version}.0`,
          policyCategory: p.policyCategory || 'general',
          isCompanyPolicy: true,
          policyTitle: p.policyTitle,
          policyContent: p.policyContent,
          effectiveDate: p.effectiveDate || '',
          userId: uId,
          userName: emp.name || emp.username || uId,
          userEmail: emp.email || '',
          department: emp.department || 'General',
          status: 'pending',
        });
      }
    }
  }
};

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
 * Builds structured Work Policy + Leave Policy sections directly from
 * MongoDB PayrollSetting and Company.leavePolicy.
 */
const formatHmAmPm = (hhmm) => {
  const parts = String(hhmm || '').trim().split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1] ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(hhmm || '');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
};

const buildCompliancePolicySectionsFromDb = async (companyId) => {
  const [company, ps] = await Promise.all([
    Company.findById(companyId).select('name leavePolicy').lean(),
    PayrollSetting.findOne({ companyId }).lean(),
  ]);
  const companyName = company?.name || 'Company';
  const checkInRaw = ps?.checkInTime || '09:30';
  const checkOutRaw = ps?.checkOutTime || '18:30';
  const checkIn = formatHmAmPm(checkInRaw);
  const checkOut = formatHmAmPm(checkOutRaw);
  const workHrs = Number(ps?.workingHoursPerDay) || 8;
  const daysPerWeek = Number(ps?.workingDaysPerWeek) || 5;
  const graceMins = Number(ps?.graceMinutes) || 0;
  const lunchMins = Number(ps?.breakTime) || 60;
  const casualMins = Number(ps?.casualBreakTime) || 15;
  const lp = mergeCompanyLeavePolicy(company?.leavePolicy);

  const sections = [
    {
      heading: 'Attendance, Shift Timings & Punctuality',
      body: `Standard working schedule for ${companyName} is ${checkIn} to ${checkOut} (${workHrs} working hours/day, ${daysPerWeek} days/week).`,
      bullets: [
        `Check-In Time: ${checkIn} | Check-Out Time: ${checkOut} (Grace Period: ${graceMins} min)`,
        `Required Working Hours: ${workHrs} hrs/day`,
        `Break Limits: Official Break ${lunchMins} min | Casual Break ${casualMins} min`,
      ],
    },
    {
      heading: 'Leave & Time Off Policy',
      body: 'All planned leaves must be submitted and approved in advance through the ReGen Leave module.',
      bullets: [
        `Casual Leave: ${lp.casualLeave?.enabled ? `${lp.casualLeave.monthlyEntitlement ?? 1} day(s)/month` : 'Disabled'}`,
        `Sick Leave: ${lp.sickLeave?.enabled ? `${lp.sickLeave.monthlyEntitlement ?? 1} day(s)/month` : 'Disabled'}`,
        `Earned Leave: ${lp.earnedLeave?.enabled ? `${lp.earnedLeave.monthlyEntitlement ?? 0} day(s)/month` : 'Disabled'}`,
        `Unpaid Leave Deduction: Approved ${lp.unpaidLeave?.approvedDeductionRate ?? 100}% | Unapproved ${lp.unpaidLeave?.unapprovedDeductionRate ?? 100}%`,
      ],
    },
    {
      heading: 'Workplace Conduct & Confidentiality',
      body: `All employees of ${companyName} must maintain professional conduct and protect company and customer data.`,
      bullets: [
        'Do not share internal credentials, client details, or proprietary documents outside the organization.',
      ],
    },
  ];
  const policyContent = sections
    .map((s, idx) => `${idx + 1}. ${s.heading}\n${s.body}\n${s.bullets.map((b) => `• ${b}`).join('\n')}`)
    .join('\n\n');

  return { companyName, sections, policyContent };
};

/**
 * Syncs <Company Name> Workplace & Compliance Policy in MongoDB whenever
 * Work Policy or Leave Policy changes, clears accepted acknowledgments,
 * and re-prompts employees to agree.
 */
export const syncCompanyCompliancePolicyFromSettings = async (companyId, actor = {}) => {
  try {
    if (!companyId) return null;
    const { companyName, sections, policyContent } = await buildCompliancePolicySectionsFromDb(companyId);
    const now = new Date();
    const effectiveDate = now.toISOString().slice(0, 10);
    const actorId = actor?.userId || String(actor?.id || 'system');
    const actorName = actor?.name || actor?.username || companyName;

    let policy = await CompanyPolicy.findOne({
      companyId,
      $or: [
        { policyId: /^POL-INIT-/i },
        { policyTitle: /Workplace & Compliance Policy$/i },
      ],
    });

    if (!policy) {
      policy = await CompanyPolicy.create({
        policyId: `POL-INIT-${Date.now().toString(36).toUpperCase()}`,
        companyId,
        policyCategory: 'Code of Conduct',
        policyTitle: `${companyName} Workplace & Compliance Policy`,
        policyContent,
        sections,
        effectiveDate,
        requiresAcceptance: true,
        status: 'published',
        version: 1,
        versionLabel: '1.0',
        createdBy: actorId,
        createdByName: actorName,
        updatedBy: actorId,
        updatedByName: actorName,
        publishedBy: actorId,
        publishedByName: actorName,
        publishedAt: now,
        versionHistory: [{
          version: 1,
          versionLabel: '1.0',
          effectiveDate,
          policyCategory: 'Code of Conduct',
          policyTitle: `${companyName} Workplace & Compliance Policy`,
          policyContent,
          sections,
          status: 'published',
          publishedAt: now,
          updatedAt: now,
          updatedBy: actorId,
          updatedByName: actorName,
          note: 'Synced from company work & leave policy',
        }],
      });
      await Company.updateOne({ _id: companyId }, { $set: { policySeeded: true } });
    } else {
      const changed = policy.policyContent !== policyContent;
      if (!changed && policy.status === 'published') {
        return policy;
      }
      policy.version = Number(policy.version || 1) + (changed ? 1 : 0);
      policy.versionLabel = `${policy.version}.0`;
      policy.policyTitle = `${companyName} Workplace & Compliance Policy`;
      policy.policyContent = policyContent;
      policy.sections = sections;
      policy.effectiveDate = effectiveDate;
      policy.status = 'published';
      policy.requiresAcceptance = true;
      policy.updatedBy = actorId;
      policy.updatedByName = actorName;
      policy.publishedBy = actorId;
      policy.publishedByName = actorName;
      policy.publishedAt = now;
      policy.versionHistory.push({
        version: policy.version,
        versionLabel: policy.versionLabel,
        effectiveDate,
        policyCategory: policy.policyCategory,
        policyTitle: policy.policyTitle,
        policyContent,
        sections,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        updatedBy: actorId,
        updatedByName: actorName,
        note: `Updated v${policy.versionLabel} from company work/leave policy`,
      });
      await policy.save();
    }

    await resetAcceptedAcknowledgmentsForCompany(companyId);
    await syncPendingAcknowledgmentsForPublishedPolicies(companyId);
    await notifyEmployeesOnPublish({
      companyId,
      policy,
      publisherId: actorId,
      publisherName: actorName,
    });
    return policy;
  } catch (err) {
    console.error('[POLICY-SETTINGS-SYNC-ERROR]', err.message);
    return null;
  }
};

/**
 * Seeds a real, editable/deletable initial CompanyPolicy document in MongoDB
 * if a company has never had any policy stored yet, and creates pending
 * PolicyAcknowledgment records for active employees.
 */
const ensureInitialCompanyPolicyInDb = async (companyId) => {
  if (!companyId) return;
  const [company, existingCount] = await Promise.all([
    Company.findById(companyId).select('name policySeeded createdAt').lean(),
    CompanyPolicy.countDocuments({ companyId }),
  ]);
  if (!company || existingCount > 0 || company.policySeeded) {
    if (existingCount > 0 && company && !company.policySeeded) {
      await Company.updateOne({ _id: companyId }, { $set: { policySeeded: true } });
    }
    return;
  }
  await syncCompanyCompliancePolicyFromSettings(companyId, { name: company.name });
};

/**
 * Shared version-based compliance evaluator for an employee.
 * Evaluates all published CompanyPolicy records (exact version match) plus any legacy Company.companyPolicies.
 */
export const evaluateEmployeePolicyCompliance = async (companyId, user) => {
  const role = String(user?.role || '').toLowerCase().trim();
  if (!companyId || !user || ['owner', 'admin', 'param', 'superadmin'].includes(role)) {
    return {
      compliant: true,
      hasBlockedPolicy: false,
      hasPendingPolicies: false,
      blockedPolicies: [],
      pendingPolicies: [],
      acceptedPolicies: [],
      companyName: '',
    };
  }

  const candidateIds = Array.from(
    new Set(
      [user.userId, user.StaffId, user._id?.toString(), user.id]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim()),
    ),
  );
  const primaryUserId = candidateIds[0];

  await migrateLegacyPoliciesIfEmpty(companyId);
  await ensureInitialCompanyPolicyInDb(companyId);

  const [company, publishedPolicies, acks] = await Promise.all([
    Company.findById(companyId).select('companyPolicies name').lean(),
    CompanyPolicy.find({
      companyId,
      status: 'published',
      requiresAcceptance: { $ne: false },
    })
      .sort({ updatedAt: -1 })
      .lean(),
    PolicyAcknowledgment.find({
      companyId,
      userId: { $in: candidateIds },
    })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  const blockedPolicies = [];
  const pendingPolicies = [];
  const acceptedPolicies = [];

  for (const p of publishedPolicies) {
    const version = Number(p.version || 1);
    const ack = acks.find(
      (a) => a.policyId === p.policyId && Number(a.policyVersion || 1) === version,
    );
    const payload = {
      ackId: ack?._id,
      policyId: p.policyId,
      title: p.policyTitle,
      policyTitle: p.policyTitle,
      content: p.policyContent,
      policyContent: p.policyContent,
      sections: p.sections || [],
      policyCategory: p.policyCategory || 'general',
      version,
      versionLabel: p.versionLabel || `${version}.0`,
      effectiveDate:
        p.effectiveDate ||
        (p.publishedAt ? new Date(p.publishedAt).toISOString().slice(0, 10) : ''),
      publishedAt: p.publishedAt || p.updatedAt,
      isCompanyPolicy: true,
    };

    if (ack && (ack.status === 'accepted' || ack.status === 'allowed')) {
      acceptedPolicies.push({
        ...payload,
        status: ack.status,
        acceptedAt: ack.acceptedAt || ack.allowedAt,
      });
    } else if (ack && ack.status === 'declined') {
      blockedPolicies.push({
        ...payload,
        status: 'declined',
        declineReason: ack.declineReason,
        declinedAt: ack.declinedAt,
      });
    } else {
      pendingPolicies.push({
        ...payload,
        status: 'pending',
      });
    }
  }

  // Also include any unmigrated legacy Company.companyPolicies not already represented by title
  const publishedTitles = new Set(
    publishedPolicies.map((p) => String(p.policyTitle || '').trim().toLowerCase()),
  );
  for (const legacy of company?.companyPolicies || []) {
    const legacyTitle = String(legacy.title || '').trim();
    if (!legacyTitle || publishedTitles.has(legacyTitle.toLowerCase())) continue;
    const pId = legacy._id ? legacy._id.toString() : legacyTitle;
    const ack = acks.find((a) => a.policyId === pId);
    const payload = {
      ackId: ack?._id,
      policyId: pId,
      title: legacyTitle,
      policyTitle: legacyTitle,
      content: legacy.content || '',
      policyContent: legacy.content || '',
      sections: [],
      policyCategory: 'general',
      version: 1,
      versionLabel: '1.0',
      effectiveDate: legacy.effectiveDate || '',
      isCompanyPolicy: false,
    };

    if (ack && (ack.status === 'accepted' || ack.status === 'allowed')) {
      acceptedPolicies.push({
        ...payload,
        status: ack.status,
        acceptedAt: ack.acceptedAt || ack.allowedAt,
      });
    } else if (ack && ack.status === 'declined') {
      blockedPolicies.push({
        ...payload,
        status: 'declined',
        declineReason: ack.declineReason,
        declinedAt: ack.declinedAt,
      });
    } else {
      pendingPolicies.push({
        ...payload,
        status: 'pending',
      });
    }
  }

  return {
    compliant: blockedPolicies.length === 0 && pendingPolicies.length === 0,
    hasBlockedPolicy: blockedPolicies.length > 0,
    hasPendingPolicies: pendingPolicies.length > 0,
    blockedPolicies,
    pendingPolicies,
    acceptedPolicies,
    companyName: company?.name || '',
    userId: primaryUserId,
  };
};

/**
 * Controller: Get Employee Policy Status
 * Returns whether user is blocked by any declined policy, plus pending & accepted versioned policies.
 */
export const getEmployeePolicyStatus = async (req, res) => {
  try {
    const result = await evaluateEmployeePolicyCompliance(req.companyId, req.user);
    res.status(200).json(result);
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
    const [company, cpDoc] = await Promise.all([
      Company.findById(companyId),
      CompanyPolicy.findOne({ companyId, policyId }).lean(),
    ]);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const legacyPolicy = (company.companyPolicies || []).find(
      (p) => (p._id ? p._id.toString() : String(p.title)) === policyId,
    );

    const policyTitle = cpDoc?.policyTitle || legacyPolicy?.title || 'Company Policy';
    const policyContent = cpDoc?.policyContent || legacyPolicy?.content || '';
    const policyVersion = cpDoc ? Number(cpDoc.version || 1) : 1;
    const versionLabel = cpDoc?.versionLabel || `${policyVersion}.0`;
    const policyCategory = cpDoc?.policyCategory || 'general';
    const effectiveDate = cpDoc?.effectiveDate || legacyPolicy?.effectiveDate || '';

    let ack = await PolicyAcknowledgment.findOne({
      companyId,
      policyId,
      userId: uId,
      policyVersion,
    });

    if (ack) {
      ack.status = 'accepted';
      ack.acceptedAt = new Date();
      ack.policyTitle = policyTitle;
      ack.policyContent = policyContent;
      ack.versionLabel = versionLabel;
      ack.policyCategory = policyCategory;
      ack.effectiveDate = effectiveDate;
      ack.isCompanyPolicy = Boolean(cpDoc);
      await ack.save();
    } else {
      ack = await PolicyAcknowledgment.create({
        companyId,
        policyId,
        policyVersion,
        versionLabel,
        policyCategory,
        isCompanyPolicy: Boolean(cpDoc),
        policyTitle,
        policyContent,
        effectiveDate,
        userId: uId,
        userName: user.name || user.username || uId,
        userEmail: user.email || '',
        department: user.department || 'General',
        status: 'accepted',
        acceptedAt: new Date(),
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
 * Controller: Employee Accepts All Pending / Blocked Policies in One Atomic Action
 */
export const acceptAllPendingPolicies = async (req, res) => {
  try {
    const companyId = req.companyId;
    const user = req.user;
    if (!companyId || !user) {
      return res.status(400).json({ message: 'Authentication and company context required' });
    }
    if (req.body?.agreed !== true) {
      return res.status(400).json({ message: 'You must tick the policy agreement checkbox before continuing.' });
    }

    const statusBefore = await evaluateEmployeePolicyCompliance(companyId, user);
    const toAccept = [...statusBefore.pendingPolicies, ...statusBefore.blockedPolicies];
    const uId = user.userId || user.StaffId || user._id?.toString() || user.id;
    const now = new Date();

    for (const item of toAccept) {
      const version = Number(item.version || 1);
      const existing = await PolicyAcknowledgment.findOne({
        companyId,
        policyId: item.policyId,
        userId: uId,
        policyVersion: version,
      });
      if (existing) {
        existing.status = 'accepted';
        existing.acceptedAt = now;
        existing.policyTitle = item.policyTitle || item.title;
        existing.policyContent = item.policyContent || item.content;
        existing.versionLabel = item.versionLabel || `${version}.0`;
        existing.policyCategory = item.policyCategory || 'general';
        existing.effectiveDate = item.effectiveDate || '';
        existing.isCompanyPolicy = Boolean(item.isCompanyPolicy);
        await existing.save();
      } else {
        await PolicyAcknowledgment.create({
          companyId,
          policyId: item.policyId,
          policyVersion: version,
          versionLabel: item.versionLabel || `${version}.0`,
          policyCategory: item.policyCategory || 'general',
          isCompanyPolicy: Boolean(item.isCompanyPolicy),
          policyTitle: item.policyTitle || item.title,
          policyContent: item.policyContent || item.content,
          effectiveDate: item.effectiveDate || '',
          userId: uId,
          userName: user.name || user.username || uId,
          userEmail: user.email || '',
          department: user.department || 'General',
          status: 'accepted',
          acceptedAt: now,
        });
      }
    }

    const updatedStatus = await evaluateEmployeePolicyCompliance(companyId, user);
    res.status(200).json({
      message: 'All company policies accepted successfully.',
      acceptedCount: toAccept.length,
      ...updatedStatus,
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
    const [company, cpDoc] = await Promise.all([
      Company.findById(companyId),
      CompanyPolicy.findOne({ companyId, policyId }).lean(),
    ]);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const policy = (company.companyPolicies || []).find(
      p => (p._id ? p._id.toString() : String(p.title)) === policyId
    );

    const policyTitle = cpDoc?.policyTitle || policy?.title || 'Company Policy';
    const policyContent = cpDoc?.policyContent || policy?.content || '';
    const policyVersion = cpDoc ? Number(cpDoc.version || 1) : 1;

    let ack = await PolicyAcknowledgment.findOne({
      companyId,
      policyId,
      userId: uId,
      policyVersion,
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
        policyVersion,
        versionLabel: cpDoc?.versionLabel || `${policyVersion}.0`,
        policyCategory: cpDoc?.policyCategory || 'general',
        isCompanyPolicy: Boolean(cpDoc),
        policyTitle,
        policyContent,
        effectiveDate: cpDoc?.effectiveDate || policy?.effectiveDate || '',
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

    await migrateLegacyPoliciesIfEmpty(companyId);
    await ensureInitialCompanyPolicyInDb(companyId);
    await syncPendingAcknowledgmentsForPublishedPolicies(companyId);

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

const isPolicyManager = (user) =>
  ['owner', 'admin', 'param'].includes(String(user?.role || '').toLowerCase().trim());

const normalizeCategory = (raw) => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const c = trimmed.toLowerCase();
  if (c === 'leave' || c === 'leave policy') return 'leave';
  if (c === 'work' || c === 'work policy') return 'work';
  if (c === 'payroll' || c === 'payroll policy') return 'payroll';
  if (c === 'general' || c === 'other') return 'general';
  return trimmed.slice(0, 80);
};

const categoryLabel = (cat) => {
  switch (cat) {
    case 'leave': return 'Leave';
    case 'work': return 'Work';
    case 'payroll': return 'Payroll';
    case 'general': return 'General';
    default: return String(cat || 'Company');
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
  const company = await Company.findById(companyId).select('name ownerId').lean();
  const companyName = company?.name || 'Your Company';
  const ownerId = company?.ownerId ? String(company.ownerId).trim() : '';
  const employees = await User.find({
    companyId,
    status: 'active',
    role: { $in: ['staff', 'employee', 'intern', 'freelancer'] },
  }).select('userId StaffId _id').lean();

  const catName = categoryLabel(policy.policyCategory);
  const title = 'New Company Policy Published';
  const message = `The company has published a new ${catName} Policy: "${policy.policyTitle}" (v${policy.version}). Please review the updated policy.`;

  let sentCount = 0;
  for (const emp of employees) {
    const empId = emp.userId || emp.StaffId || String(emp._id);
    if (!empId || (publisherId && empId === publisherId) || (ownerId && empId === ownerId)) continue;

    // Deterministic ID prevents duplicate notifications for the same policy & version
    const notifId = `policy-${policy.policyId}-v${policy.version}-${empId}`;
    await createAndSendNotification({
      id: notifId,
      companyId,
      userId: empId,
      targetRole: 'user',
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
  const [company, customPolicies] = await Promise.all([
    Company.findById(companyId).select('name updatedAt').lean(),
    CompanyPolicy.find(includeDrafts ? { companyId } : { companyId, status: 'published' })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  return {
    companyName: company?.name || 'Company',
    workPolicyText: '',
    leavePolicyText: '',
    payrollPolicyText: '',
    workUpdatedAt: null,
    leaveUpdatedAt: null,
    payrollUpdatedAt: null,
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
    await ensureInitialCompanyPolicyInDb(req.companyId);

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
    const effectiveDate = String(req.body?.effectiveDate || '').trim();
    const versionLabel = String(req.body?.versionLabel || '1.0').trim() || '1.0';
    const requiresAcceptance = req.body?.requiresAcceptance !== false;
    const rawSections = Array.isArray(req.body?.sections) ? req.body.sections : [];
    const sections = rawSections
      .map((s) => ({
        heading: String(s?.heading || '').trim(),
        body: String(s?.body || '').trim(),
        bullets: Array.isArray(s?.bullets) ? s.bullets.map((b) => String(b || '').trim()).filter(Boolean) : [],
      }))
      .filter((s) => s.heading || s.body || s.bullets.length > 0);
    const requestedStatus = String(req.body?.status || 'draft').toLowerCase().trim();
    const status = requestedStatus === 'published' ? 'published' : 'draft';

    if (!policyCategory) {
      return res.status(400).json({ message: 'Valid policyCategory is required' });
    }
    if (!policyTitle || (!policyContent && sections.length === 0)) {
      return res.status(400).json({ message: 'policyTitle and policyContent are required' });
    }
    const finalContent = policyContent || sections.map((s, idx) => `${idx + 1}. ${s.heading}\n${s.body}${s.bullets.length ? '\n' + s.bullets.map((b) => `• ${b}`).join('\n') : ''}`).join('\n\n');

    const actorId = req.user?.userId || String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Company Owner';
    const now = new Date();
    const policyId = `POL-${Date.now().toString(36).toUpperCase()}-${safeRandomUUID().slice(0, 6).toUpperCase()}`;

    const policy = await CompanyPolicy.create({
      policyId,
      companyId: req.companyId,
      policyCategory,
      policyTitle,
      policyContent: finalContent,
      sections,
      effectiveDate: effectiveDate || (status === 'published' ? now.toISOString().slice(0, 10) : ''),
      requiresAcceptance,
      status,
      version: 1,
      versionLabel,
      createdBy: actorId,
      createdByName: actorName,
      updatedBy: actorId,
      updatedByName: actorName,
      publishedBy: status === 'published' ? actorId : undefined,
      publishedByName: status === 'published' ? actorName : undefined,
      publishedAt: status === 'published' ? now : undefined,
      versionHistory: [{
        version: 1,
        versionLabel,
        effectiveDate: effectiveDate || (status === 'published' ? now.toISOString().slice(0, 10) : ''),
        policyCategory,
        policyTitle,
        policyContent: finalContent,
        sections,
        status,
        publishedAt: status === 'published' ? now : undefined,
        updatedAt: now,
        updatedBy: actorId,
        updatedByName: actorName,
        note: status === 'published' ? `Published v${versionLabel}` : `Saved draft v${versionLabel}`,
      }],
    });

    let notifiedCount = 0;
    if (status === 'published') {
      await resetAcceptedAcknowledgmentsForCompany(req.companyId);
      await syncPendingAcknowledgmentsForPublishedPolicies(req.companyId);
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
    const archiveNow = String(req.body?.status || '').toLowerCase() === 'archived';
    const actorId = req.user?.userId || String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Company Owner';
    const now = new Date();

    const nextEffectiveDate = req.body?.effectiveDate !== undefined ? String(req.body.effectiveDate || '').trim() : (policy.effectiveDate || '');
    const nextSections = Array.isArray(req.body?.sections)
      ? req.body.sections
          .map((s) => ({
            heading: String(s?.heading || '').trim(),
            body: String(s?.body || '').trim(),
            bullets: Array.isArray(s?.bullets) ? s.bullets.map((b) => String(b || '').trim()).filter(Boolean) : [],
          }))
          .filter((s) => s.heading || s.body || s.bullets.length > 0)
      : (policy.sections || []);

    const wasPublished = policy.status === 'published';
    const contentChanged =
      nextTitle !== policy.policyTitle ||
      nextContent !== policy.policyContent ||
      nextCategory !== policy.policyCategory ||
      JSON.stringify(nextSections) !== JSON.stringify(policy.sections || []);

    if ((wasPublished && contentChanged) || (publishNow && wasPublished)) {
      policy.version = Number(policy.version || 1) + 1;
    }
    const nextVersionLabel = req.body?.versionLabel !== undefined && String(req.body.versionLabel).trim()
      ? String(req.body.versionLabel).trim()
      : `${policy.version}.0`;

    policy.policyCategory = nextCategory;
    policy.policyTitle = nextTitle;
    policy.policyContent = nextContent;
    policy.sections = nextSections;
    policy.effectiveDate = nextEffectiveDate;
    policy.versionLabel = nextVersionLabel;
    if (req.body?.requiresAcceptance !== undefined) {
      policy.requiresAcceptance = req.body.requiresAcceptance !== false;
    }
    policy.updatedBy = actorId;
    policy.updatedByName = actorName;

    if (archiveNow) {
      policy.status = 'archived';
    } else if (publishNow) {
      policy.status = 'published';
      policy.publishedBy = actorId;
      policy.publishedByName = actorName;
      policy.publishedAt = now;
      if (!policy.effectiveDate) policy.effectiveDate = now.toISOString().slice(0, 10);
    }

    policy.versionHistory.push({
      version: policy.version,
      versionLabel: nextVersionLabel,
      effectiveDate: policy.effectiveDate,
      policyCategory: policy.policyCategory,
      policyTitle: policy.policyTitle,
      policyContent: policy.policyContent,
      sections: policy.sections,
      status: policy.status,
      publishedAt: policy.status === 'published' ? (policy.publishedAt || now) : undefined,
      updatedAt: now,
      updatedBy: actorId,
      updatedByName: actorName,
      note: req.body?.note ? String(req.body.note).trim() : (publishNow ? `Published v${nextVersionLabel}` : archiveNow ? `Archived v${nextVersionLabel}` : `Updated v${nextVersionLabel}`),
    });

    await policy.save();

    let notifiedCount = 0;
    if (wasPublished || policy.status === 'published') {
      await resetAcceptedAcknowledgmentsForCompany(req.companyId);
      await syncPendingAcknowledgmentsForPublishedPolicies(req.companyId);
    }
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

    await resetAcceptedAcknowledgmentsForCompany(req.companyId);
    await syncPendingAcknowledgmentsForPublishedPolicies(req.companyId);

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
 * Company Owner: Delete a policy and reset accepted acknowledgments so employees re-confirm remaining policies
 */
export const deleteCompanyPolicy = async (req, res) => {
  try {
    if (!req.companyId) return res.status(400).json({ message: 'Company context required' });
    if (!isPolicyManager(req.user)) {
      return res.status(403).json({ message: 'Only company owners/admins can delete policies' });
    }

    const { policyId } = req.params;
    const policy = await CompanyPolicy.findOne({
      companyId: req.companyId,
      $or: [{ policyId }, ...(policyId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: policyId }] : [])],
    });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const wasPublished = policy.status === 'published';
    const deletedPolicyId = policy.policyId;
    const deletedTitle = policy.policyTitle;

    await CompanyPolicy.deleteOne({ _id: policy._id });
    await PolicyAcknowledgment.deleteMany({ companyId: req.companyId, policyId: deletedPolicyId });
    if (wasPublished) {
      await resetAcceptedAcknowledgmentsForCompany(req.companyId);
      await syncPendingAcknowledgmentsForPublishedPolicies(req.companyId);
    }

    res.status(200).json({
      message: `Policy "${deletedTitle}" deleted successfully.`,
      policyId: deletedPolicyId,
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
    await ensureInitialCompanyPolicyInDb(req.companyId);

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
