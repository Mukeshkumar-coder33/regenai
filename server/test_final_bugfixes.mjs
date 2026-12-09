import 'dotenv/config';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Company from './models/Company.js';
import User from './models/User.js';
import SuperAdmin from './models/SuperAdmin.js';
import Attendance from './models/Attendance.js';
import Payroll from './models/Payroll.js';
import Task from './models/Task.js';
import Project from './models/Project.js';
import Sales from './models/Sales.js';
import CompanySubscription from './models/CompanySubscription.js';
import Conversation from './models/Conversation.js';
import DirectMessage from './models/DirectMessage.js';
import ReportClearArchive from './models/ReportClearArchive.js';
import { buildAttendanceReportData } from './controllers/attendanceController.js';
import { buildPayrollReportData } from './controllers/payrollController.js';
import { buildSchedulesReportData } from './controllers/taskController.js';
import { buildProjectReportData } from './controllers/projectController.js';
import { buildSalesReportAggregation } from './services/salesService.js';
import { verifyGeofenceOrThrow } from './controllers/attendanceController.js';

const BASE = `http://127.0.0.1:${process.env.PORT || 5006}`;
await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/regendb');

const suf = Date.now();
const compId = new mongoose.Types.ObjectId();
const saId = `SA_FINAL_${suf}`;
const ownerId = `OWN_FINAL_${suf}`;
const empId = `EMP_FINAL_${suf}`;
const createdUserIds = [saId, ownerId, empId];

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

try {
  // Seed SA whose associated company is compId (dual-role ownerId = saId on compId)
  await SuperAdmin.create({
    adminId: saId,
    username: saId,
    name: 'SA Final Test',
    role: 'param',
    status: 'active',
    tokenVersion: 1,
  });

  await Company.create({
    _id: compId,
    name: `FinalTest Co ${suf}`,
    city: 'Chennai',
    phoneNumber: '9000011111',
    ownerId: saId,
    status: 'active',
  });
  await CompanySubscription.create({
    companyId: compId,
    planType: 'monthly',
    status: 'active',
    currentPeriodStart: new Date(Date.now() - 86400000),
    currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
  });

  await User.insertMany([
    {
      userId: saId,
      username: saId,
      name: 'Dual Owner',
      role: 'owner',
      companyId: compId,
      phone: '9000011111',
      status: 'active',
      tokenVersion: 1,
    },
    {
      userId: empId,
      username: empId,
      name: 'Emp Final',
      role: 'staff',
      companyId: compId,
      phone: '9000022222',
      joiningDate: '2026-12-01',
      policyAccepted: true,
      termsAccepted: true,
      status: 'active',
      tokenVersion: 1,
    },
  ]);

  const saToken = sign({ userId: saId, username: saId, role: 'param', isSuperAdmin: true });
  const ownerToken = sign({ userId: saId, username: saId, role: 'owner', companyId: compId.toString() });

  // 1. SA All-Companies broadcast delivers to SA's own company Messenger
  const bcastRes = await fetch(`${BASE}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({
      targetScope: 'all_companies',
      content: `Final broadcast ${suf}`,
      messageType: 'text',
    }),
  });
  const bcastJson = await bcastRes.json();
  const saConvo = await Conversation.findOne({ scope: 'company_support', companyId: compId }).lean();
  const saMsg = saConvo
    ? await DirectMessage.findOne({ conversationId: saConvo._id, content: `Final broadcast ${suf}` }).lean()
    : null;
  assert(
    '1. SA broadcast reaches SA own associated company Messenger',
    bcastRes.status === 201 && Boolean(saConvo) && Boolean(saMsg),
    { status: bcastRes.status, hasConvo: Boolean(saConvo), hasMsg: Boolean(saMsg), bcastJson }
  );

  // 2. Company Profile Edit & Save
  const profRes = await fetch(`${BASE}/api/company/${compId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      name: `Updated Final Co ${suf}`,
      phone: '9111122222',
      city: 'Bengaluru',
    }),
  });
  const updatedComp = await Company.findById(compId).lean();
  assert(
    '2. Company Profile PUT /api/company/:id persists phoneNumber & city',
    profRes.status === 200 && updatedComp?.phoneNumber === '9111122222' && updatedComp?.city === 'Bengaluru',
    { status: profRes.status, phoneNumber: updatedComp?.phoneNumber, city: updatedComp?.city }
  );

  // 3. Project Create with Attachment & Secure Download
  const sampleBase64 = `data:text/plain;base64,${Buffer.from('Project Spec Doc').toString('base64')}`;
  const projCreateRes = await fetch(`${BASE}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      name: `Attachment Project ${suf}`,
      status: 'active',
      priority: 'high',
      startDate: '2026-12-01',
      dueDate: '2026-12-31',
      assignedEmployees: [{ userId: empId, name: 'Emp Final' }],
      attachments: [{ name: 'spec.txt', type: 'text/plain', data: sampleBase64 }],
    }),
  });
  const projJson = await projCreateRes.json();
  const createdProjId = projJson?.project?.id || projJson?.id;
  const dlRes = createdProjId
    ? await fetch(`${BASE}/api/projects/${createdProjId}/attachments/0`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    : null;
  const dlText = dlRes ? await dlRes.text() : '';
  assert(
    '3. Project attachment created & authorized member can download',
    projCreateRes.status === 201 && dlRes?.status === 200 && dlText === 'Project Spec Doc',
    { createStatus: projCreateRes.status, dlStatus: dlRes?.status, dlText }
  );

  // 4. Employee Create without username + Role restriction
  const newEmpId = `FIN-${String(suf).slice(-8)}`;
  createdUserIds.push(newEmpId);
  const autoEmpRes = await fetch(`${BASE}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      userId: newEmpId,
      name: 'Auto User',
      firstName: 'Auto',
      lastName: 'User',
      aadhaar: '234567890123',
      avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      department: 'Engineering',
      designation: 'Developer',
      role: 'staff',
      salary: 40000,
    }),
  });
  const autoEmpJson = await autoEmpRes.json();
  const autoEmpDoc = await User.findOne({ userId: newEmpId }).lean();
  const blockedAdminRes = await fetch(`${BASE}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      userId: `BLK-${String(suf).slice(-8)}`,
      name: 'Blocked Admin',
      firstName: 'Blocked',
      lastName: 'Admin',
      aadhaar: '345678901234',
      role: 'admin',
    }),
  });
  assert(
    '4. Employee create auto-generates username & blocks admin/owner role for non-SA',
    autoEmpRes.status === 201 && Boolean(autoEmpDoc?.username) && blockedAdminRes.status === 403,
    { autoStatus: autoEmpRes.status, autoEmpJson, username: autoEmpDoc?.username, blockedStatus: blockedAdminRes.status }
  );

  // 5. Safe Non-Destructive Report Clear across all 5 categories
  await Attendance.create({
    id: `att-${suf}`,
    companyId: compId,
    userId: empId,
    date: '2026-12-05',
    checkIn: '09:30',
    status: 'present',
  });
  await Payroll.create({
    id: `pay-${suf}`,
    companyId: compId,
    userId: empId,
    month: '2026-12',
    baseSalary: 40000,
    totalAmount: 40000,
    status: 'finalized',
    paymentStatus: 'paid',
  });
  await Task.create({
    id: `tsk-${suf}`,
    companyId: compId,
    title: 'General Task Clear Test',
    assignedTo: empId,
    startDate: '2026-12-05',
    dueDate: '2026-12-06',
    status: 'done',
  });
  await Sales.create({
    companyId: compId,
    employeeId: empId,
    employeeName: 'Emp Final',
    productName: 'License',
    configuration: 'Enterprise',
    customerName: 'Acme Corp',
    customerAddress: 'Chennai',
    quantity: 1,
    price: 5000,
    salesDate: '2026-12-05',
  });

  const companyDoc = await Company.findById(compId).lean();
  const beforeAtt = await buildAttendanceReportData(compId, { period: 'all' });
  const beforeSales = await buildSalesReportAggregation({ company: companyDoc, monthQuery: { allTime: true } });

  const prevRes = await fetch(`${BASE}/api/company/reports/clear/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ category: 'attendance', startDate: '2026-12-01', endDate: '2026-12-10' }),
  });
  const prevJson = await prevRes.json();

  for (const category of ['attendance', 'payroll', 'tasks', 'projects', 'sales']) {
    const clrRes = await fetch(`${BASE}/api/company/reports/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ category, startDate: '2026-12-01', endDate: '2026-12-31', confirmed: true }),
    });
    if (clrRes.status !== 200) throw new Error(`Clear failed for ${category}: ${clrRes.status}`);
  }

  const afterAtt = await buildAttendanceReportData(compId, { period: 'all' });
  const afterPay = await buildPayrollReportData(compId, { period: 'all' });
  const afterTasks = await buildSchedulesReportData(compId, { period: 'all', scope: 'general' });
  const afterProj = await buildProjectReportData(compId, { period: 'all' });
  const afterSales = await buildSalesReportAggregation({ company: companyDoc, monthQuery: { allTime: true } });

  const origAttCount = await Attendance.countDocuments({ companyId: compId });
  const origPayCount = await Payroll.countDocuments({ companyId: compId });
  const origTaskCount = await Task.countDocuments({ companyId: compId });
  const origProjCount = await Project.countDocuments({ companyId: compId });
  const origSalesCount = await Sales.countDocuments({ companyId: compId });

  assert(
    '5. Safe Report Clear hides cleared date range across all 5 categories WITHOUT deleting original DB records',
    beforeAtt.totalRecords === 1 &&
      beforeSales.summary.totalEntries === 1 &&
      prevRes.status === 200 &&
      prevJson.affectedCount === 1 &&
      afterAtt.totalRecords === 0 &&
      (afterPay.records || afterPay.items || []).length === 0 &&
      afterTasks.totalTasks === 0 &&
      afterProj.projects.length === 0 &&
      afterSales.summary.totalEntries === 0 &&
      origAttCount === 1 &&
      origPayCount === 1 &&
      origTaskCount === 1 &&
      origProjCount === 1 &&
      origSalesCount === 1,
    {
      beforeAtt: beforeAtt.totalRecords,
      afterAtt: afterAtt.totalRecords,
      afterPay: (afterPay.records || afterPay.items || []).length,
      afterTasks: afterTasks.totalTasks,
      afterProj: afterProj.projects.length,
      afterSales: afterSales.summary.totalEntries,
      origCounts: [origAttCount, origPayCount, origTaskCount, origProjCount, origSalesCount],
    }
  );

  // 6. Security: employee cannot create/delete users, unauthenticated /assets/proj-* blocked, (0,0) GPS rejected, profile/email/send-otp authenticated
  const empToken = sign({ userId: empId, username: empId, role: 'staff', companyId: compId.toString() });
  const empCreateRes = await fetch(`${BASE}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({ userId: `EMP-UNAUTH-${suf}`, name: 'Unauth' }),
  });
  const empDelRes = await fetch(`${BASE}/api/users/${newEmpId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${empToken}` },
  });
  const unauthProjAsset = await fetch(`${BASE}/assets/proj-secret.txt`);
  const profileOtpRes = await fetch(`${BASE}/api/auth/profile/email/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ newEmail: 'invalid-email' }), // expects 400 validation, NOT 401 Unauthorized
  });
  await Company.updateOne(
    { _id: compId },
    { $set: { officeLocation: { latitude: 13.0827, longitude: 80.2707, radius: 50 } } }
  );
  let zeroCoordRejected = false;
  try {
    await verifyGeofenceOrThrow(compId, { latitude: 0, longitude: 0, accuracy: 10 });
  } catch (e) {
    zeroCoordRejected = e.code === 'INVALID_COORDINATES';
  }
  assert(
    '6. Security & GPS hardening (employee 403 on user CRUD, /assets/proj-* 401, profile email OTP auth 400 not 401, zero coords rejected)',
    empCreateRes.status === 403 &&
      empDelRes.status === 403 &&
      unauthProjAsset.status === 401 &&
      profileOtpRes.status === 400 &&
      zeroCoordRejected,
    {
      empCreate: empCreateRes.status,
      empDel: empDelRes.status,
      unauthProjAsset: unauthProjAsset.status,
      profileOtp: profileOtpRes.status,
      zeroCoordRejected,
    }
  );
} finally {
  await Promise.all([
    SuperAdmin.deleteMany({ adminId: saId }),
    Company.deleteMany({ _id: compId }),
    User.deleteMany({ userId: { $in: createdUserIds } }),
    Attendance.deleteMany({ companyId: compId }),
    Payroll.deleteMany({ companyId: compId }),
    Task.deleteMany({ companyId: compId }),
    Project.deleteMany({ companyId: compId }),
    Sales.deleteMany({ companyId: compId }),
    ReportClearArchive.deleteMany({ companyId: compId }),
    DirectMessage.deleteMany({ senderId: saId }),
    Conversation.deleteMany({ companyId: compId }),
    CompanySubscription.deleteMany({ companyId: compId }),
  ]);
  await mongoose.disconnect();
}

console.log(`\nSUMMARY: ${passed}/${total} checks passed.`);
process.exit(passed === total ? 0 : 1);
