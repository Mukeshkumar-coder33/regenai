import ReportClearArchive from '../models/ReportClearArchive.js';
import { isValidIsoDate, normalizeDateOnly } from './reportHelpers.js';

const VALID_CATEGORIES = new Set(['attendance', 'payroll', 'tasks', 'projects', 'sales']);

export const isValidReportCategory = (category) =>
  VALID_CATEGORIES.has(String(category || '').trim().toLowerCase());

/**
 * Resolves a report-clear date window from explicit startDate/endDate or year/month.
 */
export const resolveClearDateRange = ({ startDate, endDate, year, month } = {}) => {
  const s = String(startDate || '').trim();
  const e = String(endDate || '').trim();

  if (s || e) {
    if (!s || !e) {
      return { valid: false, message: 'Both From Date and To Date are required when specifying a custom date range.' };
    }
    if (!isValidIsoDate(s) || !isValidIsoDate(e)) {
      return { valid: false, message: 'Please provide valid calendar dates (YYYY-MM-DD).' };
    }
    if (s > e) {
      return { valid: false, message: `From Date (${s}) cannot be after To Date (${e}).` };
    }
    return {
      valid: true,
      startDate: s,
      endDate: e,
      year: year ? Number(year) : null,
      month: month ? Number(month) : null,
    };
  }

  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) {
    return { valid: false, message: 'Please select a valid Date Range or Year to clear.' };
  }

  if (month !== undefined && month !== null && String(month).trim() !== '' && String(month).toLowerCase() !== 'all') {
    const m = Number(month);
    if (!Number.isInteger(m) || m < 1 || m > 12) {
      return { valid: false, message: 'Please select a valid Month (1-12).' };
    }
    const mm = String(m).padStart(2, '0');
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      valid: true,
      startDate: `${y}-${mm}-01`,
      endDate: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
      year: y,
      month: m,
    };
  }

  return {
    valid: true,
    startDate: `${y}-01-01`,
    endDate: `${y}-12-31`,
    year: y,
    month: null,
  };
};

/**
 * Loads non-destructive cleared report date ranges for a company + report category.
 */
export const getClearedRangesForCompany = async (companyId, category) => {
  if (!companyId || !isValidReportCategory(category)) return [];
  const docs = await ReportClearArchive.find({ companyId, category })
    .select('startDate endDate')
    .lean();
  return docs
    .filter((d) => d.startDate && d.endDate)
    .map((d) => ({ startDate: d.startDate, endDate: d.endDate }));
};

/**
 * Checks whether a YYYY-MM-DD (or ISO timestamp) date falls inside any cleared window.
 */
export const isDateInClearedRanges = (dateInput, clearedRanges = []) => {
  if (!clearedRanges || clearedRanges.length === 0) return false;
  const d = normalizeDateOnly(dateInput);
  if (!d) return false;
  return clearedRanges.some((r) => d >= r.startDate && d <= r.endDate);
};

/**
 * Checks whether a YYYY-MM month falls inside any cleared window.
 */
export const isMonthInClearedRanges = (monthStr, clearedRanges = []) => {
  if (!clearedRanges || clearedRanges.length === 0) return false;
  const m = String(monthStr || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(m)) return false;
  const [y, mo] = m.split('-').map(Number);
  const monthStart = `${m}-01`;
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const monthEnd = `${m}-${String(lastDay).padStart(2, '0')}`;
  return clearedRanges.some((r) => r.startDate <= monthEnd && r.endDate >= monthStart);
};
