import mongoose from 'mongoose';

const extensionRequestSchema = new mongoose.Schema({
  extensionId: { type: String, required: true },
  requestedEndDate: { type: String, required: true },
  reason: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  },
  requestedAt: { type: Date, default: Date.now },
  reviewedBy: { type: String, default: '' },
  reviewedAt: { type: Date },
  rejectionReason: { type: String, default: '' },
}, { _id: false });

const wfhRequestSchema = new mongoose.Schema({
  requestId: { type: String, required: true, unique: true },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true,
    index: true,
  },
  employeeId: { type: String, required: true, index: true },
  staffId: { type: String, default: '' },
  employeeName: { type: String, default: '' },
  department: { type: String, default: '' },
  designation: { type: String, default: '' },
  avatar: { type: String, default: '' },
  startDate: { type: String, required: true, index: true },
  endDate: { type: String, required: true, index: true },
  reason: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true,
  },
  approvedBy: { type: String, default: '' },
  approvedAt: { type: Date },
  assignedByOwner: { type: Boolean, default: false },
  assignedBy: { type: String, default: '' },
  rejectedBy: { type: String, default: '' },
  rejectedAt: { type: Date },
  rejectionReason: { type: String, default: '' },
  extensionRequests: {
    type: [extensionRequestSchema],
    default: [],
  },
}, { timestamps: true });

wfhRequestSchema.index({ companyId: 1, status: 1, startDate: 1, endDate: 1 });
wfhRequestSchema.index({ companyId: 1, employeeId: 1, status: 1, startDate: 1, endDate: 1 });
wfhRequestSchema.index({ companyId: 1, createdAt: -1 });

export default mongoose.model('WfhRequest', wfhRequestSchema);
