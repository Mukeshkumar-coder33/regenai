import mongoose from 'mongoose';

const salesSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },
    employeeName: {
      type: String,
      default: '',
      trim: true,
    },
    salesDate: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    configuration: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be a positive whole number',
      },
    },
    price: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    customerNumber: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    customerAddress: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
  },
  { timestamps: true }
);

// Efficient indexes for monthly dashboard, employee filtering, and company reports
salesSchema.index({ companyId: 1, salesDate: 1 });
salesSchema.index({ companyId: 1, employeeId: 1, salesDate: 1 });
salesSchema.index({ companyId: 1, salesDate: 1, employeeId: 1 });
salesSchema.index(
  { companyId: 1, employeeId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
  }
);

export default mongoose.model('Sales', salesSchema);
