import User from '../models/User.js';
import ExcelJS from 'exceljs';

const WEEKDAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export const COMPANY_TIMEZONE = 'Asia/Kolkata';

export const pad2 = (n) => String(n).padStart(2, '0');

export const formatDateInTz = (date = new Date(), tz = COMPANY_TIMEZONE) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || COMPANY_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }
};

export const getTodayDateStr = (tz = COMPANY_TIMEZONE) => {
  return formatDateInTz(new Date(), tz);
};

export const getCurrentMonthStr = (tz = COMPANY_TIMEZONE) => {
  return formatDateInTz(new Date(), tz).slice(0, 7);
};

/**
 * Enforces strict tenant isolation and Company Admin role authorization
 * for company-wide historical report endpoints.
 */
export const assertCompanyReportAccess = (req, res) => {
  if (!req.companyId) {
    res.status(400).json({ message: 'Company context required' });
    return false;
  }
  const rawRole = req.user?.role;
  const role = typeof rawRole === 'object'
    ? Object.keys(rawRole)[0]
    : String(rawRole || '').toLowerCase().trim();
  if (!['owner', 'admin', 'param'].includes(role)) {
    res.status(403).json({ message: 'Company Administrator access required for company reports' });
    return false;
  }
  return true;
};

/**
 * Resolves a report date window supporting:
 * all | range | day | week | month | year
 */
export const resolveReportWindow = (query = {}, earliestDate = null) => {
  const now = new Date();
  const todayStr = getTodayDateStr();
  const rawPeriod = String(query.period || 'month').toLowerCase().trim();

  if (rawPeriod === 'all') {
    const start = earliestDate || null;
    return {
      period: 'all',
      periodLabel: start ? `All History (${start} to ${todayStr})` : 'All History',
      startDate: start,
      endDate: todayStr,
      monthPrefix: null,
      yearPrefix: null,
    };
  }

  if (rawPeriod === 'range') {
    const start = /^\d{4}-\d{2}-\d{2}$/.test(String(query.startDate || '').trim())
      ? String(query.startDate).trim()
      : (earliestDate || null);
    const end = /^\d{4}-\d{2}-\d{2}$/.test(String(query.endDate || '').trim())
      ? String(query.endDate).trim()
      : todayStr;
    return {
      period: 'range',
      periodLabel: start ? `${start} to ${end}` : `Up to ${end}`,
      startDate: start,
      endDate: end,
      monthPrefix: null,
      yearPrefix: null,
    };
  }

  if (rawPeriod === 'day') {
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(query.date || '').trim())
      ? String(query.date).trim()
      : todayStr;
    return {
      period: 'day',
      periodLabel: `Day (${targetDate})`,
      startDate: targetDate,
      endDate: targetDate,
      monthPrefix: null,
      yearPrefix: null,
    };
  }

  if (rawPeriod === 'week') {
    let start = /^\d{4}-\d{2}-\d{2}$/.test(String(query.startDate || '').trim())
      ? String(query.startDate).trim()
      : null;
    let end = /^\d{4}-\d{2}-\d{2}$/.test(String(query.endDate || '').trim())
      ? String(query.endDate).trim()
      : null;
    if (!start || !end) {
      const anchorStr = /^\d{4}-\d{2}-\d{2}$/.test(String(query.date || '').trim())
        ? String(query.date).trim()
        : todayStr;
      const [ay, am, ad] = anchorStr.split('-').map(Number);
      const anchorUtc = new Date(Date.UTC(ay, am - 1, ad));
      const day = anchorUtc.getUTCDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const mon = new Date(Date.UTC(ay, am - 1, ad + diffToMon));
      const sun = new Date(Date.UTC(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate() + 6));
      start = `${mon.getUTCFullYear()}-${pad2(mon.getUTCMonth() + 1)}-${pad2(mon.getUTCDate())}`;
      end = `${sun.getUTCFullYear()}-${pad2(sun.getUTCMonth() + 1)}-${pad2(sun.getUTCDate())}`;
    }
    return {
      period: 'week',
      periodLabel: `Week (${start} to ${end})`,
      startDate: start,
      endDate: end,
      monthPrefix: null,
      yearPrefix: null,
    };
  }

  if (rawPeriod === 'year') {
    const targetYear = /^\d{4}$/.test(String(query.year || '').trim())
      ? String(query.year).trim()
      : todayStr.slice(0, 4);
    return {
      period: 'year',
      periodLabel: `Year (${targetYear})`,
      startDate: `${targetYear}-01-01`,
      endDate: `${targetYear}-12-31`,
      monthPrefix: null,
      yearPrefix: targetYear,
    };
  }

  // Default: 'month'
  const targetMonth = /^\d{4}-\d{2}$/.test(String(query.month || '').trim())
    ? String(query.month).trim()
    : getCurrentMonthStr();
  const [yStr, mStr] = targetMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    period: 'month',
    periodLabel: `Month (${targetMonth})`,
    startDate: `${targetMonth}-01`,
    endDate: `${targetMonth}-${pad2(lastDay)}`,
    monthPrefix: targetMonth,
    yearPrefix: yStr,
  };
};

/**
 * Checks whether a YYYY-MM-DD date falls inside the resolved window.
 */
export const isDateInWindow = (dateStr, window) => {
  if (!dateStr) return window.period === 'all';
  const normalized = String(dateStr).slice(0, 10);
  if (window.startDate && normalized < window.startDate) return false;
  if (window.endDate && normalized > window.endDate) return false;
  return true;
};

/**
 * Extracts weekday, YYYY-MM month, and YYYY year from an ISO date string.
 */
export const parseDateBreakdown = (dateStr) => {
  const s = String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return { date: s, weekday: '', month: '', year: '' };
  }
  const [y, m, dNum] = s.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, dNum));
  const weekday = !isNaN(d.getTime()) ? WEEKDAY_NAMES[d.getUTCDay()] : '';
  return {
    date: s,
    weekday,
    month: s.slice(0, 7),
    year: s.slice(0, 4),
  };
};

/**
 * Normalizes employee joining date into YYYY-MM-DD (Asia/Kolkata) when valid.
 */
export const normalizeDateOnly = (rawDate) => {
  if (!rawDate) return '';
  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    return formatDateInTz(rawDate);
  }
  const s = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return formatDateInTz(parsed);
  }
  return '';
};

/**
 * Builds complete company user lookup (including inactive/former employees)
 * so historical records are never lost when someone leaves the company.
 */
export const buildCompanyUserLookup = async (companyId) => {
  const users = await User.find({ companyId })
    .select('userId StaffId name username email phone department designation role status salary joiningDate deactivatedAt createdAt updatedAt')
    .lean();

  const exactMap = new Map();
  const lowerMap = new Map();
  const staffUsers = [];

  for (const u of users) {
    const keys = [
      u.userId,
      u.StaffId,
      String(u._id),
      u.username,
      u.name,
    ].filter(Boolean);

    for (const k of keys) {
      const s = String(k).trim();
      if (!exactMap.has(s)) exactMap.set(s, u);
      const low = s.toLowerCase();
      if (!lowerMap.has(low)) lowerMap.set(low, u);
    }

    if (['staff', 'employee', 'intern', 'freelancer', 'admin'].includes(String(u.role || '').toLowerCase())) {
      staffUsers.push(u);
    }
  }

  const resolveUser = (identifier, fallbackName = '') => {
    const key = identifier ? String(identifier).trim() : '';
    const found = (key && (exactMap.get(key) || lowerMap.get(key.toLowerCase()))) ||
      (fallbackName && lowerMap.get(String(fallbackName).trim().toLowerCase())) ||
      null;

    if (found) {
      return {
        user: found,
        userId: found.userId || String(found._id),
        staffId: found.StaffId || found.userId || String(found._id),
        name: found.name || found.username || found.userId || fallbackName || 'Employee',
        department: found.department || 'General',
        designation: found.designation || 'Staff',
        joiningDate: normalizeDateOnly(found.joiningDate || found.createdAt),
        deactivatedAt: found.deactivatedAt ? normalizeDateOnly(found.deactivatedAt) : '',
        employeeStatus: found.status || 'active',
        role: found.role || 'staff',
        salary: Number(found.salary) || 0,
      };
    }

    return {
      user: null,
      userId: key || fallbackName || 'former_employee',
      staffId: key || '--',
      name: fallbackName || key || 'Former Employee',
      department: 'General',
      designation: 'Former Staff',
      joiningDate: '',
      employeeStatus: 'former',
      role: 'staff',
      salary: 0,
    };
  };

  const employeeOptions = staffUsers
    .map((u) => ({
      userId: u.userId || String(u._id),
      staffId: u.StaffId || u.userId || String(u._id),
      name: u.name || u.username || u.userId,
      department: u.department || 'General',
      designation: u.designation || 'Staff',
      joiningDate: normalizeDateOnly(u.joiningDate || u.createdAt),
      status: u.status || 'active',
    }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const departmentSet = new Set(employeeOptions.map((e) => e.department).filter(Boolean));
  const departments = Array.from(departmentSet).sort((a, b) => a.localeCompare(b));

  return {
    allUsers: users,
    staffUsers,
    resolveUser,
    employeeOptions,
    departments,
  };
};

export const matchesEmployeeFilter = (resolvedMeta, queryEmployeeId) => {
  if (!queryEmployeeId || queryEmployeeId === 'all') return true;
  const target = String(queryEmployeeId).trim().toLowerCase();
  const candidates = [
    resolvedMeta.userId,
    resolvedMeta.staffId,
    resolvedMeta.user?._id ? String(resolvedMeta.user._id) : null,
    resolvedMeta.user?.username,
  ].filter(Boolean);
  return candidates.some((c) => String(c).trim().toLowerCase() === target);
};

/**
 * Slices items cleanly when `limit` is provided (preserves full list when omitted or `limit=all`).
 */
export const paginateItems = (items, query = {}) => {
  const total = items.length;
  const rawLimit = String(query.limit || '').trim().toLowerCase();
  if (!rawLimit || rawLimit === 'all') {
    return {
      items,
      pagination: {
        page: 1,
        limit: total || 1,
        total,
        totalPages: 1,
        hasMore: false,
      },
    };
  }

  const limit = Math.max(1, Math.min(500, parseInt(rawLimit, 10) || 25));
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, parseInt(String(query.page || '1'), 10) || 1));
  const start = (page - 1) * limit;
  const sliced = items.slice(start, start + limit);

  return {
    items: sliced,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: page < totalPages,
    },
  };
};

export const escapeCsvCell = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
};

export const buildCsvDocument = (commentLines, headers, rows) => {
  return [
    ...commentLines,
    '',
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
};

/**
 * Strict calendar date validation (rejects impossible dates like 2025-02-30).
 */
export const isValidIsoDate = (raw) => {
  const s = String(raw || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map((n) => parseInt(n, 10));
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
};

/**
 * Validates report date query parameters and range ordering.
 */
export const validateReportDates = (query = {}) => {
  const fields = ['date', 'startDate', 'endDate', 'assignedDate', 'dueDate'];
  for (const field of fields) {
    const val = query[field];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      const s = String(val).trim();
      if (!isValidIsoDate(s)) {
        return { valid: false, message: `Invalid ${field}: "${s}". Please provide a valid calendar date (YYYY-MM-DD).` };
      }
    }
  }
  const sDate = String(query.startDate || '').trim();
  const eDate = String(query.endDate || '').trim();
  if (sDate && eDate && sDate > eDate) {
    return { valid: false, message: `Invalid date range: startDate (${sDate}) cannot be after endDate (${eDate}).` };
  }
  return { valid: true };
};

/**
 * Checks whether an employee existed / was eligible in the company on a given YYYY-MM-DD date.
 */
export const isEmployeeEligibleOnDate = (emp, dateStr) => {
  if (!emp || !dateStr) return true;
  if (emp.joiningDate && dateStr < emp.joiningDate) return false;
  if (emp.deactivatedAt && dateStr > emp.deactivatedAt) return false;
  return true;
};

/**
 * Generates a formatted native .xlsx Workbook Buffer via ExcelJS.
 */
export const buildExcelWorkbookBuffer = async ({
  sheetName = 'Report',
  title = 'ReGen Report',
  subtitle = '',
  columns = [],
  rows = [],
}) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ReGen Workforce Management';
  workbook.created = new Date();

  const safeSheet = String(sheetName || 'Report').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Report';
  const sheet = workbook.addWorksheet(safeSheet, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const colCount = Math.max(1, columns.length);

  // Title Row
  const titleRow = sheet.addRow([title]);
  titleRow.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF14532D' } };
  titleRow.height = 24;
  if (colCount > 1) sheet.mergeCells(1, 1, 1, colCount);

  // Subtitle Row
  const subRow = sheet.addRow([subtitle || `Generated on ${new Date().toLocaleString()}`]);
  subRow.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  subRow.height = 18;
  if (colCount > 1) sheet.mergeCells(2, 1, 2, colCount);

  // Spacer Row
  sheet.addRow([]);

  // Header Row (Row 4)
  const headerRow = sheet.addRow(columns);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FF14532D' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  // Data Rows
  rows.forEach((r, idx) => {
    const normalized = Array.isArray(r) ? r : columns.map((_, i) => r?.[i] ?? '');
    const dataRow = sheet.addRow(normalized);
    dataRow.height = 19;
    const isAlt = idx % 2 === 1;
    dataRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      if (isAlt) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Auto-fit column widths
  for (let c = 1; c <= colCount; c++) {
    let maxLen = String(columns[c - 1] || '').length;
    for (const r of rows) {
      const val = Array.isArray(r) ? r[c - 1] : '';
      const len = String(val ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    sheet.getColumn(c).width = Math.min(44, Math.max(12, maxLen + 4));
  }

  if (rows.length > 0 && colCount > 0) {
    sheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + rows.length, column: colCount },
    };
  }

  return await workbook.xlsx.writeBuffer();
};
