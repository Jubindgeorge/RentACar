const mongoose = require('mongoose');

const carSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  brand: { type: String, required: true, trim: true, maxlength: 80 },
  model: { type: String, required: true, trim: true, maxlength: 80 },
  year: { type: Number, required: true, min: 1950, max: 2100 },
  category: { type: String, default: 'Standard', trim: true },
  transmission: { type: String, enum: ['Automatic', 'Manual'], default: 'Automatic' },
  fuel: { type: String, enum: ['Petrol', 'Diesel', 'Hybrid', 'Electric'], default: 'Petrol' },
  seats: { type: Number, min: 1, max: 20, default: 5 },
  dailyRate: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, minlength: 3, maxlength: 3 },
  imageUrl: { type: String, default: '' },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'Lender', default: null, index: true },
  approvalStatus: { type: String, enum: ['pending','approved','rejected','suspended'], default: 'approved', index: true },
  approvalNotes: { type: String, default: '', maxlength: 500 },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  description: { type: String, default: '', maxlength: 2000 },
  pickupLocation: { type: String, default: 'Abu Dhabi' },
  available: { type: Boolean, default: true },
  bookingVersion: { type: Number, default: 0, min: 0 },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.models.Car || mongoose.model('Car', carSchema);
