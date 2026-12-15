import crypto from 'crypto';
import OtpVerification from '../models/OtpVerification.js';
import { sendOtpEmail } from './mailer.js';

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTPS_PER_HOUR = 6;
const MAX_ATTEMPTS = 5;

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

function hashValue(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export async function createAndSendOtp({
  email,
  purpose,
  recipientName = '',
  companyName = '',
  targetUserId = null,
  targetCompanyId = null,
}) {
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) {
    const err = new Error('Please enter a valid email address');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const latest = await OtpVerification.findOne({ email: cleanEmail, purpose }).sort({ createdAt: -1 });
  if (latest && latest.lastSentAt) {
    const elapsedSec = Math.floor((now.getTime() - new Date(latest.lastSentAt).getTime()) / 1000);
    if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
      const waitSec = RESEND_COOLDOWN_SECONDS - elapsedSec;
      const err = new Error(`Please wait ${waitSec} seconds before requesting another OTP.`);
      err.statusCode = 429;
      err.retryAfterSeconds = waitSec;
      throw err;
    }
  }

  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const recentCount = await OtpVerification.countDocuments({
    email: cleanEmail,
    purpose,
    createdAt: { $gte: oneHourAgo },
  });
  if (recentCount >= MAX_OTPS_PER_HOUR) {
    const err = new Error('Too many OTP requests for this email. Please try again later.');
    err.statusCode = 429;
    throw err;
  }

  // Invalidate any prior unused OTPs for this email + purpose
  await OtpVerification.updateMany(
    { email: cleanEmail, purpose, usedAt: null },
    { $set: { usedAt: now } }
  );

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashValue(`${cleanEmail}:${purpose}:${otp}`);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

  const record = await OtpVerification.create({
    email: cleanEmail,
    purpose,
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    lastSentAt: now,
    targetUserId: targetUserId ? String(targetUserId) : null,
    targetCompanyId: targetCompanyId ? String(targetCompanyId) : null,
  });

  const mailRes = await sendOtpEmail({
    to: cleanEmail,
    otp,
    purpose,
    expiresMinutes: OTP_EXPIRY_MINUTES,
    recipientName,
    companyName,
  });

  if (!mailRes?.sent) {
    await OtpVerification.deleteOne({ _id: record._id }).catch(() => {});
    const err = new Error(mailRes?.reason || 'Failed to send verification email via SMTP.');
    err.statusCode = 503;
    throw err;
  }

  return {
    sent: true,
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
    cooldownSeconds: RESEND_COOLDOWN_SECONDS,
  };
}

export async function verifyOtp({ email, purpose, otp }) {
  const cleanEmail = normalizeEmail(email);
  const cleanOtp = String(otp || '').trim();
  if (!isValidEmail(cleanEmail) || !/^\d{6}$/.test(cleanOtp)) {
    const err = new Error('Valid email and 6-digit OTP are required');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const record = await OtpVerification.findOne({
    email: cleanEmail,
    purpose,
    usedAt: null,
    verifiedAt: null,
  }).sort({ createdAt: -1 });

  if (!record) {
    const err = new Error('No active OTP found. Please request a new OTP.');
    err.statusCode = 400;
    throw err;
  }

  if (record.expiresAt <= now) {
    record.usedAt = now;
    await record.save();
    const err = new Error('OTP has expired. Please request a new OTP.');
    err.statusCode = 400;
    throw err;
  }

  if (record.attempts >= record.maxAttempts) {
    record.usedAt = now;
    await record.save();
    const err = new Error('Maximum OTP attempts exceeded. Please request a new OTP.');
    err.statusCode = 429;
    throw err;
  }

  const candidateHash = hashValue(`${cleanEmail}:${purpose}:${cleanOtp}`);
  const expectedBuf = Buffer.from(record.otpHash, 'hex');
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const matched = expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matched) {
    record.attempts += 1;
    if (record.attempts >= record.maxAttempts) {
      record.usedAt = now;
    }
    await record.save();
    const remaining = Math.max(0, record.maxAttempts - record.attempts);
    const err = new Error(
      remaining > 0
        ? `Invalid OTP. ${remaining} attempt(s) remaining.`
        : 'Maximum OTP attempts exceeded. Please request a new OTP.'
    );
    err.statusCode = remaining > 0 ? 400 : 429;
    throw err;
  }

  const verificationToken = crypto.randomBytes(32).toString('hex');
  record.verifiedAt = now;
  record.verificationTokenHash = hashValue(verificationToken);
  // Allow 15 minutes after OTP verification to complete registration / password reset
  record.expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
  await record.save();

  return {
    verified: true,
    verificationToken,
    targetUserId: record.targetUserId,
    targetCompanyId: record.targetCompanyId,
  };
}

export async function consumeVerificationToken({ email, purpose, verificationToken }) {
  const cleanEmail = normalizeEmail(email);
  const token = String(verificationToken || '').trim();
  if (!isValidEmail(cleanEmail) || !token) {
    const err = new Error('Email verification proof is required');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const tokenHash = hashValue(token);
  const record = await OtpVerification.findOneAndUpdate(
    {
      email: cleanEmail,
      purpose,
      verificationTokenHash: tokenHash,
      verifiedAt: { $ne: null },
      usedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { new: true }
  );

  if (!record) {
    const err = new Error('Email verification has expired or already been used. Please verify OTP again.');
    err.statusCode = 400;
    throw err;
  }

  return record;
}
