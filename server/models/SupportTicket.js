import mongoose from 'mongoose';

const supportTicketSchema = new mongoose.Schema({
  ticketId: { type: String, required: true, unique: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', index: true },
  userId: { type: String, required: true },
  userName: { type: String },
  userRole: { type: String },
  companyName: { type: String },
  userEmail: { type: String },
  userPhone: { type: String },
  subject: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  attachmentName: { type: String },
  recipientEmail: { type: String, default: 'mukesh@krishub.in' },
  deliveryStatus: { type: String, enum: ['sent', 'failed', 'smtp_unconfigured'], default: 'smtp_unconfigured' },
  deliveryError: { type: String },
}, { timestamps: true });

export default mongoose.model('SupportTicket', supportTicketSchema);
