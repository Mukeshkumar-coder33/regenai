import mongoose from 'mongoose';

const reportClearArchiveSchema = new mongoose.Schema({
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true,
    index: true,
  },
  category: {
    type: String,
    enum: ['attendance', 'payroll', 'tasks', 'projects', 'sales'],
    required: true,
    index: true,
  },
  startDate: { type: String, required: true }, // YYYY-MM-DD
  endDate: { type: String, required: true },   // YYYY-MM-DD
  year: { type: Number, default: null },
  month: { type: Number, default: null },
  affectedCount: { type: Number, default: 0 },
  clearedBy: { type: String, required: true },
  clearedByName: { type: String, default: '' },
  clearedAt: { type: Date, default: Date.now },
}, { timestamps: true });

reportClearArchiveSchema.index({ companyId: 1, category: 1, startDate: 1, endDate: 1 });

export default mongoose.model('ReportClearArchive', reportClearArchiveSchema);
