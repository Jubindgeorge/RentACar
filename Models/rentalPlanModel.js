const mongoose = require('mongoose');
const rentalPlanSchema = new mongoose.Schema({
  code: { type: String, enum: ['daily','weekly','monthly'], required: true, unique: true },
  label: { type: String, required: true, trim: true, maxlength: 80 },
  durationDays: { type: Number, required: true, min: 1 },
  discountPercent: { type: Number, default: 0, min: 0, max: 100 },
  active: { type: Boolean, default: true }
}, { timestamps: true });
module.exports = mongoose.models.RentalPlan || mongoose.model('RentalPlan', rentalPlanSchema);
