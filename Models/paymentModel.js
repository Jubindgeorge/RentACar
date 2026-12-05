const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  customerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  amount: { type: Number, required: true, min: 0.01 },
  currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
  method: { type: String, enum: ['cash','card','bank_transfer','online'], required: true },
  status: { type: String, enum: ['completed','partially_refunded','refunded'], default: 'completed' },
  amountRefunded: { type: Number, min: 0, default: 0 },
  reference: { type: String, default: '', maxlength: 120 },
  receivedBy: { type: String, default: '', maxlength: 120 },
  notes: { type: String, default: '', maxlength: 500 },
  refundedAt: Date
}, { timestamps: true });

paymentSchema.index({ booking: 1, createdAt: -1 });
module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
