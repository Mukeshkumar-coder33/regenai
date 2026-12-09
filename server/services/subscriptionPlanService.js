import Company from '../models/Company.js';
import User from '../models/User.js';
import SubscriptionPlanConfig from '../models/SubscriptionPlanConfig.js';
import SubscriptionAuditLog from '../models/SubscriptionAuditLog.js';

export const SUBSCRIPTION_PLANS = {
  trial: {
    code: 'trial',
    name: 'Free Trial',
    planType: 'free_trial',
    baseFee: 0,
    perEmployeeFee: 0,
    durationDays: 30,
    durationLabel: '30 Days',
    unlimitedEmployees: true,
    isFree: true,
    description: 'Full access to all ReGen modules for 30 days. One-time per company.',
  },
  monthly: {
    code: 'monthly',
    name: 'Monthly Plan',
    planType: 'recurring_monthly',
    baseFee: 1000,
    perEmployeeFee: 30,
    minEmployees: 1,
    durationLabel: '1 Month (Billing Cycle)',
    unlimitedEmployees: false,
    isFree: false,
    description: '₹1,000 base fee + ₹30 per enrolled employee per month (minimum 1 employee).',
  },
  yearly: {
    code: 'yearly',
    name: 'Yearly Plan',
    planType: 'fixed_yearly',
    baseFee: 20000,
    perEmployeeFee: 0,
    durationDays: 365,
    durationLabel: '365 Days',
    unlimitedEmployees: true,
    isFree: false,
    description: '₹20,000 for 365 days with unlimited employees and all ReGen modules.',
  },
  three_year: {
    code: 'three_year',
    name: 'Three-Year Plan',
    planType: 'fixed_three_year',
    baseFee: 60000,
    perEmployeeFee: 0,
    durationYears: 3,
    durationLabel: '3 Years',
    unlimitedEmployees: true,
    isFree: false,
    description: '₹60,000 for 3 calendar years with unlimited employees and all ReGen modules.',
  },
};

export function addDays(date, days) {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d;
}

/**
 * Calendar-date arithmetic for multi-year plans (handles leap years accurately).
 * E.g. 2024-02-29 + 3 years -> 2027-02-28 (clamped to last day of Feb).
 */
export function addYearsCalendar(date, years) {
  const y = date.getUTCFullYear() + Number(years);
  const m = date.getUTCMonth();
  const day = date.getUTCDate();
  const maxDayInTargetMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);
  return new Date(
    Date.UTC(
      y,
      m,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function addMonthsCalendar(date, months = 1) {
  const totalMonths = date.getUTCFullYear() * 12 + date.getUTCMonth() + Number(months);
  const y = Math.floor(totalMonths / 12);
  const m = totalMonths % 12;
  const day = date.getUTCDate();
  const maxDayInTargetMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);
  return new Date(
    Date.UTC(
      y,
      m,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function computePeriodEnd(planCode, startDate = new Date(), planConfig = null) {
  if (planCode === 'trial') {
    const days = Number(planConfig?.durationDays || SUBSCRIPTION_PLANS.trial.durationDays || 30);
    return addDays(startDate, days);
  }
  if (planCode === 'yearly') {
    const days = Number(planConfig?.durationDays || SUBSCRIPTION_PLANS.yearly.durationDays || 365);
    return addDays(startDate, days);
  }
  if (planCode === 'three_year') {
    const years = Number(planConfig?.durationYears || SUBSCRIPTION_PLANS.three_year.durationYears || 3);
    return addYearsCalendar(startDate, years);
  }
  if (planCode === 'monthly') return addMonthsCalendar(startDate, 1);
  throw new Error(`Unknown plan code: ${planCode}`);
}

export async function ensureDefaultPlanConfigs() {
  const codes = Object.keys(SUBSCRIPTION_PLANS);
  for (const code of codes) {
    const existing = await SubscriptionPlanConfig.findOne({ planCode: code, isActive: true }).lean();
    if (!existing) {
      const def = SUBSCRIPTION_PLANS[code];
      await SubscriptionPlanConfig.create({
        planCode: def.code,
        version: 1,
        name: def.name,
        planType: def.planType,
        baseFee: def.baseFee,
        perEmployeeFee: def.perEmployeeFee,
        durationDays: def.durationDays || null,
        durationYears: def.durationYears || null,
        durationLabel: def.durationLabel,
        minEmployees: def.minEmployees || 0,
        maxEmployees: null,
        unlimitedEmployees: def.unlimitedEmployees !== false,
        isFree: Boolean(def.isFree),
        description: def.description,
        isActive: true,
        effectiveFrom: new Date(),
        updatedBy: 'system',
        updatedByName: 'System Default',
        changeReason: 'Initial default plan configuration',
      });
    }
  }
}

export async function getActivePlanConfig(planCode) {
  const def = SUBSCRIPTION_PLANS[planCode];
  if (!def) return null;
  await ensureDefaultPlanConfigs();
  const cfg = await SubscriptionPlanConfig.findOne({ planCode, isActive: true })
    .sort({ version: -1 })
    .lean();
  if (!cfg) return { ...def, code: def.code, version: 1 };
  return {
    ...def,
    ...cfg,
    code: cfg.planCode,
  };
}

export async function getAllActivePlanConfigs() {
  await ensureDefaultPlanConfigs();
  const configs = await SubscriptionPlanConfig.find({ isActive: true })
    .sort({ version: -1 })
    .lean();
  const byCode = new Map();
  for (const c of configs) {
    if (!byCode.has(c.planCode)) byCode.set(c.planCode, c);
  }
  return ['trial', 'monthly', 'yearly', 'three_year'].map((code) => {
    const def = SUBSCRIPTION_PLANS[code];
    const cfg = byCode.get(code);
    return cfg ? { ...def, ...cfg, code } : { ...def, version: 1 };
  });
}

export async function updatePlanConfigVersion({
  planCode,
  baseFee,
  perEmployeeFee,
  durationDays,
  durationYears,
  maxEmployees,
  description,
  actorId,
  actorName,
  changeReason,
}) {
  const def = SUBSCRIPTION_PLANS[planCode];
  if (!def) throw new Error(`Invalid subscription plan: ${planCode}`);
  await ensureDefaultPlanConfigs();

  const current = await SubscriptionPlanConfig.findOne({ planCode, isActive: true }).sort({ version: -1 });
  const prevBase = Number(current?.baseFee ?? def.baseFee ?? 0);
  const prevPerEmp = Number(current?.perEmployeeFee ?? def.perEmployeeFee ?? 0);

  const nextBase = baseFee !== undefined && baseFee !== null ? Number(baseFee) : prevBase;
  const nextPerEmp = perEmployeeFee !== undefined && perEmployeeFee !== null ? Number(perEmployeeFee) : prevPerEmp;
  if (!Number.isFinite(nextBase) || nextBase < 0) {
    throw new Error('Base fee must be a valid non-negative number');
  }
  if (!Number.isFinite(nextPerEmp) || nextPerEmp < 0) {
    throw new Error('Per-employee fee must be a valid non-negative number');
  }
  if (planCode === 'trial' && (nextBase !== 0 || nextPerEmp !== 0)) {
    throw new Error('Free Trial plan pricing must remain ₹0');
  }

  const nextDays =
    durationDays !== undefined && durationDays !== null && durationDays !== ''
      ? Math.max(1, Math.round(Number(durationDays)))
      : (current?.durationDays ?? def.durationDays ?? null);
  const nextYears =
    durationYears !== undefined && durationYears !== null && durationYears !== ''
      ? Math.max(1, Math.round(Number(durationYears)))
      : (current?.durationYears ?? def.durationYears ?? null);
  const nextMaxEmp =
    maxEmployees === null || maxEmployees === ''
      ? null
      : maxEmployees !== undefined
      ? Math.max(1, Math.round(Number(maxEmployees)))
      : (current?.maxEmployees ?? null);

  let nextDurationLabel = current?.durationLabel || def.durationLabel;
  if (planCode === 'trial' && nextDays) nextDurationLabel = `${nextDays} Days`;
  if (planCode === 'yearly' && nextDays) nextDurationLabel = `${nextDays} Days`;
  if (planCode === 'three_year' && nextYears) nextDurationLabel = `${nextYears} Years`;

  const nextVersion = Number(current?.version || 0) + 1;
  if (current) {
    await SubscriptionPlanConfig.updateMany({ planCode, isActive: true }, { $set: { isActive: false } });
  }

  const created = await SubscriptionPlanConfig.create({
    planCode,
    version: nextVersion,
    name: current?.name || def.name,
    planType: def.planType,
    baseFee: nextBase,
    perEmployeeFee: nextPerEmp,
    durationDays: nextDays,
    durationYears: nextYears,
    durationLabel: nextDurationLabel,
    minEmployees: def.minEmployees || 0,
    maxEmployees: nextMaxEmp,
    unlimitedEmployees: nextMaxEmp == null ? (def.unlimitedEmployees !== false) : false,
    isFree: Boolean(def.isFree),
    description: description !== undefined ? String(description) : (current?.description || def.description),
    isActive: true,
    effectiveFrom: new Date(),
    updatedBy: String(actorId || 'param'),
    updatedByName: String(actorName || actorId || 'Super Admin'),
    changeReason: String(changeReason || 'Super Admin pricing update'),
    previousVersionId: current?._id || null,
  });

  await SubscriptionAuditLog.create({
    actorId: String(actorId || 'param'),
    actorRole: 'param',
    action: 'PLAN_PRICING_UPDATED',
    targetType: 'SubscriptionPlanConfig',
    targetId: created._id.toString(),
    details: {
      planCode,
      previousVersion: current?.version || 0,
      newVersion: nextVersion,
      previousBaseFee: prevBase,
      newBaseFee: nextBase,
      previousPerEmployeeFee: prevPerEmp,
      newPerEmployeeFee: nextPerEmp,
      durationDays: nextDays,
      durationYears: nextYears,
      maxEmployees: nextMaxEmp,
      changeReason: created.changeReason,
    },
  });

  return created.toObject();
}

/**
 * Authoritative enrolled employee count from MongoDB, excluding company owner(s) and inactive staff.
 */
export async function getEnrolledEmployeeCount(companyOrId) {
  const company =
    typeof companyOrId === 'object' && companyOrId?._id
      ? companyOrId
      : await Company.findById(companyOrId).select('_id ownerId').lean();
  if (!company?._id) return 0;

  const ownerIds = new Set();
  if (company.ownerId) ownerIds.add(String(company.ownerId).trim());

  const query = {
    companyId: company._id,
    status: { $ne: 'inactive' },
    role: { $nin: ['owner', 'param'] },
    ...(ownerIds.size > 0 ? { userId: { $nin: Array.from(ownerIds) } } : {}),
  };

  return User.countDocuments(query);
}

export async function calculatePlanPricing(planCode, companyOrId) {
  const plan = await getActivePlanConfig(planCode);
  if (!plan) {
    throw new Error(`Invalid subscription plan: ${planCode}`);
  }

  const employeeCount = await getEnrolledEmployeeCount(companyOrId);

  if (plan.code === 'monthly' || Number(plan.perEmployeeFee || 0) > 0) {
    if (plan.code === 'monthly' && employeeCount < 1) {
      return {
        plan,
        employeeCount,
        baseFee: plan.baseFee,
        perEmployeeFee: plan.perEmployeeFee,
        employeeCharge: 0,
        totalAmount: plan.baseFee,
        eligible: false,
        ineligibleReason: 'At least 1 enrolled active employee (excluding company owner) is required for the Monthly Plan.',
      };
    }
    const employeeCharge = employeeCount * Number(plan.perEmployeeFee || 0);
    const totalAmount = Number(plan.baseFee || 0) + employeeCharge;
    return {
      plan,
      employeeCount,
      baseFee: plan.baseFee,
      perEmployeeFee: plan.perEmployeeFee,
      employeeCharge,
      totalAmount,
      eligible: true,
      ineligibleReason: null,
    };
  }

  return {
    plan,
    employeeCount,
    baseFee: plan.baseFee,
    perEmployeeFee: 0,
    employeeCharge: 0,
    totalAmount: plan.baseFee,
    eligible: true,
    ineligibleReason: null,
  };
}
