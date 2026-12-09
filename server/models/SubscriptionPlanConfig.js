import mongoose from 'mongoose';

const subscriptionPlanConfigSchema = new mongoose.Schema(
  {
    planCode: {
      type: String,
      enum: ['trial', 'monthly', 'yearly', 'three_year'],
      required: true,
      index: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    planType: {
      type: String,
      enum: ['free_trial', 'recurring_monthly', 'fixed_yearly', 'fixed_three_year'],
      required: true,
    },
    baseFee: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    perEmployeeFee: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    durationDays: {
      type: Number,
      default: null,
    },
    durationYears: {
      type: Number,
      default: null,
    },
    durationLabel: {
      type: String,
      default: '',
    },
    minEmployees: {
      type: Number,
      default: 0,
    },
    maxEmployees: {
      type: Number,
      default: null,
    },
    unlimitedEmployees: {
      type: Boolean,
      default: true,
    },
    isFree: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    effectiveFrom: {
      type: Date,
      default: Date.now,
    },
    updatedBy: {
      type: String,
      default: 'system',
    },
    updatedByName: {
      type: String,
      default: 'System Default',
    },
    changeReason: {
      type: String,
      default: '',
    },
    previousVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionPlanConfig',
      default: null,
    },
  },
  { timestamps: true }
);

subscriptionPlanConfigSchema.index({ planCode: 1, version: -1 });
subscriptionPlanConfigSchema.index({ planCode: 1, isActive: 1 });

export default mongoose.model('SubscriptionPlanConfig', subscriptionPlanConfigSchema);
