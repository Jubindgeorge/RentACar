const mongoose = require('mongoose');
const commissionSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  agent: { type: mongoose.Schema.Types.ObjectId, ref: 'Agent', required: true, index: true },
  agentIdSnapshot: { type: String, required: true },
  basisAmount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'AED' },
  ruleType: { type: String, enum: ['percentage','fixed'], required: true },
  ruleValue: { type: Number, required: true, min: 0 },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending','approved','paid','reversed'], default: 'pending' },
  paidAt: Date,
  notes: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });
module.exports = mongoose.models.Commission || mongoose.model('Commission', commissionSchema);
