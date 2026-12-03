import mongoose from 'mongoose';

const attendanceSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', index: true },
  userId: { type: String, required: true },
  userName: { type: String },
  employeeName: { type: String },
  date: { type: String, required: true },
  status: { type: String, enum: ['present', 'absent', 'late', 'half_day'], default: 'present' },
  checkIn: { type: String },
  checkOut: { type: String },
  totalWorkingHours: { type: Number, default: 0 },
  workingHours: { type: Number, default: 0 },
  location: { type: String },
  workMode: { type: String, enum: ['office', 'remote'], default: 'office' },
  // Official Break tracking
  breakStart: { type: String },
  breakEnd: { type: String },
  breakMinutes: { type: Number, default: 0 },
  breakDelayMinutes: { type: Number, default: 0 },
  // Casual Break tracking
  casualBreakStart: { type: String },
  casualBreakEnd: { type: String },
  casualBreakMinutes: { type: Number, default: 0 },
  casualBreakDelayMinutes: { type: Number, default: 0 },
  // Combined break status and deductions
  activeBreakType: { type: String, enum: ['none', 'official', 'casual'], default: 'none' },
  totalBreakDelayMinutes: { type: Number, default: 0 },
  breakDeduction: { type: Number, default: 0 },
  // Verified Overtime / Extra Working Hours approval
  overtimeApproved: { type: Boolean, default: false },
  overtimeApprovedHours: { type: Number, default: 0 },
  overtimeApprovedBy: { type: String },
  overtimeApprovedAt: { type: String },
  locationCoords: {
    latitude: { type: Number },
    longitude: { type: Number },
    accuracy: { type: Number },
    distance: { type: Number },
    timestamp: { type: Date },
    isMock: { type: Boolean },
  },
  actionLocations: [{
    action: { type: String },
    latitude: { type: Number },
    longitude: { type: Number },
    accuracy: { type: Number },
    distance: { type: Number },
    timestamp: { type: Date, default: Date.now },
  }],
  notes: { type: String }
}, { timestamps: true });

attendanceSchema.index({ companyId: 1, date: -1, userId: 1 });

export default mongoose.model('Attendance', attendanceSchema);
