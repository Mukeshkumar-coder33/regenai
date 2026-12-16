import WfhRequest from '../models/WfhRequest.js';

export const DEFAULT_COMPANY_TIMEZONE = 'Asia/Kolkata';
export const WFH_ADVANCE_DAYS = 7;

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getCompanyTimezone(company) {
  const tz = company?.salesSettings?.timezone;
  return typeof tz === 'string' && tz.trim() ? tz.trim() : DEFAULT_COMPANY_TIMEZONE;
}

export function getCompanyTodayStr(company, now = new Date()) {
  const tz = getCompanyTimezone(company);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch (_) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_COMPANY_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  }
}

export function isValidYmd(str) {
  if (typeof str !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeYmd(raw) {
  if (!raw) return '';
  const cleaned = String(raw).trim().split('T')[0];
  return isValidYmd(cleaned) ? cleaned : '';
}

export function parseYmdToUtcDayNumber(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function diffCalendarDays(fromYmd, toYmd) {
  return parseYmdToUtcDayNumber(toYmd) - parseYmdToUtcDayNumber(fromYmd);
}

export function addCalendarDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDisplayDate(ymd) {
  if (!isValidYmd(ymd)) return String(ymd || '');
  const [y, m, d] = ymd.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function datesOverlap(startA, endA, startB, endB) {
  return startA <= endB && startB <= endA;
}

export function computeRemainingDays(startDate, endDate, todayYmd) {
  if (!isValidYmd(startDate) || !isValidYmd(endDate) || !isValidYmd(todayYmd)) return 0;
  if (todayYmd > endDate) return 0;
  if (todayYmd < startDate) {
    return diffCalendarDays(startDate, endDate) + 1;
  }
  return diffCalendarDays(todayYmd, endDate) + 1;
}

export function computeDisplayStatus(doc, todayYmd) {
  if (!doc) return 'pending';
  if (doc.status === 'rejected') return 'rejected';
  if (doc.status === 'pending') return 'pending';
  if (doc.status === 'approved') {
    if (todayYmd > doc.endDate) return 'expired';
    const hasPendingExt = Array.isArray(doc.extensionRequests) &&
      doc.extensionRequests.some((ext) => ext.status === 'pending');
    if (hasPendingExt) return 'extension_pending';
    if (doc.startDate <= todayYmd && todayYmd <= doc.endDate) return 'active';
    return 'approved';
  }
  return doc.status;
}

export function getUserIdentifiers(user) {
  if (!user) return [];
  return Array.from(
    new Set(
      [user.userId, user.StaffId, user._id ? String(user._id) : '']
        .map((v) => (v ? String(v).trim() : ''))
        .filter(Boolean)
    )
  );
}

/**
 * Backend source-of-truth check for active approved WFH location exemption.
 * Never trusts client flags. Only exempts non-owner employees whose approved
 * WFH date range includes the current company-local calendar date.
 */
export async function findActiveApprovedWfh({ companyId, user, dateYmd }) {
  if (!companyId || !user || !isValidYmd(dateYmd)) return null;
  const role = String(user.role || '').toLowerCase();
  if (role === 'owner' || role === 'param') return null;

  const ids = getUserIdentifiers(user);
  if (ids.length === 0) return null;

  return WfhRequest.findOne({
    companyId,
    $or: [{ employeeId: { $in: ids } }, { staffId: { $in: ids } }],
    status: 'approved',
    startDate: { $lte: dateYmd },
    endDate: { $gte: dateYmd },
  }).lean();
}
