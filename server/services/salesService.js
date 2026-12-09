import mongoose from 'mongoose';
import Sales from '../models/Sales.js';
import User from '../models/User.js';
import { getClearedRangesForCompany } from '../utils/reportClearHelper.js';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function getMonthName(monthNum) {
  return MONTH_NAMES[(Number(monthNum) || 1) - 1] || 'January';
}

/**
 * Returns { year, month, day, isoDate, daysInMonth, timezone } in the company's timezone.
 */
export function getCompanyDateParts(timezone = 'Asia/Kolkata', now = new Date()) {
  const tz = timezone && typeof timezone === 'string' ? timezone : 'Asia/Kolkata';
  let parts;
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const formatted = formatter.format(now); // YYYY-MM-DD
    const [y, m, d] = formatted.split('-').map((n) => parseInt(n, 10));
    parts = { year: y, month: m, day: d, isoDate: formatted };
  } catch {
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const pad = (v) => String(v).padStart(2, '0');
    parts = { year: y, month: m, day: d, isoDate: `${y}-${pad(m)}-${pad(d)}` };
  }
  const daysInMonth = new Date(parts.year, parts.month, 0).getDate();
  return { ...parts, daysInMonth, timezone: tz };
}

export function resolveCompanyStartDate(company) {
  let year = Number(company?.establishmentYear);
  let month = Number(company?.establishmentMonth);
  if (Number.isInteger(year) && year >= 1970) {
    if (!Number.isInteger(month) || month < 1 || month > 12) month = 1;
    return { year, month };
  }
  if (company?.createdAt) {
    const dt = new Date(company.createdAt);
    if (!Number.isNaN(dt.getTime())) {
      return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function buildMonthDateRange(year, month) {
  const y = Number(year);
  const m = Number(month);
  const pad = (v) => String(v).padStart(2, '0');
  const daysInMonth = new Date(y, m, 0).getDate();
  return {
    year: y,
    month: m,
    daysInMonth,
    startDate: `${y}-${pad(m)}-01`,
    endDate: `${y}-${pad(m)}-${pad(daysInMonth)}`,
  };
}

export function parseMonthYearQuery(query, companyTimezone = 'Asia/Kolkata') {
  const current = getCompanyDateParts(companyTimezone);
  const rawPeriod = String(query?.period || '').toLowerCase().trim();

  const allTime =
    rawPeriod === 'all' ||
    String(query?.allTime || '').toLowerCase() === 'true' ||
    (String(query?.month || '').toLowerCase() === 'all' && !query?.year);
  if (allTime) {
    return {
      period: 'all',
      allTime: true,
      fullYear: false,
      year: current.year,
      month: current.month,
      daysInMonth: current.daysInMonth,
    };
  }

  if (rawPeriod === 'day') {
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.date || '').trim())
      ? String(query.date).trim()
      : current.isoDate;
    const [y, m] = targetDate.split('-').map(Number);
    return {
      period: 'day',
      allTime: false,
      fullYear: false,
      year: y,
      month: m,
      daysInMonth: 1,
      startDate: targetDate,
      endDate: targetDate,
    };
  }

  if (rawPeriod === 'week') {
    let start = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.startDate || '').trim())
      ? String(query.startDate).trim()
      : null;
    let end = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.endDate || '').trim())
      ? String(query.endDate).trim()
      : null;
    if (!start || !end) {
      const anchorStr = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.date || '').trim())
        ? String(query.date).trim()
        : current.isoDate;
      const [ay, am, ad] = anchorStr.split('-').map(Number);
      const anchorUtc = new Date(Date.UTC(ay, am - 1, ad));
      const day = anchorUtc.getUTCDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const mon = new Date(Date.UTC(ay, am - 1, ad + diffToMon));
      const sun = new Date(Date.UTC(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate() + 6));
      const pad = (v) => String(v).padStart(2, '0');
      start = `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}`;
      end = `${sun.getUTCFullYear()}-${pad(sun.getUTCMonth() + 1)}-${pad(sun.getUTCDate())}`;
    }
    const [y, m] = start.split('-').map(Number);
    return {
      period: 'week',
      allTime: false,
      fullYear: false,
      year: y,
      month: m,
      daysInMonth: 7,
      startDate: start,
      endDate: end,
    };
  }

  if (rawPeriod === 'range') {
    const start = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.startDate || '').trim())
      ? String(query.startDate).trim()
      : `${current.year}-01-01`;
    const end = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.endDate || '').trim())
      ? String(query.endDate).trim()
      : current.isoDate;
    const [y, m] = start.split('-').map(Number);
    return {
      period: 'range',
      allTime: false,
      fullYear: false,
      year: y,
      month: m,
      daysInMonth: current.daysInMonth,
      startDate: start,
      endDate: end,
    };
  }

  let year = query?.year ? parseInt(String(query.year), 10) : current.year;
  if (!Number.isInteger(year) || year < 1970 || year > 2100) year = current.year;

  const isFullYear =
    rawPeriod === 'year' ||
    String(query?.fullYear || '').toLowerCase() === 'true' ||
    (Boolean(query?.year) && String(query?.month || '').toLowerCase() === 'all');
  if (isFullYear) {
    return {
      period: 'year',
      allTime: false,
      fullYear: true,
      year,
      month: 0,
      daysInMonth: 365,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
    };
  }

  let month = query?.month ? parseInt(String(query.month), 10) : current.month;

  // Also support YYYY-MM in query.month
  if (query?.month && /^\d{4}-\d{2}$/.test(String(query.month).trim())) {
    const [yStr, mStr] = String(query.month).trim().split('-');
    year = parseInt(yStr, 10);
    month = parseInt(mStr, 10);
  }

  if (!Number.isInteger(month) || month < 1 || month > 12) month = current.month;

  return { allTime: false, fullYear: false, ...buildMonthDateRange(year, month) };
}

export function validateSalesPayload(body, { isPartial = false } = {}) {
  const errors = [];
  const clean = {};

  if (!isPartial || body.salesDate !== undefined) {
    const rawDate = String(body.salesDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      errors.push('Valid salesDate (YYYY-MM-DD) is required');
    } else {
      const [y, m, d] = rawDate.split('-').map((n) => parseInt(n, 10));
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (
        dt.getUTCFullYear() !== y ||
        dt.getUTCMonth() + 1 !== m ||
        dt.getUTCDate() !== d
      ) {
        errors.push('salesDate is not a valid calendar date');
      } else {
        clean.salesDate = rawDate;
      }
    }
  }

  const requiredStrings = [
    ['productName', 'Product Name'],
    ['configuration', 'Configuration'],
    ['customerName', 'Customer Name'],
    ['customerAddress', 'Customer Address'],
  ];
  for (const [key, label] of requiredStrings) {
    if (!isPartial || body[key] !== undefined) {
      const val = String(body[key] || '').trim();
      if (!val) {
        errors.push(`${label} is required`);
      } else {
        clean[key] = val;
      }
    }
  }

  if (!isPartial || body.customerNumber !== undefined) {
    const rawNum = String(body.customerNumber || '').trim();
    const digits = rawNum.replace(/\D/g, '');
    if (!rawNum) {
      errors.push('Customer Mobile Number is required');
    } else if (!/^[+\d][\d\s()-]{5,24}$/.test(rawNum) || digits.length < 7 || digits.length > 15) {
      errors.push('Please enter a valid Customer Mobile Number (7-15 digits)');
    } else {
      clean.customerNumber = rawNum;
    }
  }

  if (!isPartial || body.quantity !== undefined) {
    const rawQty = body.quantity;
    const qty = typeof rawQty === 'number' ? rawQty : Number(String(rawQty || '').trim());
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1) {
      errors.push('Number of Products must be a positive whole number');
    } else {
      clean.quantity = qty;
    }
  }

  if (body.price !== undefined && body.price !== null && String(body.price).trim() !== '') {
    const rawPrice = body.price;
    const priceNum = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).trim());
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      errors.push('Price must be a valid non-negative number');
    } else {
      clean.price = Math.round(priceNum * 100) / 100;
    }
  } else if (!isPartial) {
    clean.price = 0;
  }

  if (body.idempotencyKey !== undefined && String(body.idempotencyKey).trim()) {
    clean.idempotencyKey = String(body.idempotencyKey).trim().slice(0, 120);
  }

  return { valid: errors.length === 0, errors, clean };
}

export async function getExcludedOwnerIds(company) {
  const excluded = new Set();
  if (company?.ownerId) excluded.add(String(company.ownerId).trim());
  const owners = await User.find({
    companyId: company._id,
    role: 'owner',
  })
    .select('userId')
    .lean();
  for (const o of owners) {
    if (o.userId) excluded.add(String(o.userId).trim());
  }
  return Array.from(excluded);
}

export async function buildSalesReportAggregation({
  company,
  monthQuery,
  employeeId = '',
  department = '',
  search = '',
  productName = '',
  page = 1,
  limit = 50,
  skipPagination = false,
}) {
  const companyObjectId =
    company._id instanceof mongoose.Types.ObjectId
      ? company._id
      : new mongoose.Types.ObjectId(company._id);

  const [excludedOwners, clearedSalesRanges] = await Promise.all([
    getExcludedOwnerIds(company),
    getClearedRangesForCompany(companyObjectId, 'sales'),
  ]);
  const match = {
    companyId: companyObjectId,
    ...(excludedOwners.length > 0 ? { employeeId: { $nin: excludedOwners } } : {}),
    ...(clearedSalesRanges.length > 0
      ? {
          $nor: clearedSalesRanges.map((r) => ({
            salesDate: { $gte: r.startDate, $lte: r.endDate },
          })),
        }
      : {}),
  };

  if (!monthQuery.allTime) {
    match.salesDate = { $gte: monthQuery.startDate, $lte: monthQuery.endDate };
  }
  if (employeeId && String(employeeId).trim() && String(employeeId).trim() !== 'all') {
    const rawEmp = String(employeeId).trim();
    const empLookupQuery = mongoose.isValidObjectId(rawEmp)
      ? { companyId: companyObjectId, $or: [{ userId: rawEmp }, { StaffId: rawEmp }, { _id: rawEmp }] }
      : { companyId: companyObjectId, $or: [{ userId: rawEmp }, { StaffId: rawEmp }] };
    const matchedEmp = await User.findOne(empLookupQuery).select('userId').lean();
    match.employeeId = matchedEmp?.userId || rawEmp;
  }
  if (department && String(department).trim() && String(department).trim().toLowerCase() !== 'all') {
    const deptUsers = await User.find({
      companyId: companyObjectId,
      department: { $regex: `^${String(department).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    })
      .select('userId')
      .lean();
    const deptUserIds = deptUsers.map((u) => u.userId).filter(Boolean);
    if (match.employeeId) {
      if (!deptUserIds.includes(match.employeeId)) {
        match.employeeId = '__NO_MATCH__';
      }
    } else {
      match.employeeId = { $in: deptUserIds, ...(excludedOwners.length > 0 ? { $nin: excludedOwners } : {}) };
    }
  }
  if (productName && String(productName).trim()) {
    const escaped = String(productName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    match.productName = { $regex: escaped, $options: 'i' };
  }
  if (search && String(search).trim()) {
    const escapedSearch = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    match.$or = [
      { productName: { $regex: escapedSearch, $options: 'i' } },
      { configuration: { $regex: escapedSearch, $options: 'i' } },
      { customerName: { $regex: escapedSearch, $options: 'i' } },
      { customerNumber: { $regex: escapedSearch, $options: 'i' } },
      { employeeName: { $regex: escapedSearch, $options: 'i' } },
      { employeeId: { $regex: escapedSearch, $options: 'i' } },
    ];
  }

  const [empAgg, overallAgg, monthlyAgg, totalCount] = await Promise.all([
    Sales.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$employeeId',
          employeeName: { $last: '$employeeName' },
          totalEntries: { $sum: 1 },
          totalProducts: { $sum: '$quantity' },
          totalPrice: { $sum: { $ifNull: ['$price', 0] } },
          lastSalesDate: { $max: '$salesDate' },
        },
      },
      { $sort: { totalProducts: -1, _id: 1 } },
    ]),
    Sales.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalEntries: { $sum: 1 },
          totalProducts: { $sum: '$quantity' },
          totalPrice: { $sum: { $ifNull: ['$price', 0] } },
        },
      },
    ]),
    Sales.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $substrBytes: ['$salesDate', 0, 7] },
          totalEntries: { $sum: 1 },
          totalProducts: { $sum: '$quantity' },
          totalPrice: { $sum: { $ifNull: ['$price', 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Sales.countDocuments(match),
  ]);

  // Enrich employee names from User collection if missing
  const empIds = empAgg.map((e) => e._id);
  const userDocs = empIds.length
    ? await User.find({ companyId: companyObjectId, userId: { $in: empIds } })
        .select('userId name username')
        .lean()
    : [];
  const userNameMap = new Map(
    userDocs.map((u) => [u.userId, (u.name || u.username || u.userId).trim()])
  );

  const employeeSummary = empAgg.map((row) => ({
    employeeId: row._id,
    employeeName: userNameMap.get(row._id) || row.employeeName || row._id,
    totalEntries: row.totalEntries,
    totalProducts: row.totalProducts,
    totalPrice: Math.round(Number(row.totalPrice || 0) * 100) / 100,
    lastSalesDate: row.lastSalesDate || null,
  }));

  const safePage = Math.max(1, parseInt(String(page), 10) || 1);
  const safeLimit = Math.min(200, Math.max(1, parseInt(String(limit), 10) || 50));

  let entriesQuery = Sales.find(match).sort(
    skipPagination
      ? { salesDate: 1, employeeName: 1, createdAt: 1 }
      : { salesDate: -1, createdAt: -1 }
  );
  if (!skipPagination) {
    entriesQuery = entriesQuery.skip((safePage - 1) * safeLimit).limit(safeLimit);
  }
  const rawEntries = await entriesQuery.lean();
  const entries = rawEntries.map((e) => ({
    ...e,
    id: e._id.toString(),
    employeeName: userNameMap.get(e.employeeId) || e.employeeName || e.employeeId,
  }));

  const monthlySummary = monthlyAgg.map((m) => {
    const ym = String(m._id || '');
    const [yPart, mPart] = ym.split('-');
    const yNum = parseInt(yPart, 10) || 0;
    const mNum = parseInt(mPart, 10) || 1;
    return {
      yearMonth: ym,
      year: yNum,
      month: mNum,
      monthLabel: `${getMonthName(mNum)} ${yNum}`,
      totalEntries: m.totalEntries,
      totalProducts: m.totalProducts,
      totalPrice: Math.round(Number(m.totalPrice || 0) * 100) / 100,
    };
  });

  const summary = {
    totalEmployees: employeeSummary.length,
    totalEntries: overallAgg[0]?.totalEntries || 0,
    totalProducts: overallAgg[0]?.totalProducts || 0,
    totalPrice: Math.round(Number(overallAgg[0]?.totalPrice || 0) * 100) / 100,
  };

  return {
    summary,
    employeeSummary,
    monthlySummary,
    entries,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / safeLimit)),
    },
  };
}
