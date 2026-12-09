import mongoose from 'mongoose';

const deletionAuditSchema = new mongoose.Schema({
  actionType: {
    type: String,
    enum: ['company_delete', 'employee_remove'],
    required: true,
    index: true,
  },
  companyId: { type: String, required: true, index: true },
  companyName: { type: String, default: '' },
  employeeId: { type: String, default: null, index: true },
  employeeName: { type: String, default: null },
  reason: { type: String, default: '' },
  initiatedBy: { type: String, required: true },
  initiatedRole: {
    type: String,
    enum: ['param', 'owner', 'admin'],
    required: true,
  },
  status: {
    type: String,
    enum: ['completed', 'partial', 'failed'],
    default: 'completed',
  },
  backupZip: { type: String, default: null },
  summary: {
    deletedCounts: { type: mongoose.Schema.Types.Mixed, default: {} },
    preservedComplianceCounts: { type: mongoose.Schema.Types.Mixed, default: {} },
    deletedFiles: { type: Number, default: 0 },
    errors: { type: [String], default: [] },
  },
  createdAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

deletionAuditSchema.index({ actionType: 1, createdAt: -1 });

export default mongoose.model('DeletionAudit', deletionAuditSchema);
