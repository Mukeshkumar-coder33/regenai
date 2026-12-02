import express from 'express';
import crypto from 'crypto';
import User from '../models/User.js';
import SupportTicket from '../models/SupportTicket.js';
import { sendSupportTicketEmail } from '../utils/mailer.js';

const router = express.Router();
const SUPPORT_EMAIL = 'mukesh@krishub.in';

router.post('/ticket', async (req, res) => {
  try {
    const subject = String(req.body?.subject || '').trim();
    const category = String(req.body?.category || '').trim() || 'General';
    const description = String(req.body?.description || '').trim();
    const attachment = req.body?.attachment && typeof req.body.attachment === 'object'
      ? req.body.attachment
      : null;

    if (!subject || !description) {
      return res.status(400).json({ message: 'Subject and description are required' });
    }

    const dbUser = req.user?.id
      ? await User.findById(req.user.id).select('userId name username role company companyId email phone').lean()
      : null;

    const userInfo = {
      name: dbUser?.name || dbUser?.username || req.user?.username || 'Unknown',
      userId: dbUser?.userId || req.user?.userId || '',
      company: dbUser?.company || '',
      role: dbUser?.role || req.user?.role || '',
      email: dbUser?.email || '',
      phone: dbUser?.phone || '',
    };

    const ticketId = `SUP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const mailResult = await sendSupportTicketEmail({
      to: SUPPORT_EMAIL,
      ticketId,
      subject,
      category,
      description,
      userInfo,
      attachment,
    });

    const ticket = await SupportTicket.create({
      ticketId,
      companyId: dbUser?.companyId || req.companyId || null,
      userId: userInfo.userId || String(req.user?.id || 'unknown'),
      userName: userInfo.name,
      userRole: userInfo.role,
      companyName: userInfo.company,
      userEmail: userInfo.email,
      userPhone: userInfo.phone,
      subject,
      category,
      description,
      attachmentName: attachment?.name ? String(attachment.name) : undefined,
      recipientEmail: SUPPORT_EMAIL,
      deliveryStatus: mailResult.sent ? 'sent' : (mailResult.reason === 'SMTP not configured' ? 'smtp_unconfigured' : 'failed'),
      deliveryError: mailResult.sent ? undefined : mailResult.reason,
    });

    if (!mailResult.sent) {
      return res.status(503).json({
        success: false,
        ticketId: ticket.ticketId,
        reason: mailResult.reason,
        message: mailResult.reason === 'SMTP not configured'
          ? 'Support email service is not configured on the server (SMTP credentials missing). Your query was logged, please contact +91 9025821152 or mukesh@krishub.in directly.'
          : `Failed to deliver support email: ${mailResult.reason}`,
      });
    }

    return res.status(200).json({
      success: true,
      ticketId: ticket.ticketId,
      message: `Support request (${ticket.ticketId}) sent to ${SUPPORT_EMAIL}`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to submit support request',
    });
  }
});

export default router;
