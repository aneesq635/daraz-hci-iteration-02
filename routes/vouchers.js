const express = require('express');
const Voucher = require('../models/Voucher');
const { calculateVoucherDiscount } = require('../utils/pricing');

const router = express.Router();

/**
 * GET /api/vouchers
 * Lists active student and promotional vouchers for the Deals and Cart views.
 */
router.get('/', async (_req, res, next) => {
  try {
    const vouchers = await Voucher.find({ active: true }).sort({ minSpend: 1 }).lean();
    return res.json({ vouchers });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/vouchers/validate
 * Validates a voucher code against the current item subtotal.
 */
router.post('/validate', async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal || 0);

    if (!code) {
      return res.status(400).json({ valid: false, error: 'Please enter a voucher code.' });
    }

    const voucher = await Voucher.findOne({ code, active: true }).lean();
    const result = calculateVoucherDiscount(voucher, subtotal);

    if (!result.valid) {
      return res.status(400).json({ valid: false, error: result.error });
    }

    return res.json({
      valid: true,
      code: voucher.code,
      discount: result.discount,
      description: voucher.description
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
