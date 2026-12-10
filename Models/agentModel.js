const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const agentSchema = new mongoose.Schema({
  agentId: { type: String, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, default: '', trim: true, maxlength: 40 },
  password: { type: String, required: true, select: false, minlength: 8 },
  commissionType: { type: String, enum: ['percentage','fixed'], default: 'percentage' },
  commissionValue: { type: Number, min: 0, max: 1000000, default: 5 },
  active: { type: Boolean, default: true }
}, { timestamps: true });
agentSchema.pre('save', async function() {
  if (this.isNew && !this.agentId) {
    this.agentId = 'AGT-' + require('crypto').randomBytes(4).toString('hex').toUpperCase();
  }
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
agentSchema.methods.verifyPassword = function(candidate) { return bcrypt.compare(candidate, this.password); };
module.exports = mongoose.models.Agent || mongoose.model('Agent', agentSchema);
