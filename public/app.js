const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const receiptDialog = document.querySelector('#receipt-dialog');
const receiptContent = document.querySelector('#receipt-content');

const state = {
  user: null,
  settings: {
    storeName: 'Japanese Restaurant', subtitle: '', currency: 'PHP',
    vatRate: 0.12, seniorPwdDiscountRate: 0.20
  },
  categories: [],
  products: [],
  tables: [],
  cart: new Map(),
  category: 'all',
  search: '',
  page: 'pos',
  includeArchived: false,
  serviceType: 'dine_in',
  selectedTableId: null,
  discountType: 'none',
  lastReceipt: null
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function money(amount) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: state.settings.currency || 'PHP'
  }).format(Number(amount) || 0);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && !url.endsWith('/login')) {
      state.user = null;
      render();
    }
    throw new Error(result?.error || 'Something went wrong.');
  }
  return result;
}

let toastTimer;
function notify(message, type = 'success') {
  toast.textContent = message;
  toast.className = `toast show${type === 'error' ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = 'toast'; }, 3000);
}

async function loadSession() {
  const data = await api('/api/session');
  state.user = data.user;
  state.settings = data.settings;
}

async function loadMenu() {
  const [categories, products, tables] = await Promise.all([
    api('/api/categories'),
    api(`/api/products?includeArchived=${state.includeArchived ? '1' : '0'}&q=${encodeURIComponent(state.search)}`),
    api('/api/tables')
  ]);
  state.categories = categories;
  state.products = products;
  state.tables = tables;
}

function renderLogin() {
  app.innerHTML = `
    <section class="login-screen">
      <div class="login-visual">
        <div class="login-kicker">A little taste of Japan</div>
        <h1 class="login-title">Good food.<br>Warm welcome.</h1>
        <p class="login-copy">A simple point-of-sale experience for your Japanese restaurant. Sign in to manage the menu or serve your next guest.</p>
      </div>
      <div class="login-panel">
        <form class="login-form" id="login-form">
          <div class="login-brand">
            <span class="brand-mark">和</span>
            <div><div class="brand-name">${escapeHtml(state.settings.storeName)}</div><div class="brand-caption">${escapeHtml(state.settings.subtitle)}</div></div>
          </div>
          <h2>Welcome back</h2>
          <p>Sign in with your staff account to open the register.</p>
          <label class="form-field">Username<input name="username" autocomplete="username" required autofocus></label>
          <label class="form-field">Password<input name="password" type="password" autocomplete="current-password" required></label>
          <button class="button button-primary" type="submit">Sign in to POS</button>
          <div class="demo-hint"><strong>Demo accounts</strong><br>Administrator: admin / Admin123!<br>Cashier: cashier / Cashier123!</div>
        </form>
      </div>
    </section>`;
  document.querySelector('#login-form').addEventListener('submit', login);
}

function render() {
  if (!state.user) {
    renderLogin();
    return;
  }
  const admin = state.user.role === 'admin';
  const nav = [
    { page: 'pos', icon: '▦', text: 'Point of sale' },
    { page: 'orders', icon: '▤', text: 'Order history' },
    ...(admin ? [{ page: 'products', icon: '◈', text: 'Menu management' }] : [])
  ];
  const pageTitle = state.page === 'products' ? 'Menu management' : state.page === 'orders' ? 'Order history' : 'Point of sale';
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">和</span><div><div class="brand-name">${escapeHtml(state.settings.storeName)}</div><div class="brand-caption">${escapeHtml(state.settings.subtitle)}</div></div></div>
        <div class="nav-label">Workspace</div>
        <nav class="nav">${nav.map((item) => `<button class="nav-button ${state.page === item.page ? 'active' : ''}" data-page="${item.page}"><span class="nav-icon">${item.icon}</span>${item.text}</button>`).join('')}</nav>
        <div class="sidebar-bottom">
          <div class="user-card"><span class="avatar">${escapeHtml(state.user.displayName.slice(0, 1).toUpperCase())}</span><div><div class="user-name">${escapeHtml(state.user.displayName)}</div><div class="user-role">${escapeHtml(state.user.role)}</div></div></div>
          <button class="signout" id="signout">↪ &nbsp; Sign out</button>
        </div>
      </aside>
      <section class="main-area">
        <header class="topbar"><div><div class="page-heading">${pageTitle}</div><div class="page-subheading">${state.page === 'pos' ? 'Choose dine-in or takeout, then build an order.' : state.page === 'products' ? 'Create, update, and archive menu items.' : 'View and reprint completed receipts.'}</div></div><div class="topbar-right"><span class="status-dot"></span> Register ready</div></header>
        <main class="content" id="page-content"></main>
      </section>
    </div>`;
  document.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', () => changePage(button.dataset.page)));
  document.querySelector('#signout').addEventListener('click', logout);
  if (state.page === 'pos') renderPos();
  if (state.page === 'products') renderProducts();
  if (state.page === 'orders') renderOrders();
}

async function login(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)))
    });
    await loadSession();
    await loadMenu();
    state.page = 'pos';
    render();
  } catch (error) {
    notify(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function logout() {
  try {
    await api('/api/logout', { method: 'POST' });
    state.user = null;
    state.cart.clear();
    render();
  } catch (error) {
    notify(error.message, 'error');
  }
}

async function changePage(page) {
  state.page = page;
  if (page === 'pos') state.includeArchived = false;
  try {
    if (page === 'products' || page === 'pos') await loadMenu();
    render();
  } catch (error) {
    notify(error.message, 'error');
  }
}

function getVisibleProducts() {
  return state.products.filter((product) =>
    (state.category === 'all' || Number(product.categoryId) === Number(state.category)) &&
    (!product.isArchived || state.includeArchived)
  );
}

function renderPos() {
  const content = document.querySelector('#page-content');
  const columns = Math.max(1, ...state.tables.map((table) => Number(table.floorColumn)));
  content.innerHTML = `
    <div class="pos-layout">
      <section>
        <section class="service-panel">
          <div class="service-heading">
            <div><strong>Order type</strong><span>Choose dine-in or takeout</span></div>
            <div class="service-switch">
              <button class="service-button ${state.serviceType === 'dine_in' ? 'active' : ''}" data-service="dine_in">Dine in</button>
              <button class="service-button ${state.serviceType === 'takeout' ? 'active' : ''}" data-service="takeout">Takeout</button>
            </div>
          </div>
          ${state.serviceType === 'dine_in' ? `
            <div class="floor-plan-heading"><span>Choose a table</span><span>${state.selectedTableId ? `Selected: ${escapeHtml(state.tables.find((table) => Number(table.id) === Number(state.selectedTableId))?.tableNumber || '')}` : 'No table selected'}</span></div>
            <div class="floor-plan" style="grid-template-columns:repeat(${columns},minmax(55px,1fr))">
              ${state.tables.map((table) => `<button class="floor-table ${Number(state.selectedTableId) === Number(table.id) ? 'selected' : ''}" data-table="${table.id}" style="grid-row:${Number(table.floorRow)};grid-column:${Number(table.floorColumn)}" aria-pressed="${Number(state.selectedTableId) === Number(table.id)}"><strong>${escapeHtml(table.tableNumber)}</strong><span>${table.seats} seats</span></button>`).join('')}
            </div>` : '<div class="takeout-note">Takeout order · No dining table needed</div>'}
        </section>
        <div class="menu-toolbar">
          <label class="search-box"><span>⌕</span><input id="menu-search" type="search" placeholder="Search menu..." value="${escapeHtml(state.search)}"></label>
        </div>
        <div class="categories">
          <button class="category-chip ${state.category === 'all' ? 'active' : ''}" data-category="all">All items</button>
          ${state.categories.map((category) => `<button class="category-chip ${String(state.category) === String(category.id) ? 'active' : ''}" data-category="${category.id}">${escapeHtml(category.name)}</button>`).join('')}
        </div>
        <div class="menu-grid" id="menu-grid"></div>
      </section>
      <aside class="panel cart-panel">
        <div class="panel-heading"><span class="panel-title">Current order</span><span class="item-count" id="item-count"></span></div>
        <div class="cart-lines" id="cart-lines"></div>
        <div class="cart-total-area">
          <label class="payment-label" for="discount-type">Discount</label>
          <select class="discount-select" id="discount-type">
            <option value="none">No discount</option>
            <option value="senior">Senior Citizen (${(state.settings.seniorPwdDiscountRate * 100).toFixed(0)}%)</option>
            <option value="pwd">PWD (${(state.settings.seniorPwdDiscountRate * 100).toFixed(0)}%)</option>
          </select>
          <div class="discount-help">${(state.settings.seniorPwdDiscountRate * 100).toFixed(0)}% off eligible quantities; those items are VAT-exempt.</div>
          <div class="summary-row"><span>Subtotal</span><span id="subtotal"></span></div>
          <div class="summary-row"><span>VAT (${(state.settings.vatRate * 100).toFixed(0)}%)</span><span id="vat"></span></div>
          <div class="summary-row" id="vat-exempt-row" hidden><span>VAT-exempt items</span><span id="vat-exempt"></span></div>
          <div class="summary-row discount-row" id="discount-row" hidden><span id="discount-label"></span><span id="discount-amount"></span></div>
          <div class="summary-row total"><span>Total due</span><span id="total"></span></div>
          <label class="payment-label" for="payment-input">Cash received</label>
          <input class="payment-input" id="payment-input" type="number" min="0" step="0.01" placeholder="0.00">
          <div class="change-note" id="change-note"></div>
          <button class="button button-primary checkout-button" id="checkout-button" disabled>Complete sale</button>
        </div>
      </aside>
    </div>`;
  document.querySelectorAll('[data-service]').forEach((button) => button.addEventListener('click', () => {
    state.serviceType = button.dataset.service;
    if (state.serviceType === 'takeout') state.selectedTableId = null;
    renderPos();
  }));
  document.querySelectorAll('[data-table]').forEach((button) => button.addEventListener('click', () => {
    state.selectedTableId = Number(button.dataset.table);
    renderPos();
  }));
  document.querySelectorAll('[data-category]').forEach((button) => button.addEventListener('click', () => {
    state.category = button.dataset.category;
    renderPos();
  }));
  const discountSelect = document.querySelector('#discount-type');
  discountSelect.value = state.discountType;
  discountSelect.addEventListener('change', () => {
    state.discountType = discountSelect.value;
    if (state.discountType === 'none') {
      state.cart.forEach((line, id) => state.cart.set(id, { ...line, eligibleQuantity: 0 }));
    }
    drawCart();
  });
  const search = document.querySelector('#menu-search');
  let searchTimer;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      state.search = search.value;
      try {
        await loadMenu();
        renderPos();
        const updatedSearch = document.querySelector('#menu-search');
        updatedSearch.focus();
        updatedSearch.setSelectionRange(updatedSearch.value.length, updatedSearch.value.length);
      } catch (error) {
        notify(error.message, 'error');
      }
    }, 180);
  });
  drawProductCards();
  drawCart();
}

function drawProductCards() {
  const grid = document.querySelector('#menu-grid');
  const products = getVisibleProducts();
  grid.innerHTML = products.length ? products.map((product) => `
    <article class="product-card">
      <div class="product-image">${productImageSource(product) ? `<img src="${escapeHtml(productImageSource(product))}" alt="${escapeHtml(product.name)}" loading="lazy" data-hide-on-error>` : '<span class="image-placeholder">No photo</span>'}<span class="stock-badge ${product.stock < 6 ? 'low' : ''}">${product.stock} left</span></div>
      <div class="product-info">
        <div class="product-category">${escapeHtml(product.category)}</div>
        <h3 class="product-name">${escapeHtml(product.name)}</h3>
        <div class="product-description">${escapeHtml(product.description)}</div>
        <div class="product-bottom"><span class="product-price">${money(product.price)}</span><button class="add-button" data-add="${product.id}" aria-label="Add ${escapeHtml(product.name)}" ${product.stock < 1 ? 'disabled' : ''}>+</button></div>
      </div>
    </article>`).join('') : '<div class="empty-state">No menu items match your search.</div>';
  hideUnavailableImages(grid);
  grid.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => addToCart(Number(button.dataset.add))));
}

function productImageSource(product) {
  if (product.hasImage) return `/api/products/${product.id}/image`;
  return product.imageUrl || '';
}

function hideUnavailableImages(container) {
  container.querySelectorAll('[data-hide-on-error]').forEach((image) => {
    image.addEventListener('error', () => {
      image.style.display = 'none';
    }, { once: true });
  });
}

function addToCart(id) {
  const product = state.products.find((item) => Number(item.id) === id);
  if (!product || product.stock < 1) return;
  const current = state.cart.get(id)?.quantity || 0;
  if (current >= product.stock) {
    notify(`Only ${product.stock} ${product.name} available.`, 'error');
    return;
  }
  const existing = state.cart.get(id);
  state.cart.set(id, {
    product,
    quantity: current + 1,
    eligibleQuantity: existing?.eligibleQuantity || 0
  });
  drawCart();
}

function changeQuantity(id, amount) {
  const line = state.cart.get(id);
  if (!line) return;
  const quantity = line.quantity + amount;
  if (quantity < 1) state.cart.delete(id);
  else if (quantity > line.product.stock) notify(`Only ${line.product.stock} ${line.product.name} available.`, 'error');
  else state.cart.set(id, {
    ...line,
    quantity,
    eligibleQuantity: Math.min(line.eligibleQuantity, quantity)
  });
  drawCart();
}

function changeEligibleQuantity(id, amount) {
  const line = state.cart.get(id);
  if (!line || state.discountType === 'none') return;
  const eligibleQuantity = line.eligibleQuantity + amount;
  if (eligibleQuantity < 0 || eligibleQuantity > line.quantity) return;
  state.cart.set(id, { ...line, eligibleQuantity });
  drawCart();
}

function calculateTotals() {
  let subtotalCents = 0;
  let vatExemptSalesCents = 0;
  let discountCents = 0;
  for (const line of state.cart.values()) {
    const unitPriceCents = Math.round(Number(line.product.price) * 100);
    subtotalCents += unitPriceCents * line.quantity;
    const eligibleSalesCents = unitPriceCents * line.eligibleQuantity;
    vatExemptSalesCents += eligibleSalesCents;
    if (state.discountType !== 'none') {
      discountCents += Math.round(eligibleSalesCents * state.settings.seniorPwdDiscountRate);
    }
  }
  const vatCents = Math.round((subtotalCents - vatExemptSalesCents) * state.settings.vatRate);
  return {
    subtotalCents, vatExemptSalesCents, vatCents, discountCents,
    totalCents: subtotalCents - discountCents + vatCents
  };
}

function drawCart() {
  const linesContainer = document.querySelector('#cart-lines');
  if (!linesContainer) return;
  const lines = [...state.cart.entries()];
  linesContainer.innerHTML = lines.length ? lines.map(([id, line]) => `
    <div class="cart-line">
      <div>
        <div class="cart-line-name">${escapeHtml(line.product.name)}</div>
        <div class="cart-line-price">${money(line.product.price)} each · ${money(line.product.price * line.quantity)}</div>
        ${state.discountType !== 'none' ? `<div class="eligible-controls"><span>Eligible qty</span><button class="qty-button" data-eligible="${id}" data-delta="-1" aria-label="Remove eligible quantity" ${line.eligibleQuantity < 1 ? 'disabled' : ''}>−</button><strong>${line.eligibleQuantity}/${line.quantity}</strong><button class="qty-button" data-eligible="${id}" data-delta="1" aria-label="Add eligible quantity" ${line.eligibleQuantity >= line.quantity ? 'disabled' : ''}>+</button></div>` : ''}
      </div>
      <div class="line-controls"><button class="qty-button" data-qty="${id}" data-delta="-1" aria-label="Remove one">−</button><span class="qty-number">${line.quantity}</span><button class="qty-button" data-qty="${id}" data-delta="1" aria-label="Add one">+</button></div>
    </div>`).join('') : '<div class="empty-state"><div class="empty-icon">🍱</div>Your order is waiting for its first item.</div>';
  linesContainer.querySelectorAll('[data-qty]').forEach((button) => button.addEventListener('click', () => {
    changeQuantity(Number(button.dataset.qty), Number(button.dataset.delta));
  }));
  linesContainer.querySelectorAll('[data-eligible]').forEach((button) => button.addEventListener('click', () => {
    changeEligibleQuantity(Number(button.dataset.eligible), Number(button.dataset.delta));
  }));
  const { subtotalCents, vatExemptSalesCents, vatCents, discountCents, totalCents } = calculateTotals();
  document.querySelector('#item-count').textContent = `${lines.reduce((sum, [, line]) => sum + line.quantity, 0)} items`;
  document.querySelector('#subtotal').textContent = money(subtotalCents / 100);
  document.querySelector('#vat').textContent = money(vatCents / 100);
  document.querySelector('#total').textContent = money(totalCents / 100);
  document.querySelector('#vat-exempt-row').hidden = vatExemptSalesCents === 0;
  document.querySelector('#vat-exempt').textContent = money(vatExemptSalesCents / 100);
  document.querySelector('#discount-row').hidden = discountCents === 0;
  document.querySelector('#discount-label').textContent = state.discountType === 'senior'
    ? 'Senior discount' : state.discountType === 'pwd' ? 'PWD discount' : 'Discount';
  document.querySelector('#discount-amount').textContent = `−${money(discountCents / 100)}`;
  const paymentInput = document.querySelector('#payment-input');
  const updatePayment = () => {
    const paidCents = Math.round(Number(paymentInput.value) * 100);
    const tableRequired = lines.length > 0 && state.serviceType === 'dine_in' && !state.selectedTableId;
    const discountNeedsItems = state.discountType !== 'none' &&
      !lines.some(([, line]) => line.eligibleQuantity > 0);
    const valid = lines.length > 0 && Number.isFinite(paidCents) &&
      paidCents >= totalCents && !tableRequired && !discountNeedsItems;
    document.querySelector('#change-note').textContent = lines.length === 0 ? '' :
      valid ? `Change: ${money((paidCents - totalCents) / 100)}` :
      tableRequired ? 'Choose a table for dine-in.' :
        discountNeedsItems ? 'Mark at least one eligible item quantity.' :
        (paymentInput.value && paidCents < totalCents ? 'Payment is less than the total.' : '');
    document.querySelector('#checkout-button').disabled = !valid;
  };
  paymentInput.addEventListener('input', updatePayment);
  document.querySelector('#checkout-button').addEventListener('click', checkout);
  updatePayment();
}

async function checkout() {
  const button = document.querySelector('#checkout-button');
  button.disabled = true;
  try {
    const receipt = await api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        items: [...state.cart.entries()].map(([productId, line]) => ({
          productId,
          quantity: line.quantity,
          eligibleQuantity: line.eligibleQuantity
        })),
        orderType: state.serviceType,
        tableId: state.serviceType === 'dine_in' ? state.selectedTableId : null,
        discountType: state.discountType,
        amountPaid: document.querySelector('#payment-input').value
      })
    });
    state.cart.clear();
    state.lastReceipt = receipt;
    await loadMenu();
    renderPos();
    showReceipt(receipt);
  } catch (error) {
    notify(error.message, 'error');
    try { await loadMenu(); renderPos(); } catch (loadError) { notify(loadError.message, 'error'); }
  }
}

function showReceipt(receipt) {
  const lines = receipt.items.map((item) => `
    <div class="receipt-line"><span>${escapeHtml(item.name)} × ${item.quantity}</span><span>${money(item.lineTotal)}</span></div>
    ${item.eligibleQuantity ? `<div class="receipt-line receipt-detail"><span>${item.eligibleQuantity} eligible item(s)</span><span>−${money(item.discountAmount)}</span></div>` : ''}`).join('');
  const serviceLabel = receipt.orderType === 'dine_in'
    ? `Dine-in${receipt.tableNumber ? ` · Table ${escapeHtml(receipt.tableNumber)}` : ''}`
    : 'Takeout';
  const discountLabel = receipt.discountType === 'senior' ? 'Senior Citizen discount' :
    receipt.discountType === 'pwd' ? 'PWD discount' : '';
  receiptContent.innerHTML = `
    <div class="receipt-title">${escapeHtml(state.settings.storeName)}</div>
    <div class="receipt-subtitle">${escapeHtml(state.settings.subtitle)} · Sales receipt</div>
    <div class="receipt-metadata">Receipt ${escapeHtml(receipt.receiptNumber)}<br>${new Date(receipt.createdAt).toLocaleString()}<br>${serviceLabel}<br>Served by ${escapeHtml(receipt.cashier)}</div>
    <div class="receipt-rule"></div>${lines}<div class="receipt-rule"></div>
    <div class="receipt-line"><span>Subtotal</span><span>${money(receipt.subtotal)}</span></div>
    ${receipt.vatExemptSales ? `<div class="receipt-line"><span>VAT-exempt items</span><span>${money(receipt.vatExemptSales)}</span></div>` : ''}
    ${receipt.discountAmount ? `<div class="receipt-line"><span>${discountLabel} (${(receipt.discountRate * 100).toFixed(0)}%)</span><span>−${money(receipt.discountAmount)}</span></div>` : ''}
    <div class="receipt-line"><span>VAT (${(receipt.vatRate * 100).toFixed(0)}%)</span><span>${money(receipt.vat)}</span></div>
    <div class="receipt-line"><strong>Total</strong><strong>${money(receipt.total)}</strong></div>
    <div class="receipt-line"><span>Cash received</span><span>${money(receipt.amountPaid)}</span></div>
    <div class="receipt-line"><strong>Change</strong><strong>${money(receipt.change ?? receipt.changeDue)}</strong></div>
    <div class="receipt-rule"></div><div class="receipt-subtitle">Thank you. Arigatou gozaimasu!</div>`;
  receiptDialog.showModal();
}

function renderProducts() {
  const content = document.querySelector('#page-content');
  const products = state.products;
  content.innerHTML = `
    <div class="page-toolbar">
      <p>Update prices and stock, or archive an item from the cashier menu.</p>
      <div style="display:flex;gap:8px;align-items:center">
        <label style="display:flex;align-items:center;gap:7px;color:#68736b;font-size:11px"><input type="checkbox" id="archived-toggle" ${state.includeArchived ? 'checked' : ''}> Show archived</label>
        <button class="button button-primary" id="new-product">＋ Add product</button>
      </div>
    </div>
    <div class="table-wrap">
      <table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${products.length ? products.map((product) => `
        <tr>
          <td><div class="table-product">${productImageSource(product) ? `<img class="table-thumb" src="${escapeHtml(productImageSource(product))}" alt="" data-hide-on-error>` : '<span class="table-thumb table-placeholder">◈</span>'}<div><strong>${escapeHtml(product.name)}</strong><div class="table-description">${escapeHtml(product.description)}</div></div></div></td>
          <td>${escapeHtml(product.category)}</td><td>${money(product.price)}</td><td>${product.stock}</td>
          <td>${product.isArchived ? '<span class="archived-pill">Archived</span>' : '<span style="color:#43805a">Active</span>'}</td>
          <td><div class="table-actions">${product.isArchived
            ? `<button class="small-button" data-restore="${product.id}">Restore</button>`
            : `<button class="small-button" data-edit="${product.id}">Edit</button><button class="small-button archive" data-archive="${product.id}">Archive</button>`}</div></td>
        </tr>`).join('') : '<tr><td class="empty-table" colspan="6">No products found.</td></tr>'}</tbody></table>
    </div>`;
  hideUnavailableImages(content);
  document.querySelector('#new-product').addEventListener('click', () => openProductForm());
  document.querySelector('#archived-toggle').addEventListener('change', async (event) => {
    state.includeArchived = event.target.checked;
    try { await loadMenu(); renderProducts(); } catch (error) { notify(error.message, 'error'); }
  });
  content.querySelectorAll('[data-edit]').forEach((button) => button.addEventListener('click', () => editProduct(Number(button.dataset.edit))));
  content.querySelectorAll('[data-archive]').forEach((button) => button.addEventListener('click', () => archiveProduct(Number(button.dataset.archive))));
  content.querySelectorAll('[data-restore]').forEach((button) => button.addEventListener('click', () => restoreProduct(Number(button.dataset.restore))));
}

async function editProduct(id) {
  try {
    const product = await api(`/api/products/${id}`);
    openProductForm(product);
  } catch (error) {
    notify(error.message, 'error');
  }
}

function openProductForm(product = null) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <form class="product-modal" id="product-form">
      <div class="modal-heading"><span>${product ? 'Update product' : 'Add a product'}</span><button type="button" class="modal-close" aria-label="Close">×</button></div>
      <div class="form-grid">
        <label class="form-field full">Product name<input name="name" maxlength="120" required value="${escapeHtml(product?.name || '')}"></label>
        <label class="form-field full">Category<select name="categoryId" required>${state.categories.map((category) => `<option value="${category.id}" ${Number(product?.categoryId) === Number(category.id) ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('')}</select></label>
        <label class="form-field">Price (PHP)<input name="price" type="number" min="0" step="0.01" required value="${product ? Number(product.price).toFixed(2) : ''}"></label>
        <label class="form-field">Stock quantity<input name="stock" type="number" min="0" step="1" required value="${product ? product.stock : '0'}"></label>
        <label class="form-field full">Description<textarea name="description" maxlength="500">${escapeHtml(product?.description || '')}</textarea></label>
        <label class="form-field full">Upload a photo (PNG, JPG, or WebP; max 5 MB)<input name="imageFile" type="file" accept="image/png,image/jpeg,image/webp"><small class="photo-help">${product?.hasImage ? 'A photo is stored in the database.' : product?.imageUrl ? 'Current photo uses its saved URL.' : 'Uploaded photos are stored in the database.'}</small></label>
        <label class="form-field full">Or use an image URL<input name="imageUrl" type="url" maxlength="1000" placeholder="https://..." value="${escapeHtml(product?.hasImage ? '' : product?.imageUrl || '')}"></label>
        ${product ? `<label class="photo-remove"><input name="clearImage" type="checkbox"> Remove current photo</label>` : ''}
      </div>
      <div class="modal-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button class="button button-primary" type="submit">${product ? 'Save changes' : 'Create product'}</button></div>
    </form>`;
  document.body.append(backdrop);
  backdrop.querySelector('.modal-close').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('[data-cancel]').addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) backdrop.remove(); });
  const imageFileInput = backdrop.querySelector('[name="imageFile"]');
  const imageUrlInput = backdrop.querySelector('[name="imageUrl"]');
  const clearImageInput = backdrop.querySelector('[name="clearImage"]');
  if (clearImageInput) clearImageInput.addEventListener('change', () => {
    if (clearImageInput.checked) {
      imageFileInput.value = '';
      imageUrlInput.value = '';
    }
  });
  imageFileInput.addEventListener('change', () => {
    if (imageFileInput.files.length && clearImageInput) clearImageInput.checked = false;
  });
  imageUrlInput.addEventListener('input', () => {
    if (imageUrlInput.value && clearImageInput) clearImageInput.checked = false;
  });
  backdrop.querySelector('#product-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type=submit]');
    const formData = Object.fromEntries(new FormData(form));
    const imageFile = formData.imageFile;
    const clearImage = Boolean(form.querySelector('[name="clearImage"]')?.checked);
    submit.disabled = true;
    try {
      let imageData = '';
      let imageMimeType = '';
      if (imageFile instanceof File && imageFile.size) {
        if (imageFile.size > 5 * 1024 * 1024) throw new Error('Photo must be smaller than 5 MB.');
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(imageFile.type)) {
          throw new Error('Choose a PNG, JPG, or WebP photo.');
        }
        const dataUrl = await readFileAsDataUrl(imageFile);
        imageData = dataUrl.split(',')[1];
        imageMimeType = imageFile.type;
      }
      delete formData.imageFile;
      delete formData.clearImage;
      const payload = {
        ...formData,
        categoryId: Number(formData.categoryId),
        price: Number(formData.price),
        stock: Number(formData.stock),
        imageUrl: imageData ? '' : formData.imageUrl.trim(),
        imageData,
        imageMimeType,
        clearImage
      };
      await api(product ? `/api/products/${product.id}` : '/api/products', {
        method: product ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      backdrop.remove();
      await loadMenu();
      renderProducts();
      notify(product ? 'Product updated.' : 'Product created.');
    } catch (error) {
      notify(error.message, 'error');
      submit.disabled = false;
    }
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read the selected photo.'));
    };
    reader.onerror = () => reject(new Error('Unable to read the selected photo.'));
    reader.readAsDataURL(file);
  });
}

async function archiveProduct(id) {
  if (!window.confirm('Archive this product? It will disappear from the cashier menu but can be restored by an administrator.')) return;
  try {
    await api(`/api/products/${id}`, { method: 'DELETE' });
    await loadMenu();
    renderProducts();
    notify('Product archived.');
  } catch (error) {
    notify(error.message, 'error');
  }
}

async function restoreProduct(id) {
  try {
    await api(`/api/products/${id}/restore`, { method: 'POST' });
    await loadMenu();
    renderProducts();
    notify('Product restored to the menu.');
  } catch (error) {
    notify(error.message, 'error');
  }
}

async function renderOrders() {
  const content = document.querySelector('#page-content');
  content.innerHTML = '<div class="panel empty-table">Loading recent orders...</div>';
  try {
    const orders = await api('/api/orders');
    content.innerHTML = `
      <div class="page-toolbar"><p>Completed receipts are saved to the database with item and payment details.</p><button class="button button-quiet" id="refresh-orders">↻ Refresh</button></div>
      <div class="table-wrap"><table><thead><tr><th>Receipt</th><th>Date and time</th><th>Service</th><th>Items</th><th>Cashier</th><th>Total</th><th>Paid</th><th>Change</th><th>Receipt</th></tr></thead>
      <tbody>${orders.length ? orders.map((order) => `<tr>
        <td><strong>${escapeHtml(order.receiptNumber)}</strong></td><td>${new Date(order.createdAt).toLocaleString()}</td>
        <td>${order.orderType === 'dine_in' ? `Dine-in · ${escapeHtml(order.tableNumber || 'Table')}` : 'Takeout'}${order.discountType !== 'none' ? `<div class="table-description">${order.discountType === 'senior' ? 'Senior Citizen' : 'PWD'} discount</div>` : ''}</td>
        <td style="max-width:300px;white-space:normal">${escapeHtml(order.items)}</td><td>${escapeHtml(order.cashier)}</td>
        <td><strong>${money(order.total)}</strong></td><td>${money(order.amountPaid)}</td><td>${money(order.changeDue)}</td>
        <td><button class="small-button" data-view-receipt="${order.id}">View</button></td>
      </tr>`).join('') : '<tr><td class="empty-table" colspan="9">No completed sales yet.</td></tr>'}</tbody></table></div>`;
    document.querySelector('#refresh-orders').addEventListener('click', renderOrders);
    content.querySelectorAll('[data-view-receipt]').forEach((button) => {
      button.addEventListener('click', () => viewHistoricalReceipt(Number(button.dataset.viewReceipt)));
    });
  } catch (error) {
    content.innerHTML = `<div class="panel empty-table">${escapeHtml(error.message)}<br><button class="button button-quiet" id="retry-orders" style="margin-top:12px">Try again</button></div>`;
    document.querySelector('#retry-orders').addEventListener('click', renderOrders);
  }
}

async function viewHistoricalReceipt(id) {
  try {
    showReceipt(await api(`/api/orders/${id}`));
  } catch (error) {
    notify(error.message, 'error');
  }
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-close-receipt]')) receiptDialog.close();
  if (event.target.closest('[data-print-receipt]')) window.print();
});

async function start() {
  try {
    await loadSession();
    if (state.user) await loadMenu();
    render();
  } catch (error) {
    app.innerHTML = `<section class="loading-screen"><span class="brand-mark">!</span><p>Could not connect to the POS database.</p><small>${escapeHtml(error.message)}</small></section>`;
  }
}

start();
