import Company from '../models/Company.js';
import User from '../models/User.js';
import CompanySubscription from '../models/CompanySubscription.js';
import SubscriptionRecord from '../models/SubscriptionRecord.js';
import { createAndSendNotification } from '../controllers/notificationController.js';

/**
 * Daily idempotent job:
 * 1. Sends 7-day countdown reminders (7, 6, 5, 4, 3, 2, 1 days remaining) to company owner/admins.
 * 2. Transitions expired trials/subscriptions to 'expired' and sends an expiry notification.
 * Never duplicates reminders across server restarts and stops immediately after renewal.
 */
export async function runSubscriptionExpiryJob() {
  const now = new Date();
  const activeSubs = await CompanySubscription.find({
    status: { $in: ['trial', 'active'] },
    currentPeriodEnd: { $ne: null },
  });

  let remindersSent = 0;
  let expiredCount = 0;

  for (const sub of activeSubs) {
    if (!sub.currentPeriodEnd) continue;
    const msLeft = sub.currentPeriodEnd.getTime() - now.getTime();
    const company = await Company.findById(sub.companyId).select('name ownerId').lean();
    if (!company) continue;

    const recipients = await User.find({
      companyId: company._id,
      role: { $in: ['owner', 'admin'] },
      status: { $ne: 'inactive' },
    })
      .select('userId')
      .lean();
    const targetIds = new Set(recipients.map((r) => String(r.userId).trim()).filter(Boolean));
    if (company.ownerId) targetIds.add(String(company.ownerId).trim());

    const periodTag = sub.currentPeriodEnd.toISOString().slice(0, 10);

    if (msLeft <= 0) {
      // Transition to expired
      sub.status = 'expired';
      const shouldNotifyExpiry =
        !sub.lastExpiryNotifiedForPeriodEnd ||
        sub.lastExpiryNotifiedForPeriodEnd.getTime() !== sub.currentPeriodEnd.getTime();
      if (shouldNotifyExpiry) {
        sub.lastExpiryNotifiedForPeriodEnd = sub.currentPeriodEnd;
      }
      await sub.save();

      if (sub.currentRecordId) {
        await SubscriptionRecord.updateOne(
          { _id: sub.currentRecordId, status: 'active' },
          { $set: { status: 'expired', endedAt: sub.currentPeriodEnd } }
        );
      }

      if (shouldNotifyExpiry) {
        for (const uid of targetIds) {
          await createAndSendNotification({
            id: `sub-expired-${company._id}-${periodTag}-${uid}`,
            companyId: company._id,
            userId: uid,
            title: 'Subscription Expired',
            message: `Your ${sub.activePlanName || 'ReGen'} subscription has expired. Renew now to restore full access.`,
            type: 'subscription_expiry',
            metadata: {
              type: 'subscription_expiry',
              companyId: company._id.toString(),
              daysRemaining: 0,
              target: 'subscription',
            },
          }).catch(() => {});
        }
      }
      expiredCount += 1;
      continue;
    }

    const daysRemaining = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
    if (daysRemaining >= 1 && daysRemaining <= 7 && sub.lastNotifiedDaysRemaining !== daysRemaining) {
      sub.lastNotifiedDaysRemaining = daysRemaining;
      await sub.save();

      for (const uid of targetIds) {
        await createAndSendNotification({
          id: `sub-rem-${company._id}-${periodTag}-d${daysRemaining}-${uid}`,
          companyId: company._id,
          userId: uid,
          title: `Subscription Expiring in ${daysRemaining} ${daysRemaining === 1 ? 'Day' : 'Days'}`,
          message: `Your ${sub.activePlanName || 'ReGen'} plan expires on ${periodTag}. Renew or upgrade to avoid service interruption.`,
          type: 'subscription_expiry',
          metadata: {
            type: 'subscription_expiry',
            companyId: company._id.toString(),
            daysRemaining,
            target: 'subscription',
          },
        }).catch(() => {});
      }
      remindersSent += 1;
    }
  }

  return { checked: activeSubs.length, remindersSent, expiredCount };
}
