const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, trim: true },
  category: {
    type: String,
    enum: ['Mobiles', 'Fashion', 'Gadgets', 'Accessories', 'More'],
    required: true
  },
  brand: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  originalPrice: { type: Number, min: 0 },
  rating: { type: Number, default: 4.5, min: 0, max: 5 },
  reviewCount: { type: Number, default: 120 },
  isDeal: { type: Boolean, default: false },
  deliveryFee: { type: Number, default: 150, min: 0 },
  sizes: { type: [String], default: ['Standard'] },
  colors: { type: [String], default: ['Black'] },
  image: { type: String, required: true },
  altText: { type: String, required: true },
  description: { type: String, default: '' },
  stock: { type: Number, default: 25, min: 0 }
});

module.exports = mongoose.model('Product', productSchema);
