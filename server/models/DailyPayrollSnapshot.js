import mongoose from 'mongoose';

const dailyPayrollSnapshotSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
    default: () => new mongoose.Types.ObjectId().toString(),
  },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true,
    index: true,
  },
  userId: {
    type: String,
    required: true,
    index: true,
  },
  employeeName: {
    type: String,
    default: '',
  },
  month: {
    type: String,
    required: true, // 'YYYY-MM'
    index: true,
  },
  date: {
    type: String,
    required: true, // 'YYYY-MM-DD'
    index: true,
  },
  policyVersion: {
    type: Number,
    default: 1,
  },
  attendanceStatus: {
    type: String,
    default: 'absent',
  },
  checkIn: { type: String, default: null },
  checkOut: { type: String, default: null },
  dailySalaryBasis: { type: Number, default: 0 },
  hourlySalaryBasis: { type: Number, default: 0 },
  perMinuteSalaryBasis: { type: Number, default: 0 },
  isPresent: { type: Boolean, default: false },
  isLate: { type: Boolean, default: false },
  lateMinutes: { type: Number, default: 0 },
  lateDeduction: { type: Number, default: 0 },
  isApprovedLeave: { type: Boolean, default: false },
  approvedLeaveType: { type: String, default: null },
  approvedUnpaidLeaveDeduction: { type: Number, default: 0 },
  isUnapprovedAbsence: { type: Boolean, default: false },
  unapprovedAbsenceDeduction: { type: Number, default: 0 },
  lunchBreakExcessMinutes: { type: Number, default: 0 },
  lunchBreakDeduction: { type: Number, default: 0 },
  casualBreakExcessMinutes: { type: Number, default: 0 },
  casualBreakDeduction: { type: Number, default: 0 },
  overtimeApprovedHours: { type: Number, default: 0 },
  overtimeAddition: { type: Number, default: 0 },
  shortfallDeduction: { type: Number, default: 0 },
  grossDayAddition: { type: Number, default: 0 },
  totalDayDeduction: { type: Number, default: 0 },
  netDayDelta: { type: Number, default: 0 },
  reason: { type: String, default: '' },
  finalizedAt: { type: Date, default: Date.now },
}, { timestamps: true });

dailyPayrollSnapshotSchema.index({ companyId: 1, userId: 1, date: 1 }, { unique: true });
dailyPayrollSnapshotSchema.index({ companyId: 1, month: 1, date: 1 });

export default mongoose.model('DailyPayrollSnapshot', dailyPayrollSnapshotSchema);
