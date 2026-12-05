const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { requireAuth, getJwtSecret } = require('../middleware/auth');
const { EMAIL_REGEX, PK_PHONE_REGEX, validateAddressPayload } = require('../utils/pricing');

const router = express.Router();

function signUserToken(user) {
  return jwt.sign(
    { id: user._id.toString(), email: user.email, name: user.name },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

/**
 * POST /api/auth/register
 * Registers a new shopper account with validated profile fields and hashed password.
 */
router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.', field: 'name' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.', field: 'email' });
    }
    if (!PK_PHONE_REGEX.test(phone)) {
      return res.status(400).json({ error: 'Enter a valid Pakistani mobile number (e.g., 0301-4567890).', field: 'phone' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.', field: 'password' });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.', field: 'email' });
    }

    const addresses = [];
    if (req.body?.street || req.body?.city) {
      const check = validateAddressPayload({
        label: 'Home',
        recipientName: name,
        street: req.body.street,
        city: req.body.city,
        phone
      });
      if (check.error) {
        return res.status(400).json({ error: check.error, field: check.field });
      }
      addresses.push({ ...check.address, isDefault: true });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, phone, passwordHash, addresses });
    const token = signUserToken(user);

    return res.status(201).json({ token, user: user.toSafeObject() });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Authenticates user credentials and issues a signed JWT.
 */
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.', field: 'email' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Please enter your password.', field: 'password' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signUserToken(user);
    return res.json({ token, user: user.toSafeObject() });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the signed-in user's profile and saved delivery addresses.
 */
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    return res.json({ user: user.toSafeObject() });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/auth/addresses
 * Adds or updates a delivery address and optionally marks it as default.
 */
router.put('/addresses', requireAuth, async (req, res, next) => {
  try {
    const check = validateAddressPayload(req.body);
    if (check.error) {
      return res.status(400).json({ error: check.error, field: check.field });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const makeDefault = Boolean(req.body?.isDefault) || user.addresses.length === 0;
    if (makeDefault) {
      user.addresses.forEach((addr) => {
        addr.isDefault = false;
      });
    }

    const addressId = req.body?.addressId;
    const existing = addressId ? user.addresses.id(addressId) : null;
    if (existing) {
      Object.assign(existing, check.address, {
        isDefault: makeDefault || existing.isDefault
      });
    } else {
      user.addresses.push({ ...check.address, isDefault: makeDefault });
    }

    await user.save();
    return res.json({ addresses: user.addresses, user: user.toSafeObject() });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
