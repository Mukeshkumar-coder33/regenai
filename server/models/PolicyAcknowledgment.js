import mongoose from 'mongoose';

const policyAcknowledgmentSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
  policyId: { type: String, required: true, index: true }, // CompanyPolicy.policyId or legacy _id
  policyVersion: { type: Number, default: 1, index: true },
  versionLabel: { type: String, default: '1.0' },
  policyCategory: { type: String, default: 'general' },
  isCompanyPolicy: { type: Boolean, default: false },
  policyTitle: { type: String, required: true },
  policyContent: { type: String },
  effectiveDate: { type: String },
  userId: { type: String, required: true, index: true }, // StaffId or user._id
  userName: { type: String },
  userEmail: { type: String },
  department: { type: String },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined', 'allowed'],
    default: 'pending',
    index: true,
  },
  declineReason: { type: String, default: '' },
  declinedAt: { type: Date },
  acceptedAt: { type: Date },
  allowedAt: { type: Date },
  allowedBy: { type: String }, // Owner ID or name who granted exemption
  ownerNotes: { type: String, default: '' },
}, { timestamps: true });

policyAcknowledgmentSchema.index({ companyId: 1, userId: 1, policyId: 1, policyVersion: 1 });

export default mongoose.model('PolicyAcknowledgment', policyAcknowledgmentSchema);
