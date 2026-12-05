const mongoose = require('mongoose');

const voucherSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  discountType: { type: String, enum: ['percent', 'flat'], required: true },
  value: { type: Number, required: true, min: 1 },
  minSpend: { type: Number, default: 0, min: 0 },
  maxDiscount: { type: Number, default: null },
  description: { type: String, required: true, trim: true },
  active: { type: Boolean, default: true }
});

module.exports = mongoose.model('Voucher', voucherSchema);
