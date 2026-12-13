const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const documentSchema = new mongoose.Schema({
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  purpose: { type: String, enum: ['identity','business_license','vehicle_registration','vehicle_insurance'], required: true },
  car: { type: mongoose.Schema.Types.ObjectId, ref: 'Car', default: null },
  fileName: { type: String, required: true, maxlength: 180 },
  contentType: { type: String, enum: ['application/pdf','image/jpeg','image/png'], required: true },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: true });

const lenderSchema = new mongoose.Schema({
  lenderId: { type: String, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, required: true, trim: true, maxlength: 40 },
  password: { type: String, required: true, select: false, minlength: 8 },
  accountType: { type: String, enum: ['individual','company'], default: 'individual' },
  companyName: { type: String, default: '', trim: true, maxlength: 160 },
  verificationStatus: { type: String, enum: ['pending','approved','rejected','suspended'], default: 'pending' },
  verificationNotes: { type: String, default: '', maxlength: 500 },
  platformFeePercent: { type: Number, min: 0, max: 100, default: 0 },
  active: { type: Boolean, default: true },
  documents: { type: [documentSchema], default: [] }
}, { timestamps: true });

lenderSchema.pre('save', async function() {
  if (this.isNew && !this.lenderId) this.lenderId = 'LND-' + require('crypto').randomBytes(4).toString('hex').toUpperCase();
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
lenderSchema.methods.verifyPassword = function(candidate) { return bcrypt.compare(candidate, this.password); };
module.exports = mongoose.models.Lender || mongoose.model('Lender', lenderSchema);
