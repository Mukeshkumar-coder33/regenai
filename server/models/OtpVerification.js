import mongoose from 'mongoose';

const otpVerificationSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  purpose: {
    type: String,
    enum: [
      'company_register',
      'company_verify',
      'employee_verify',
      'company_forgot_password',
      'employee_forgot_password',
    ],
    required: true,
    index: true,
  },
  otpHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  attempts: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 5 },
  lastSentAt: { type: Date, default: Date.now },
  verifiedAt: { type: Date, default: null },
  verificationTokenHash: { type: String, default: null },
  usedAt: { type: Date, default: null },
  targetUserId: { type: String, default: null },
  targetCompanyId: { type: String, default: null },
}, { timestamps: true });

otpVerificationSchema.index({ email: 1, purpose: 1, createdAt: -1 });

export default mongoose.model('OtpVerification', otpVerificationSchema);
