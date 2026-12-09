import mongoose from 'mongoose';

const directMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: false, index: true },
  senderId: { type: String, required: true },
  senderName: { type: String },
  // E2E encrypted content (base64 ciphertext) — server cannot read it
  content: { type: String, default: '' },
  iv: { type: String, default: '' }, // AES-GCM initialisation vector (base64)
  encrypted: { type: Boolean, default: false },
  messageType: { type: String, default: 'text' },
  callMeta: { type: mongoose.Schema.Types.Mixed, default: null },
  clientMessageId: { type: String, sparse: true, unique: true },
  attachments: [{ type: mongoose.Schema.Types.Mixed }],
  readBy: [{ type: String }], // userIds who have read the message
  deletedFor: [{ type: String }], // userIds who deleted this message for themselves
  deletedForEveryone: { type: Boolean, default: false },
  editedAt: { type: Date, default: null },
  isForwarded: { type: Boolean, default: false },
  forwardedFrom: {
    messageId: { type: String, default: '' },
    conversationId: { type: String, default: '' },
    senderId: { type: String, default: '' },
    senderName: { type: String, default: '' },
    sourceType: { type: String, enum: ['dm', 'team', null], default: null },
  },
  forwardBatchId: { type: String, index: true, sparse: true },
  broadcastId: { type: String, index: true, sparse: true },
  isSupportMessage: { type: Boolean, default: false },
  supportDisplaySender: { type: String, default: '' },
  auditSenderId: { type: String, default: '' },
}, { timestamps: true });

directMessageSchema.index({ conversationId: 1, createdAt: 1 });
directMessageSchema.index({ 'attachments.path': 1 });

export default mongoose.model('DirectMessage', directMessageSchema);
