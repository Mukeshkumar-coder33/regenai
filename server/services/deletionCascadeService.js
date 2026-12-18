import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import archiver from 'archiver';
import Company from '../models/Company.js';
import User from '../models/User.js';
import SuperAdmin from '../models/SuperAdmin.js';
import Attendance from '../models/Attendance.js';
import Leave from '../models/Leave.js';
import Holiday from '../models/Holiday.js';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import ScrumNote from '../models/ScrumNote.js';
import MeetingNote from '../models/MeetingNote.js';
import Message from '../models/Message.js';
import Conversation from '../models/Conversation.js';
import DirectMessage from '../models/DirectMessage.js';
import Notification from '../models/Notification.js';
import CallSession from '../models/CallSession.js';
import CompanyPolicy from '../models/CompanyPolicy.js';
import PolicyAcknowledgment from '../models/PolicyAcknowledgment.js';
import PayrollSetting from '../models/PayrollSetting.js';
import PayrollAdjustment from '../models/PayrollAdjustment.js';
import PayrollPolicyHistory from '../models/PayrollPolicyHistory.js';
import DailyPayrollSnapshot from '../models/DailyPayrollSnapshot.js';
import Payroll from '../models/Payroll.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import PfFilingRecord from '../models/PfFilingRecord.js';
import Sales from '../models/Sales.js';
import ReportClearArchive from '../models/ReportClearArchive.js';
import SupportTicket from '../models/SupportTicket.js';
import OtpVerification from '../models/OtpVerification.js';
import CompanySubscription from '../models/CompanySubscription.js';
import SubscriptionBillingCycle from '../models/SubscriptionBillingCycle.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import SubscriptionTransaction from '../models/SubscriptionTransaction.js';
import SyncOutbox from '../models/SyncOutbox.js';
import DeletionAudit from '../models/DeletionAudit.js';
import { removeReGenAppAccess } from '../auth-integration/pgSyncService.js';
import { createAndSendNotification } from '../controllers/notificationController.js';
import { emitToCompany, emitToCompanyUser, emitToSuperAdmin, emitToUser } from '../socket.js';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dir, '..');
const ASSETS_ROOT = path.resolve(SERVER_ROOT, 'assets');
const UPLOADS_ROOT = path.resolve(SERVER_ROOT, 'uploads');
const BACKUPS_DIR = path.resolve(SERVER_ROOT, 'backups');

const inFlightCompanyDeletions = new Set();
const inFlightEmployeeRemovals = new Set();

function normalizeRelMediaPath(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim();
  if (!s || s.startsWith('data:')) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) {
    try {
      s = new URL(s).pathname;
    } catch {
      return '';
    }
  }
  return s;
}

function resolveManagedPhysicalFile(relUrlPath) {
  const clean = normalizeRelMediaPath(relUrlPath);
  if (!clean) return null;
  const rel = clean.replace(/^\/+/, '');
  let candidate = null;
  if (rel.startsWith('assets/')) {
    candidate = path.resolve(SERVER_ROOT, rel);
    if (!candidate.startsWith(ASSETS_ROOT)) return null;
  } else if (rel.startsWith('profiles/')) {
    candidate = path.resolve(ASSETS_ROOT, rel);
    if (!candidate.startsWith(ASSETS_ROOT)) return null;
  } else if (rel.startsWith('uploads/')) {
    candidate = path.resolve(SERVER_ROOT, rel);
    if (!candidate.startsWith(UPLOADS_ROOT) && !candidate.startsWith(ASSETS_ROOT)) return null;
  } else if (/^avatar-[^/]+\.(jpg|jpeg|png|gif|webp)$/i.test(rel)) {
    const p1 = path.resolve(ASSETS_ROOT, 'profiles', rel);
    const p2 = path.resolve(UPLOADS_ROOT, rel);
    if (fs.existsSync(p1)) candidate = p1;
    else if (fs.existsSync(p2)) candidate = p2;
  }
  return candidate && fs.existsSync(candidate) ? { urlPath: clean, filePath: candidate } : null;
}

async function isMediaPathStillReferenced(urlPath) {
  if (!urlPath) return false;
  const baseName = path.basename(urlPath);
  const candidates = Array.from(new Set([
    urlPath,
    urlPath.startsWith('/') ? urlPath.slice(1) : `/${urlPath}`,
    baseName,
  ]));
  const [compRefs, userRefs, saRefs, projRefs, dmRefs, msgRefs, taskRefs, leaveRefs] = await Promise.all([
    Company.countDocuments({ logo: { $in: candidates } }),
    User.countDocuments({ avatar: { $in: candidates } }),
    SuperAdmin.countDocuments({ avatar: { $in: candidates } }),
    Project.countDocuments({
      $or: [
        { 'attachments.path': { $in: candidates } },
        { 'assignedEmployees.avatar': { $in: candidates } },
      ],
    }),
    DirectMessage.countDocuments({
      $or: [
        { 'attachments.url': { $in: candidates } },
        { 'attachments.path': { $in: candidates } },
      ],
    }),
    Message.countDocuments({
      $or: [
        { 'attachments.url': { $in: candidates } },
        { 'attachments.path': { $in: candidates } },
      ],
    }),
    Task.countDocuments({ 'attachments.url': { $in: candidates } }),
    Leave.countDocuments({ documentUrl: { $in: candidates } }),
  ]);
  return (compRefs + userRefs + saRefs + projRefs + dmRefs + msgRefs + taskRefs + leaveRefs) > 0;
}

async function cleanupExclusiveFiles(candidateUrls = []) {
  let deletedFiles = 0;
  const seenFilePaths = new Set();
  for (const rawUrl of candidateUrls) {
    const resolved = resolveManagedPhysicalFile(rawUrl);
    if (!resolved || seenFilePaths.has(resolved.filePath)) continue;
    seenFilePaths.add(resolved.filePath);
    try {
      const stillUsed = await isMediaPathStillReferenced(resolved.urlPath);
      if (!stillUsed && fs.existsSync(resolved.filePath)) {
        await fs.promises.unlink(resolved.filePath);
        deletedFiles++;
      }
    } catch (_) {}
  }
  return deletedFiles;
}

function collectMediaUrlsFromDocs(docs = []) {
  const urls = [];
  for (const doc of docs) {
    if (!doc) continue;
    if (doc.logo) urls.push(doc.logo);
    if (doc.avatar) urls.push(doc.avatar);
    if (doc.documentUrl) urls.push(doc.documentUrl);
    if (Array.isArray(doc.assignedEmployees)) {
      for (const emp of doc.assignedEmployees) {
        if (emp?.avatar) urls.push(emp.avatar);
      }
    }
    if (Array.isArray(doc.attachments)) {
      for (const att of doc.attachments) {
        if (att?.path) urls.push(att.path);
        if (att?.url) urls.push(att.url);
      }
    }
  }
  return urls;
}

async function runWithOptionalTransaction(fn) {
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const res = await fn(session);
    await session.commitTransaction();
    return res;
  } catch (err) {
    if (session?.inTransaction()) {
      await session.abortTransaction().catch(() => {});
    }
    const msg = String(err?.message || '');
    // Fallback to non-transactional execution on standalone MongoDB or session/transaction errors
    if (
      msg.includes('Transaction numbers are only allowed on a replica set') ||
      msg.includes('session') ||
      msg.includes('transaction') ||
      err?.code === 20 ||
      err?.codeName === 'IllegalOperation'
    ) {
      return fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

export async function previewCompanyDeletion(companyId) {
  const company = await Company.findById(companyId).lean();
  if (!company) {
    const err = new Error('Company not found');
    err.statusCode = 404;
    throw err;
  }

  const cid = company._id;
  const [users, sub, ownerDoc, counts] = await Promise.all([
    User.find({ companyId: cid }).select('userId role name').lean(),
    CompanySubscription.findOne({ companyId: cid }).select('activePlanName planType status').lean(),
    company.ownerId ? User.findOne({ userId: company.ownerId }).select('name username').lean() : null,
    Promise.all([
      Attendance.countDocuments({ companyId: cid }),
      Leave.countDocuments({ companyId: cid }),
      Holiday.countDocuments({ companyId: cid }),
      Task.countDocuments({ companyId: cid }),
      Project.countDocuments({ companyId: cid }),
      Conversation.countDocuments({ companyId: cid }),
      DirectMessage.countDocuments({ companyId: cid }),
      Message.countDocuments({ companyId: cid }),
      Notification.countDocuments({ companyId: cid }),
      Sales.countDocuments({ companyId: cid }),
      Payroll.countDocuments({ companyId: cid }),
      PaymentTransaction.countDocuments({ companyId: cid }),
      SubscriptionRecord.countDocuments({ companyId: cid }),
      CompanyPolicy.countDocuments({ companyId: cid }),
    ]),
  ]);

  const ownerNorm = String(company.ownerId || '').trim().toLowerCase();
  const employeeCount = users.filter((u) => {
    const r = String(u.role || '').toLowerCase();
    const uid = String(u.userId || '').trim().toLowerCase();
    return r !== 'owner' && r !== 'param' && (!ownerNorm || uid !== ownerNorm);
  }).length;

  return {
    companyId: String(cid),
    companyName: company.name,
    ownerName: company.ownerName || ownerDoc?.name || ownerDoc?.username || company.ownerId || '—',
    ownerId: company.ownerId || null,
    totalUsers: users.length,
    totalEmployees: employeeCount,
    activePlanName: sub?.activePlanName || sub?.planType || 'Not Activated',
    subscriptionStatus: sub?.status || 'none',
    counts: {
      users: users.length,
      attendance: counts[0],
      leaves: counts[1],
      holidays: counts[2],
      tasks: counts[3],
      projects: counts[4],
      conversations: counts[5],
      directMessages: counts[6],
      messages: counts[7],
      notifications: counts[8],
      sales: counts[9],
      preservedCompliance: {
        payroll: counts[10],
        paymentTransactions: counts[11],
        subscriptionRecords: counts[12],
      },
      policies: counts[13],
    },
  };
}

export async function executeCompanyDeletion({
  companyId,
  actorId,
  actorRole = 'param',
  confirmationName = '',
  reason = '',
}) {
  if (String(actorRole).toLowerCase() !== 'param') {
    const err = new Error('Only Super Admin can permanently delete companies.');
    err.statusCode = 403;
    throw err;
  }

  const key = String(companyId || '').trim();
  if (!mongoose.isValidObjectId(key)) {
    const err = new Error('Invalid company ID');
    err.statusCode = 400;
    throw err;
  }
  if (inFlightCompanyDeletions.has(key)) {
    const err = new Error('Company deletion is already in progress.');
    err.statusCode = 409;
    throw err;
  }

  inFlightCompanyDeletions.add(key);
  try {
    const company = await Company.findById(key).lean();
    if (!company) {
      const err = new Error('Company not found or already deleted');
      err.statusCode = 404;
      throw err;
    }

    const expectedName = String(company.name || '').trim().toLowerCase();
    const providedName = String(confirmationName || '').trim().toLowerCase();
    if (!providedName || providedName !== expectedName) {
      const err = new Error(`Please type the exact company name ("${company.name}") to confirm permanent deletion.`);
      err.statusCode = 400;
      throw err;
    }

    const cid = company._id;
    const companyUsers = await User.find({ companyId: cid }).lean();
    const userIds = companyUsers.map((u) => u.userId).filter(Boolean);
    const companyConvos = await Conversation.find({ companyId: cid }).select('_id').lean();
    const convoIds = companyConvos.map((c) => c._id);

    const [projects, dms, msgs, tasksForMedia, leavesForMedia] = await Promise.all([
      Project.find({ companyId: cid }).select('attachments assignedEmployees').lean(),
      DirectMessage.find({
        $or: [{ companyId: cid }, ...(convoIds.length ? [{ conversationId: { $in: convoIds } }] : [])],
      }).select('attachments').lean(),
      Message.find({ companyId: cid }).select('attachments').lean(),
      Task.find({ companyId: cid }).select('attachments').lean(),
      Leave.find({ companyId: cid }).select('documentUrl').lean(),
    ]);

    const candidateMediaUrls = [
      ...collectMediaUrlsFromDocs([company]),
      ...collectMediaUrlsFromDocs(companyUsers),
      ...collectMediaUrlsFromDocs(projects),
      ...collectMediaUrlsFromDocs(dms),
      ...collectMediaUrlsFromDocs(msgs),
      ...collectMediaUrlsFromDocs(tasksForMedia),
      ...collectMediaUrlsFromDocs(leavesForMedia),
    ];

    // 1. Pre-deletion backup ZIP
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = (company.name || 'company').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30);
    const zipFilename = `${safeName}_${timestamp}.zip`;
    const zipPath = path.join(BACKUPS_DIR, zipFilename);
    const backupPayload = {
      company: [company],
      users: companyUsers,
      tasks: await Task.find({ companyId: cid }).lean(),
      attendance: await Attendance.find({ companyId: cid }).lean(),
      leaves: await Leave.find({ companyId: cid }).lean(),
      holidays: await Holiday.find({ companyId: cid }).lean(),
      projects,
      conversations: companyConvos,
      directMessages: dms,
      messages: msgs,
    };
    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = archiver('zip', { zlib: { level: 9 } });
      output.on('close', resolve);
      archive.on('error', reject);
      archive.pipe(output);
      for (const [col, docs] of Object.entries(backupPayload)) {
        archive.append(JSON.stringify(docs, null, 2), { name: `${col}.json` });
      }
      archive.finalize();
    });

    // 2. Bump tokenVersion and sync PG access removal for company users
    await User.updateMany({ companyId: cid }, { $inc: { tokenVersion: 1 } });
    for (const u of companyUsers) {
      if (u.pgUserId) {
        const pgRes = await removeReGenAppAccess(u.pgUserId).catch((e) => ({ success: false, error: e.message }));
        if (!pgRes?.success) {
          await SyncOutbox.create({
            action: 'REMOVE_REGEN_APP_ACCESS',
            userId: u.userId,
            pgUserId: u.pgUserId,
            status: 'PENDING',
            lastError: pgRes?.error || 'PG sync failed during company delete',
            nextRetryAt: new Date(Date.now() + 5000),
          }).catch(() => {});
        }
      }
    }

    // 3. Cascade delete operational collections (preserving Payroll, PaymentTransaction, PfFilingRecord, SubscriptionRecord, SubscriptionTransaction for financial/tax compliance)
    const deletedCounts = await runWithOptionalTransaction(async (session) => {
      const opt = session ? { session } : {};
      const dmFilter = {
        $or: [{ companyId: cid }, ...(convoIds.length ? [{ conversationId: { $in: convoIds } }] : [])],
      };
      const notifFilter = {
        $or: [{ companyId: cid }, ...(userIds.length ? [{ userId: { $in: userIds } }] : [])],
      };
      const callFilter = {
        $or: [
          { companyId: cid },
          ...(userIds.length ? [{ callerId: { $in: userIds } }, { calleeId: { $in: userIds } }] : []),
        ],
      };
      const otpFilter = {
        $or: [
          { targetCompanyId: String(cid) },
          ...(userIds.length ? [{ targetUserId: { $in: userIds } }] : []),
        ],
      };

      const results = await Promise.all([
        Attendance.deleteMany({ companyId: cid }, opt),
        Leave.deleteMany({ companyId: cid }, opt),
        Holiday.deleteMany({ companyId: cid }, opt),
        Task.deleteMany({ companyId: cid }, opt),
        Project.deleteMany({ companyId: cid }, opt),
        ScrumNote.deleteMany({ companyId: cid }, opt),
        MeetingNote.deleteMany({ companyId: cid }, opt),
        Message.deleteMany({ companyId: cid }, opt),
        DirectMessage.deleteMany(dmFilter, opt),
        Conversation.deleteMany({ companyId: cid }, opt),
        Notification.deleteMany(notifFilter, opt),
        CallSession.deleteMany(callFilter, opt),
        CompanyPolicy.deleteMany({ companyId: cid }, opt),
        PolicyAcknowledgment.deleteMany({ companyId: cid }, opt),
        PayrollSetting.deleteMany({ companyId: cid }, opt),
        PayrollAdjustment.deleteMany({ companyId: cid }, opt),
        PayrollPolicyHistory.deleteMany({ companyId: cid }, opt),
        DailyPayrollSnapshot.deleteMany({ companyId: cid }, opt),
        Sales.deleteMany({ companyId: cid }, opt),
        ReportClearArchive.deleteMany({ companyId: cid }, opt),
        SupportTicket.deleteMany({ companyId: cid }, opt),
        OtpVerification.deleteMany(otpFilter, opt),
        CompanySubscription.deleteMany({ companyId: cid }, opt),
        SubscriptionBillingCycle.deleteMany({ companyId: cid }, opt),
        User.deleteMany({ companyId: cid }, opt),
        Company.deleteOne({ _id: cid }, opt),
      ]);

      return {
        attendance: results[0].deletedCount || 0,
        leaves: results[1].deletedCount || 0,
        holidays: results[2].deletedCount || 0,
        tasks: results[3].deletedCount || 0,
        projects: results[4].deletedCount || 0,
        scrumNotes: results[5].deletedCount || 0,
        meetingNotes: results[6].deletedCount || 0,
        messages: results[7].deletedCount || 0,
        directMessages: results[8].deletedCount || 0,
        conversations: results[9].deletedCount || 0,
        notifications: results[10].deletedCount || 0,
        callSessions: results[11].deletedCount || 0,
        policies: results[12].deletedCount || 0,
        policyAcknowledgments: results[13].deletedCount || 0,
        payrollSettings: results[14].deletedCount || 0,
        payrollAdjustments: results[15].deletedCount || 0,
        payrollPolicyHistory: results[16].deletedCount || 0,
        dailyPayrollSnapshots: results[17].deletedCount || 0,
        sales: results[18].deletedCount || 0,
        reportClearArchives: results[19].deletedCount || 0,
        supportTickets: results[20].deletedCount || 0,
        otpVerifications: results[21].deletedCount || 0,
        companySubscriptions: results[22].deletedCount || 0,
        subscriptionBillingCycles: results[23].deletedCount || 0,
        users: results[24].deletedCount || 0,
        company: results[25].deletedCount || 0,
      };
    });

    const [preservedPayroll, preservedPayments, preservedPf, preservedSubRecs, preservedSubTx] = await Promise.all([
      Payroll.countDocuments({ companyId: cid }),
      PaymentTransaction.countDocuments({ companyId: cid }),
      PfFilingRecord.countDocuments({ companyId: cid }),
      SubscriptionRecord.countDocuments({ companyId: cid }),
      SubscriptionTransaction.countDocuments({ companyId: cid }),
    ]);

    const preservedComplianceCounts = {
      payroll: preservedPayroll,
      paymentTransactions: preservedPayments,
      pfFilingRecords: preservedPf,
      subscriptionRecords: preservedSubRecs,
      subscriptionTransactions: preservedSubTx,
    };

    // 4. Clean up exclusive physical files
    const deletedFiles = await cleanupExclusiveFiles(candidateMediaUrls);

    // 5. Audit entry
    const audit = await DeletionAudit.create({
      actionType: 'company_delete',
      companyId: String(cid),
      companyName: company.name || '',
      reason: String(reason || '').trim() || 'Super Admin permanent company deletion',
      initiatedBy: String(actorId),
      initiatedRole: 'param',
      status: 'completed',
      backupZip: zipFilename,
      summary: {
        deletedCounts,
        preservedComplianceCounts,
        deletedFiles,
      },
    });

    // 6. Real-time session revocation & Super Admin refresh
    for (const uid of userIds) {
      emitToCompanyUser(uid, 'session:revoked', { reason: 'company_deleted' });
      emitToUser('session:revoked', uid, { reason: 'company_deleted' });
    }
    emitToCompany('company:deleted', String(cid), { companyId: String(cid) });
    emitToSuperAdmin('all', 'superadmin:directory_updated', {
      action: 'company_delete',
      companyId: String(cid),
    });

    return {
      success: true,
      companyId: String(cid),
      companyName: company.name,
      backupZip: zipFilename,
      deletedCounts,
      preservedComplianceCounts,
      deletedFiles,
      auditId: String(audit._id),
    };
  } catch (err) {
    if (err?.statusCode !== 400 && err?.statusCode !== 404 && err?.statusCode !== 403 && err?.statusCode !== 409) {
      await DeletionAudit.create({
        actionType: 'company_delete',
        companyId: key,
        reason: String(reason || '').trim() || 'Super Admin permanent company deletion',
        initiatedBy: String(actorId),
        initiatedRole: 'param',
        status: 'failed',
        summary: { errors: [String(err?.message || 'Unexpected deletion failure')] },
      }).catch(() => {});
    }
    throw err;
  } finally {
    inFlightCompanyDeletions.delete(key);
  }
}

export async function previewEmployeeRemoval({ companyId, employeeId, actor }) {
  const empFilter = {
    $or: [
      { userId: employeeId },
      { StaffId: employeeId },
      ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : []),
    ],
  };
  if (companyId) empFilter.companyId = companyId;
  else if (String(actor?.role || '').toLowerCase() !== 'param') {
    empFilter.companyId = actor?.companyId;
  }

  const emp = await User.findOne(empFilter).lean();
  if (!emp) {
    const err = new Error('Employee not found');
    err.statusCode = 404;
    throw err;
  }

  const company = emp.companyId ? await Company.findById(emp.companyId).select('name ownerId').lean() : null;
  const [attCount, leaveCount, taskCount, projCount] = await Promise.all([
    Attendance.countDocuments({ companyId: emp.companyId, userId: emp.userId }),
    Leave.countDocuments({ companyId: emp.companyId, userId: emp.userId }),
    Task.countDocuments({ companyId: emp.companyId, assignedTo: emp.userId }),
    Project.countDocuments({ companyId: emp.companyId, 'assignedEmployees.userId': emp.userId }),
  ]);

  return {
    employeeId: emp.userId,
    employeeName: emp.name || emp.username || emp.userId,
    companyId: String(emp.companyId || ''),
    companyName: company?.name || emp.company || 'Company',
    designation: emp.designation || 'Staff',
    department: emp.department || 'General',
    role: emp.role,
    counts: {
      attendance: attCount,
      leaves: leaveCount,
      assignedTasks: taskCount,
      projectMemberships: projCount,
    },
  };
}

export async function executeEmployeeRemoval({
  companyId,
  employeeId,
  reason,
  actorId,
  actorRole,
  actorCompanyId,
}) {
  const role = String(actorRole || '').toLowerCase();
  if (!['param', 'owner', 'admin'].includes(role)) {
    const err = new Error('Only Super Admin, Company Owners, or Administrators can remove employees.');
    err.statusCode = 403;
    throw err;
  }

  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 3) {
    const err = new Error('A removal reason is mandatory (minimum 3 characters).');
    err.statusCode = 400;
    throw err;
  }

  const empFilter = {
    $or: [
      { userId: employeeId },
      { StaffId: employeeId },
      ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : []),
    ],
  };
  if (role !== 'param') {
    if (!actorCompanyId) {
      const err = new Error('Company scope is required');
      err.statusCode = 403;
      throw err;
    }
    empFilter.companyId = actorCompanyId;
  } else if (companyId) {
    empFilter.companyId = companyId;
  }

  const emp = await User.findOne(empFilter).lean();
  if (!emp) {
    const err = new Error('Employee not found in this company');
    err.statusCode = 404;
    throw err;
  }

  if (String(emp.role || '').toLowerCase() === 'param') {
    const err = new Error('Super Admin account cannot be removed.');
    err.statusCode = 403;
    throw err;
  }
  if (String(emp.userId) === String(actorId)) {
    const err = new Error('Self-removal is not permitted.');
    err.statusCode = 400;
    throw err;
  }
  if (String(emp.role || '').toLowerCase() === 'owner') {
    const owned = await Company.findOne({ ownerId: emp.userId }).select('name').lean();
    if (owned) {
      const err = new Error(`Cannot remove company owner of "${owned.name}".`);
      err.statusCode = 400;
      throw err;
    }
  }

  const lockKey = `${emp.companyId}:${emp.userId}`;
  if (inFlightEmployeeRemovals.has(lockKey)) {
    const err = new Error('Employee removal is already in progress.');
    err.statusCode = 409;
    throw err;
  }
  inFlightEmployeeRemovals.add(lockKey);

  try {
    const cid = emp.companyId;
    const company = cid ? await Company.findById(cid).select('name ownerId').lean() : null;
    const empName = emp.name || emp.username || emp.userId;

    // 1. Invalidate sessions & PG access first
    await User.updateOne({ _id: emp._id }, { $inc: { tokenVersion: 1 }, $set: { pushTokens: [] } });
    if (emp.pgUserId) {
      const pgRes = await removeReGenAppAccess(emp.pgUserId).catch((e) => ({ success: false, error: e.message }));
      if (!pgRes?.success) {
        await SyncOutbox.create({
          action: 'REMOVE_REGEN_APP_ACCESS',
          userId: emp.userId,
          pgUserId: emp.pgUserId,
          status: 'PENDING',
          lastError: pgRes?.error || 'PG sync failed during employee removal',
          nextRetryAt: new Date(Date.now() + 5000),
        }).catch(() => {});
      }
    }

    // 2. Cascade clean personal operational records & pull shared memberships (preserving company projects/tasks & payroll/tax history)
    const deletedCounts = await runWithOptionalTransaction(async (session) => {
      const opt = session ? { session } : {};
      const ops = [
        () => Attendance.deleteMany({ companyId: cid, userId: emp.userId }, opt),
        () => Leave.deleteMany({ companyId: cid, userId: emp.userId }, opt),
        () => PolicyAcknowledgment.deleteMany({ companyId: cid, userId: emp.userId }, opt),
        () => Notification.deleteMany({ userId: emp.userId }, opt),
        () => OtpVerification.deleteMany({ targetUserId: emp.userId }, opt),
        () => CallSession.deleteMany({
          companyId: cid,
          $or: [{ callerId: emp.userId }, { calleeId: emp.userId }],
        }, opt),
        () => Project.updateMany(
          { companyId: cid, 'assignedEmployees.userId': emp.userId },
          { $pull: { assignedEmployees: { userId: emp.userId } } },
          opt
        ),
        () => Conversation.updateMany(
          { companyId: cid, participants: emp.userId },
          { $pull: { participants: emp.userId } },
          opt
        ),
        () => Task.updateMany(
          { companyId: cid, assignedTo: emp.userId },
          { $set: { assignedTo: '' } },
          opt
        ),
        () => User.deleteOne({ _id: emp._id }, opt),
      ];

      let results;
      if (session) {
        // MongoDB transactions do not allow concurrent operations on the same ClientSession
        results = [];
        for (const op of ops) {
          results.push(await op());
        }
      } else {
        results = await Promise.all(ops.map((op) => op()));
      }

      return {
        attendance: results[0].deletedCount || 0,
        leaves: results[1].deletedCount || 0,
        policyAcknowledgments: results[2].deletedCount || 0,
        notifications: results[3].deletedCount || 0,
        otpVerifications: results[4].deletedCount || 0,
        callSessions: results[5].deletedCount || 0,
        projectsUpdated: results[6].modifiedCount || 0,
        conversationsUpdated: results[7].modifiedCount || 0,
        tasksUnassigned: results[8].modifiedCount || 0,
        userDeleted: results[9].deletedCount || 0,
      };
    });

    const [preservedPayroll, preservedPayments, preservedSales] = await Promise.all([
      Payroll.countDocuments({ companyId: cid, userId: emp.userId }),
      PaymentTransaction.countDocuments({ companyId: cid, userId: emp.userId }),
      Sales.countDocuments({ companyId: cid, employeeId: emp.userId }),
    ]);

    const deletedFiles = await cleanupExclusiveFiles(emp.avatar ? [emp.avatar] : []);

    // 3. Audit trail
    const audit = await DeletionAudit.create({
      actionType: 'employee_remove',
      companyId: String(cid || ''),
      companyName: company?.name || emp.company || '',
      employeeId: emp.userId,
      employeeName: empName,
      reason: cleanReason,
      initiatedBy: String(actorId),
      initiatedRole: role,
      status: 'completed',
      summary: {
        deletedCounts,
        preservedComplianceCounts: {
          payroll: preservedPayroll,
          paymentTransactions: preservedPayments,
          sales: preservedSales,
        },
        deletedFiles,
      },
    });

    // 4. Notify Company Owner when Super Admin removes an employee
    if (role === 'param' && cid) {
      const owners = await User.find({
        companyId: cid,
        $or: [
          { role: 'owner' },
          ...(company?.ownerId ? [{ userId: company.ownerId }] : []),
        ],
      }).select('userId').lean();

      const ownerIds = Array.from(new Set([
        ...(company?.ownerId ? [company.ownerId] : []),
        ...owners.map((o) => o.userId),
      ].filter((id) => id && String(id) !== String(emp.userId))));

      const dateStr = new Date().toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      for (const ownerUid of ownerIds) {
        await createAndSendNotification({
          id: `emp-rem-${audit._id}-${ownerUid}`,
          companyId: cid,
          userId: ownerUid,
          targetRole: 'user',
          type: 'employee_removed',
          title: 'Employee Removal Notice',
          message: `An employee has been removed from your company by ReGen Administration.\n\nEmployee: ${empName}\nReason: ${cleanReason}\nDate: ${dateStr}\n\nPlease review your updated employee records.`,
          senderId: 'regen-administration',
          senderName: 'ReGen Administration',
          metadata: {
            employeeId: emp.userId,
            employeeName: empName,
            companyId: String(cid),
            companyName: company?.name || '',
            reason: cleanReason,
            removedAt: new Date().toISOString(),
            auditId: String(audit._id),
          },
        }).catch(() => {});
      }
    }

    // 5. Real-time session revocation & UI sync
    emitToCompanyUser(emp.userId, 'session:revoked', { reason: 'employee_removed' });
    emitToUser(emp.userId, 'session:revoked', { reason: 'employee_removed' });
    if (cid) {
      emitToCompany('company:employees_updated', String(cid), {
        action: 'employee_remove',
        employeeId: emp.userId,
      });
    }
    emitToSuperAdmin('all', 'superadmin:directory_updated', {
      action: 'employee_remove',
      companyId: String(cid || ''),
      employeeId: emp.userId,
    });

    return {
      success: true,
      companyId: String(cid || ''),
      companyName: company?.name || '',
      employeeId: emp.userId,
      employeeName: empName,
      reason: cleanReason,
      deletedCounts,
      deletedFiles,
      auditId: String(audit._id),
    };
  } finally {
    inFlightEmployeeRemovals.delete(lockKey);
  }
}
