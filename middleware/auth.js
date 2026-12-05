const jwt = require('jsonwebtoken');

/**
 * Returns the configured JWT signing secret.
 */
function getJwtSecret() {
  return process.env.JWT_SECRET || 'daraz-hci-dev-fallback-secret';
}

/**
 * Protects private routes by verifying the Bearer JWT from the Authorization header.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.user = {
      id: payload.id,
      email: payload.email,
      name: payload.name
    };
    return next();
  } catch (_err) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

module.exports = { requireAuth, getJwtSecret };
