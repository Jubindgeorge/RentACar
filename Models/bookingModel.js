const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  car: { type: mongoose.Schema.Types.ObjectId, ref: 'Car', required: true },
  customerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  agent: { type: mongoose.Schema.Types.ObjectId, ref: 'Agent', default: null, index: true },
  agentIdSnapshot: { type: String, default: '' },
  lender: { type: mongoose.Schema.Types.ObjectId, ref: 'Lender', default: null, index: true },
  lenderApprovalStatus: { type: String, enum: ['not_required','pending','approved','rejected'], default: 'not_required' },
  lenderDecisionAt: { type: Date, default: null },
  lenderDecisionNote: { type: String, default: '', maxlength: 300 },
  customerClaimTokenHash: { type: String, select: false, default: null },
  customerClaimedAt: { type: Date, default: null },
  rentalPlan: { type: String, enum: ['daily','weekly','monthly'], default: 'daily' },
  paymentStatus: { type: String, enum: ['unpaid','partial','paid','refunded'], default: 'unpaid' },
  amountPaid: { type: Number, min: 0, default: 0 },
  customerName: { type: String, required: true, trim: true, maxlength: 120 },
  customerEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  customerPhone: { type: String, required: true, trim: true, maxlength: 40 },
  pickupLocation: { type: String, required: true, trim: true, maxlength: 200 },
  dropoffLocation: { type: String, required: true, trim: true, maxlength: 200 },
  pickupAt: { type: Date, required: true },
  dropoffAt: { type: Date, required: true },
  totalPrice: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true },
  status: { type: String, enum: ['pending', 'confirmed', 'active', 'completed', 'cancelled'], default: 'pending' },
  locationAccessTokenHash: { type: String, select: false },
  locationSharingConsent: { type: Boolean, default: false },
  locationSharingEnabled: { type: Boolean, default: false },
  lastSharedLocation: {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    updatedAt: Date
  }
}, { timestamps: true });

bookingSchema.index({ car: 1, pickupAt: 1, dropoffAt: 1, status: 1 });
module.exports = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
