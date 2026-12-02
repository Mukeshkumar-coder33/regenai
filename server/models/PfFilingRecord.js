import mongoose from 'mongoose';

const pfFilingRecordSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
    default: () => new mongoose.Types.ObjectId().toString(),
  },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: true,
    index: true,
  },
  month: {
    type: String,
    required: true, // 'YYYY-MM'
    index: true,
  },
  establishmentCode: {
    type: String,
    default: '',
    trim: true,
  },
  status: {
    type: String,
    enum: ['draft', 'ecr_generated', 'challan_paid'],
    default: 'draft',
  },
  totalEmployees: { type: Number, default: 0 },
  totalPfWages: { type: Number, default: 0 },
  totalEmployeePf: { type: Number, default: 0 },
  totalEmployerEpf: { type: Number, default: 0 },
  totalEmployerEps: { type: Number, default: 0 },
  totalEdli: { type: Number, default: 0 },
  totalAdminCharges: { type: Number, default: 0 },
  ecrContent: { type: String, default: '' },
  challanNumber: { type: String, default: '', trim: true },
  trrn: { type: String, default: '', trim: true },
  paymentDate: { type: String, default: '' },
  filedBy: { type: String, default: '' },
}, { timestamps: true });

pfFilingRecordSchema.index({ companyId: 1, month: 1 }, { unique: true });

export default mongoose.model('PfFilingRecord', pfFilingRecordSchema);
