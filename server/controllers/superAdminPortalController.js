import mongoose from 'mongoose';
import Company from '../models/Company.js';
import User from '../models/User.js';
import CompanySubscription from '../models/CompanySubscription.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import SubscriptionTransaction from '../models/SubscriptionTransaction.js';
import SubscriptionPlanConfig from '../models/SubscriptionPlanConfig.js';
import {
  getAllActivePlanConfigs,
  getActivePlanConfig,
  updatePlanConfigVersion,
  SUBSCRIPTION_PLANS,
} from '../services/subscriptionPlanService.js';
import { buildPeriodReportExcelBuffer } from '../services/subscriptionExcelService.js';

const COLLECTED_STATUSES = ['successful', 'captured', 'refunded', 'partially_refunded'];
const PENDING_STATUSES = ['created', 'pending', 'authorized'];
const FAILED_STATUSES = ['failed', 'cancelled'];
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstNowParts(now = new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1, // 1..12
    day: ist.getUTCDate(),
  };
}

function istDayStartUtc(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function istDayEndUtc(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function parseDateParam(str) {
  const s = String(str || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  return { y, m: mo, d, raw: s };
}

function netCollectedForTx(tx) {
  if (!tx || tx.planCode === 'trial') return 0;
  if (!COLLECTED_STATUSES.includes(tx.status)) return 0;
  const gross = Number(tx.totalAmount ?? tx.amount ?? 0);
  const refund = Number(tx.refundAmount || 0);
  return Math.max(0, gross - refund);
}

function isTxRenewal(tx) {
  return Boolean(tx.isUpgrade || tx.previousSubscriptionId);
}

async function getEligibleEmployeeStatsByCompany() {
  const [companies, users] = await Promise.all([
    Company.find({}).select('_id ownerId status').lean(),
    User.find({
      companyId: { $ne: null },
      status: { $ne: 'inactive' },
      role: { $nin: ['owner', 'param'] },
    })
      .select('userId companyId')
      .lean(),
  ]);

  const ownerByCompany = new Map(companies.map((c) => [c._id.toString(), String(c.ownerId || '').trim().toLowerCase()]));
  const countByCompany = new Map();
  const seenUserIds = new Set();

  for (const u of users) {
    const cid = u.companyId ? u.companyId.toString() : '';
    if (!cid) continue;
    const uid = String(u.userId || u._id || '').trim();
    const uidLower = uid.toLowerCase();
    if (!uidLower || ownerByCompany.get(cid) === uidLower) continue;
    if (seenUserIds.has(uidLower)) continue;
    seenUserIds.add(uidLower);
    countByCompany.set(cid, (countByCompany.get(cid) || 0) + 1);
  }

  return {
    totalEmployees: seenUserIds.size,
    countByCompany,
  };
}

async function resolveOwnerNameMap(companies = []) {
  const missingOwnerIds = companies
    .filter((c) => !c.ownerName && c.ownerId)
    .map((c) => String(c.ownerId).trim());
  const ownerMap = new Map();
  if (missingOwnerIds.length > 0) {
    const owners = await User.find({ userId: { $in: missingOwnerIds } })
      .select('userId name username')
      .lean();
    for (const o of owners) {
      ownerMap.set(String(o.userId), o.name || o.username || o.userId);
    }
  }
  return ownerMap;
}

// 1. SUPER ADMIN HOME OVERVIEW
export const getSuperAdminOverview = async (_req, res) => {
  try {
    const [
      companies,
      empStats,
      subs,
      recentRegistrationsRaw,
      recentSuccessTxs,
      recentRenewalRecords,
      recentExpiredSubs,
      recentPaymentsRaw,
    ] = await Promise.all([
      Company.find({}).select('_id name ownerId ownerName email phoneNumber category status createdAt').lean(),
      getEligibleEmployeeStatsByCompany(),
      CompanySubscription.find({}).lean(),
      Company.find({})
        .select('_id name logo ownerId ownerName email category status createdAt')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      SubscriptionTransaction.find({ status: { $in: COLLECTED_STATUSES }, planCode: { $ne: 'trial' } })
        .sort({ transactionAt: -1 })
        .limit(5)
        .lean(),
      SubscriptionRecord.find({
        planCode: { $ne: 'trial' },
        $or: [{ isUpgrade: true }, { previousSubscriptionId: { $ne: null } }],
      })
        .sort({ startDate: -1 })
        .limit(5)
        .lean(),
      CompanySubscription.find({ status: 'expired' })
        .sort({ currentPeriodEnd: -1 })
        .limit(5)
        .lean(),
      SubscriptionTransaction.find({})
        .sort({ transactionAt: -1 })
        .limit(6)
        .lean(),
    ]);

    const subMap = new Map(subs.map((s) => [s.companyId.toString(), s]));
    const planCounts = {
      trial: 0,
      monthly: 0,
      yearly: 0,
      three_year: 0,
      none: 0,
      expired: 0,
    };

    const eligibleCompanies = companies.filter((c) => c.status !== 'deleted');
    for (const c of eligibleCompanies) {
      const s = subMap.get(c._id.toString());
      const st = s?.status || 'none';
      const code = s?.activePlanCode;
      if (st === 'expired') {
        planCounts.expired++;
      } else if ((st === 'trial' || st === 'active') && code && planCounts[code] !== undefined) {
        planCounts[code]++;
      } else {
        planCounts.none++;
      }
    }

    const ownerMap = await resolveOwnerNameMap(recentRegistrationsRaw);
    const companyMetaMap = new Map(
      companies.map((c) => [c._id.toString(), { name: c.name, ownerName: c.ownerName || ownerMap.get(c.ownerId) || c.ownerId }])
    );

    const recentRegistrations = recentRegistrationsRaw.map((c) => ({
      companyId: c._id.toString(),
      name: c.name,
      logo: c.logo || '',
      ownerName: c.ownerName || ownerMap.get(c.ownerId) || c.ownerId,
      category: c.category || 'Uncategorized',
      status: c.status,
      createdAt: c.createdAt,
    }));

    const formatTx = (t) => ({
      id: t._id.toString(),
      transactionId: t.transactionId,
      companyId: t.companyId ? t.companyId.toString() : '',
      companyName: t.companyNameSnapshot || companyMetaMap.get(t.companyId?.toString())?.name || '',
      ownerName: companyMetaMap.get(t.companyId?.toString())?.ownerName || '',
      planCode: t.planCode,
      planName: t.planName || SUBSCRIPTION_PLANS[t.planCode]?.name || t.planCode,
      amount: Number(t.totalAmount ?? t.amount ?? 0),
      refundAmount: Number(t.refundAmount || 0),
      status: t.status,
      isRenewal: isTxRenewal(t),
      paymentMethod: t.paymentMethod || '',
      paymentDate: t.transactionAt || t.createdAt,
    });

    const recentRenewals = recentRenewalRecords.map((r) => ({
      id: r._id.toString(),
      companyId: r.companyId ? r.companyId.toString() : '',
      companyName: r.companyNameSnapshot || companyMetaMap.get(r.companyId?.toString())?.name || '',
      planCode: r.planCode,
      planName: r.planName || r.planCode,
      amount: Number(r.totalAmount || 0),
      startDate: r.startDate,
      expiryDate: r.expiryDate,
      status: r.status,
    }));

    const recentExpired = recentExpiredSubs.map((s) => ({
      companyId: s.companyId ? s.companyId.toString() : '',
      companyName: s.companyNameSnapshot || companyMetaMap.get(s.companyId?.toString())?.name || '',
      planCode: s.activePlanCode,
      planName: s.activePlanName || s.activePlanCode || 'Expired',
      expiredAt: s.currentPeriodEnd,
    }));

    return res.status(200).json({
      summary: {
        totalCompanies: eligibleCompanies.length,
        activeCompanies: eligibleCompanies.filter((c) => c.status === 'active').length,
        totalUsers: empStats.totalEmployees,
        freeTrialCompanies: planCounts.trial,
        monthlyCompanies: planCounts.monthly,
        yearlyCompanies: planCounts.yearly,
        threeYearCompanies: planCounts.three_year,
        expiredCompanies: planCounts.expired,
        unsubscribedCompanies: planCounts.none,
      },
      planCounts,
      recentRegistrations,
      recentPurchases: recentSuccessTxs.map(formatTx),
      recentRenewals,
      recentExpired,
      recentPayments: recentPaymentsRaw.map(formatTx),
    });
  } catch (error) {
    console.error('[SuperAdminPortal] getSuperAdminOverview error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// 2. COMPANIES DIRECTORY
export const getSuperAdminCompaniesDirectory = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
    const q = String(req.query.q ?? req.query.search ?? '').trim();
    const planFilter = String(req.query.plan || 'all').trim().toLowerCase();
    const categoryFilter = String(req.query.category || 'all').trim();

    const companyQuery = { status: { $ne: 'deleted' } };
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      const orConds = [
        { name: regex },
        { ownerName: regex },
        { ownerId: regex },
        { email: regex },
        { phoneNumber: regex },
        { category: regex },
        { city: regex },
        { gst: regex },
      ];
      if (mongoose.isValidObjectId(q)) {
        orConds.push({ _id: new mongoose.Types.ObjectId(q) });
      }
      companyQuery.$or = orConds;
    }
    if (categoryFilter && categoryFilter !== 'all') {
      if (categoryFilter === 'Uncategorized') {
        companyQuery.$and = [...(companyQuery.$and || []), { $or: [{ category: null }, { category: '' }] }];
      } else {
        companyQuery.category = categoryFilter;
      }
    }

    const [allMatchedCompanies, empStats, subs] = await Promise.all([
      Company.find(companyQuery)
        .select('name logo ownerId ownerName email phoneNumber category city state status createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      getEligibleEmployeeStatsByCompany(),
      CompanySubscription.find({}).lean(),
    ]);

    const ownerMap = await resolveOwnerNameMap(allMatchedCompanies);
    const subMap = new Map(subs.map((s) => [s.companyId.toString(), s]));

    let rows = allMatchedCompanies.map((c) => {
      const cid = c._id.toString();
      const s = subMap.get(cid);
      const activePlanCode = s?.activePlanCode || null;
      return {
        companyId: cid,
        companyName: c.name,
        logo: c.logo || '',
        ownerId: c.ownerId || '',
        ownerName: c.ownerName || ownerMap.get(c.ownerId) || c.ownerId || '',
        email: c.email || '',
        phoneNumber: c.phoneNumber || '',
        category: (c.category || '').trim() || 'Uncategorized',
        city: c.city || '',
        state: c.state || '',
        companyStatus: c.status || 'active',
        employeeCount: empStats.countByCompany.get(cid) || 0,
        activePlanCode,
        activePlanName: s?.activePlanName || (activePlanCode ? SUBSCRIPTION_PLANS[activePlanCode]?.name : 'Not Activated'),
        subscriptionStatus: s?.status || 'none',
        currentPeriodStart: s?.currentPeriodStart || null,
        currentPeriodEnd: s?.currentPeriodEnd || null,
        totalAmount: Number(s?.totalAmount || 0),
        createdAt: c.createdAt,
      };
    });

    if (planFilter !== 'all') {
      rows = rows.filter((r) => (r.activePlanCode || 'none') === planFilter);
    }

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIdx = (page - 1) * limit;
    const paged = rows.slice(startIdx, startIdx + limit);

    return res.status(200).json({
      companies: paged,
      pagination: { page, limit, total, totalPages },
    });
  } catch (error) {
    console.error('[SuperAdminPortal] getSuperAdminCompaniesDirectory error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// 3. SINGLE COMPANY DETAILS + STRICT ISOLATED EMPLOYEE LIST
export const getSuperAdminCompanyDetail = async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!mongoose.isValidObjectId(companyId)) {
      return res.status(400).json({ message: 'Invalid company ID' });
    }
    const cidObj = new mongoose.Types.ObjectId(companyId);
    const empSearch = String(req.query.employeeSearch ?? req.query.q ?? '').trim().toLowerCase();

    const [company, subscription, records, transactions, companyUsers] = await Promise.all([
      Company.findById(cidObj).lean(),
      CompanySubscription.findOne({ companyId: cidObj }).lean(),
      SubscriptionRecord.find({ companyId: cidObj }).sort({ createdAt: -1 }).lean(),
      SubscriptionTransaction.find({ companyId: cidObj }).sort({ transactionAt: -1 }).lean(),
      User.find({ companyId: cidObj })
        .select('userId StaffId username name email phone designation department role status joiningDate createdAt avatar')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    const ownerIdNorm = String(company.ownerId || '').trim().toLowerCase();
    let ownerDoc = companyUsers.find(
      (u) => String(u.userId || '').trim().toLowerCase() === ownerIdNorm || u.role === 'owner'
    );
    if (!ownerDoc && company.ownerId) {
      ownerDoc = await User.findOne({ userId: company.ownerId })
        .select('userId username name email phone designation department role status')
        .lean();
    }

    // Strictly exclude company owner and Super Admin from employee list & count
    const seen = new Set();
    const allEmployees = [];
    for (const u of companyUsers) {
      const uid = String(u.userId || u._id || '').trim();
      const uidLower = uid.toLowerCase();
      if (!uidLower || uidLower === ownerIdNorm) continue;
      if (u.role === 'owner' || u.role === 'param') continue;
      if (seen.has(uidLower)) continue;
      seen.add(uidLower);
      allEmployees.push({
        id: u._id.toString(),
        userId: u.userId,
        staffId: u.StaffId || '',
        name: u.name || u.username || u.userId,
        username: u.username || '',
        email: u.email || '',
        phone: u.phone || '',
        designation: u.designation || '',
        department: u.department || '',
        role: u.role,
        status: u.status || 'active',
        joiningDate: u.joiningDate || u.createdAt,
        avatar: u.avatar || '',
      });
    }

    const activeEmployeeCount = allEmployees.filter((e) => e.status !== 'inactive').length;
    const filteredEmployees = empSearch
      ? allEmployees.filter(
          (e) =>
            e.name.toLowerCase().includes(empSearch) ||
            e.username.toLowerCase().includes(empSearch) ||
            e.email.toLowerCase().includes(empSearch) ||
            e.phone.toLowerCase().includes(empSearch) ||
            e.designation.toLowerCase().includes(empSearch) ||
            e.department.toLowerCase().includes(empSearch) ||
            e.userId.toLowerCase().includes(empSearch)
        )
      : allEmployees;

    return res.status(200).json({
      company: {
        companyId: company._id.toString(),
        name: company.name,
        logo: company.logo || '',
        email: company.email || '',
        phoneNumber: company.phoneNumber || '',
        category: (company.category || '').trim() || 'Uncategorized',
        address: company.address || '',
        city: company.city || '',
        state: company.state || '',
        zip: company.zip || '',
        gst: company.gst || '',
        gstVerified: Boolean(company.gstVerified),
        status: company.status || 'active',
        createdAt: company.createdAt,
      },
      owner: {
        userId: ownerDoc?.userId || company.ownerId || '',
        name: company.ownerName || ownerDoc?.name || ownerDoc?.username || company.ownerId || '',
        username: ownerDoc?.username || '',
        email: ownerDoc?.email || '',
        phone: ownerDoc?.phone || '',
      },
      employeeCount: activeEmployeeCount,
      totalEmployeeRecords: allEmployees.length,
      subscription: subscription || { status: 'none', activePlanCode: null, activePlanName: 'Not Activated' },
      subscriptionHistory: records,
      paymentHistory: transactions.map((t) => ({
        ...t,
        id: t._id.toString(),
        amount: Number(t.totalAmount ?? t.amount ?? 0),
        refundAmount: Number(t.refundAmount || 0),
        paymentDate: t.transactionAt || t.createdAt,
        isRenewal: isTxRenewal(t),
      })),
      employees: filteredEmployees,
    });
  } catch (error) {
    console.error('[SuperAdminPortal] getSuperAdminCompanyDetail error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// Helper: Resolve IST date range from query params (datePreset/year/month/date/startDate/endDate)
function resolveReportingRange(query = {}) {
  const ist = getIstNowParts();
  const preset = String(query.datePreset || '').trim().toLowerCase();

  if (query.date) {
    const parsed = parseDateParam(query.date);
    if (!parsed) throw new Error('Invalid date format. Expected YYYY-MM-DD');
    return {
      start: istDayStartUtc(parsed.y, parsed.m, parsed.d),
      end: istDayEndUtc(parsed.y, parsed.m, parsed.d),
      periodLabel: parsed.raw,
    };
  }

  if (query.startDate || query.endDate) {
    const s = query.startDate ? parseDateParam(query.startDate) : null;
    const e = query.endDate ? parseDateParam(query.endDate) : null;
    if (query.startDate && !s) throw new Error('Invalid startDate format. Expected YYYY-MM-DD');
    if (query.endDate && !e) throw new Error('Invalid endDate format. Expected YYYY-MM-DD');
    const start = s ? istDayStartUtc(s.y, s.m, s.d) : new Date(0);
    const end = e ? istDayEndUtc(e.y, e.m, e.d) : new Date();
    if (start > end) throw new Error('startDate cannot be after endDate');
    return {
      start,
      end,
      periodLabel: `${s?.raw || 'Start'} to ${e?.raw || 'Now'}`,
    };
  }

  if (preset === 'today') {
    return {
      start: istDayStartUtc(ist.year, ist.month, ist.day),
      end: istDayEndUtc(ist.year, ist.month, ist.day),
      periodLabel: `Today (${ist.year}-${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')})`,
    };
  }
  if (preset === 'this_month') {
    const lastDay = new Date(Date.UTC(ist.year, ist.month, 0)).getUTCDate();
    return {
      start: istDayStartUtc(ist.year, ist.month, 1),
      end: istDayEndUtc(ist.year, ist.month, lastDay),
      periodLabel: `${ist.year}-${String(ist.month).padStart(2, '0')}`,
    };
  }
  if (preset === 'prev_month') {
    const pm = ist.month === 1 ? 12 : ist.month - 1;
    const py = ist.month === 1 ? ist.year - 1 : ist.year;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return {
      start: istDayStartUtc(py, pm, 1),
      end: istDayEndUtc(py, pm, lastDay),
      periodLabel: `${py}-${String(pm).padStart(2, '0')}`,
    };
  }
  if (preset === 'this_year') {
    return {
      start: istDayStartUtc(ist.year, 1, 1),
      end: istDayEndUtc(ist.year, 12, 31),
      periodLabel: `Year ${ist.year}`,
    };
  }

  if (query.year) {
    const y = parseInt(String(query.year), 10);
    if (!Number.isFinite(y) || y < 2000 || y > 2100) {
      throw new Error('Invalid year');
    }
    if (query.month && query.month !== 'all') {
      const m = parseInt(String(query.month), 10);
      if (!Number.isFinite(m) || m < 1 || m > 12) {
        throw new Error('Invalid month (1-12)');
      }
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
      return {
        start: istDayStartUtc(y, m, 1),
        end: istDayEndUtc(y, m, lastDay),
        periodLabel: `${monthName} ${y}`,
      };
    }
    return {
      start: istDayStartUtc(y, 1, 1),
      end: istDayEndUtc(y, 12, 31),
      periodLabel: `Year ${y}`,
    };
  }

  return { start: null, end: null, periodLabel: 'All Time' };
}

// 4. PAYMENTS & REVENUE PAGE
export const getSuperAdminPayments = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
    const q = String(req.query.q ?? req.query.search ?? '').trim().toLowerCase();
    const planCode = String(req.query.planCode ?? req.query.plan ?? 'all').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
    const companyIdFilter = String(req.query.companyId || '').trim();

    let range;
    try {
      range = resolveReportingRange(req.query);
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    const [allTxs, companies] = await Promise.all([
      SubscriptionTransaction.find({}).sort({ transactionAt: -1 }).lean(),
      Company.find({}).select('_id ownerId ownerName name').lean(),
    ]);

    const ownerMap = await resolveOwnerNameMap(companies);
    const compInfo = new Map(
      companies.map((c) => [
        c._id.toString(),
        {
          name: c.name,
          ownerName: c.ownerName || ownerMap.get(c.ownerId) || c.ownerId || '',
        },
      ])
    );

    // Deduplicate by transactionId / razorpayPaymentId
    const seenKeys = new Set();
    const dedupedTxs = [];
    for (const tx of allTxs) {
      const key = tx.razorpayPaymentId || tx.transactionId || tx._id.toString();
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      dedupedTxs.push(tx);
    }

    // Global Revenue Summary (excluding failed, pending, unverified, free trial, duplicates)
    const ist = getIstNowParts();
    const fyStartYear = ist.month >= 4 ? ist.year : ist.year - 1;
    const fyStart = istDayStartUtc(fyStartYear, 4, 1);
    const fyEnd = istDayEndUtc(fyStartYear + 1, 3, 31);
    const calYearStart = istDayStartUtc(ist.year, 1, 1);
    const calYearEnd = istDayEndUtc(ist.year, 12, 31);
    const curMonthStart = istDayStartUtc(ist.year, ist.month, 1);
    const curMonthLastDay = new Date(Date.UTC(ist.year, ist.month, 0)).getUTCDate();
    const curMonthEnd = istDayEndUtc(ist.year, ist.month, curMonthLastDay);

    let totalRevenue = 0;
    let financialYearRevenue = 0;
    let calendarYearRevenue = 0;
    let monthlyRevenue = 0;
    let successfulCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let refundedCount = 0;
    let refundedAmount = 0;

    for (const tx of dedupedTxs) {
      const st = String(tx.status || '').toLowerCase();
      if (PENDING_STATUSES.includes(st)) {
        pendingCount++;
        continue;
      }
      if (FAILED_STATUSES.includes(st)) {
        failedCount++;
        continue;
      }
      if (st === 'refunded' || st === 'partially_refunded') {
        refundedCount++;
        refundedAmount += Number(tx.refundAmount || 0);
      }
      if (COLLECTED_STATUSES.includes(st) && tx.planCode !== 'trial') {
        if (st === 'successful' || st === 'captured' || Number(tx.totalAmount || 0) > Number(tx.refundAmount || 0)) {
          if (st === 'successful' || st === 'captured') successfulCount++;
        }
        const net = netCollectedForTx(tx);
        const dt = new Date(tx.transactionAt || tx.createdAt);
        totalRevenue += net;
        if (dt >= fyStart && dt <= fyEnd) financialYearRevenue += net;
        if (dt >= calYearStart && dt <= calYearEnd) calendarYearRevenue += net;
        if (dt >= curMonthStart && dt <= curMonthEnd) monthlyRevenue += net;
      }
    }

    // Apply search, plan, status, company, and date filters
    const mapped = dedupedTxs
      .map((tx) => {
        const cid = tx.companyId ? tx.companyId.toString() : '';
        const info = compInfo.get(cid);
        return {
          id: tx._id.toString(),
          transactionId: tx.transactionId || '',
          razorpayPaymentId: tx.razorpayPaymentId || '',
          razorpayOrderId: tx.razorpayOrderId || '',
          invoiceNumber: tx.invoiceNumber || '',
          companyId: cid,
          companyName: tx.companyNameSnapshot || info?.name || '',
          ownerName: info?.ownerName || '',
          planCode: tx.planCode || '',
          planName: tx.planName || SUBSCRIPTION_PLANS[tx.planCode]?.name || tx.planCode || '',
          amount: Number(tx.totalAmount ?? tx.amount ?? 0),
          refundAmount: Number(tx.refundAmount || 0),
          netAmount: netCollectedForTx(tx),
          paymentDate: tx.transactionAt || tx.createdAt,
          subscriptionStartDate: tx.subscriptionStartDate || null,
          subscriptionExpiryDate: tx.subscriptionExpiryDate || null,
          status: tx.status || 'created',
          paymentMethod: tx.paymentMethod || '',
          isRenewal: isTxRenewal(tx),
          employeeCountAtPurchase: Number(tx.employeeCountAtPurchase || 0),
          signatureVerified: Boolean(tx.signatureVerified),
        };
      })
      .filter((r) => {
        if (companyIdFilter && r.companyId !== companyIdFilter) return false;
        if (planCode !== 'all' && r.planCode !== planCode) return false;
        if (statusFilter !== 'all') {
          if (statusFilter === 'pending' && !PENDING_STATUSES.includes(r.status)) return false;
          else if (statusFilter === 'failed' && !FAILED_STATUSES.includes(r.status)) return false;
          else if (statusFilter === 'successful' && !['successful', 'captured'].includes(r.status)) return false;
          else if (statusFilter === 'refunded' && !['refunded', 'partially_refunded'].includes(r.status)) return false;
          else if (!['pending', 'failed', 'successful', 'refunded'].includes(statusFilter) && r.status !== statusFilter) return false;
        }
        if (range.start && range.end) {
          const dt = new Date(r.paymentDate);
          if (dt < range.start || dt > range.end) return false;
        }
        if (q) {
          const hay = `${r.companyName} ${r.ownerName} ${r.planName} ${r.planCode} ${r.transactionId} ${r.razorpayPaymentId} ${r.invoiceNumber}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    const total = mapped.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paged = mapped.slice((page - 1) * limit, page * limit);

    return res.status(200).json({
      summary: {
        totalRevenue,
        financialYearRevenue,
        calendarYearRevenue,
        monthlyRevenue,
        annualRevenue: calendarYearRevenue,
        successfulCount,
        pendingCount,
        failedCount,
        refundedCount,
        refundedAmount,
      },
      transactions: paged,
      pagination: { page, limit, total, totalPages },
    });
  } catch (error) {
    console.error('[SuperAdminPortal] getSuperAdminPayments error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// Shared period report computation for JSON & Excel Export
async function computePeriodReportData(query = {}) {
  const range = resolveReportingRange(query);
  const q = String(query.q ?? query.search ?? '').trim().toLowerCase();
  const planFilter = String(query.planCode ?? query.plan ?? 'all').trim().toLowerCase();
  const statusFilter = String(query.status || 'all').trim().toLowerCase();

  const txFilter = {};
  if (range.start && range.end) {
    txFilter.transactionAt = { $gte: range.start, $lte: range.end };
  }

  const [txs, companies, activePlans] = await Promise.all([
    SubscriptionTransaction.find(txFilter).sort({ transactionAt: -1 }).lean(),
    Company.find({}).select('_id ownerId ownerName name').lean(),
    getAllActivePlanConfigs(),
  ]);

  const ownerMap = await resolveOwnerNameMap(companies);
  const compInfo = new Map(
    companies.map((c) => [
      c._id.toString(),
      { name: c.name, ownerName: c.ownerName || ownerMap.get(c.ownerId) || c.ownerId || '' },
    ])
  );

  const seenKeys = new Set();
  const rows = [];
  for (const tx of txs) {
    const key = tx.razorpayPaymentId || tx.transactionId || tx._id.toString();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const cid = tx.companyId ? tx.companyId.toString() : '';
    const info = compInfo.get(cid);
    const row = {
      id: tx._id.toString(),
      transactionId: tx.transactionId || '',
      companyId: cid,
      companyName: tx.companyNameSnapshot || info?.name || '',
      ownerName: info?.ownerName || '',
      planCode: tx.planCode || '',
      planName: tx.planName || SUBSCRIPTION_PLANS[tx.planCode]?.name || tx.planCode || '',
      amount: Number(tx.totalAmount ?? tx.amount ?? 0),
      refundAmount: Number(tx.refundAmount || 0),
      netAmount: netCollectedForTx(tx),
      paymentDate: tx.transactionAt || tx.createdAt,
      subscriptionStartDate: tx.subscriptionStartDate || null,
      subscriptionExpiryDate: tx.subscriptionExpiryDate || null,
      status: tx.status || 'created',
      paymentMethod: tx.paymentMethod || '',
      isRenewal: isTxRenewal(tx),
    };

    if (planFilter !== 'all' && row.planCode !== planFilter) continue;
    if (statusFilter !== 'all') {
      if (statusFilter === 'pending' && !PENDING_STATUSES.includes(row.status)) continue;
      if (statusFilter === 'failed' && !FAILED_STATUSES.includes(row.status)) continue;
      if (statusFilter === 'successful' && !['successful', 'captured'].includes(row.status)) continue;
      if (statusFilter === 'refunded' && !['refunded', 'partially_refunded'].includes(row.status)) continue;
    }
    if (q) {
      const hay = `${row.companyName} ${row.ownerName} ${row.planName} ${row.transactionId}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    rows.push(row);
  }

  let totalRevenue = 0;
  let successfulPaymentsCount = 0;
  const purchasingCompanySet = new Set();
  let monthlyRevenue = 0;
  let yearlyRevenue = 0;
  let threeYearRevenue = 0;
  let renewalsCount = 0;
  let newSubscriptionsCount = 0;
  let refundedAmount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  const companyPayments = [];
  const pendingAndFailedRecords = [];

  for (const r of rows) {
    if (PENDING_STATUSES.includes(r.status)) {
      pendingCount++;
      pendingAndFailedRecords.push(r);
      continue;
    }
    if (FAILED_STATUSES.includes(r.status)) {
      failedCount++;
      pendingAndFailedRecords.push(r);
      continue;
    }

    if (COLLECTED_STATUSES.includes(r.status) && r.planCode !== 'trial') {
      if (r.status === 'refunded' || r.status === 'partially_refunded') {
        refundedAmount += r.refundAmount;
      }
      if (r.status === 'successful' || r.status === 'captured') {
        successfulPaymentsCount++;
      }
      if (r.companyId) purchasingCompanySet.add(r.companyId);
      totalRevenue += r.netAmount;
      if (r.planCode === 'monthly') monthlyRevenue += r.netAmount;
      else if (r.planCode === 'yearly') yearlyRevenue += r.netAmount;
      else if (r.planCode === 'three_year') threeYearRevenue += r.netAmount;

      if (r.isRenewal) renewalsCount++;
      else newSubscriptionsCount++;

      companyPayments.push(r);
    }
  }

  return {
    summary: {
      totalRevenue,
      successfulPaymentsCount,
      purchasingCompaniesCount: purchasingCompanySet.size,
      monthlyRevenue,
      yearlyRevenue,
      threeYearRevenue,
      renewalsCount,
      newSubscriptionsCount,
      refundedAmount,
      pendingCount,
      failedCount,
    },
    companyPayments,
    pendingAndFailedRecords,
    allTransactions: rows,
    plans: activePlans,
    periodMeta: {
      periodLabel: range.periodLabel,
      startIso: range.start ? range.start.toISOString() : '',
      endIso: range.end ? range.end.toISOString() : '',
      planCode: planFilter,
      status: statusFilter,
      search: q,
    },
  };
}

// 5. DATE-BASED REPORTS
export const getSuperAdminPeriodReport = async (req, res) => {
  try {
    const report = await computePeriodReportData(req.query);
    return res.status(200).json(report);
  } catch (error) {
    const code = /Invalid|cannot be after/.test(error.message) ? 400 : 500;
    return res.status(code).json({ message: error.message });
  }
};

// 6. EXCEL EXPORT (.xlsx with 5 sheets)
export const exportSuperAdminPeriodReportExcel = async (req, res) => {
  try {
    const report = await computePeriodReportData(req.query);
    const buffer = await buildPeriodReportExcelBuffer({
      summary: report.summary,
      companyPayments: report.companyPayments,
      plans: report.plans,
      transactions: report.allTransactions,
      periodMeta: report.periodMeta,
    });
    const safeLabel = String(report.periodMeta.periodLabel || 'report')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .toLowerCase();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="regen-superadmin-report-${safeLabel}.xlsx"`
    );
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    const code = /Invalid|cannot be after/.test(error.message) ? 400 : 500;
    return res.status(code).json({ message: error.message });
  }
};

// 7. SUBSCRIPTION PLAN MANAGEMENT & PRICING HISTORY
export const getSuperAdminPlans = async (_req, res) => {
  try {
    const [plans, history] = await Promise.all([
      getAllActivePlanConfigs(),
      SubscriptionPlanConfig.find({}).sort({ planCode: 1, version: -1 }).limit(100).lean(),
    ]);
    return res.status(200).json({ plans, history });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const previewSuperAdminPlanPrice = async (req, res) => {
  try {
    const planCode = String(req.query.planCode || 'monthly').trim();
    const active = await getActivePlanConfig(planCode);
    if (!active) return res.status(404).json({ message: 'Plan not found' });

    const baseFee = req.query.baseFee !== undefined ? Number(req.query.baseFee) : Number(active.baseFee || 0);
    const perEmployeeFee =
      req.query.perEmployeeFee !== undefined
        ? Number(req.query.perEmployeeFee)
        : Number(active.perEmployeeFee || 0);
    const employeeCount = Math.max(0, parseInt(String(req.query.employeeCount || '10'), 10) || 0);

    if (!Number.isFinite(baseFee) || baseFee < 0 || !Number.isFinite(perEmployeeFee) || perEmployeeFee < 0) {
      return res.status(400).json({ message: 'Invalid fee values' });
    }

    const employeeCharge = perEmployeeFee > 0 ? employeeCount * perEmployeeFee : 0;
    const totalAmount = baseFee + employeeCharge;
    return res.status(200).json({
      planCode,
      employeeCount,
      baseFee,
      perEmployeeFee,
      employeeCharge,
      totalAmount,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const updateSuperAdminPlan = async (req, res) => {
  try {
    const { planCode } = req.params;
    const { baseFee, perEmployeeFee, durationDays, durationYears, maxEmployees, description, changeReason } =
      req.body || {};

    const updated = await updatePlanConfigVersion({
      planCode,
      baseFee,
      perEmployeeFee,
      durationDays,
      durationYears,
      maxEmployees,
      description,
      actorId: req.user?.userId || 'param',
      actorName: req.user?.name || req.user?.username || 'Super Admin',
      changeReason: changeReason || 'Pricing update from Super Admin Portal',
    });

    const [plans, history] = await Promise.all([
      getAllActivePlanConfigs(),
      SubscriptionPlanConfig.find({}).sort({ planCode: 1, version: -1 }).limit(100).lean(),
    ]);

    return res.status(200).json({
      success: true,
      message: `${updated.name} updated to version ${updated.version}. Active company subscriptions retain their current pricing until expiry.`,
      updatedPlan: updated,
      plans,
      history,
    });
  } catch (error) {
    const code = /Invalid|must be|remain/.test(error.message) ? 400 : 500;
    return res.status(code).json({ message: error.message });
  }
};

// 8. ANALYTICS (Employee Growth from 2027, Monthly Revenue from 2027, Company Categories)
export const getSuperAdminAnalytics = async (req, res) => {
  try {
    const currentIst = getIstNowParts();
    const minYear = 2027;
    const maxYear = Math.max(minYear, currentIst.year);
    const requestedYear = parseInt(String(req.query.year || maxYear), 10);
    const selectedYear = Number.isFinite(requestedYear)
      ? Math.max(minYear, Math.min(2100, requestedYear))
      : maxYear;

    const [companies, users, paidTxs] = await Promise.all([
      Company.find({}).select('_id ownerId category status').lean(),
      User.find({
        companyId: { $ne: null },
        status: { $ne: 'inactive' },
        role: { $nin: ['owner', 'param'] },
      })
        .select('userId companyId joiningDate createdAt')
        .lean(),
      SubscriptionTransaction.find({
        status: { $in: COLLECTED_STATUSES },
        planCode: { $ne: 'trial' },
      })
        .select('transactionId razorpayPaymentId status planCode totalAmount amount refundAmount transactionAt createdAt isUpgrade previousSubscriptionId')
        .lean(),
    ]);

    // A. Deduplicate employees & exclude owners
    const ownerByComp = new Map(companies.map((c) => [c._id.toString(), String(c.ownerId || '').trim().toLowerCase()]));
    const uniqueEmployees = [];
    const seenEmpIds = new Set();

    for (const u of users) {
      const cid = u.companyId ? u.companyId.toString() : '';
      if (!cid) continue;
      const uidLower = String(u.userId || u._id || '').trim().toLowerCase();
      if (!uidLower || ownerByComp.get(cid) === uidLower) continue;
      if (seenEmpIds.has(uidLower)) continue;
      seenEmpIds.add(uidLower);

      const joinDt = u.joiningDate ? new Date(u.joiningDate) : null;
      const effDate = joinDt && !Number.isNaN(joinDt.getTime()) ? joinDt : new Date(u.createdAt || Date.now());
      uniqueEmployees.push(effDate);
    }

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const employeeGrowth = [];
    const yearStartUtc = istDayStartUtc(selectedYear, 1, 1);

    // Baseline employees registered before selectedYear
    let cumulative = uniqueEmployees.filter((d) => d < yearStartUtc).length;
    let prevTotal = cumulative;

    for (let m = 1; m <= 12; m++) {
      const lastDay = new Date(Date.UTC(selectedYear, m, 0)).getUTCDate();
      const mStart = istDayStartUtc(selectedYear, m, 1);
      const mEnd = istDayEndUtc(selectedYear, m, lastDay);
      const newCount = uniqueEmployees.filter((d) => d >= mStart && d <= mEnd).length;
      cumulative += newCount;
      const momGrowthPct =
        prevTotal > 0 ? Number((((cumulative - prevTotal) / prevTotal) * 100).toFixed(1)) : newCount > 0 ? 100 : 0;
      prevTotal = cumulative;

      employeeGrowth.push({
        month: m,
        label: `${monthNames[m - 1]} ${selectedYear}`,
        shortLabel: monthNames[m - 1],
        newEmployees: newCount,
        totalEmployees: cumulative,
        momGrowthPct,
      });
    }

    // B. Revenue Analytics for selectedYear (deduplicated)
    const seenTxKeys = new Set();
    const monthlyRevBuckets = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: `${monthNames[idx]} ${selectedYear}`,
      shortLabel: monthNames[idx],
      revenue: 0,
      newRevenue: 0,
      renewalRevenue: 0,
      transactionsCount: 0,
    }));

    for (const tx of paidTxs) {
      const key = tx.razorpayPaymentId || tx.transactionId || tx._id.toString();
      if (seenTxKeys.has(key)) continue;
      seenTxKeys.add(key);

      const dt = new Date(tx.transactionAt || tx.createdAt);
      const istDt = new Date(dt.getTime() + IST_OFFSET_MS);
      if (istDt.getUTCFullYear() !== selectedYear) continue;

      const mIdx = istDt.getUTCMonth();
      const net = netCollectedForTx(tx);
      monthlyRevBuckets[mIdx].revenue += net;
      monthlyRevBuckets[mIdx].transactionsCount += 1;
      if (isTxRenewal(tx)) monthlyRevBuckets[mIdx].renewalRevenue += net;
      else monthlyRevBuckets[mIdx].newRevenue += net;
    }

    let totalAnnualRevenue = 0;
    let highestMonth = monthlyRevBuckets[0];
    let lowestMonth = monthlyRevBuckets[0];
    for (let i = 0; i < monthlyRevBuckets.length; i++) {
      const b = monthlyRevBuckets[i];
      totalAnnualRevenue += b.revenue;
      const prevRev = i > 0 ? monthlyRevBuckets[i - 1].revenue : 0;
      b.momGrowthPct =
        prevRev > 0 ? Number((((b.revenue - prevRev) / prevRev) * 100).toFixed(1)) : b.revenue > 0 ? 100 : 0;
      if (b.revenue > highestMonth.revenue) highestMonth = b;
      if (b.revenue < lowestMonth.revenue) lowestMonth = b;
    }

    // C. Company Category Analytics (from actual DB category field)
    const catCounts = new Map();
    const eligibleComps = companies.filter((c) => c.status !== 'deleted');
    for (const c of eligibleComps) {
      const cat = String(c.category || '').trim() || 'Uncategorized';
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    }
    const totalCompCount = eligibleComps.length;
    const categoryDistribution = Array.from(catCounts.entries())
      .map(([category, count]) => ({
        category,
        count,
        percentage: totalCompCount > 0 ? Number(((count / totalCompCount) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const availableYears = [];
    for (let y = minYear; y <= Math.max(maxYear, selectedYear); y++) {
      availableYears.push(y);
    }

    return res.status(200).json({
      selectedYear,
      availableYears,
      employeeGrowth,
      revenueAnalytics: {
        months: monthlyRevBuckets,
        totalAnnualRevenue,
        highestMonth: { label: highestMonth.label, revenue: highestMonth.revenue },
        lowestMonth: { label: lowestMonth.label, revenue: lowestMonth.revenue },
      },
      companyCategories: {
        totalCompanies: totalCompCount,
        categories: categoryDistribution,
      },
    });
  } catch (error) {
    console.error('[SuperAdminPortal] getSuperAdminAnalytics error:', error);
    return res.status(500).json({ message: error.message });
  }
};
