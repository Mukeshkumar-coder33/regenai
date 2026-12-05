import Company from '../models/Company.js';
import User from '../models/User.js';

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

export function computePeriodEnd(planCode, startDate = new Date()) {
  if (planCode === 'trial') return addDays(startDate, 30);
  if (planCode === 'yearly') return addDays(startDate, 365);
  if (planCode === 'three_year') return addYearsCalendar(startDate, 3);
  if (planCode === 'monthly') return addMonthsCalendar(startDate, 1);
  throw new Error(`Unknown plan code: ${planCode}`);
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
  const plan = SUBSCRIPTION_PLANS[planCode];
  if (!plan) {
    throw new Error(`Invalid subscription plan: ${planCode}`);
  }

  const employeeCount = await getEnrolledEmployeeCount(companyOrId);

  if (plan.code === 'monthly') {
    if (employeeCount < 1) {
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
    const employeeCharge = employeeCount * plan.perEmployeeFee;
    const totalAmount = plan.baseFee + employeeCharge;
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
