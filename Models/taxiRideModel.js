const mongoose = require('mongoose');
const taxiRideSchema = new mongoose.Schema({
  customerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  customerName: { type: String, required: true, trim: true, maxlength: 120 },
  customerEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  customerPhone: { type: String, required: true, trim: true, maxlength: 40 },
  pickupAddress: { type: String, required: true, trim: true, maxlength: 300 },
  dropoffAddress: { type: String, required: true, trim: true, maxlength: 300 },
  scheduledAt: { type: Date, required: true, index: true },
  passengers: { type: Number, default: 1, min: 1, max: 8 },
  vehicleType: { type: String, enum: ['standard','comfort','van'], default: 'standard' },
  quotedFare: { type: Number, min: 0, default: null },
  currency: { type: String, default: 'AED', uppercase: true },
  status: { type: String, enum: ['requested','confirmed','driver_assigned','on_trip','completed','cancelled'], default: 'requested' },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
  driverName: { type: String, default: '', maxlength: 120 },
  driverPhone: { type: String, default: '', maxlength: 40 },
  operatorNotes: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });
module.exports = mongoose.models.TaxiRide || mongoose.model('TaxiRide', taxiRideSchema);
