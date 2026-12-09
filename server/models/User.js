import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true }, // Principal ID
  StaffId: { type: String, sparse: true, unique: true },
  username: { type: String, required: true },
  password: { type: String, select: false }, 
  mustChangePassword: { type: Boolean, default: true },
  resetTokenHash: { type: String, select: false },
  resetTokenExpiresAt: { type: Date },
  name: { type: String },
  age: { type: Number },
  dateOfBirth: { type: String },
  gender: { type: String },
  aadhaar: { type: String },
  role: { type: String, enum: ['admin', 'owner', 'param', 'staff', 'intern', 'freelancer'], required: true },
  email: { type: String },
  phone: { type: String },
  company: { type: String }, // NEW
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company' },
  department: { type: String },
  designation: { type: String },
  salary: { type: String },
  uan: { type: String, trim: true, default: '' },
  pfEligible: { type: Boolean, default: true },
  pfOptedIn: { type: Boolean, default: true },
  pfWageBasis: { type: Number, default: 0 },
  basicSalaryPct: { type: Number, default: 50 }, 
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  joiningDate: { type: String },
  deactivatedAt: { type: Date },
  emailVerified: { type: Boolean, default: false },
  referralSource: { type: String },
  avatar: { type: String }, 
  lastAvatarUpdate: { type: Date },
  address: { type: String },
  tokenVersion: { type: Number, default: 0 },
  pgUserId: { type: String, sparse: true, index: true },
  syncedWithPg: { type: Boolean, default: false },
  navSlots: [{ type: String }],
  lastLogin: { type: Date },
  lastActive: { type: Date },
  pushTokens: [{
    token: { type: String, required: true },
    platform: { type: String, enum: ['android', 'ios', 'web'], default: 'android' },
    updatedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

userSchema.index({ companyId: 1, status: 1 });
userSchema.index({ companyId: 1, status: 1, name: 1 });
userSchema.index({ companyId: 1, username: 1 });
userSchema.index({ 'pushTokens.token': 1 });

export default mongoose.model('User', userSchema);
