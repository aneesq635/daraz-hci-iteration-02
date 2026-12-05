const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PK_PHONE_REGEX = /^03\d{2}-?\d{7}$/;
const FREE_DELIVERY_THRESHOLD = 2500;
const DEFAULT_DELIVERY_FEE = 150;

/**
 * Computes voucher discount for a given subtotal, enforcing minimum spend and caps.
 */
function calculateVoucherDiscount(voucher, subtotal) {
  if (!voucher || !voucher.active) {
    return { valid: false, discount: 0, error: 'Voucher code not recognized.' };
  }

  if (subtotal < voucher.minSpend) {
    const needed = Math.max(1, Math.ceil(voucher.minSpend - subtotal));
    return {
      valid: false,
      discount: 0,
      error: `Add Rs ${needed.toLocaleString('en-PK')} more to use this voucher (minimum spend Rs ${voucher.minSpend.toLocaleString('en-PK')}).`
    };
  }

  let discount = voucher.discountType === 'percent'
    ? Math.round((subtotal * voucher.value) / 100)
    : voucher.value;

  if (voucher.maxDiscount != null) {
    discount = Math.min(discount, voucher.maxDiscount);
  }
  discount = Math.min(discount, subtotal);

  return { valid: true, discount, error: null };
}

/**
 * Computes transparent delivery fee upfront using item rates and free-shipping threshold.
 */
function calculateDeliveryFee(items, subtotal) {
  if (!items.length || subtotal >= FREE_DELIVERY_THRESHOLD) {
    return 0;
  }
  const fees = items.map((item) => (typeof item.deliveryFee === 'number' ? item.deliveryFee : DEFAULT_DELIVERY_FEE));
  return Math.max(...fees);
}

/**
 * Validates delivery address fields and returns a normalized address object or an error string.
 */
function validateAddressPayload(payload) {
  const label = String(payload?.label || 'Home').trim() || 'Home';
  const recipientName = String(payload?.recipientName || '').trim();
  const street = String(payload?.street || '').trim();
  const city = String(payload?.city || '').trim();
  const phone = String(payload?.phone || '').trim();

  if (recipientName.length < 2) {
    return { error: 'Recipient name must be at least 2 characters.', field: 'recipientName' };
  }
  if (street.length < 8) {
    return { error: 'Street address must be at least 8 characters.', field: 'street' };
  }
  if (city.length < 2) {
    return { error: 'Please enter a valid city name.', field: 'city' };
  }
  if (!PK_PHONE_REGEX.test(phone)) {
    return { error: 'Enter a valid Pakistani mobile number (e.g., 0301-4567890).', field: 'phone' };
  }

  return {
    address: { label, recipientName, street, city, phone }
  };
}

module.exports = {
  EMAIL_REGEX,
  PK_PHONE_REGEX,
  FREE_DELIVERY_THRESHOLD,
  DEFAULT_DELIVERY_FEE,
  calculateVoucherDiscount,
  calculateDeliveryFee,
  validateAddressPayload
};
