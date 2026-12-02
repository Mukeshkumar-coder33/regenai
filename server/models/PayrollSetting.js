import mongoose from 'mongoose';

const payrollSettingSchema = new mongoose.Schema({
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true,
    unique: true,
    index: true,
  },
  checkInTime: {
    type: String,
    default: '09:30',
    trim: true,
  },
  checkOutTime: {
    type: String,
    default: '18:30',
    trim: true,
  },
  workingHoursPerDay: {
    type: Number,
    default: 8,
    min: 1,
    max: 24,
  },
  workingDaysPerWeek: {
    type: Number,
    default: 5,
    min: 1,
    max: 7,
  },
  breakTime: {
    type: Number,
    default: 60, // in minutes (official / lunch break)
    min: 0,
    max: 300,
  },
  casualBreakTime: {
    type: Number,
    default: 15, // in minutes (casual / tea break)
    min: 0,
    max: 180,
  },
  weeklyOffDays: {
    type: [Number],
    default: [0, 6], // 0 = Sunday, 6 = Saturday
  },
  hourlyDeductionPct: {
    type: Number,
    default: 50,
    min: 0,
    max: 500,
  },
  hourlyOvertimePct: {
    type: Number,
    default: 75,
    min: 0,
    max: 500,
  },
  approvedLeaveDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  approvedLeaveDeductionPct: {
    type: Number,
    default: 100,
    min: 0,
    max: 100,
  },
  unapprovedLeaveDeductionPct: {
    type: Number,
    default: 100,
    min: 0,
    max: 200,
  },
  graceMinutes: {
    type: Number,
    default: 0,
    min: 0,
    max: 120,
  },
  payrollDivisorType: {
    type: String,
    enum: ['scheduled_hours', 'fixed_hours'],
    default: 'scheduled_hours',
  },
  fixedPayrollDivisor: {
    type: Number,
    default: 200,
    min: 1,
  },
  dailyBasisType: {
    type: String,
    enum: ['scheduled_days', 'calendar_days'],
    default: 'scheduled_days',
  },
  lateDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  lateDeductionMode: {
    type: String,
    enum: ['hourly_occurrence', 'fixed_per_late', 'per_minute', 'hourly_rate'],
    default: 'hourly_occurrence',
  },
  lateDeductionRate: {
    type: Number,
    default: 100,
    min: 0,
  },
  freeLateOccurrencesPerMonth: {
    type: Number,
    default: 0,
    min: 0,
  },
  shortfallDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  overtimeEnabled: {
    type: Boolean,
    default: true,
  },
  overtimeRequiresApproval: {
    type: Boolean,
    default: true,
  },
  overtimeMinMinutes: {
    type: Number,
    default: 0,
    min: 0,
    max: 480,
  },
  lunchBreakDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  casualBreakDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  breakDelayDeductionEnabled: {
    type: Boolean,
    default: true,
  },
  breakDelayRuleType: {
    type: String,
    enum: ['five_min_block', 'salary_minute_rate', 'per_interval_flat'],
    default: 'five_min_block',
  },
  breakDelayIntervalMinutes: {
    type: Number,
    default: 5,
    min: 1,
    max: 120,
  },
  breakDelayIntervalAmount: {
    type: Number,
    default: 1,
    min: 0,
  },
  // Optional Provident Fund (EPF) Configuration
  pfEnabled: {
    type: Boolean,
    default: false,
  },
  pfEstablishmentCode: {
    type: String,
    default: '',
    trim: true,
  },
  pfEstablishmentName: {
    type: String,
    default: '',
    trim: true,
  },
  pfRegistrationStatus: {
    type: String,
    enum: ['not_registered', 'existing_code', 'guided_registration'],
    default: 'not_registered',
  },
  pfApplyWageCeiling: {
    type: Boolean,
    default: true,
  },
  pfWageCeiling: {
    type: Number,
    default: 15000,
    min: 0,
  },
  pfEmployeeRate: {
    type: Number,
    default: 12,
    min: 0,
    max: 100,
  },
  pfEmployerEpfRate: {
    type: Number,
    default: 3.67,
    min: 0,
    max: 100,
  },
  pfEmployerEpsRate: {
    type: Number,
    default: 8.33,
    min: 0,
    max: 100,
  },
  pfEdliRate: {
    type: Number,
    default: 0.5,
    min: 0,
    max: 100,
  },
  pfAdminChargeRate: {
    type: Number,
    default: 0.5,
    min: 0,
    max: 100,
  },
  pfEffectiveDate: {
    type: String,
    default: '',
    trim: true,
  },
  effectiveFrom: {
    type: String,
    default: '',
    trim: true,
  },
  policyVersion: {
    type: Number,
    default: 1,
  },
  updatedBy: {
    type: String,
    trim: true,
  },
}, { timestamps: true });

export default mongoose.model('PayrollSetting', payrollSettingSchema);
