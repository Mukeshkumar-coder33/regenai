import mongoose from 'mongoose';

const subscriptionBillingCycleSchema = new mongoose.Schema(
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
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionRecord',
      default: null,
    },
    cycleKey: {
      type: String,
      required: true,
      trim: true, // e.g. '2026-12'
    },
    cycleStart: {
      type: Date,
      required: true,
    },
    cycleEnd: {
      type: Date,
      required: true,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
    },
    enrolledEmployeeCount: {
      type: Number,
      required: true,
      min: 1,
    },
    baseFee: {
      type: Number,
      required: true,
    },
    perEmployeeFee: {
      type: Number,
      required: true,
    },
    totalAmount: {
      type: Number,
      required: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
    },
    invoiceStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'overdue', 'cancelled'],
      default: 'pending',
    },
    transactionId: {
      type: String,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

subscriptionBillingCycleSchema.index({ companyId: 1, cycleKey: 1 }, { unique: true });
subscriptionBillingCycleSchema.index({ invoiceStatus: 1, dueDate: 1 });

export default mongoose.model('SubscriptionBillingCycle', subscriptionBillingCycleSchema);
