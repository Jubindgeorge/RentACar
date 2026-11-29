const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const adminSchema = new mongoose.Schema({
  singletonKey: { type: String, default: 'primary', unique: true, immutable: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });

adminSchema.pre('save', async function() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
adminSchema.methods.verifyPassword = function(candidate) {
  return bcrypt.compare(candidate, this.password);
};
module.exports = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
