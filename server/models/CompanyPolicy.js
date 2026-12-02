import mongoose from 'mongoose';

const policyVersionSchema = new mongoose.Schema({
  version: { type: Number, required: true },
  policyCategory: { type: String, required: true },
  policyTitle: { type: String, required: true },
  policyContent: { type: String, required: true },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'published' },
  publishedAt: { type: Date },
  updatedAt: { type: Date, default: Date.now },
  updatedBy: { type: String },
  updatedByName: { type: String },
  note: { type: String },
}, { _id: false });

const companyPolicySchema = new mongoose.Schema({
  policyId: { type: String, required: true, unique: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
  policyCategory: {
    type: String,
    enum: ['leave', 'work', 'payroll', 'general'],
    required: true,
    index: true,
  },
  policyTitle: { type: String, required: true, trim: true },
  policyContent: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
    index: true,
  },
  version: { type: Number, default: 1, min: 1 },
  createdBy: { type: String },
  createdByName: { type: String },
  updatedBy: { type: String },
  updatedByName: { type: String },
  publishedBy: { type: String },
  publishedByName: { type: String },
  publishedAt: { type: Date },
  versionHistory: [policyVersionSchema],
}, { timestamps: true });

companyPolicySchema.index({ companyId: 1, policyCategory: 1, status: 1 });
companyPolicySchema.index({ companyId: 1, updatedAt: -1 });

export default mongoose.model('CompanyPolicy', companyPolicySchema);
