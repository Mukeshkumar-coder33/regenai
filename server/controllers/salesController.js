import mongoose from 'mongoose';
import Sales from '../models/Sales.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { emitToCompany } from '../socket.js';
import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import { isCompanyAdminRole } from '../middleware/salesAuth.js';
import {
  getCompanyDateParts,
  getMonthName,
  parseMonthYearQuery,
  resolveCompanyStartDate,
  validateSalesPayload,
  buildSalesReportAggregation,
} from '../services/salesService.js';
import {
  buildSalesExcelBuffer,
  buildSalesExportFilename,
} from '../services/salesExcelService.js';
import { notifyCompanyOwnerOfSale } from '../services/salesNotificationService.js';

async function resolveActorProfile(user) {
  const uid = String(user?.userId || '').trim();
  const doc = await User.findOne({ userId: uid }).select('userId name username').lean();
  const displayName = (doc?.name || doc?.username || user?.username || uid).trim();
  return { employeeId: uid, employeeName: displayName };
}

// -----------------------------------------------------------------------------
// EMPLOYEE ENDPOINTS
// -----------------------------------------------------------------------------

export const createSalesEntry = async (req, res) => {
  try {
    const company = req.salesCompany;
    const { employeeId, employeeName } = await resolveActorProfile(req.user);
    if (!employeeId) {
      return res.status(401).json({ message: 'Authenticated employee identity is required' });
    }

    const { valid, errors, clean } = validateSalesPayload(req.body || {});
    if (!valid) {
      return res.status(400).json({ message: errors[0], errors });
    }

    // Idempotency guard: return existing entry if same key was already submitted
    if (clean.idempotencyKey) {
      const existing = await Sales.findOne({
        companyId: company._id,
        employeeId,
        idempotencyKey: clean.idempotencyKey,
      }).lean();
      if (existing) {
        return res.status(200).json({
          entry: { ...existing, id: existing._id.toString() },
          deduplicated: true,
        });
      }
    }

    const created = await Sales.create({
      companyId: company._id,
      employeeId,
      employeeName,
      salesDate: clean.salesDate,
      productName: clean.productName,
      configuration: clean.configuration,
      quantity: clean.quantity,
      price: clean.price ?? 0,
      customerName: clean.customerName,
      customerNumber: clean.customerNumber,
      customerAddress: clean.customerAddress,
      ...(clean.idempotencyKey ? { idempotencyKey: clean.idempotencyKey } : {}),
    });

    const entryObj = { ...created.toObject(), id: created._id.toString() };

    emitToCompany('sales:change', company._id, {
      action: 'created',
      salesId: entryObj.id,
      employeeId,
      salesDate: entryObj.salesDate,
    });

    // Fire isolated FCM + Socket notification to company owner(s) without blocking response
    notifyCompanyOwnerOfSale({
      company,
      salesEntry: created,
      employeeId,
      employeeName,
    }).catch(() => {});

    return res.status(201).json({ entry: entryObj });
  } catch (error) {
    if (error?.code === 11000 && req.body?.idempotencyKey) {
      const existing = await Sales.findOne({
        companyId: req.salesCompanyId,
        employeeId: String(req.user?.userId || '').trim(),
        idempotencyKey: String(req.body.idempotencyKey).trim(),
      }).lean();
      if (existing) {
        return res.status(200).json({
          entry: { ...existing, id: existing._id.toString() },
          deduplicated: true,
        });
      }
    }
    res.status(400).json({ message: error.message });
  }
};

export const updateMySalesEntry = async (req, res) => {
  try {
    const company = req.salesCompany;
    if (company.salesSettings?.allowEmployeeEdit === false && !isCompanyAdminRole(req.user?.role)) {
      return res.status(403).json({ message: 'Editing sales entries is disabled by company policy.' });
    }

    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid sales entry ID' });
    }

    const employeeId = String(req.user?.userId || '').trim();
    const existing = await Sales.findOne({ _id: id, companyId: company._id, employeeId });
    if (!existing) {
      return res.status(404).json({ message: 'Sales entry not found' });
    }

    const { valid, errors, clean } = validateSalesPayload(req.body || {}, { isPartial: true });
    if (!valid) {
      return res.status(400).json({ message: errors[0], errors });
    }

    Object.assign(existing, clean);
    await existing.save();

    const entryObj = { ...existing.toObject(), id: existing._id.toString() };
    emitToCompany('sales:change', company._id, {
      action: 'updated',
      salesId: entryObj.id,
      employeeId,
      salesDate: entryObj.salesDate,
    });

    res.status(200).json({ entry: entryObj });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getMySales = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const current = getCompanyDateParts(tz);
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const employeeId = String(req.user?.userId || '').trim();

    const filter = {
      companyId: company._id,
      employeeId,
      ...(monthQuery.allTime
        ? {}
        : { salesDate: { $gte: monthQuery.startDate, $lte: monthQuery.endDate } }),
    };

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100));

    const [entriesRaw, agg, totalCount] = await Promise.all([
      Sales.find(filter)
        .sort({ salesDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Sales.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalEntries: { $sum: 1 },
            totalProducts: { $sum: '$quantity' },
            totalPrice: { $sum: { $ifNull: ['$price', 0] } },
          },
        },
      ]),
      Sales.countDocuments(filter),
    ]);

    const entries = entriesRaw.map((e) => ({ ...e, id: e._id.toString() }));

    // Group entries by date for calendar / date-based UI
    const groupedMap = new Map();
    for (const entry of entries) {
      if (!groupedMap.has(entry.salesDate)) {
        groupedMap.set(entry.salesDate, {
          salesDate: entry.salesDate,
          totalEntries: 0,
          totalProducts: 0,
          totalPrice: 0,
          entries: [],
        });
      }
      const g = groupedMap.get(entry.salesDate);
      g.totalEntries += 1;
      g.totalProducts += Number(entry.quantity || 0);
      g.totalPrice = Math.round((g.totalPrice + Number(entry.price || 0)) * 100) / 100;
      g.entries.push(entry);
    }

    res.status(200).json({
      month: monthQuery.month,
      monthName: getMonthName(monthQuery.month),
      year: monthQuery.year,
      daysInMonth: monthQuery.daysInMonth,
      todayDate: current.isoDate,
      currentMonth: current.month,
      currentYear: current.year,
      timezone: current.timezone,
      allowEmployeeEdit: company.salesSettings?.allowEmployeeEdit !== false,
      summary: {
        totalEntries: agg[0]?.totalEntries || 0,
        totalProducts: agg[0]?.totalProducts || 0,
        totalPrice: Math.round(Number(agg[0]?.totalPrice || 0) * 100) / 100,
      },
      entries,
      groupedByDate: Array.from(groupedMap.values()),
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getMySalesById = async (req, res) => {
  try {
    const company = req.salesCompany;
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid sales entry ID' });
    }
    const employeeId = String(req.user?.userId || '').trim();
    const doc = await Sales.findOne({ _id: id, companyId: company._id, employeeId }).lean();
    if (!doc) {
      return res.status(404).json({ message: 'Sales entry not found' });
    }
    res.status(200).json({ entry: { ...doc, id: doc._id.toString() } });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// -----------------------------------------------------------------------------
// COMPANY ENDPOINTS (Owner / Admin / SuperAdmin)
// -----------------------------------------------------------------------------

export const getCompanySalesEmployees = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const current = getCompanyDateParts(tz);
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const report = await buildSalesReportAggregation({
      company,
      monthQuery,
      page: 1,
      limit: 1,
      skipPagination: false,
    });

    const totalEmployees = report.employeeSummary.length;
    const pagedEmployees = report.employeeSummary.slice((page - 1) * limit, page * limit);

    res.status(200).json({
      month: monthQuery.month,
      monthName: getMonthName(monthQuery.month),
      year: monthQuery.year,
      daysInMonth: monthQuery.daysInMonth,
      todayDate: current.isoDate,
      timezone: current.timezone,
      summary: report.summary,
      employees: pagedEmployees,
      pagination: {
        page,
        limit,
        total: totalEmployees,
        totalPages: Math.max(1, Math.ceil(totalEmployees / limit)),
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getCompanyEmployeeSalesDetails = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const targetEmployeeId = String(req.params.employeeId || '').trim();
    if (!targetEmployeeId) {
      return res.status(400).json({ message: 'Employee ID is required' });
    }

    const empUser = await User.findOne({
      companyId: company._id,
      userId: targetEmployeeId,
    })
      .select('userId name username role')
      .lean();
    if (!empUser) {
      return res.status(404).json({ message: 'Employee not found in this company' });
    }
    if (empUser.role === 'owner' || targetEmployeeId === company.ownerId) {
      return res.status(400).json({ message: 'Company owner is excluded from employee sales records' });
    }

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100));

    const filter = {
      companyId: company._id,
      employeeId: targetEmployeeId,
      ...(monthQuery.allTime
        ? {}
        : { salesDate: { $gte: monthQuery.startDate, $lte: monthQuery.endDate } }),
    };

    const [entriesRaw, agg, totalCount] = await Promise.all([
      Sales.find(filter)
        .sort({ salesDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Sales.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalEntries: { $sum: 1 },
            totalProducts: { $sum: '$quantity' },
            totalPrice: { $sum: { $ifNull: ['$price', 0] } },
          },
        },
      ]),
      Sales.countDocuments(filter),
    ]);

    const entries = entriesRaw.map((e) => ({
      ...e,
      id: e._id.toString(),
      employeeName: (empUser.name || empUser.username || targetEmployeeId).trim(),
    }));

    const groupedMap = new Map();
    for (const entry of entries) {
      if (!groupedMap.has(entry.salesDate)) {
        groupedMap.set(entry.salesDate, {
          salesDate: entry.salesDate,
          totalEntries: 0,
          totalProducts: 0,
          totalPrice: 0,
          entries: [],
        });
      }
      const g = groupedMap.get(entry.salesDate);
      g.totalEntries += 1;
      g.totalProducts += Number(entry.quantity || 0);
      g.totalPrice = Math.round((g.totalPrice + Number(entry.price || 0)) * 100) / 100;
      g.entries.push(entry);
    }

    res.status(200).json({
      employee: {
        employeeId: empUser.userId,
        employeeName: (empUser.name || empUser.username || empUser.userId).trim(),
      },
      month: monthQuery.month,
      monthName: getMonthName(monthQuery.month),
      year: monthQuery.year,
      summary: {
        totalEntries: agg[0]?.totalEntries || 0,
        totalProducts: agg[0]?.totalProducts || 0,
        totalPrice: Math.round(Number(agg[0]?.totalPrice || 0) * 100) / 100,
      },
      entries,
      groupedByDate: Array.from(groupedMap.values()),
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getCompanySalesSummary = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const current = getCompanyDateParts(tz);
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const report = await buildSalesReportAggregation({
      company,
      monthQuery,
      page: 1,
      limit: 1,
    });

    res.status(200).json({
      month: monthQuery.month,
      monthName: getMonthName(monthQuery.month),
      year: monthQuery.year,
      daysInMonth: monthQuery.daysInMonth,
      todayDate: current.isoDate,
      summary: report.summary,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getCompanySalesReports = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const start = resolveCompanyStartDate(company);

    const report = await buildSalesReportAggregation({
      company,
      monthQuery,
      employeeId: req.query.employeeId || '',
      department: req.query.department || '',
      search: req.query.search || '',
      productName: req.query.productName || '',
      page: req.query.page || 1,
      limit: req.query.limit || 50,
    });

    res.status(200).json({
      period: monthQuery.period || (monthQuery.allTime ? 'all' : monthQuery.fullYear ? 'year' : 'month'),
      startDate: monthQuery.startDate || null,
      endDate: monthQuery.endDate || null,
      allTime: monthQuery.allTime,
      fullYear: Boolean(monthQuery.fullYear),
      month: monthQuery.month,
      monthName: monthQuery.fullYear ? 'All Months' : getMonthName(monthQuery.month),
      year: monthQuery.year,
      companyStartYear: start.year,
      companyStartMonth: start.month,
      ...report,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportCompanySalesExcel = async (req, res) => {
  try {
    const company = req.salesCompany;
    const tz = company.salesSettings?.timezone || 'Asia/Kolkata';
    const monthQuery = parseMonthYearQuery(req.query, tz);
    const requestedEmpId = String(req.query.employeeId || '').trim();

    let employeeLabel = '';
    if (requestedEmpId && requestedEmpId !== 'all') {
      const empDoc = await User.findOne({ companyId: company._id, userId: requestedEmpId })
        .select('userId name username')
        .lean();
      employeeLabel = (empDoc?.name || empDoc?.username || requestedEmpId).trim();
    }

    const report = await buildSalesReportAggregation({
      company,
      monthQuery,
      employeeId: requestedEmpId,
      department: req.query.department || '',
      search: req.query.search || '',
      productName: req.query.productName || '',
      skipPagination: true,
    });

    const periodLabel = monthQuery.allTime
      ? 'All Time'
      : monthQuery.fullYear
        ? `Full Year ${monthQuery.year}`
        : (monthQuery.period === 'day' || monthQuery.period === 'week' || monthQuery.period === 'range')
          ? `${monthQuery.startDate} to ${monthQuery.endDate}`
          : `${getMonthName(monthQuery.month)} ${monthQuery.year}`;

    const buffer = await buildSalesExcelBuffer({
      companyName: company.name,
      periodLabel,
      employeeLabel,
      employeeSummary: report.employeeSummary,
      monthlySummary: report.monthlySummary,
      entries: report.entries,
      summary: report.summary,
    });

    const fileName = buildSalesExportFilename(monthQuery, {
      employeeName: employeeLabel,
      employeeId: requestedEmpId,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// -----------------------------------------------------------------------------
// COMPANY SALES SETTINGS ENDPOINTS (Work even when Sales is disabled)
// -----------------------------------------------------------------------------

export const getCompanySalesSettings = async (req, res) => {
  try {
    const companyId = await resolveCompanyId(req, req.query || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }
    const company = await Company.findById(companyId)
      .select('salesSettings establishmentYear establishmentMonth createdAt')
      .lean();
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    const start = resolveCompanyStartDate(company);
    res.status(200).json({
      enabled: company.salesSettings?.enabled === true,
      allowEmployeeEdit: company.salesSettings?.allowEmployeeEdit !== false,
      timezone: company.salesSettings?.timezone || 'Asia/Kolkata',
      companyStartYear: start.year,
      companyStartMonth: start.month,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateCompanySalesSettings = async (req, res) => {
  try {
    if (!req.user || !isCompanyAdminRole(req.user.role)) {
      return res.status(403).json({
        message: 'Only company owners and administrators can update Sales module settings.',
      });
    }

    const companyId = await resolveCompanyId(req, req.body || {});
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }

    const existing = await Company.findById(companyId).select('salesSettings');
    if (!existing) {
      return res.status(404).json({ message: 'Company not found' });
    }

    const nextEnabled =
      req.body?.enabled !== undefined
        ? Boolean(req.body.enabled)
        : existing.salesSettings?.enabled === true;
    const nextAllowEdit =
      req.body?.allowEmployeeEdit !== undefined
        ? Boolean(req.body.allowEmployeeEdit)
        : existing.salesSettings?.allowEmployeeEdit !== false;
    const nextTimezone =
      typeof req.body?.timezone === 'string' && req.body.timezone.trim()
        ? req.body.timezone.trim()
        : existing.salesSettings?.timezone || 'Asia/Kolkata';

    existing.salesSettings = {
      enabled: nextEnabled,
      allowEmployeeEdit: nextAllowEdit,
      timezone: nextTimezone,
      updatedAt: new Date(),
    };
    await existing.save();

    emitToCompany('sales:settings_updated', existing._id, {
      enabled: nextEnabled,
      allowEmployeeEdit: nextAllowEdit,
      timezone: nextTimezone,
    });

    res.status(200).json({
      message: `Sales module ${nextEnabled ? 'enabled' : 'disabled'} successfully`,
      enabled: nextEnabled,
      allowEmployeeEdit: nextAllowEdit,
      timezone: nextTimezone,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
