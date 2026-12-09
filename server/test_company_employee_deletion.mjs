import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Company from './models/Company.js';
import User from './models/User.js';
import SuperAdmin from './models/SuperAdmin.js';
import Attendance from './models/Attendance.js';
import Leave from './models/Leave.js';
import Task from './models/Task.js';
import Project from './models/Project.js';
import Conversation from './models/Conversation.js';
import DirectMessage from './models/DirectMessage.js';
import Notification from './models/Notification.js';
import Payroll from './models/Payroll.js';
import PaymentTransaction from './models/PaymentTransaction.js';
import DeletionAudit from './models/DeletionAudit.js';

const BASE = `http://127.0.0.1:${process.env.PORT || 5006}`;
await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/regendb');

const suf = Date.now();
const saId = `SA_DEL_${suf}`;
const compAId = new mongoose.Types.ObjectId();
const compBId = new mongoose.Types.ObjectId();
const ownAId = `OWN_A_DEL_${suf}`;
const empA1Id = `EMP_A1_DEL_${suf}`;
const ownBId = `OWN_B_DEL_${suf}`;
const empB1Id = `EMP_B1_DEL_${suf}`;
const empB2Id = `EMP_B2_DEL_${suf}`;

const uploadsDir = path.resolve(process.cwd(), 'uploads');
await fs.promises.mkdir(uploadsDir, { recursive: true });
const exclusiveFile = path.join(uploadsDir, `del-excl-${suf}.txt`);
const sharedFile = path.join(uploadsDir, `del-shared-${suf}.txt`);
const sharedLeaveTaskFile = path.join(uploadsDir, `del-shared-tl-${suf}.txt`);
await fs.promises.writeFile(exclusiveFile, 'company A only');
await fs.promises.writeFile(sharedFile, 'shared with company B');
await fs.promises.writeFile(sharedLeaveTaskFile, 'shared task/leave doc');

let passed = 0;
let total = 0;
const assert = (name, cond, detail = '') => {
  total++;
  if (cond) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    console.error(`FAIL: ${name}`, detail);
  }
};

const sign = (payload) =>
  jwt.sign(
    {
      ...payload,
      tokenVersion: 1,
      env: process.env.NODE_ENV || 'local',
      serverId: process.env.SERVER_ID || 'regen-local-pc',
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

let createdBackupZip = null;

try {
  await SuperAdmin.create({
    adminId: saId,
    username: saId,
    name: 'SA Delete Tester',
    role: 'param',
    status: 'active',
    tokenVersion: 1,
  });

  await Company.create([
    { _id: compAId, name: `DelTest Comp A ${suf}`, city: 'Chennai', phoneNumber: '9000011111', ownerId: ownAId, status: 'active' },
    { _id: compBId, name: `DelTest Comp B ${suf}`, city: 'Chennai', phoneNumber: '9000022222', ownerId: ownBId, status: 'active' },
  ]);

  await User.insertMany([
    {
      userId: ownAId,
      username: ownAId,
      name: 'Owner A',
      role: 'owner',
      companyId: compAId,
      status: 'active',
      tokenVersion: 1,
      avatar: `/uploads/del-excl-${suf}.txt`,
    },
    { userId: empA1Id, username: empA1Id, name: 'Emp A1', role: 'staff', companyId: compAId, status: 'active', tokenVersion: 1 },
    {
      userId: ownBId,
      username: ownBId,
      name: 'Owner B',
      role: 'owner',
      companyId: compBId,
      status: 'active',
      tokenVersion: 1,
      avatar: `/uploads/del-shared-${suf}.txt`,
    },
    { userId: empB1Id, username: empB1Id, name: 'Emp B1', role: 'staff', companyId: compBId, status: 'active', tokenVersion: 1 },
    { userId: empB2Id, username: empB2Id, name: 'Emp B2', role: 'staff', companyId: compBId, status: 'active', tokenVersion: 1 },
  ]);

  await Attendance.create({ id: `attA-${suf}`, companyId: compAId, userId: empA1Id, date: '2026-12-09', status: 'present' });
  await Leave.create({ id: `lvA-${suf}`, companyId: compAId, userId: empA1Id, type: 'casual', startDate: '2026-12-10', endDate: '2026-12-10' });
  await Task.create({
    id: `tskA-${suf}`,
    companyId: compAId,
    title: 'Task A',
    assignedTo: empA1Id,
    attachments: [{ name: 'doc.txt', url: `/uploads/del-shared-tl-${suf}.txt` }],
  });
  await Leave.create({
    id: `lvB-${suf}`,
    companyId: compBId,
    userId: empB1Id,
    type: 'sick',
    startDate: '2026-12-11',
    endDate: '2026-12-11',
    documentUrl: `/uploads/del-shared-tl-${suf}.txt`,
  });
  await Payroll.create({ id: `payA-${suf}`, companyId: compAId, userId: empA1Id, month: '2026-12', baseSalary: 10000, totalAmount: 10000 });
  await PaymentTransaction.create({
    id: `txA-${suf}`,
    companyId: compAId,
    userId: empA1Id,
    payrollId: new mongoose.Types.ObjectId(),
    referenceId: `REF-${suf}`,
    processedBy: ownAId,
    month: '2026-12',
    amount: 10000,
  });
  const convoA = await Conversation.create({ companyId: compAId, participants: [ownAId, empA1Id], isGroup: false });
  await DirectMessage.create({
    conversationId: convoA._id,
    companyId: compAId,
    senderId: ownAId,
    content: 'hi',
    attachments: [{ url: `/uploads/del-shared-${suf}.txt` }],
  });

  await Project.create({
    id: `projB-${suf}`,
    companyId: compBId,
    name: 'Project B',
    assignedEmployees: [
      { userId: empB1Id, name: 'Emp B1' },
      { userId: empB2Id, name: 'Emp B2' },
    ],
  });

  const saToken = sign({ userId: saId, username: saId, role: 'param', isSuperAdmin: true });
  const ownBToken = sign({ userId: ownBId, username: ownBId, role: 'owner', companyId: compBId.toString() });
  const empA1Token = sign({ userId: empA1Id, username: empA1Id, role: 'staff', companyId: compAId.toString() });
  const empB1Token = sign({ userId: empB1Id, username: empB1Id, role: 'staff', companyId: compBId.toString() });

  // Test 1: Wrong confirmation name rejected
  const badConfirmRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compAId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ confirmationName: 'Wrong Name' }),
  });
  assert('1. Company delete rejects mismatched confirmation name (400)', badConfirmRes.status === 400, { status: badConfirmRes.status });

  // Test 2: Super Admin permanently deletes Company A
  const delCompRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compAId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ confirmationName: `DelTest Comp A ${suf}` }),
  });
  const delCompJson = await delCompRes.json();
  createdBackupZip = delCompJson?.backupZip || null;

  const compAExists = await Company.findById(compAId).lean();
  const compBExists = await Company.findById(compBId).lean();
  const compAUsers = await User.countDocuments({ companyId: compAId });
  const attACount = await Attendance.countDocuments({ companyId: compAId });
  const payACount = await Payroll.countDocuments({ companyId: compAId });
  const txACount = await PaymentTransaction.countDocuments({ companyId: compAId });
  const empA1AuthCheck = await fetch(`${BASE}/api/users/me`, { headers: { Authorization: `Bearer ${empA1Token}` } });
  const dupDelRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compAId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ confirmationName: `DelTest Comp A ${suf}` }),
  });

  // Verify backup ZIP integrity (extract & parse JSON)
  let backupValid = false;
  const extractDir = path.resolve(process.cwd(), 'backups', `extract-${suf}`);
  if (createdBackupZip) {
    const zipFull = path.resolve(process.cwd(), 'backups', createdBackupZip);
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -Path "${zipFull}" -DestinationPath "${extractDir}" -Force`,
    ]);
    const compJson = JSON.parse(await fs.promises.readFile(path.join(extractDir, 'company.json'), 'utf8'));
    const usersJson = JSON.parse(await fs.promises.readFile(path.join(extractDir, 'users.json'), 'utf8'));
    const tasksJson = JSON.parse(await fs.promises.readFile(path.join(extractDir, 'tasks.json'), 'utf8'));
    backupValid =
      Array.isArray(compJson) &&
      compJson[0]?.name === `DelTest Comp A ${suf}` &&
      Array.isArray(usersJson) &&
      usersJson.length === 2 &&
      Array.isArray(tasksJson) &&
      tasksJson.length === 1;
    await fs.promises.rm(extractDir, { recursive: true, force: true }).catch(() => {});
  }

  assert(
    '2. SA company delete cascades operational records, preserves compliance & Company B, cleans exclusive file, keeps shared files (incl. Task/Leave), verifies backup ZIP, blocks login & duplicate delete',
    delCompRes.status === 200 &&
      !compAExists &&
      Boolean(compBExists) &&
      compAUsers === 0 &&
      attACount === 0 &&
      payACount === 1 &&
      txACount === 1 &&
      !fs.existsSync(exclusiveFile) &&
      fs.existsSync(sharedFile) &&
      fs.existsSync(sharedLeaveTaskFile) &&
      backupValid &&
      empA1AuthCheck.status === 401 &&
      dupDelRes.status === 404,
    {
      status: delCompRes.status,
      compAExists: Boolean(compAExists),
      compAUsers,
      attACount,
      payACount,
      txACount,
      exclExists: fs.existsSync(exclusiveFile),
      sharedExists: fs.existsSync(sharedFile),
      sharedTLExists: fs.existsSync(sharedLeaveTaskFile),
      backupValid,
      empA1Auth: empA1AuthCheck.status,
      dupStatus: dupDelRes.status,
    }
  );

  // Test 3: SA removes Employee B1 with mandatory reason + Company Owner receives notice
  const noReasonRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compBId}/employees/${empB1Id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ reason: '' }),
  });
  const saRemRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compBId}/employees/${empB1Id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ reason: 'Employment terminated' }),
  });
  const empB1Exists = await User.findOne({ userId: empB1Id }).lean();
  const empB1AuthCheck = await fetch(`${BASE}/api/users/me`, { headers: { Authorization: `Bearer ${empB1Token}` } });
  const ownerNotif = await Notification.findOne({ userId: ownBId, type: 'employee_removed' }).lean();
  const projBAfter = await Project.findOne({ id: `projB-${suf}` }).lean();

  assert(
    '3. SA employee removal requires reason, deletes user, invalidates session, notifies owner with reason, and preserves shared Project',
    noReasonRes.status === 400 &&
      saRemRes.status === 200 &&
      !empB1Exists &&
      empB1AuthCheck.status === 401 &&
      Boolean(ownerNotif) &&
      String(ownerNotif?.message || '').includes('Employment terminated') &&
      (projBAfter?.assignedEmployees || []).length === 1 &&
      projBAfter?.assignedEmployees[0]?.userId === empB2Id,
    {
      noReasonStatus: noReasonRes.status,
      saRemStatus: saRemRes.status,
      hasNotif: Boolean(ownerNotif),
      projMembers: projBAfter?.assignedEmployees?.length,
    }
  );

  // Test 4: Company Owner removes Employee B2 + SA directory reflects updated count + Audit history restricted to SA
  const ownerRemRes = await fetch(`${BASE}/api/users/${empB2Id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownBToken}` },
    body: JSON.stringify({ reason: 'Employee resignation' }),
  });
  const detailRes = await fetch(`${BASE}/api/superadmin/subscriptions/companies-directory/${compBId}`, {
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const detailJson = await detailRes.json();
  const auditOwnerRes = await fetch(`${BASE}/api/superadmin/subscriptions/deletion-audit`, {
    headers: { Authorization: `Bearer ${ownBToken}` },
  });
  const auditSaRes = await fetch(`${BASE}/api/superadmin/subscriptions/deletion-audit`, {
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const auditSaJson = await auditSaRes.json();

  assert(
    '4. Owner employee removal syncs with SA Companies directory (count=0) & audit trail restricted to SA',
    ownerRemRes.status === 200 &&
      detailRes.status === 200 &&
      detailJson.employeeCount === 0 &&
      (detailJson.employees || []).length === 0 &&
      auditOwnerRes.status === 403 &&
      auditSaRes.status === 200 &&
      (auditSaJson.items || []).some((a) => a.actionType === 'company_delete' && a.companyId === String(compAId)),
    {
      ownerRemStatus: ownerRemRes.status,
      empCount: detailJson?.employeeCount,
      auditOwnerStatus: auditOwnerRes.status,
      auditSaStatus: auditSaRes.status,
    }
  );
} finally {
  await Promise.all([
    SuperAdmin.deleteMany({ adminId: saId }),
    Company.deleteMany({ _id: { $in: [compAId, compBId] } }),
    User.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    Leave.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    Project.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    Notification.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    Payroll.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    PaymentTransaction.deleteMany({ companyId: { $in: [compAId, compBId] } }),
    DeletionAudit.deleteMany({ companyId: { $in: [String(compAId), String(compBId)] } }),
  ]);
  await fs.promises.unlink(exclusiveFile).catch(() => {});
  await fs.promises.unlink(sharedFile).catch(() => {});
  await fs.promises.unlink(sharedLeaveTaskFile).catch(() => {});
  if (createdBackupZip) {
    await fs.promises.unlink(path.resolve(process.cwd(), 'backups', createdBackupZip)).catch(() => {});
  }
  await mongoose.disconnect();
}

console.log(`\nSUMMARY: ${passed}/${total} checks passed.`);
process.exit(passed === total ? 0 : 1);
