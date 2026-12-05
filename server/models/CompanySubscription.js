import mongoose from 'mongoose';

const companySubscriptionSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      unique: true,
    },
    companyNameSnapshot: {
      type: String,
      default: '',
      trim: true,
    },
    trialUsed: {
      type: Boolean,
      default: false,
    },
    trialActivatedAt: {
      type: Date,
      default: null,
    },
    trialExpiresAt: {
      type: Date,
      default: null,
    },
    activePlanCode: {
      type: String,
      enum: ['trial', 'monthly', 'yearly', 'three_year', null],
      default: null,
    },
    activePlanName: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['none', 'trial', 'active', 'expired', 'cancelled'],
      default: 'none',
    },
    currentPeriodStart: {
      type: Date,
      default: null,
    },
    currentPeriodEnd: {
      type: Date,
      default: null,
    },
    enrolledEmployeeCountSnapshot: {
      type: Number,
      default: 0,
    },
    baseFee: {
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
    currentRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionRecord',
      default: null,
    },
    lastNotifiedDaysRemaining: {
      type: Number,
      default: null,
    },
    lastExpiryNotifiedForPeriodEnd: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

companySubscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });
companySubscriptionSchema.index({ trialUsed: 1 });

export default mongoose.model('CompanySubscription', companySubscriptionSchema);
