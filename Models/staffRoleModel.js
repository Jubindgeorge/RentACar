const mongoose = require('mongoose');

const staffRoleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
  key: { type: String, required: true, trim: true, lowercase: true, match: /^[a-z0-9_-]+$/, unique: true },
  description: { type: String, default: '', trim: true, maxlength: 240 },
  permissions: { type: [String], default: [] },
  isSystem: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });

staffRoleSchema.index({ name: 1 }, { unique: true });
module.exports = mongoose.models.StaffRole || mongoose.model('StaffRole', staffRoleSchema);
