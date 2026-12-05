const mongoose = require('mongoose');
const commissionEventSchema = new mongoose.Schema({
  commission: { type: mongoose.Schema.Types.ObjectId, ref: 'Commission', required: true, index: true },
  fromStatus: { type: String, required: true },
  toStatus: { type: String, required: true },
  actorAdmin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  note: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });
module.exports = mongoose.models.CommissionEvent || mongoose.model('CommissionEvent', commissionEventSchema);
