const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const driverSchema = new mongoose.Schema({
  driverId: { type: String, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true, maxlength: 40 },
  password: { type: String, required: true, select: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });
driverSchema.pre('validate', async function() {
  if (!this.driverId) {
    const count = await mongoose.model('Driver').countDocuments();
    this.driverId = 'DRV-' + String(count + 1).padStart(5, '0');
  }
});
driverSchema.pre('save', async function() { if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12); });
driverSchema.methods.verifyPassword = function(candidate) { return bcrypt.compare(candidate, this.password); };
module.exports = mongoose.models.Driver || mongoose.model('Driver', driverSchema);
