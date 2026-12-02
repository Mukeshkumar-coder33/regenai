import mongoose from 'mongoose';

const payrollAdjustmentSchema = new mongoose.Schema({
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
  month: {
    type: String,
    required: true, // 'YYYY-MM'
    index: true,
  },
  type: {
    type: String,
    enum: ['bonus', 'deduction'],
    required: true,
    index: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
  },
  reason: {
    type: String,
    default: '',
    trim: true,
  },
  effectiveDate: {
    type: String,
    default: '',
    trim: true,
  },
  idempotencyKey: {
    type: String,
    trim: true,
  },
  isCorrection: {
    type: Boolean,
    default: false,
  },
  correctionOfId: {
    type: String,
    trim: true,
  },
  addedBy: {
    type: String,
    required: true,
  },
  addedByName: {
    type: String,
  },
}, { timestamps: true });

payrollAdjustmentSchema.index({ companyId: 1, month: -1, userId: 1 });
payrollAdjustmentSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string', $ne: '' } } }
);

export default mongoose.model('PayrollAdjustment', payrollAdjustmentSchema);
