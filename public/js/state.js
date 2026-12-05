const FREE_DELIVERY_THRESHOLD = 2500;
const DEFAULT_DELIVERY_FEE = 150;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_err) {
    return fallback;
  }
}

export const state = {
  view: 'home',
  history: [],
  token: localStorage.getItem('daraz_token') || null,
  user: readJson('daraz_user', null),
  cart: readJson('daraz_cart', []),
  voucher: readJson('daraz_voucher', null),
  paymentMethod: localStorage.getItem('daraz_payment') || 'Cash on Delivery',
  selectedAddressId: null,
  authTab: 'login',
  pendingCheckout: false,
  selectedProductId: null,
  currentProduct: null,
  productOptions: { color: '', size: '', qty: 1 },
  products: [],
  availableBrands: [],
  availableCategories: ['Mobiles', 'Fashion', 'Gadgets', 'Accessories', 'More'],
  vouchers: [],
  orders: [],
  currentOrder: null,
  editingCartIndex: null,
  cancelTargetOrderId: null,
  filters: {
    q: '',
    category: 'All',
    brand: 'All',
    maxPrice: '',
    minRating: '',
    dealsOnly: false,
    sort: 'popular',
    openPanel: null
  }
};

export function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  if (token) localStorage.setItem('daraz_token', token);
  else localStorage.removeItem('daraz_token');

  if (user) localStorage.setItem('daraz_user', JSON.stringify(user));
  else localStorage.removeItem('daraz_user');
}

export function saveCart() {
  localStorage.setItem('daraz_cart', JSON.stringify(state.cart));
}

export function saveVoucher(voucher) {
  state.voucher = voucher;
  if (voucher) localStorage.setItem('daraz_voucher', JSON.stringify(voucher));
  else localStorage.removeItem('daraz_voucher');
}

export function savePaymentMethod(method) {
  state.paymentMethod = method;
  localStorage.setItem('daraz_payment', method);
}

export function getCartCount() {
  return state.cart.reduce((sum, item) => sum + Number(item.qty || 1), 0);
}

export function getCartTotals() {
  const itemCount = getCartCount();
  const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  let deliveryFee = 0;

  if (state.cart.length > 0 && subtotal < FREE_DELIVERY_THRESHOLD) {
    const fees = state.cart.map((item) =>
      typeof item.deliveryFee === 'number' ? item.deliveryFee : DEFAULT_DELIVERY_FEE
    );
    deliveryFee = Math.max(...fees);
  }

  let discount = 0;
  if (state.voucher && subtotal > 0) {
    discount = Math.min(Number(state.voucher.discount || 0), subtotal);
  }

  const total = Math.max(0, subtotal + deliveryFee - discount);
  return { itemCount, subtotal, deliveryFee, discount, total };
}

export function getCheckoutAddress() {
  const addresses = state.user?.addresses || [];
  if (!addresses.length) return null;
  if (state.selectedAddressId) {
    const match = addresses.find((a) => String(a._id) === String(state.selectedAddressId));
    if (match) return match;
  }
  return addresses.find((a) => a.isDefault) || addresses[0];
}

export function getActiveFilterChips() {
  const chips = [];
  if (state.filters.category && state.filters.category !== 'All') {
    chips.push({ key: 'category', label: state.filters.category });
  }
  if (state.filters.maxPrice) {
    chips.push({ key: 'maxPrice', label: `Under Rs ${Number(state.filters.maxPrice).toLocaleString('en-PK')}` });
  }
  if (state.filters.brand && state.filters.brand !== 'All') {
    chips.push({ key: 'brand', label: state.filters.brand });
  }
  if (state.filters.minRating) {
    chips.push({ key: 'minRating', label: `${state.filters.minRating} stars +` });
  }
  if (state.filters.dealsOnly && state.view !== 'deals') {
    chips.push({ key: 'dealsOnly', label: 'Deals only' });
  }
  return chips;
}

export function clearAllFilters({ keepQuery = false } = {}) {
  if (!keepQuery) state.filters.q = '';
  state.filters.category = 'All';
  state.filters.brand = 'All';
  state.filters.maxPrice = '';
  state.filters.minRating = '';
  state.filters.dealsOnly = false;
  state.filters.openPanel = null;
}

export function formatRs(amount) {
  return `Rs ${Number(amount || 0).toLocaleString('en-PK')}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
