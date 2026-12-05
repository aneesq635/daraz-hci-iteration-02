const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');

const router = express.Router();

const SORT_MAP = {
  popular: { reviewCount: -1, rating: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating_desc: { rating: -1, reviewCount: -1 }
};

/**
 * GET /api/products
 * Supports keyword search plus consistent category, brand, price, rating, deal, and sort filters.
 */
router.get('/', async (req, res, next) => {
  try {
    const { q, category, brand, maxPrice, minRating, deals, sort } = req.query;
    const filter = {};

    if (q && String(q).trim()) {
      const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { name: regex },
        { brand: regex },
        { category: regex },
        { description: regex }
      ];
    }

    if (category && category !== 'All') {
      filter.category = String(category);
    }
    if (brand && brand !== 'All') {
      filter.brand = String(brand);
    }
    if (maxPrice !== undefined && maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      filter.price = { $lte: Number(maxPrice) };
    }
    if (minRating !== undefined && minRating !== '' && !Number.isNaN(Number(minRating))) {
      filter.rating = { $gte: Number(minRating) };
    }
    if (deals === 'true') {
      filter.isDeal = true;
    }

    const sortSpec = SORT_MAP[sort] || SORT_MAP.popular;

    const [products, availableBrands, availableCategories] = await Promise.all([
      Product.find(filter).sort(sortSpec).lean(),
      Product.distinct('brand'),
      Product.distinct('category')
    ]);

    availableBrands.sort();
    availableCategories.sort();

    return res.json({
      products,
      total: products.length,
      availableBrands,
      availableCategories
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/products/:id
 * Fetches a single product by MongoDB ObjectId or URL slug.
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { $or: [{ _id: id }, { slug: id }] }
      : { slug: id };

    const product = await Product.findOne(query).lean();
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
