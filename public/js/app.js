import { apiRequest } from './api.js';
import {
  state,
  saveAuth,
  saveCart,
  saveVoucher,
  savePaymentMethod,
  getCartCount,
  getCartTotals,
  getCheckoutAddress,
  getActiveFilterChips,
  clearAllFilters,
  formatRs,
  escapeHtml
} from './state.js';
import { initAccessibleValidation, initFormControls, validateForm } from './validation.js';

const headerEl = document.getElementById('app-header');
const mainEl = document.getElementById('main-content');
const navEl = document.getElementById('bottom-nav');
const navCartBadge = document.getElementById('nav-cart-badge');
const toastRegion = document.getElementById('toast-region');

let countdownTimer = null;
let toastTimer = null;

const CATEGORY_ICONS = {
  Mobiles: `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>`,
  Fashion: `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4l3 2 3-2 4 2 2 4-3 2-1-2v10H7V10l-1 2-3-2 2-4 4-2z"/></svg>`,
  Gadgets: `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>`,
  Accessories: `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M9 2h6v4H9zM9 18h6v4H9z"/></svg>`,
  More: `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`
};

function showToast(message) {
  clearTimeout(toastTimer);
  toastRegion.innerHTML = `<div class="toast-msg">${escapeHtml(message)}</div>`;
  toastTimer = setTimeout(() => {
    toastRegion.innerHTML = '';
  }, 3000);
}

function updateCartBadges() {
  const count = getCartCount();
  if (count > 0) {
    navCartBadge.hidden = false;
    navCartBadge.textContent = String(count);
  } else {
    navCartBadge.hidden = true;
    navCartBadge.textContent = '0';
  }
}

function setActiveNavTab() {
  const navMap = {
    home: 'home',
    search: 'home',
    product: 'home',
    categories: 'categories',
    deals: 'deals',
    cart: 'cart',
    review: 'cart',
    confirmation: 'account',
    track: 'account',
    account: 'account'
  };
  const activeKey = navMap[state.view] || 'home';
  navEl.querySelectorAll('.nav-tab').forEach((btn) => {
    if (btn.dataset.nav === activeKey) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
}

function navigate(nextView, { pushHistory = true } = {}) {
  if (pushHistory && state.view !== nextView) {
    state.history.push(state.view);
  }
  state.view = nextView;
  state.filters.openPanel = null;
  render();
  mainEl.scrollTo({ top: 0, behavior: 'instant' });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function goBack() {
  const prev = state.history.pop();
  navigate(prev || 'home', { pushHistory: false });
}

async function loadProducts() {
  const params = new URLSearchParams();
  if (state.filters.q.trim()) params.set('q', state.filters.q.trim());
  if (state.filters.category && state.filters.category !== 'All') params.set('category', state.filters.category);
  if (state.filters.brand && state.filters.brand !== 'All') params.set('brand', state.filters.brand);
  if (state.filters.maxPrice) params.set('maxPrice', state.filters.maxPrice);
  if (state.filters.minRating) params.set('minRating', state.filters.minRating);
  if (state.filters.dealsOnly || state.view === 'deals') params.set('deals', 'true');
  if (state.filters.sort) params.set('sort', state.filters.sort);

  const data = await apiRequest(`/api/products?${params.toString()}`);
  state.products = data.products || [];
  state.availableBrands = data.availableBrands || [];
  if (data.availableCategories?.length) {
    state.availableCategories = ['Mobiles', 'Fashion', 'Gadgets', 'Accessories', 'More'];
  }
}

async function loadVouchers() {
  const data = await apiRequest('/api/vouchers');
  state.vouchers = data.vouchers || [];
}

async function refreshUserAndOrders() {
  if (!state.token) return;
  try {
    const [meData, ordersData] = await Promise.all([
      apiRequest('/api/auth/me'),
      apiRequest('/api/orders')
    ]);
    saveAuth(state.token, meData.user);
    state.orders = ordersData.orders || [];
  } catch (err) {
    if (err.status === 401) {
      saveAuth(null, null);
      state.orders = [];
    }
  }
}

function addToCart(product, { color, size, qty = 1 } = {}) {
  const chosenColor = color || product.colors?.[0] || 'Black';
  const chosenSize = size || product.sizes?.[0] || 'Standard';
  const existing = state.cart.find(
    (item) =>
      String(item.productId) === String(product._id) &&
      item.color === chosenColor &&
      item.size === chosenSize
  );

  if (existing) {
    existing.qty = Math.min(20, existing.qty + qty);
  } else {
    state.cart.push({
      productId: product._id,
      name: product.name,
      image: product.image,
      price: product.price,
      deliveryFee: product.deliveryFee,
      color: chosenColor,
      size: chosenSize,
      qty,
      colors: product.colors || ['Black'],
      sizes: product.sizes || ['Standard']
    });
  }
  saveCart();
  updateCartBadges();
  syncVoucherWithSubtotal();
}

async function syncVoucherWithSubtotal() {
  if (!state.voucher) return;
  const { subtotal } = getCartTotals();
  if (subtotal <= 0) {
    saveVoucher(null);
    return;
  }
  try {
    const res = await apiRequest('/api/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({ code: state.voucher.code, subtotal })
    });
    saveVoucher({ code: res.code, discount: res.discount, description: res.description });
  } catch (_err) {
    saveVoucher(null);
  }
}

/* ---------- Reusable UI Renderers ---------- */

function renderHeader() {
  const count = getCartCount();
  const isSearchTop = ['home', 'search', 'deals', 'categories'].includes(state.view);

  if (isSearchTop) {
    headerEl.innerHTML = `
      <div class="header-search-row">
        <search class="search-form">
          <form id="global-search-form" class="header-search-row" style="width:100%" action="#" method="GET">
            <label for="global-search-input" class="visually-hidden">Search for products</label>
            <input
              type="search"
              id="global-search-input"
              name="q"
              class="search-input"
              value="${escapeHtml(state.filters.q)}"
              placeholder="Search for products..."
              autocomplete="off"
            >
            <button type="submit" class="search-submit-btn" aria-label="Search products">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
            </button>
          </form>
        </search>
        <button type="button" class="header-cart-btn" data-action="open-cart" aria-label="Open Cart (${count} items)">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.2a1 1 0 0 0 1 .8h9.7a1 1 0 0 0 1-.8L21 7H6"/></svg>
          <span>Cart</span>
          ${count > 0 ? `<span class="cart-pill-count">${count}</span>` : ''}
        </button>
      </div>
    `;
    return;
  }

  const titleMap = {
    product: state.currentProduct?.name || 'Product Details',
    cart: 'Shopping Cart',
    review: 'Review your order',
    confirmation: 'Order Confirmation',
    track: 'Track Order',
    account: state.user ? 'My Account' : 'Sign In or Register'
  };

  headerEl.innerHTML = `
    <div class="header-title-row">
      <button type="button" class="icon-btn" data-action="go-back" aria-label="Go back">←</button>
      <p class="header-screen-title">${escapeHtml(titleMap[state.view] || 'Daraz Redesign')}</p>
      <button type="button" class="header-cart-btn" data-action="open-cart" aria-label="Open Cart (${count} items)">
        <span>Cart</span>
        ${count > 0 ? `<span class="cart-pill-count">${count}</span>` : ''}
      </button>
    </div>
  `;
}

function renderProductCard(product) {
  const deliveryLabel = product.deliveryFee === 0 ? 'Free delivery' : `+ ${formatRs(product.deliveryFee)} delivery`;
  return `
    <article class="product-card">
      <button type="button" class="product-card-btn" data-action="open-product" data-id="${escapeHtml(product._id)}">
        <div class="product-thumb-wrap">
          <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.altText)}" width="320" height="240" loading="lazy">
          ${product.isDeal ? '<span class="deal-tag">Deal</span>' : ''}
        </div>
        <div class="product-card-body">
          <h3 class="product-name">${escapeHtml(product.name)}</h3>
          <div class="product-price-row">
            <span class="product-price">${formatRs(product.price)}</span>
            ${product.originalPrice > product.price ? `<span class="product-orig-price">${formatRs(product.originalPrice)}</span>` : ''}
          </div>
          <div class="product-meta-row">
            <span>${escapeHtml(product.brand)}</span>
            <span class="rating-badge">${product.rating.toFixed(1)} ★</span>
          </div>
          <span class="delivery-hint">${deliveryLabel}</span>
        </div>
      </button>
      <div class="card-add-wrap">
        <button type="button" class="btn btn-soft btn-sm btn-block" data-action="quick-add" data-id="${escapeHtml(product._id)}">
          Add to Cart
        </button>
      </div>
    </article>
  `;
}

function renderConsistentFilterBar() {
  const { category, maxPrice, brand, minRating, openPanel } = state.filters;
  const chips = getActiveFilterChips();

  let panelHtml = '';
  if (openPanel === 'category') {
    const cats = ['All', 'Mobiles', 'Fashion', 'Gadgets', 'Accessories'];
    panelHtml = `
      <div id="filter-panel" class="filter-popover" role="region" aria-label="Filter by category">
        <p class="filter-popover-title">Select Category</p>
        <div class="filter-option-grid">
          ${cats
            .map(
              (c) => `
            <button type="button" class="pill-btn" data-filter-set="category" data-val="${escapeHtml(c)}" aria-pressed="${category === c}">
              ${escapeHtml(c)}
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (openPanel === 'price') {
    const tiers = [
      { label: 'Any Price', val: '' },
      { label: 'Under Rs 500', val: '500' },
      { label: 'Under Rs 1,000', val: '1000' },
      { label: 'Under Rs 2,000', val: '2000' }
    ];
    panelHtml = `
      <div id="filter-panel" class="filter-popover" role="region" aria-label="Filter by price">
        <p class="filter-popover-title">Maximum Price</p>
        <div class="filter-option-grid">
          ${tiers
            .map(
              (t) => `
            <button type="button" class="pill-btn" data-filter-set="maxPrice" data-val="${t.val}" aria-pressed="${String(maxPrice) === t.val}">
              ${t.label}
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (openPanel === 'brand') {
    const brands = ['All', ...state.availableBrands];
    panelHtml = `
      <div id="filter-panel" class="filter-popover" role="region" aria-label="Filter by brand">
        <p class="filter-popover-title">Select Brand</p>
        <div class="filter-option-grid">
          ${brands
            .map(
              (b) => `
            <button type="button" class="pill-btn" data-filter-set="brand" data-val="${escapeHtml(b)}" aria-pressed="${brand === b}">
              ${escapeHtml(b)}
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (openPanel === 'rating') {
    const ratings = [
      { label: 'Any Rating', val: '' },
      { label: '4 stars +', val: '4' },
      { label: '4.5 stars +', val: '4.5' }
    ];
    panelHtml = `
      <div id="filter-panel" class="filter-popover" role="region" aria-label="Filter by rating">
        <p class="filter-popover-title">Minimum Rating</p>
        <div class="filter-option-grid">
          ${ratings
            .map(
              (r) => `
            <button type="button" class="pill-btn" data-filter-set="minRating" data-val="${r.val}" aria-pressed="${String(minRating) === r.val}">
              ${r.label}
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  return `
    <section class="filter-bar-wrap" aria-label="Product filters">
      <div class="filter-bar">
        <button type="button" class="filter-trigger ${category !== 'All' ? 'is-active' : ''}" data-filter-panel="category" aria-expanded="${openPanel === 'category'}" aria-controls="filter-panel">
          Filter ▾
        </button>
        <button type="button" class="filter-trigger ${maxPrice ? 'is-active' : ''}" data-filter-panel="price" aria-expanded="${openPanel === 'price'}" aria-controls="filter-panel">
          Price ▾
        </button>
        <button type="button" class="filter-trigger ${brand !== 'All' ? 'is-active' : ''}" data-filter-panel="brand" aria-expanded="${openPanel === 'brand'}" aria-controls="filter-panel">
          Brand ▾
        </button>
        <button type="button" class="filter-trigger ${minRating ? 'is-active' : ''}" data-filter-panel="rating" aria-expanded="${openPanel === 'rating'}" aria-controls="filter-panel">
          Rating ▾
        </button>
      </div>
      ${panelHtml}
      ${
        chips.length > 0
          ? `
        <div class="active-chips-row">
          ${chips
            .map(
              (chip) => `
            <button type="button" class="filter-chip" data-remove-chip="${chip.key}" aria-label="Remove filter ${escapeHtml(chip.label)}">
              <span class="filter-chip-tick" aria-hidden="true">✓</span>
              <span>${escapeHtml(chip.label)}</span>
              <span aria-hidden="true">×</span>
            </button>`
            )
            .join('')}
          <button type="button" class="clear-all-btn" data-action="clear-all-filters">Clear all</button>
        </div>`
          : ''
      }
      <div class="results-meta">
        <span><strong>${state.products.length}</strong> ${state.products.length === 1 ? 'result' : 'results'}${state.filters.q ? ` for "${escapeHtml(state.filters.q)}"` : ''}</span>
        <label class="visually-hidden" for="sort-select">Sort products</label>
        <select id="sort-select" class="sort-select">
          <option value="popular" ${state.filters.sort === 'popular' ? 'selected' : ''}>Sort: Popular</option>
          <option value="price_asc" ${state.filters.sort === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
          <option value="price_desc" ${state.filters.sort === 'price_desc' ? 'selected' : ''}>Price: High to Low</option>
          <option value="rating_desc" ${state.filters.sort === 'rating_desc' ? 'selected' : ''}>Top Rated</option>
        </select>
      </div>
    </section>
  `;
}

function renderOrderSummaryCard(totals) {
  return `
    <section class="card" aria-label="Order summary">
      <h2 class="section-title">Order summary</h2>
      <div class="summary-lines">
        <div class="summary-row">
          <span>Items (${totals.itemCount})</span>
          <span>${formatRs(totals.subtotal)}</span>
        </div>
        <div class="summary-row">
          <span>Delivery</span>
          <span>${totals.deliveryFee === 0 ? 'Free' : formatRs(totals.deliveryFee)}</span>
        </div>
        <div class="summary-row ${totals.discount > 0 ? 'summary-discount' : ''}">
          <span>Voucher ${state.voucher ? `(${escapeHtml(state.voucher.code)})` : ''}</span>
          <span>${totals.discount > 0 ? `- ${formatRs(totals.discount)}` : 'Rs 0'}</span>
        </div>
        <hr class="summary-divider">
        <div class="summary-row summary-total">
          <span>Total</span>
          <span>${formatRs(totals.total)}</span>
        </div>
      </div>
    </section>
  `;
}

/* ---------- Screen Views ---------- */

function renderHomeView() {
  document.title = 'Home | Daraz Redesign';
  const deals = state.products.filter((p) => p.isDeal).slice(0, 4);
  const categories = ['Mobiles', 'Fashion', 'Gadgets', 'Accessories', 'More'];

  mainEl.innerHTML = `
    <h1 class="visually-hidden">Daraz Home</h1>

    <section class="cat-row" aria-label="Main categories">
      ${categories
        .map(
          (cat) => `
        <button type="button" class="cat-circle-btn" data-action="home-category" data-category="${escapeHtml(cat)}">
          <span class="cat-circle-icon">${CATEGORY_ICONS[cat] || ''}</span>
          <span class="cat-circle-label">${escapeHtml(cat)}</span>
        </button>`
        )
        .join('')}
    </section>

    <section class="hero-banner" aria-label="Main offer">
      <div>
        <span class="hero-kicker">One Clean Offer</span>
        <h2 class="hero-title">Student Week: Extra 10% Off</h2>
        <p class="hero-sub">Use code <strong>SAVE10</strong> on orders above Rs 400.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-deals">View Deals</button>
    </section>

    <section aria-labelledby="deals-heading">
      <div class="section-header" style="margin-bottom: 10px;">
        <h2 id="deals-heading" class="section-title">Deals for you</h2>
        <button type="button" class="link-btn" data-action="open-deals">See all &gt;</button>
      </div>
      <div class="product-grid">
        ${deals.map(renderProductCard).join('')}
      </div>
    </section>
  `;
}

function renderSearchView() {
  document.title = state.filters.q
    ? `Search: ${state.filters.q} | Daraz Redesign`
    : 'Search Results | Daraz Redesign';

  mainEl.innerHTML = `
    <h1 class="screen-h1">Search Results</h1>
    ${renderConsistentFilterBar()}
    ${
      state.products.length > 0
        ? `<div class="product-grid">${state.products.map(renderProductCard).join('')}</div>`
        : `
      <div class="empty-state">
        <p class="card-strong">No matching products found</p>
        <p class="card-sub">Try clearing one or more filters or searching another keyword like "charger" or "wallet".</p>
        <button type="button" class="btn btn-primary" data-action="clear-all-filters">Clear all filters</button>
      </div>`
    }
  `;
}

function renderCategoriesView() {
  document.title = 'Categories | Daraz Redesign';
  const cats = [
    { name: 'Mobiles', desc: 'Phone covers, charging cables, and wireless earbuds' },
    { name: 'Fashion', desc: 'T-shirts, sports caps, and cotton polo shirts' },
    { name: 'Gadgets', desc: '20W fast chargers, car chargers, and Qi pads' },
    { name: 'Accessories', desc: 'Leather wallets, Casio wrist watches, and rings' }
  ];

  mainEl.innerHTML = `
    <h1 class="screen-h1">Browse Categories</h1>
    <p class="card-sub">Pick a category to jump directly into filtered results with consistent sorting.</p>
    ${cats
      .map(
        (cat) => `
      <button type="button" class="card" style="text-align:left; width:100%" data-action="pick-category" data-category="${escapeHtml(cat.name)}">
        <div class="card-head-row" style="width:100%; align-items:center;">
          <div style="display:flex; align-items:center; gap:12px;">
            <span class="cat-circle-icon">${CATEGORY_ICONS[cat.name] || ''}</span>
            <div>
              <p class="card-strong">${escapeHtml(cat.name)}</p>
              <p class="card-sub">${escapeHtml(cat.desc)}</p>
            </div>
          </div>
          <span aria-hidden="true" style="font-weight:700; color:var(--daraz-orange-strong)">&gt;</span>
        </div>
      </button>`
      )
      .join('')}
  `;
}

function renderDealsView() {
  document.title = 'Deals & Vouchers | Daraz Redesign';
  mainEl.innerHTML = `
    <h1 class="screen-h1">Deals &amp; Student Vouchers</h1>
    <p class="card-sub">All promotions live here in one place so the Home screen stays calm and focused.</p>

    <section class="card" aria-label="Available vouchers">
      <h2 class="section-title">Saved Vouchers</h2>
      <div class="voucher-pills">
        ${state.vouchers
          .map(
            (v) => `
          <button type="button" class="pill-btn" data-action="apply-voucher-code" data-code="${escapeHtml(v.code)}" aria-pressed="${state.voucher?.code === v.code}">
            <strong>${escapeHtml(v.code)}</strong> · ${escapeHtml(v.description)}
          </button>`
          )
          .join('')}
      </div>
    </section>

    ${renderConsistentFilterBar()}

    <div class="product-grid">
      ${state.products.map(renderProductCard).join('')}
    </div>
  `;
}

function renderProductDetailView() {
  const product = state.currentProduct;
  if (!product) {
    mainEl.innerHTML = `<div class="empty-state"><p>Loading product...</p></div>`;
    return;
  }
  document.title = `${product.name} | Daraz Redesign`;

  const selectedColor = state.productOptions.color || product.colors[0];
  const selectedSize = state.productOptions.size || product.sizes[0];
  const qty = state.productOptions.qty || 1;
  const deliveryText =
    product.deliveryFee === 0
      ? 'Free delivery on this item • Estimated 3 days'
      : `Delivery: ${formatRs(product.deliveryFee)} (Free over Rs 2,500) • Estimated 3 days`;

  mainEl.innerHTML = `
    <div class="detail-hero">
      <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.altText)}" width="320" height="240">
    </div>

    <section class="card">
      <div class="card-head-row">
        <div>
          <p class="card-kicker">${escapeHtml(product.brand)} · ${escapeHtml(product.category)}</p>
          <h1 class="screen-h1">${escapeHtml(product.name)}</h1>
        </div>
        <span class="rating-badge">${product.rating.toFixed(1)} ★ (${product.reviewCount})</span>
      </div>

      <div class="product-price-row">
        <span class="product-price" style="font-size:1.3rem;">${formatRs(product.price)}</span>
        ${product.originalPrice > product.price ? `<span class="product-orig-price" style="font-size:0.9rem;">${formatRs(product.originalPrice)}</span>` : ''}
      </div>

      <div class="upfront-delivery-box">${escapeHtml(deliveryText)}</div>

      <p class="card-sub">${escapeHtml(product.description)}</p>
    </section>

    <section class="card" aria-label="Choose options">
      <div class="variant-group">
        <span class="variant-label">Colour: ${escapeHtml(selectedColor)}</span>
        <div class="variant-pills">
          ${product.colors
            .map(
              (c) => `
            <button type="button" class="pill-btn" data-option-color="${escapeHtml(c)}" aria-pressed="${selectedColor === c}">
              ${escapeHtml(c)}
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="variant-group">
        <span class="variant-label">Size / Variant: ${escapeHtml(selectedSize)}</span>
        <div class="variant-pills">
          ${product.sizes
            .map(
              (s) => `
            <button type="button" class="pill-btn" data-option-size="${escapeHtml(s)}" aria-pressed="${selectedSize === s}">
              ${escapeHtml(s)}
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="variant-group">
        <span class="variant-label">Quantity</span>
        <div class="qty-controls" style="margin-top:0">
          <button type="button" class="qty-btn" data-detail-qty="-1" aria-label="Decrease quantity">-</button>
          <span class="qty-value">${qty}</span>
          <button type="button" class="qty-btn" data-detail-qty="1" aria-label="Increase quantity">+</button>
        </div>
      </div>

      <div class="action-row-2">
        <button type="button" class="btn btn-secondary" data-action="detail-add-cart">Add to Cart</button>
        <button type="button" class="btn btn-primary" data-action="detail-buy-now">Buy Now</button>
      </div>
    </section>
  `;
}

function renderCartView() {
  document.title = 'Shopping Cart | Daraz Redesign';
  if (!state.cart.length) {
    mainEl.innerHTML = `
      <h1 class="screen-h1">Your Cart</h1>
      <div class="empty-state">
        <p class="card-strong">Your cart is empty</p>
        <p class="card-sub">Explore student deals or search for chargers, wallets, watches, or t-shirts.</p>
        <button type="button" class="btn btn-primary" data-action="open-deals">Browse Deals</button>
      </div>
    `;
    return;
  }

  const totals = getCartTotals();
  const freeGap = Math.max(0, 2500 - totals.subtotal);

  mainEl.innerHTML = `
    <h1 class="screen-h1">Your Cart (${totals.itemCount})</h1>

    ${state.cart
      .map(
        (item, idx) => `
      <article class="card">
        <div class="cart-item-row">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="cart-thumb">
          <div class="cart-item-info">
            <div class="card-head-row">
              <h2 class="card-strong">${escapeHtml(item.name)}</h2>
              <button type="button" class="btn btn-secondary btn-sm" data-action="edit-cart-item" data-index="${idx}" aria-label="Edit ${escapeHtml(item.name)}">Edit</button>
            </div>
            <p class="card-sub">Colour: ${escapeHtml(item.color)} · Size: ${escapeHtml(item.size)}</p>
            <p class="product-price" style="margin:4px 0 0;">${formatRs(item.price)}</p>
            <div class="card-head-row" style="align-items:center; margin-top:4px;">
              <div class="qty-controls" style="margin-top:0;">
                <button type="button" class="qty-btn" data-cart-qty="-1" data-index="${idx}" aria-label="Decrease quantity of ${escapeHtml(item.name)}">-</button>
                <span class="qty-value">${item.qty}</span>
                <button type="button" class="qty-btn" data-cart-qty="1" data-index="${idx}" aria-label="Increase quantity of ${escapeHtml(item.name)}">+</button>
              </div>
              <button type="button" class="link-btn" data-action="remove-cart-item" data-index="${idx}" style="color:var(--danger);">Remove</button>
            </div>
          </div>
        </div>
      </article>`
      )
      .join('')}

    <section class="card" aria-label="Apply voucher">
      <h2 class="section-title">Voucher</h2>
      <form id="voucher-form" novalidate>
        <div class="voucher-form-row">
          <div class="field">
            <label for="voucher-code-input" class="visually-hidden">Voucher code</label>
            <input type="text" id="voucher-code-input" name="code" required value="${escapeHtml(state.voucher?.code || '')}" placeholder="Enter code (e.g. SAVE10)" data-error="voucher-code-error" style="text-transform:uppercase;">
            <div id="voucher-code-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter a voucher code to apply.</div>
          </div>
          <button type="submit" class="btn btn-secondary">Apply</button>
        </div>
      </form>
      <p id="voucher-feedback" class="card-sub" style="margin-top:0;"></p>
      ${
        state.vouchers.length
          ? `<div class="voucher-pills">
          ${state.vouchers
            .map(
              (v) => `
            <button type="button" class="pill-btn" data-action="apply-voucher-code" data-code="${escapeHtml(v.code)}" aria-pressed="${state.voucher?.code === v.code}">
              ${escapeHtml(v.code)}
            </button>`
            )
            .join('')}
        </div>`
          : ''
      }
    </section>

    ${
      freeGap > 0
        ? `<div class="notice-pill">Add ${formatRs(freeGap)} more for Free Delivery (currently ${formatRs(totals.deliveryFee)}).</div>`
        : `<div class="upfront-delivery-box">✓ You unlocked Free Delivery on this order!</div>`
    }

    ${renderOrderSummaryCard(totals)}

    <button type="button" class="btn btn-primary btn-block" data-action="proceed-to-review">
      Proceed to Review Order (${formatRs(totals.total)})
    </button>
  `;
}

function renderReviewOrderView() {
  document.title = 'Review your order | Daraz Redesign';
  if (!state.cart.length) {
    navigate('cart', { pushHistory: false });
    return;
  }

  const address = getCheckoutAddress();
  const totals = getCartTotals();

  mainEl.innerHTML = `
    <h1 class="screen-h1">Review your order</h1>

    <section class="card" aria-label="Delivery address">
      <div class="card-head-row">
        <div>
          <p class="card-kicker">Deliver to</p>
          ${
            address
              ? `
            <p class="card-strong">${escapeHtml(address.recipientName)}, ${escapeHtml(address.street)}</p>
            <p class="card-sub">${escapeHtml(address.city)}, ${escapeHtml(address.phone)}</p>`
              : `
            <p class="card-strong" style="color:var(--danger);">No delivery address saved</p>
            <p class="card-sub">Please add your delivery address before placing the order.</p>`
          }
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="open-address-dialog" aria-label="Edit delivery address">
          ${address ? 'Edit' : 'Add'}
        </button>
      </div>
    </section>

    ${state.cart
      .map(
        (item, idx) => `
      <section class="card" aria-label="Order item ${escapeHtml(item.name)}">
        <div class="cart-item-row">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="cart-thumb">
          <div class="cart-item-info">
            <div class="card-head-row">
              <div>
                <p class="card-strong">${escapeHtml(item.name.includes(item.color) ? item.name : `${item.name} (${item.color})`)}</p>
                <p class="card-sub">Size: ${escapeHtml(item.size)} &nbsp; Qty: ${item.qty}</p>
                <p class="product-price" style="margin:6px 0 0;">${formatRs(item.price * item.qty)}</p>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-action="edit-cart-item" data-index="${idx}" aria-label="Edit ${escapeHtml(item.name)}">
                Edit
              </button>
            </div>
          </div>
        </div>
      </section>`
      )
      .join('')}

    <section class="card" aria-label="Payment method">
      <div class="card-head-row" style="align-items:center;">
        <p class="card-strong">Payment: ${escapeHtml(state.paymentMethod)}</p>
        <button type="button" class="btn btn-secondary btn-sm" data-action="open-payment-dialog" aria-label="Change payment method">
          Change
        </button>
      </div>
    </section>

    ${renderOrderSummaryCard(totals)}

    <div class="notice-pill">You can cancel within 30 minutes of ordering</div>

    <p id="place-order-error" class="server-error" hidden></p>

    <button type="button" id="place-order-btn" class="btn btn-primary btn-block" data-action="place-order">
      Place order · ${formatRs(totals.total)}
    </button>
  `;
}

function getRemainingMs(order) {
  if (!order?.cancelDeadline) return 0;
  return Math.max(0, new Date(order.cancelDeadline).getTime() - Date.now());
}

function formatCountdown(ms) {
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function renderCancelWindowCard(order) {
  if (order.status === 'Cancelled') {
    return `<div class="cancelled-banner">Order Cancelled on ${new Date(order.cancelledAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>`;
  }
  const remaining = getRemainingMs(order);
  if (order.status === 'Confirmed' && remaining > 0) {
    return `
      <div class="cancel-window-box">
        <div class="card-head-row" style="align-items:center;">
          <div>
            <p class="card-strong">Changed your mind?</p>
            <p class="card-sub" style="color:var(--warning-text);">
              Safe cancel window: <strong id="cancel-countdown">${formatCountdown(remaining)}</strong> remaining
            </p>
          </div>
          <button type="button" class="btn btn-danger btn-sm" data-action="open-cancel-dialog" data-order-id="${escapeHtml(order._id)}">
            Cancel Order
          </button>
        </div>
      </div>
    `;
  }
  return '';
}

function renderConfirmationView() {
  document.title = 'Order Confirmed | Daraz Redesign';
  const order = state.currentOrder;
  if (!order) {
    navigate('account', { pushHistory: false });
    return;
  }

  const eta = new Date(order.expectedDelivery).toLocaleDateString('en-PK', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });

  mainEl.innerHTML = `
    ${
      order.status === 'Cancelled'
        ? `<div class="cancelled-banner"><h1 class="screen-h1" style="color:var(--danger);">Order Cancelled</h1><p class="card-sub">Order ${escapeHtml(order.orderNumber)} was cancelled safely within the 30-minute window.</p></div>`
        : `
      <section class="confirmation-hero">
        <div class="confirmation-icon" aria-hidden="true">✓</div>
        <h1 class="screen-h1" style="color:var(--success);">Order Placed Successfully!</h1>
        <p class="card-sub" style="color:var(--text-primary); margin-top:6px;">
          Your order is confirmed and saved. You do not need to order again.
        </p>
      </section>`
    }

    <section class="card">
      <div class="summary-lines">
        <div class="summary-row"><span>Order Number</span><strong>${escapeHtml(order.orderNumber)}</strong></div>
        <div class="summary-row"><span>Total Amount</span><strong>${formatRs(order.total)}</strong></div>
        <div class="summary-row"><span>Payment</span><strong>${escapeHtml(order.paymentMethod)}</strong></div>
        <div class="summary-row"><span>Expected Delivery</span><strong>${escapeHtml(eta)}</strong></div>
      </div>
      <hr class="summary-divider">
      <p class="card-kicker">Deliver to</p>
      <p class="card-strong">${escapeHtml(order.deliveryAddress.recipientName)}, ${escapeHtml(order.deliveryAddress.street)}</p>
      <p class="card-sub">${escapeHtml(order.deliveryAddress.city)} · ${escapeHtml(order.deliveryAddress.phone)}</p>
    </section>

    ${renderCancelWindowCard(order)}

    <div class="action-row-2">
      <button type="button" class="btn btn-primary" data-action="open-track-order" data-order-id="${escapeHtml(order._id)}">Track Order</button>
      <button type="button" class="btn btn-secondary" data-action="go-home">Continue Shopping</button>
    </div>
  `;
}

function renderTrackOrderView() {
  document.title = 'Track Order | Daraz Redesign';
  const order = state.currentOrder;
  if (!order) {
    navigate('account', { pushHistory: false });
    return;
  }

  const steps = ['Confirmed', 'Packed', 'Out for Delivery', 'Delivered'];
  const currentIdx = steps.indexOf(order.status);
  const eta = new Date(order.expectedDelivery).toLocaleDateString('en-PK', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });

  mainEl.innerHTML = `
    <section class="card">
      <div class="card-head-row">
        <div>
          <p class="card-kicker">Order Number</p>
          <h1 class="screen-h1">${escapeHtml(order.orderNumber)}</h1>
          <p class="card-sub">Expected delivery: ${escapeHtml(eta)}</p>
        </div>
        <span class="status-badge ${order.status === 'Cancelled' ? 'status-cancelled' : 'status-confirmed'}">${escapeHtml(order.status)}</span>
      </div>
    </section>

    <section class="card" aria-label="Order progress">
      <h2 class="section-title">Delivery Progress</h2>
      ${
        order.status === 'Cancelled'
          ? `<div class="cancelled-banner">This order was cancelled. No charges apply.</div>`
          : `
        <ol class="timeline">
          ${steps
            .map((step, i) => {
              const done = i <= currentIdx;
              return `
              <li class="timeline-step ${done ? 'is-done' : ''}">
                <span class="timeline-dot" aria-hidden="true">${done ? '✓' : i + 1}</span>
                <span>${step}</span>
              </li>`;
            })
            .join('')}
        </ol>`
      }
    </section>

    ${renderCancelWindowCard(order)}

    <section class="card" aria-label="Items in order">
      <h2 class="section-title">Items &amp; Breakdown</h2>
      ${order.items
        .map(
          (it) => `
        <div class="summary-row">
          <span>${escapeHtml(it.name)} (${escapeHtml(it.color)}, ${escapeHtml(it.size)}) × ${it.qty}</span>
          <strong>${formatRs(it.price * it.qty)}</strong>
        </div>`
        )
        .join('')}
      <hr class="summary-divider">
      <div class="summary-row"><span>Delivery</span><span>${order.deliveryFee === 0 ? 'Free' : formatRs(order.deliveryFee)}</span></div>
      ${order.discount > 0 ? `<div class="summary-row summary-discount"><span>Voucher (${escapeHtml(order.voucherCode)})</span><span>- ${formatRs(order.discount)}</span></div>` : ''}
      <div class="summary-row summary-total"><span>Total (${escapeHtml(order.paymentMethod)})</span><span>${formatRs(order.total)}</span></div>
    </section>
  `;
}

function renderAccountView() {
  if (!state.user) {
    document.title = state.authTab === 'login' ? 'Sign In | Daraz Redesign' : 'Create Account | Daraz Redesign';
    mainEl.innerHTML = `
      <h1 class="screen-h1">${state.authTab === 'login' ? 'Sign In to Checkout' : 'Create Shopper Account'}</h1>
      ${state.pendingCheckout ? `<div class="notice-pill">Sign in to review your order and choose your delivery address.</div>` : ''}

      <div class="auth-tabs" role="tablist" aria-label="Authentication mode">
        <button type="button" class="btn ${state.authTab === 'login' ? 'btn-primary' : 'btn-secondary'}" data-auth-tab="login">Sign In</button>
        <button type="button" class="btn ${state.authTab === 'register' ? 'btn-primary' : 'btn-secondary'}" data-auth-tab="register">Register</button>
      </div>

      ${
        state.authTab === 'login'
          ? `
        <form id="login-form" class="card" novalidate>
          <div class="field">
            <label for="login-email">Email address</label>
            <span id="login-email-hint" class="hint">Format: you@numls.edu.pk</span>
            <input type="email" id="login-email" name="email" required autocomplete="email" aria-describedby="login-email-hint" data-error="login-email-error">
            <div id="login-email-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter a valid email address.</div>
          </div>
          <div class="field">
            <label for="login-password">Password</label>
            <div class="password-wrap">
              <input type="password" id="login-password" name="password" required minlength="6" autocomplete="current-password" data-error="login-password-error">
              <button type="button" class="btn btn-secondary btn-sm" data-toggle-pw="login-password" aria-pressed="false" aria-label="Show password">Show</button>
            </div>
            <div id="login-password-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Password must be at least 6 characters.</div>
          </div>
          <p id="auth-server-error" class="server-error" hidden></p>
          <button type="submit" class="btn btn-primary btn-block" id="login-submit-btn">Sign In</button>
        </form>

        <section class="card" aria-label="Demo Student Accounts">
          <h2 class="section-title">Demo Accounts (Iteration 1 Personas)</h2>
          <p class="card-sub">Tap any persona to auto-fill credentials (password: <code>password123</code>).</p>
          <div class="demo-persona-grid">
            <button type="button" class="demo-persona-btn" data-demo-email="ali@numls.edu.pk">
              <span><strong>Ali Naseem</strong> · Budget &amp; COD</span>
              <span style="color:var(--daraz-orange-strong); font-weight:600;">Fill</span>
            </button>
            <button type="button" class="demo-persona-btn" data-demo-email="raaid@numls.edu.pk">
              <span><strong>Raaid Malik</strong> · Fast search &amp; vouchers</span>
              <span style="color:var(--daraz-orange-strong); font-weight:600;">Fill</span>
            </button>
            <button type="button" class="demo-persona-btn" data-demo-email="faiz@numls.edu.pk">
              <span><strong>Faiz Jaffery</strong> · Address switch check</span>
              <span style="color:var(--daraz-orange-strong); font-weight:600;">Fill</span>
            </button>
          </div>
        </section>`
          : `
        <form id="register-form" class="card" novalidate>
          <div class="field">
            <label for="reg-name">Full name</label>
            <input type="text" id="reg-name" name="name" required minlength="2" autocomplete="name" data-error="reg-name-error">
            <div id="reg-name-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Name must be at least 2 characters.</div>
          </div>
          <div class="field">
            <label for="reg-email">Email address</label>
            <span id="reg-email-hint" class="hint">Format: name@example.com</span>
            <input type="email" id="reg-email" name="email" required autocomplete="email" aria-describedby="reg-email-hint" data-error="reg-email-error">
            <div id="reg-email-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter a valid email address.</div>
          </div>
          <div class="field">
            <label for="reg-phone">Mobile number</label>
            <span id="reg-phone-hint" class="hint">Format: 03XX-XXXXXXX</span>
            <input type="tel" id="reg-phone" name="phone" required inputmode="tel" autocomplete="tel" pattern="03\\d{2}-?\\d{7}" data-validate="pk-phone" aria-describedby="reg-phone-hint" data-error="reg-phone-error">
            <div id="reg-phone-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter a valid Pakistani mobile number (e.g., 0301-4567890).</div>
          </div>
          <div class="field">
            <label for="reg-street">Delivery address</label>
            <span id="reg-street-hint" class="hint">House, street, or hostel room (min 8 characters)</span>
            <input type="text" id="reg-street" name="street" required minlength="8" autocomplete="street-address" aria-describedby="reg-street-hint" data-error="reg-street-error">
            <div id="reg-street-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter at least 8 characters for your address.</div>
          </div>
          <div class="field">
            <label for="reg-city">City</label>
            <input type="text" id="reg-city" name="city" required minlength="2" value="Islamabad" autocomplete="address-level2" data-error="reg-city-error">
            <div id="reg-city-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Enter your city.</div>
          </div>
          <div class="field">
            <label for="reg-password">Password</label>
            <span id="reg-pw-hint" class="hint">At least 6 characters</span>
            <div class="password-wrap">
              <input type="password" id="reg-password" name="password" required minlength="6" autocomplete="new-password" aria-describedby="reg-pw-hint" data-error="reg-pw-error">
              <button type="button" class="btn btn-secondary btn-sm" data-toggle-pw="reg-password" aria-pressed="false" aria-label="Show password">Show</button>
            </div>
            <div id="reg-pw-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Password must be at least 6 characters.</div>
          </div>
          <div class="field">
            <label for="reg-confirm">Confirm password</label>
            <input type="password" id="reg-confirm" name="confirm" required minlength="6" data-match="reg-password" autocomplete="new-password" data-error="reg-confirm-error">
            <div id="reg-confirm-error" class="error-msg"><span role="img" aria-label="Error">✕</span> Passwords do not match.</div>
          </div>
          <p id="auth-server-error" class="server-error" hidden></p>
          <button type="submit" class="btn btn-primary btn-block" id="register-submit-btn">Create Account</button>
        </form>`
      }
    `;
    return;
  }

  document.title = 'My Account | Daraz Redesign';
  mainEl.innerHTML = `
    <section class="card">
      <div class="card-head-row" style="align-items:center;">
        <div>
          <p class="card-kicker">Signed in as</p>
          <h1 class="screen-h1">${escapeHtml(state.user.name)}</h1>
          <p class="card-sub">${escapeHtml(state.user.email)} · ${escapeHtml(state.user.phone)}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="logout">Sign Out</button>
      </div>
    </section>

    <section class="card" aria-label="Saved addresses">
      <div class="card-head-row" style="align-items:center;">
        <h2 class="section-title">Saved Addresses</h2>
        <button type="button" class="btn btn-soft btn-sm" data-action="open-address-dialog">+ Add / Edit</button>
      </div>
      ${
        state.user.addresses?.length
          ? state.user.addresses
              .map(
                (addr) => `
          <div style="border-top:1px solid var(--border); padding-top:8px;">
            <p class="card-strong">${escapeHtml(addr.label)} ${addr.isDefault ? '· Default' : ''}</p>
            <p class="card-sub">${escapeHtml(addr.recipientName)}, ${escapeHtml(addr.street)}, ${escapeHtml(addr.city)} (${escapeHtml(addr.phone)})</p>
          </div>`
              )
              .join('')
          : `<p class="card-sub">No addresses saved yet.</p>`
      }
    </section>

    <section class="card" aria-label="My orders">
      <h2 class="section-title">My Orders (${state.orders.length})</h2>
      ${
        state.orders.length
          ? state.orders
              .map(
                (o) => `
          <div style="border-top:1px solid var(--border); padding-top:10px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <p class="card-strong">${escapeHtml(o.orderNumber)} · ${formatRs(o.total)}</p>
              <p class="card-sub">${o.items.length} item(s) · <span class="status-badge ${o.status === 'Cancelled' ? 'status-cancelled' : 'status-confirmed'}">${escapeHtml(o.status)}</span></p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="open-track-order" data-order-id="${escapeHtml(o._id)}">Track</button>
          </div>`
              )
              .join('')
          : `<p class="card-sub">You haven't placed an order yet.</p>`
      }
    </section>
  `;
}

function render() {
  clearInterval(countdownTimer);
  renderHeader();
  updateCartBadges();
  setActiveNavTab();

  switch (state.view) {
    case 'home':
      renderHomeView();
      break;
    case 'search':
      renderSearchView();
      break;
    case 'categories':
      renderCategoriesView();
      break;
    case 'deals':
      renderDealsView();
      break;
    case 'product':
      renderProductDetailView();
      break;
    case 'cart':
      renderCartView();
      break;
    case 'review':
      renderReviewOrderView();
      break;
    case 'confirmation':
      renderConfirmationView();
      break;
    case 'track':
      renderTrackOrderView();
      break;
    case 'account':
      renderAccountView();
      break;
    default:
      renderHomeView();
  }

  initFormControls(mainEl);

  if (
    (state.view === 'confirmation' || state.view === 'track') &&
    state.currentOrder?.status === 'Confirmed' &&
    getRemainingMs(state.currentOrder) > 0
  ) {
    countdownTimer = setInterval(() => {
      const el = document.getElementById('cancel-countdown');
      if (!el) return;
      const ms = getRemainingMs(state.currentOrder);
      if (ms <= 0) {
        clearInterval(countdownTimer);
        render();
        return;
      }
      el.textContent = formatCountdown(ms);
    }, 1000);
  }
}

/* ---------- Native <dialog> Controllers ---------- */

function openAddressDialog() {
  const dialog = document.getElementById('edit-address-dialog');
  const picker = document.getElementById('saved-addresses-picker');
  const form = document.getElementById('address-form');
  const errBox = document.getElementById('address-form-server-error');
  errBox.hidden = true;

  const addresses = state.user?.addresses || [];
  const current = getCheckoutAddress();

  if (addresses.length) {
    picker.innerHTML = `
      <div class="card-head-row" style="align-items:center;">
        <p class="filter-popover-title" style="margin:0;">Saved Addresses</p>
        <button type="button" class="link-btn" style="min-block-size:36px; padding:2px 6px;" data-new-addr="true">+ Add new</button>
      </div>
      ${addresses
        .map(
          (a) => `
        <button type="button" class="saved-addr-option ${current && String(current._id) === String(a._id) ? 'is-selected' : ''}" data-pick-saved-addr="${escapeHtml(a._id)}">
          <span>
            <strong>${escapeHtml(a.label)}</strong> · ${escapeHtml(a.street)}, ${escapeHtml(a.city)}
          </span>
          <span>${current && String(current._id) === String(a._id) ? '✓' : 'Select'}</span>
        </button>`
        )
        .join('')}
    `;
  } else {
    picker.innerHTML = '';
  }

  form.reset();
  initFormControls(form);
  if (current) {
    document.getElementById('addr-id').value = current._id || '';
    document.getElementById('addr-label').value = current.label || 'Home';
    document.getElementById('addr-name').value = current.recipientName || state.user?.name || '';
    document.getElementById('addr-street').value = current.street || '';
    document.getElementById('addr-city').value = current.city || 'Islamabad';
    document.getElementById('addr-phone').value = current.phone || state.user?.phone || '';
    document.getElementById('addr-default').checked = Boolean(current.isDefault);
  } else {
    document.getElementById('addr-id').value = '';
    document.getElementById('addr-label').value = 'Home';
    document.getElementById('addr-name').value = state.user?.name || '';
    document.getElementById('addr-city').value = 'Islamabad';
    document.getElementById('addr-phone').value = state.user?.phone || '';
    document.getElementById('addr-default').checked = true;
  }

  dialog.showModal();
}

function openEditItemDialog(index) {
  const item = state.cart[index];
  if (!item) return;
  state.editingCartIndex = index;

  const dialog = document.getElementById('edit-item-dialog');
  document.getElementById('edit-item-name').textContent = item.name;

  const colorSel = document.getElementById('edit-item-color');
  colorSel.innerHTML = (item.colors || [item.color])
    .map((c) => `<option value="${escapeHtml(c)}" ${c === item.color ? 'selected' : ''}>${escapeHtml(c)}</option>`)
    .join('');

  const sizeSel = document.getElementById('edit-item-size');
  sizeSel.innerHTML = (item.sizes || [item.size])
    .map((s) => `<option value="${escapeHtml(s)}" ${s === item.size ? 'selected' : ''}>${escapeHtml(s)}</option>`)
    .join('');

  document.getElementById('edit-item-qty').value = item.qty;
  dialog.showModal();
}

function openPaymentDialog() {
  const dialog = document.getElementById('payment-dialog');
  const form = document.getElementById('payment-form');
  form.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
    radio.checked = radio.value === state.paymentMethod;
  });
  dialog.showModal();
}

function openCancelDialog(orderId) {
  state.cancelTargetOrderId = orderId;
  document.getElementById('cancel-dialog-error').hidden = true;
  document.getElementById('cancel-order-dialog').showModal();
}

/* ---------- Event Listeners & Actions ---------- */

async function applyFilterAndRefresh() {
  await loadProducts();
  render();
}

async function handleAction(action, target) {
  try {
    switch (action) {
    case 'go-home':
      clearAllFilters();
      await loadProducts();
      navigate('home');
      break;

    case 'go-back':
      goBack();
      break;

    case 'open-cart':
      if (!state.vouchers.length) await loadVouchers().catch(() => {});
      navigate('cart');
      break;

    case 'open-deals':
      clearAllFilters();
      state.filters.dealsOnly = true;
      await Promise.all([loadProducts(), loadVouchers().catch(() => {})]);
      navigate('deals');
      break;

    case 'home-category': {
      const cat = target.dataset.category;
      if (cat === 'More') {
        navigate('categories');
        return;
      }
      clearAllFilters();
      state.filters.category = cat;
      await loadProducts();
      navigate('search');
      break;
    }

    case 'pick-category': {
      clearAllFilters();
      state.filters.category = target.dataset.category;
      await loadProducts();
      navigate('search');
      break;
    }

    case 'clear-all-filters':
      clearAllFilters({ keepQuery: false });
      await applyFilterAndRefresh();
      break;

    case 'open-product': {
      const id = target.dataset.id;
      const data = await apiRequest(`/api/products/${id}`);
      state.currentProduct = data.product;
      state.selectedProductId = id;
      state.productOptions = {
        color: data.product.colors?.[0] || 'Black',
        size: data.product.sizes?.[0] || 'Standard',
        qty: 1
      };
      navigate('product');
      break;
    }

    case 'quick-add': {
      const product = state.products.find((p) => String(p._id) === String(target.dataset.id));
      if (!product) return;
      addToCart(product);
      showToast(`Added ${product.name} to cart`);
      render();
      break;
    }

    case 'detail-add-cart':
      if (!state.currentProduct) return;
      addToCart(state.currentProduct, state.productOptions);
      showToast(`Added ${state.currentProduct.name} to cart`);
      render();
      break;

    case 'detail-buy-now':
      if (!state.currentProduct) return;
      addToCart(state.currentProduct, state.productOptions);
      if (!state.user) {
        state.pendingCheckout = true;
        state.authTab = 'login';
        navigate('account');
      } else {
        navigate('review');
      }
      break;

    case 'edit-cart-item':
      openEditItemDialog(Number(target.dataset.index));
      break;

    case 'remove-cart-item':
      state.cart.splice(Number(target.dataset.index), 1);
      saveCart();
      await syncVoucherWithSubtotal();
      render();
      break;

    case 'apply-voucher-code': {
      const code = target.dataset.code;
      const { subtotal } = getCartTotals();
      if (subtotal === 0) {
        showToast('Add an item to your cart first to apply this voucher.');
        return;
      }
      try {
        const res = await apiRequest('/api/vouchers/validate', {
          method: 'POST',
          body: JSON.stringify({ code, subtotal })
        });
        saveVoucher({ code: res.code, discount: res.discount, description: res.description });
        showToast(`Voucher ${res.code} applied (-${formatRs(res.discount)})`);
        render();
      } catch (err) {
        showToast(err.message);
      }
      break;
    }

    case 'proceed-to-review':
      if (!state.user) {
        state.pendingCheckout = true;
        state.authTab = 'login';
        navigate('account');
      } else {
        navigate('review');
      }
      break;

    case 'open-address-dialog':
      openAddressDialog();
      break;

    case 'open-payment-dialog':
      openPaymentDialog();
      break;

    case 'place-order': {
      const address = getCheckoutAddress();
      const errEl = document.getElementById('place-order-error');
      if (!address) {
        errEl.textContent = 'Please add a delivery address first.';
        errEl.hidden = false;
        openAddressDialog();
        return;
      }
      errEl.hidden = true;
      const btn = document.getElementById('place-order-btn');
      btn.disabled = true;
      btn.textContent = 'Placing order...';
      try {
        const res = await apiRequest('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            items: state.cart.map((item) => ({
              productId: item.productId,
              size: item.size,
              color: item.color,
              qty: item.qty
            })),
            deliveryAddress: address,
            paymentMethod: state.paymentMethod,
            voucherCode: state.voucher?.code || null
          })
        });
        state.currentOrder = res.order;
        state.orders.unshift(res.order);
        state.cart = [];
        saveCart();
        saveVoucher(null);
        navigate('confirmation', { pushHistory: false });
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Place order';
      }
      break;
    }

    case 'open-cancel-dialog':
      openCancelDialog(target.dataset.orderId);
      break;

    case 'open-track-order': {
      const id = target.dataset.orderId;
      const data = await apiRequest(`/api/orders/${id}`);
      state.currentOrder = data.order;
      navigate('track');
      break;
    }

    case 'logout':
      saveAuth(null, null);
      state.orders = [];
      state.selectedAddressId = null;
      showToast('Signed out');
      render();
      break;

    default:
      break;
    }
  } catch (err) {
    showToast(err.message || 'Action failed. Please try again.');
  }
}

function setupEventDelegation() {
  // Bottom Nav
  navEl.addEventListener('click', async (e) => {
    const tab = e.target.closest('.nav-tab');
    if (!tab) return;
    const key = tab.dataset.nav;
    if (key === 'home') {
      clearAllFilters();
      await loadProducts();
      navigate('home');
    } else if (key === 'categories') {
      navigate('categories');
    } else if (key === 'deals') {
      clearAllFilters();
      state.filters.dealsOnly = true;
      await Promise.all([loadProducts(), loadVouchers().catch(() => {})]);
      navigate('deals');
    } else if (key === 'cart') {
      if (!state.vouchers.length) await loadVouchers().catch(() => {});
      navigate('cart');
    } else if (key === 'account') {
      state.pendingCheckout = false;
      await refreshUserAndOrders();
      navigate('account');
    }
  });

  // Search form inside header
  headerEl.addEventListener('submit', async (e) => {
    if (e.target.id !== 'global-search-form') return;
    e.preventDefault();
    const input = document.getElementById('global-search-input');
    state.filters.q = input.value.trim();
    state.filters.dealsOnly = false;
    await loadProducts();
    navigate('search');
  });

  headerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (btn) handleAction(btn.dataset.action, btn);
  });

  // Main view delegation
  mainEl.addEventListener('click', async (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      await handleAction(actionBtn.dataset.action, actionBtn);
      return;
    }

    const panelTrigger = e.target.closest('[data-filter-panel]');
    if (panelTrigger) {
      const next = panelTrigger.dataset.filterPanel;
      state.filters.openPanel = state.filters.openPanel === next ? null : next;
      render();
      return;
    }

    const filterOption = e.target.closest('[data-filter-set]');
    if (filterOption) {
      const key = filterOption.dataset.filterSet;
      state.filters[key] = filterOption.dataset.val;
      state.filters.openPanel = null;
      await applyFilterAndRefresh();
      return;
    }

    const chipRemove = e.target.closest('[data-remove-chip]');
    if (chipRemove) {
      const key = chipRemove.dataset.removeChip;
      if (key === 'category' || key === 'brand') state.filters[key] = 'All';
      else if (key === 'dealsOnly') state.filters.dealsOnly = false;
      else state.filters[key] = '';
      await applyFilterAndRefresh();
      return;
    }

    const colorBtn = e.target.closest('[data-option-color]');
    if (colorBtn) {
      state.productOptions.color = colorBtn.dataset.optionColor;
      render();
      return;
    }

    const sizeBtn = e.target.closest('[data-option-size]');
    if (sizeBtn) {
      state.productOptions.size = sizeBtn.dataset.optionSize;
      render();
      return;
    }

    const detailQtyBtn = e.target.closest('[data-detail-qty]');
    if (detailQtyBtn) {
      const delta = Number(detailQtyBtn.dataset.detailQty);
      state.productOptions.qty = Math.max(1, Math.min(20, state.productOptions.qty + delta));
      render();
      return;
    }

    const cartQtyBtn = e.target.closest('[data-cart-qty]');
    if (cartQtyBtn) {
      const idx = Number(cartQtyBtn.dataset.index);
      const delta = Number(cartQtyBtn.dataset.cartQty);
      const item = state.cart[idx];
      if (!item) return;
      item.qty = Math.max(1, Math.min(20, item.qty + delta));
      saveCart();
      await syncVoucherWithSubtotal();
      render();
      return;
    }

    const authTab = e.target.closest('[data-auth-tab]');
    if (authTab) {
      state.authTab = authTab.dataset.authTab;
      render();
      return;
    }

    const demoBtn = e.target.closest('[data-demo-email]');
    if (demoBtn) {
      const emailEl = document.getElementById('login-email');
      const pwEl = document.getElementById('login-password');
      if (emailEl && pwEl) {
        emailEl.value = demoBtn.dataset.demoEmail;
        pwEl.value = 'password123';
        emailEl.dispatchEvent(new Event('input', { bubbles: true }));
        pwEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    const togglePwBtn = e.target.closest('[data-toggle-pw]');
    if (togglePwBtn) {
      const input = document.getElementById(togglePwBtn.dataset.togglePw);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      togglePwBtn.setAttribute('aria-pressed', String(!showing));
      togglePwBtn.textContent = showing ? 'Show' : 'Hide';
    }
  });

  mainEl.addEventListener('change', async (e) => {
    if (e.target.id === 'sort-select') {
      state.filters.sort = e.target.value;
      await applyFilterAndRefresh();
    }
  });

  mainEl.addEventListener('submit', async (e) => {
    if (e.target.id === 'voucher-form') {
      e.preventDefault();
      if (!validateForm(e.target)) return;
      const input = document.getElementById('voucher-code-input');
      const feedback = document.getElementById('voucher-feedback');
      const { subtotal } = getCartTotals();
      try {
        const res = await apiRequest('/api/vouchers/validate', {
          method: 'POST',
          body: JSON.stringify({ code: input.value.trim(), subtotal })
        });
        saveVoucher({ code: res.code, discount: res.discount, description: res.description });
        showToast(`Voucher ${res.code} applied (-${formatRs(res.discount)})`);
        render();
      } catch (err) {
        feedback.textContent = err.message;
        feedback.style.color = 'var(--danger)';
      }
      return;
    }

    if (e.target.id === 'login-form') {
      e.preventDefault();
      if (!validateForm(e.target)) return;
      const errBox = document.getElementById('auth-server-error');
      const btn = document.getElementById('login-submit-btn');
      errBox.hidden = true;
      btn.disabled = true;
      try {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('login-email').value.trim(),
            password: document.getElementById('login-password').value
          })
        });
        saveAuth(res.token, res.user);
        await refreshUserAndOrders();
        showToast(`Welcome back, ${res.user.name}`);
        if (state.pendingCheckout && state.cart.length > 0) {
          state.pendingCheckout = false;
          navigate('review', { pushHistory: false });
        } else {
          render();
        }
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
        btn.disabled = false;
      }
      return;
    }

    if (e.target.id === 'register-form') {
      e.preventDefault();
      if (!validateForm(e.target)) return;
      const errBox = document.getElementById('auth-server-error');
      const btn = document.getElementById('register-submit-btn');
      errBox.hidden = true;
      btn.disabled = true;
      try {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('reg-name').value.trim(),
            email: document.getElementById('reg-email').value.trim(),
            phone: document.getElementById('reg-phone').value.trim(),
            street: document.getElementById('reg-street').value.trim(),
            city: document.getElementById('reg-city').value.trim(),
            password: document.getElementById('reg-password').value
          })
        });
        saveAuth(res.token, res.user);
        await refreshUserAndOrders();
        showToast(`Account created for ${res.user.name}`);
        if (state.pendingCheckout && state.cart.length > 0) {
          state.pendingCheckout = false;
          navigate('review', { pushHistory: false });
        } else {
          render();
        }
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
        btn.disabled = false;
      }
    }
  });

  // Dialog close buttons & light-dismiss fallback
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeDialog)?.close();
    });
  });

  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    });
  }

  // Dialog 1: Saved address quick pick & submit
  document.getElementById('saved-addresses-picker').addEventListener('click', (e) => {
    const newBtn = e.target.closest('[data-new-addr]');
    if (newBtn) {
      const form = document.getElementById('address-form');
      form.reset();
      initFormControls(form);
      document.getElementById('addr-id').value = '';
      document.getElementById('addr-name').value = state.user?.name || '';
      document.getElementById('addr-city').value = 'Islamabad';
      document.getElementById('addr-phone').value = state.user?.phone || '';
      document.getElementById('addr-label').focus();
      return;
    }
    const btn = e.target.closest('[data-pick-saved-addr]');
    if (!btn) return;
    state.selectedAddressId = btn.dataset.pickSavedAddr;
    document.getElementById('edit-address-dialog').close();
    showToast('Delivery address updated');
    render();
  });

  document.getElementById('address-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateForm(e.target)) return;
    const errBox = document.getElementById('address-form-server-error');
    const saveBtn = document.getElementById('save-address-btn');
    errBox.hidden = true;
    saveBtn.disabled = true;

    try {
      const res = await apiRequest('/api/auth/addresses', {
        method: 'PUT',
        body: JSON.stringify({
          addressId: document.getElementById('addr-id').value || undefined,
          label: document.getElementById('addr-label').value.trim(),
          recipientName: document.getElementById('addr-name').value.trim(),
          street: document.getElementById('addr-street').value.trim(),
          city: document.getElementById('addr-city').value.trim(),
          phone: document.getElementById('addr-phone').value.trim(),
          isDefault: document.getElementById('addr-default').checked
        })
      });
      saveAuth(state.token, res.user);
      const latest = res.addresses[res.addresses.length - 1];
      if (document.getElementById('addr-id').value) {
        state.selectedAddressId = document.getElementById('addr-id').value;
      } else if (latest) {
        state.selectedAddressId = latest._id;
      }
      document.getElementById('edit-address-dialog').close();
      showToast('Delivery address saved');
      render();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      saveBtn.disabled = false;
    }
  });

  // Dialog 2: Edit item
  document.getElementById('dialog-qty-dec').addEventListener('click', () => {
    const inp = document.getElementById('edit-item-qty');
    inp.value = String(Math.max(1, Number(inp.value || 1) - 1));
  });
  document.getElementById('dialog-qty-inc').addEventListener('click', () => {
    const inp = document.getElementById('edit-item-qty');
    inp.value = String(Math.min(20, Number(inp.value || 1) + 1));
  });

  document.getElementById('edit-item-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateForm(e.target)) return;
    const item = state.cart[state.editingCartIndex];
    if (item) {
      item.color = document.getElementById('edit-item-color').value;
      item.size = document.getElementById('edit-item-size').value;
      item.qty = Math.max(1, Math.min(20, Number(document.getElementById('edit-item-qty').value)));
      saveCart();
      await syncVoucherWithSubtotal();
    }
    document.getElementById('edit-item-dialog').close();
    showToast('Item updated');
    render();
  });

  // Dialog 3: Payment method
  document.getElementById('payment-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const chosen = e.target.querySelector('input[name="paymentMethod"]:checked');
    if (chosen) {
      savePaymentMethod(chosen.value);
      showToast(`Payment set to ${chosen.value}`);
    }
    document.getElementById('payment-dialog').close();
    render();
  });

  // Dialog 4: Cancel order
  document.getElementById('confirm-cancel-order-btn').addEventListener('click', async () => {
    if (!state.cancelTargetOrderId) return;
    const errBox = document.getElementById('cancel-dialog-error');
    const btn = document.getElementById('confirm-cancel-order-btn');
    errBox.hidden = true;
    btn.disabled = true;

    try {
      const res = await apiRequest(`/api/orders/${state.cancelTargetOrderId}/cancel`, {
        method: 'PATCH'
      });
      state.currentOrder = res.order;
      const idx = state.orders.findIndex((o) => String(o._id) === String(res.order._id));
      if (idx !== -1) state.orders[idx] = res.order;
      document.getElementById('cancel-order-dialog').close();
      showToast('Order cancelled successfully');
      render();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

async function init() {
  initAccessibleValidation();
  setupEventDelegation();
  await Promise.all([loadProducts(), loadVouchers().catch(() => {}), refreshUserAndOrders()]);
  render();
}

init().catch((err) => {
  console.error(err);
  mainEl.innerHTML = `<div class="empty-state"><p class="card-strong">Could not load storefront</p><p class="card-sub">${escapeHtml(err.message)}</p></div>`;
});
