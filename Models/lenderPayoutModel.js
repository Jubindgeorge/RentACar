const mongoose = require('mongoose');

const lenderPayoutSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  lender: { type: mongoose.Schema.Types.ObjectId, ref: 'Lender', required: true, index: true },
  grossAmount: { type: Number, required: true, min: 0 },
  platformFeePercent: { type: Number, required: true, min: 0, max: 100 },
  platformFeeAmount: { type: Number, required: true, min: 0 },
  payoutAmount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'AED', uppercase: true },
  status: { type: String, enum: ['pending','approved','paid','held','reversed'], default: 'pending' },
  paidAt: Date,
  actorAdmin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  notes: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });

module.exports = mongoose.models.LenderPayout || mongoose.model('LenderPayout', lenderPayoutSchema);
