import mongoose from 'mongoose';

const subscriptionAuditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: String,
      required: true,
      trim: true,
    },
    actorRole: {
      type: String,
      required: true,
      trim: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    targetType: {
      type: String,
      default: 'subscription',
    },
    targetId: {
      type: String,
      default: '',
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

subscriptionAuditLogSchema.index({ companyId: 1, createdAt: -1 });
subscriptionAuditLogSchema.index({ actorId: 1, createdAt: -1 });

export default mongoose.model('SubscriptionAuditLog', subscriptionAuditLogSchema);
