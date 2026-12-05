import mongoose from 'mongoose';

const subscriptionRecordSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    companyNameSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    planCode: {
      type: String,
      enum: ['trial', 'monthly', 'yearly', 'three_year'],
      required: true,
    },
    planName: {
      type: String,
      required: true,
    },
    planType: {
      type: String,
      enum: ['free_trial', 'recurring_monthly', 'fixed_yearly', 'fixed_three_year'],
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'expired', 'upgraded', 'ended', 'cancelled'],
      default: 'active',
    },
    startDate: {
      type: Date,
      required: true,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    durationLabel: {
      type: String,
      required: true,
    },
    baseFee: {
      type: Number,
      default: 0,
    },
    employeeCountAtPurchase: {
      type: Number,
      default: 0,
    },
    perEmployeeFee: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      default: 0,
    },
    isUpgrade: {
      type: Boolean,
      default: false,
    },
    previousSubscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionRecord',
      default: null,
    },
    transactionId: {
      type: String,
      default: null,
    },
    activatedByUserId: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

subscriptionRecordSchema.index({ companyId: 1, createdAt: -1 });
subscriptionRecordSchema.index({ companyId: 1, status: 1 });

export default mongoose.model('SubscriptionRecord', subscriptionRecordSchema);
