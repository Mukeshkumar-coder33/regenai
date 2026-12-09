import Attendance from '../models/Attendance.js';
import Payroll from '../models/Payroll.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import Sales from '../models/Sales.js';
import ReportClearArchive from '../models/ReportClearArchive.js';
import { normalizeDateOnly } from '../utils/reportHelpers.js';
import {
  getClearedRangesForCompany,
  isDateInClearedRanges,
  isMonthInClearedRanges,
  isValidReportCategory,
  resolveClearDateRange,
} from '../utils/reportClearHelper.js';

function assertClearAccess(req, res) {
  const role = String(req.user?.role || '').toLowerCase();
  if (!req.companyId) {
    res.status(400).json({ message: 'Company context is required.' });
    return false;
  }
  if (!['owner', 'admin', 'param'].includes(role)) {
    res.status(403).json({ message: 'Only Company Owners or Administrators can clear report records.' });
    return false;
  }
  return true;
}

async function countNonClearedInRange(companyId, category, startDate, endDate) {
  const existingCleared = await getClearedRangesForCompany(companyId, category);
  const inTarget = (d) => {
    const n = normalizeDateOnly(d);
    if (!n) return false;
    if (n < startDate || n > endDate) return false;
    return !isDateInClearedRanges(n, existingCleared);
  };

  if (category === 'attendance') {
    const docs = await Attendance.find({
      companyId,
      date: { $gte: startDate, $lte: endDate },
    }).select('date').lean();
    return docs.filter((d) => inTarget(d.date)).length;
  }

  if (category === 'payroll') {
    const startMonth = startDate.slice(0, 7);
    const endMonth = endDate.slice(0, 7);
    const [payrolls, txs] = await Promise.all([
      Payroll.find({ companyId, month: { $gte: startMonth, $lte: endMonth } }).select('month').lean(),
      PaymentTransaction.find({ companyId, month: { $gte: startMonth, $lte: endMonth }, status: 'completed' }).select('month paidAt').lean(),
    ]);
    let count = 0;
    for (const p of payrolls) {
      if (!isMonthInClearedRanges(p.month, existingCleared)) count++;
    }
    for (const t of txs) {
      const txDate = normalizeDateOnly(t.paidAt) || `${t.month}-01`;
      if (txDate >= startDate && txDate <= endDate && !isDateInClearedRanges(txDate, existingCleared)) {
        count++;
      }
    }
    return count;
  }

  if (category === 'tasks') {
    const docs = await Task.find({
      companyId,
      isProjectTask: { $ne: true },
      $or: [{ projectId: null }, { projectId: '' }, { projectId: { $exists: false } }],
    }).select('startDate endDate dueDate completedAt createdAt').lean();
    return docs.filter((t) => {
      const refDate = normalizeDateOnly(t.completedAt || t.startDate || t.endDate || t.dueDate || t.createdAt);
      return inTarget(refDate);
    }).length;
  }

  if (category === 'projects') {
    const docs = await Project.find({ companyId }).select('startDate dueDate createdAt').lean();
    return docs.filter((p) => {
      const refDate = normalizeDateOnly(p.startDate || p.dueDate || p.createdAt);
      return inTarget(refDate);
    }).length;
  }

  if (category === 'sales') {
    const docs = await Sales.find({
      companyId,
      salesDate: { $gte: startDate, $lte: endDate },
    }).select('salesDate').lean();
    return docs.filter((s) => inTarget(s.salesDate)).length;
  }

  return 0;
}

/**
 * POST /api/company/reports/clear/preview
 */
export const previewClearCompanyReports = async (req, res) => {
  try {
    if (!assertClearAccess(req, res)) return;
    const category = String(req.body?.category || '').trim().toLowerCase();
    if (!isValidReportCategory(category)) {
      return res.status(400).json({ message: 'Invalid report category. Expected attendance, payroll, tasks, projects, or sales.' });
    }

    const range = resolveClearDateRange(req.body);
    if (!range.valid) {
      return res.status(400).json({ message: range.message });
    }

    const affectedCount = await countNonClearedInRange(
      req.companyId,
      category,
      range.startDate,
      range.endDate
    );

    return res.status(200).json({
      category,
      startDate: range.startDate,
      endDate: range.endDate,
      affectedCount,
      message: affectedCount > 0
        ? `${affectedCount} report record(s) found between ${range.startDate} and ${range.endDate}.`
        : `No active report records found between ${range.startDate} and ${range.endDate}.`,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Failed to preview report clearing.' });
  }
};

/**
 * POST /api/company/reports/clear
 * Non-destructive report archive: excludes cleared date range from report outputs
 * while preserving original Attendance, Payroll, Task, Project, and Sales documents.
 */
export const clearCompanyReports = async (req, res) => {
  try {
    if (!assertClearAccess(req, res)) return;
    const category = String(req.body?.category || '').trim().toLowerCase();
    if (!isValidReportCategory(category)) {
      return res.status(400).json({ message: 'Invalid report category. Expected attendance, payroll, tasks, projects, or sales.' });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ message: 'Explicit confirmation is required before clearing report records.' });
    }

    const range = resolveClearDateRange(req.body);
    if (!range.valid) {
      return res.status(400).json({ message: range.message });
    }

    const affectedCount = await countNonClearedInRange(
      req.companyId,
      category,
      range.startDate,
      range.endDate
    );

    const archive = await ReportClearArchive.create({
      companyId: req.companyId,
      category,
      startDate: range.startDate,
      endDate: range.endDate,
      year: range.year,
      month: range.month,
      affectedCount,
      clearedBy: String(req.user?.userId || req.user?.id || 'owner'),
      clearedByName: String(req.user?.name || req.user?.username || ''),
    });

    return res.status(200).json({
      success: true,
      archiveId: archive._id,
      category,
      startDate: range.startDate,
      endDate: range.endDate,
      affectedCount,
      message: `Cleared ${affectedCount} ${category} report record(s) for ${range.startDate} to ${range.endDate}. Original operational records remain preserved.`,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Failed to clear report records.' });
  }
};
