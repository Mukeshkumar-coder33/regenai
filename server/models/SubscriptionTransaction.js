import mongoose from 'mongoose';

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, default: '' },
    actorId: { type: String, default: 'system' },
  },
  { _id: false }
);

const subscriptionTransactionSchema = new mongoose.Schema(
  {
    // Internal immutable reference
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    // Company snapshot (preserved even if company renames or deactivates)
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
    companyEmail: {
      type: String,
      default: '',
      trim: true,
    },
    companyPhone: {
      type: String,
      default: '',
      trim: true,
    },
    companyGstSnapshot: {
      type: String,
      default: '',
      trim: true,
    },

    // Gateway / Payment details
    paymentGateway: {
      type: String,
      default: 'razorpay',
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      default: undefined,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: undefined,
    },
    signatureVerified: {
      type: Boolean,
      default: false,
    },
    paymentMethod: {
      type: String,
      default: '',
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    status: {
      type: String,
      enum: [
        'created',
        'pending',
        'authorized',
        'captured',
        'successful',
        'failed',
        'refunded',
        'partially_refunded',
        'cancelled',
      ],
      default: 'created',
    },
    transactionAt: {
      type: Date,
      default: Date.now,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    gatewayResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    failureReason: {
      type: String,
      default: '',
    },
    refundAmount: {
      type: Number,
      default: 0,
    },
    refundReason: {
      type: String,
      default: '',
    },

    // Subscription snapshot
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionRecord',
      default: null,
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
      required: true,
    },
    subscriptionStartDate: {
      type: Date,
      default: null,
    },
    subscriptionExpiryDate: {
      type: Date,
      default: null,
    },
    durationLabel: {
      type: String,
      default: '',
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
      required: true,
      min: 0,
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

    // Billing & Invoice snapshot
    billingCycleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionBillingCycle',
      default: null,
    },
    billingCycleKey: {
      type: String,
      default: '',
    },
    invoiceId: {
      type: String,
      default: '',
    },
    invoiceNumber: {
      type: String,
      default: '',
    },
    invoiceCreatedAt: {
      type: Date,
      default: Date.now,
    },
    invoiceDueDate: {
      type: Date,
      default: null,
    },
    amountBeforeTax: {
      type: Number,
      default: 0,
    },
    taxBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    totalPaid: {
      type: Number,
      default: 0,
    },
    outstandingAmount: {
      type: Number,
      default: 0,
    },
    invoiceStatus: {
      type: String,
      enum: ['draft', 'issued', 'paid', 'failed', 'refunded', 'cancelled'],
      default: 'issued',
    },

    statusHistory: {
      type: [statusHistoryEntrySchema],
      default: [],
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
  },
  { timestamps: true }
);

subscriptionTransactionSchema.index({ companyId: 1, transactionAt: -1 });
subscriptionTransactionSchema.index({ status: 1, transactionAt: -1 });
subscriptionTransactionSchema.index({ planCode: 1, status: 1 });
subscriptionTransactionSchema.index({ razorpayOrderId: 1 }, { sparse: true });
subscriptionTransactionSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayPaymentId: { $type: 'string', $gt: '' } },
  }
);

export default mongoose.model('SubscriptionTransaction', subscriptionTransactionSchema);
