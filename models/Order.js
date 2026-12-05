const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    image: { type: String, required: true },
    price: { type: Number, required: true },
    size: { type: String, default: 'Standard' },
    color: { type: String, default: 'Black' },
    qty: { type: Number, required: true, min: 1 }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  items: { type: [orderItemSchema], required: true },
  deliveryAddress: {
    recipientName: { type: String, required: true },
    street: { type: String, required: true },
    city: { type: String, required: true },
    phone: { type: String, required: true }
  },
  paymentMethod: {
    type: String,
    enum: ['Cash on Delivery', 'JazzCash / EasyPaisa', 'Debit / Credit Card'],
    default: 'Cash on Delivery'
  },
  subtotal: { type: Number, required: true },
  deliveryFee: { type: Number, required: true },
  voucherCode: { type: String, default: null },
  discount: { type: Number, default: 0 },
  total: { type: Number, required: true },
  status: {
    type: String,
    enum: ['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled'],
    default: 'Confirmed'
  },
  cancelDeadline: { type: Date, required: true },
  expectedDelivery: { type: Date, required: true },
  cancelledAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Order', orderSchema);
