import User from '../models/User.js';
import { createAndSendNotification } from '../controllers/notificationController.js';

/**
 * Sends an isolated `sales_created` notification to the company owner(s) and active admins
 * whenever an employee submits a new sales entry, reusing existing FCM + Socket.IO infrastructure.
 * Deliberately omits customerAddress and unrelated personal data from the notification payload.
 */
export async function notifyCompanyOwnerOfSale({
  company,
  salesEntry,
  employeeId,
  employeeName,
}) {
  if (!company?._id || !salesEntry?._id) return;
  if (company.salesSettings?.enabled !== true) return;

  const recipients = await User.find({
    companyId: company._id,
    role: { $in: ['owner', 'admin'] },
    userId: { $ne: employeeId },
    status: { $ne: 'inactive' },
  })
    .select('userId')
    .lean();

  const recipientIds = new Set(recipients.map((r) => String(r.userId).trim()).filter(Boolean));
  if (company.ownerId && String(company.ownerId).trim() !== String(employeeId).trim()) {
    recipientIds.add(String(company.ownerId).trim());
  }

  if (recipientIds.size === 0) return;

  const qty = Number(salesEntry.quantity || 1);
  const productLabel = qty === 1 ? salesEntry.productName : `${salesEntry.productName}s`;
  const title = 'New Sales Entry';
  const body = `${employeeName || employeeId} added ${qty} ${productLabel} for ${salesEntry.customerName}.`;
  const salesId = salesEntry._id.toString();

  await Promise.all(
    Array.from(recipientIds).map((targetUserId) =>
      createAndSendNotification({
        id: `sales-${salesId}-${targetUserId}`,
        companyId: company._id,
        userId: targetUserId,
        title,
        message: body,
        type: 'sales_created',
        senderId: employeeId,
        senderName: employeeName || employeeId,
        metadata: {
          type: 'sales_created',
          salesId,
          companyId: company._id.toString(),
          employeeId,
          employeeName: employeeName || employeeId,
          salesDate: salesEntry.salesDate,
          target: 'sales',
        },
      }).catch(() => {})
    )
  );
}
