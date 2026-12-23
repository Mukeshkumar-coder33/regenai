import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  messageId: { type: String, required: true, unique: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', index: true },
  id: { type: String }, 
  senderId: { type: String, required: true },
  senderName: { type: String },
  content: { type: String, default: '' },
  timestamp: { type: String, required: true },
  messageType: { type: String, default: 'text' },
  callMeta: { type: mongoose.Schema.Types.Mixed, default: null },
  attachments: [{ type: mongoose.Schema.Types.Mixed }], // Can be object with path, name, type, size
  deletedFor: [{ type: String }],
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
}, { timestamps: true });

messageSchema.index({ companyId: 1, createdAt: 1 });

export default mongoose.model('Message', messageSchema);
