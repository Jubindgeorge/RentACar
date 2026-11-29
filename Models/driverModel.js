const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const driverSchema = new mongoose.Schema({
  driverId: { type: String, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true, maxlength: 40 },
  password: { type: String, required: true, select: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });
driverSchema.pre('save', async function() {
  if (this.isNew && !this.driverId) this.driverId = 'DRV-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
driverSchema.methods.verifyPassword = function(candidate) { return bcrypt.compare(candidate, this.password); };
module.exports = mongoose.models.Driver || mongoose.model('Driver', driverSchema);
