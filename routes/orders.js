const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Voucher = require('../models/Voucher');
const { requireAuth } = require('../middleware/auth');
const {
  calculateVoucherDiscount,
  calculateDeliveryFee,
  validateAddressPayload
} = require('../utils/pricing');

const router = express.Router();
const ALLOWED_PAYMENTS = ['Cash on Delivery', 'JazzCash / EasyPaisa', 'Debit / Credit Card'];
const CANCEL_WINDOW_MS = 30 * 60 * 1000;
const DELIVERY_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function generateOrderNumber() {
  const num = crypto.randomInt(1000, 9999);
  return `DRZ-2026-${num}`;
}

/**
 * POST /api/orders
 * Creates a verified order using live DB prices, transparent delivery, and optional voucher.
 */
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!rawItems.length) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    const addressCheck = validateAddressPayload(req.body?.deliveryAddress);
    if (addressCheck.error) {
      return res.status(400).json({ error: addressCheck.error, field: addressCheck.field });
    }

    const paymentMethod = ALLOWED_PAYMENTS.includes(req.body?.paymentMethod)
      ? req.body.paymentMethod
      : 'Cash on Delivery';

    const productIds = rawItems
      .map((item) => item.productId)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));

    const dbProducts = await Product.find({ _id: { $in: productIds } }).lean();
    const productMap = new Map(dbProducts.map((p) => [p._id.toString(), p]));

    const verifiedItems = [];
    const feeInputs = [];
    let subtotal = 0;

    for (const entry of rawItems) {
      const product = productMap.get(String(entry.productId));
      const qty = Number(entry.qty);
      if (!product || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        return res.status(400).json({ error: 'One or more cart items are invalid or unavailable.' });
      }

      const size = product.sizes.includes(entry.size) ? entry.size : product.sizes[0] || 'Standard';
      const color = product.colors.includes(entry.color) ? entry.color : product.colors[0] || 'Black';

      verifiedItems.push({
        productId: product._id,
        name: product.name,
        image: product.image,
        price: product.price,
        size,
        color,
        qty
      });
      feeInputs.push(product);
      subtotal += product.price * qty;
    }

    const deliveryFee = calculateDeliveryFee(feeInputs, subtotal);
    let voucherCode = null;
    let discount = 0;

    const requestedCode = String(req.body?.voucherCode || '').trim().toUpperCase();
    if (requestedCode) {
      const voucher = await Voucher.findOne({ code: requestedCode, active: true }).lean();
      const check = calculateVoucherDiscount(voucher, subtotal);
      if (!check.valid) {
        return res.status(400).json({ error: check.error, field: 'voucherCode' });
      }
      voucherCode = voucher.code;
      discount = check.discount;
    }

    const total = Math.max(0, subtotal + deliveryFee - discount);
    const now = Date.now();

    let orderNumber = generateOrderNumber();
    while (await Order.exists({ orderNumber })) {
      orderNumber = generateOrderNumber();
    }

    const order = await Order.create({
      orderNumber,
      userId: req.user.id,
      items: verifiedItems,
      deliveryAddress: {
        recipientName: addressCheck.address.recipientName,
        street: addressCheck.address.street,
        city: addressCheck.address.city,
        phone: addressCheck.address.phone
      },
      paymentMethod,
      subtotal,
      deliveryFee,
      voucherCode,
      discount,
      total,
      status: 'Confirmed',
      cancelDeadline: new Date(now + CANCEL_WINDOW_MS),
      expectedDelivery: new Date(now + DELIVERY_DAYS_MS)
    });

    return res.status(201).json({ order });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders
 * Lists the authenticated shopper's orders sorted newest first.
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const orders = await Order.find({ userId: req.user.id }).sort({ createdAt: -1 }).lean();
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/:id
 * Retrieves a single order belonging to the authenticated shopper.
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, userId: req.user.id }
      : { orderNumber: id, userId: req.user.id };

    const order = await Order.findOne(query).lean();
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/orders/:id/cancel
 * Enforces the 30-minute safety cancellation window after order placement.
 */
router.patch('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, userId: req.user.id }
      : { orderNumber: id, userId: req.user.id };

    const order = await Order.findOne(query);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.status !== 'Confirmed') {
      return res.status(400).json({ error: `Cannot cancel an order with status "${order.status}".` });
    }
    if (new Date() > order.cancelDeadline) {
      return res.status(400).json({ error: 'The 30-minute cancellation window has passed.' });
    }

    order.status = 'Cancelled';
    order.cancelledAt = new Date();
    await order.save();

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
