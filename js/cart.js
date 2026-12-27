/**
 * Minoa Kids - Sepet Yönetimi (Backend & Veritabanı Entegre)
 * Sepet ve kupon işlemleri SQLite veritabanı üzerinden kalıcı olarak saklanır.
 */

const COUPON_STORAGE_KEY = 'minoa_kids_coupon';
const FREE_SHIPPING_THRESHOLD = 500;
const STANDARD_SHIPPING_FEE = 49;

let _cartCache = [];

function getCart() {
  return _cartCache;
}

function updateCartUI() {
  updateCartBadges();
  renderCartDrawer();
  if (typeof renderCartPage === 'function') {
    renderCartPage();
  }
}

async function syncCartFromApi() {
  try {
    const res = await fetch('/api/cart');
    if (!res.ok) return _cartCache;
    const data = await res.json();
    _cartCache = Array.isArray(data.items) ? data.items : [];
    updateCartUI();
    return _cartCache;
  } catch (e) {
    console.error('Sepet yüklenemedi:', e);
    return _cartCache;
  }
}

// Kupon bilgisi al/kaydet
function getAppliedCoupon() {
  try {
    const raw = sessionStorage.getItem(COUPON_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveAppliedCoupon(coupon) {
  if (!coupon) {
    sessionStorage.removeItem(COUPON_STORAGE_KEY);
  } else {
    sessionStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(coupon));
  }
}

async function validateCouponOnServer(code) {
  const res = await fetch('/api/coupons/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Geçersiz kupon kodu.');
  }
  return data.coupon;
}

// Sepete ürün ekle (SQLite'a kaydeder)
async function addToCart(product, size = null, color = null, quantity = 1) {
  if (!product) {
    if (typeof showToast === 'function') showToast('Ürün bilgisi bulunamadı.', 'error');
    return false;
  }

  const firstColor = product.colors && product.colors[0];
  const fallbackColor = typeof firstColor === 'string' ? firstColor : (firstColor && firstColor.name);
  const selectedSize = size || (product.sizes && product.sizes[0]) || 'Standart';
  const selectedColor = color || fallbackColor || 'Doğal';

  try {
    const res = await fetch('/api/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: product.id,
        size: selectedSize,
        color: selectedColor,
        quantity
      })
    });

    const data = await res.json();
    if (!res.ok) {
      if (typeof showToast === 'function') showToast(data.error || 'Sepete eklenemedi.', 'error');
      return false;
    }

    _cartCache = Array.isArray(data.items) ? data.items : [];
    updateCartUI();

    if (typeof showToast === 'function') {
      showToast(`"${product.name}" sepete eklendi!`, 'success');
    }

    openCartDrawer();
    return true;
  } catch (e) {
    if (typeof showToast === 'function') showToast('Sunucuya bağlanılamadı.', 'error');
    return false;
  }
}

async function quickAddToCart(productId) {
  if (typeof loadProductsFromApi === 'function' && (!window.PRODUCTS_DATA || window.PRODUCTS_DATA.length === 0)) {
    await loadProductsFromApi(true);
  }
  let product = typeof getProductById === 'function' ? getProductById(productId) : null;
  if (!product && typeof loadProductsFromApi === 'function') {
    await loadProductsFromApi(true);
    product = typeof getProductById === 'function' ? getProductById(productId) : null;
  }
  if (!product) {
    if (typeof showToast === 'function') showToast('Ürün bilgisi yüklenemedi, lütfen sunucuyu kontrol edin.', 'error');
    return false;
  }

  const defaultSize = (product.sizes && product.sizes[0]) || 'Standart';
  const firstColor = product.colors && product.colors[0];
  const defaultColor = typeof firstColor === 'string' ? firstColor : ((firstColor && firstColor.name) || 'Doğal');

  return await addToCart(product, defaultSize, defaultColor, 1);
}

// Ürün adedini güncelle
async function updateCartQuantity(cartItemId, delta) {
  try {
    const res = await fetch(`/api/cart/${encodeURIComponent(cartItemId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta })
    });
    const data = await res.json();
    if (res.ok) {
      const oldLen = _cartCache.length;
      _cartCache = Array.isArray(data.items) ? data.items : [];
      if (_cartCache.length < oldLen && typeof showToast === 'function') {
        showToast('Ürün sepetten kaldırıldı.', 'info');
      }
      updateCartUI();
    } else if (typeof showToast === 'function') {
      showToast(data.error || 'Adet güncellenemedi.', 'error');
    }
  } catch (e) {
    console.error('Adet güncellenemedi:', e);
    if (typeof showToast === 'function') showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

// Ürünü tamamen sepetten çıkar
async function removeFromCart(cartItemId) {
  try {
    const res = await fetch(`/api/cart/${encodeURIComponent(cartItemId)}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (res.ok) {
      _cartCache = Array.isArray(data.items) ? data.items : [];
      updateCartUI();
      if (typeof showToast === 'function') {
        showToast('Ürün sepetten kaldırıldı.', 'info');
      }
    }
  } catch (e) {
    console.error('Ürün silinemedi:', e);
  }
}

// Sepeti tamamen temizle
async function clearCart() {
  try {
    const res = await fetch('/api/cart', { method: 'DELETE' });
    if (res.ok) {
      _cartCache = [];
      saveAppliedCoupon(null);
      updateCartUI();
    }
  } catch (e) {
    console.error('Sepet temizlenemedi:', e);
  }
}

function getCartItemCount() {
  return _cartCache.reduce((total, item) => total + item.quantity, 0);
}

function calculateCartTotals() {
  const cart = _cartCache;
  const subtotal = cart.reduce((total, item) => total + (item.price * item.quantity), 0);

  const coupon = getAppliedCoupon();
  let discountAmount = 0;

  if (coupon && subtotal > 0) {
    if (coupon.type === 'percent') {
      discountAmount = (subtotal * coupon.value) / 100;
    } else if (coupon.type === 'fixed') {
      discountAmount = Math.min(coupon.value, subtotal);
    }
  }

  let shippingFee = 0;
  if (subtotal === 0) {
    shippingFee = 0;
  } else if (coupon && coupon.type === 'free_shipping') {
    shippingFee = 0;
  } else if (subtotal >= FREE_SHIPPING_THRESHOLD) {
    shippingFee = 0;
  } else {
    shippingFee = STANDARD_SHIPPING_FEE;
  }

  const grandTotal = Math.max(0, subtotal - discountAmount + shippingFee);
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const freeShippingProgress = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  return {
    subtotal,
    discountAmount,
    shippingFee,
    grandTotal,
    remainingForFreeShipping,
    freeShippingProgress,
    coupon
  };
}

function updateCartBadges() {
  const count = getCartItemCount();
  const badges = document.querySelectorAll('.cart-count-badge');
  badges.forEach(b => {
    b.textContent = count;
    if (b.closest('.cart-drawer-header')) {
      b.style.display = 'inline';
    } else {
      b.style.display = count > 0 ? 'inline-flex' : 'none';
    }
  });
}

function renderCartDrawer() {
  const drawerBody = document.getElementById('cartDrawerBody');
  const drawerFooter = document.getElementById('cartDrawerFooter');
  if (!drawerBody) return;

  const cart = _cartCache;
  const totals = calculateCartTotals();

  if (cart.length === 0) {
    drawerBody.innerHTML = `
      <div class="empty-cart-state">
        <div class="empty-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#B87A44" stroke-width="1.5"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
        </div>
        <h4>Sepetiniz Henüz Boş</h4>
        <p>Minikler için en doğal ve rahat kıyafetleri keşfetmeye hemen başlayın.</p>
        <a href="products.html" class="btn btn-primary" onclick="closeCartDrawer()">Alışverişe Başla</a>
      </div>
    `;
    if (drawerFooter) drawerFooter.style.display = 'none';
    return;
  }

  if (drawerFooter) drawerFooter.style.display = 'block';

  let shippingProgressHtml = '';
  if (totals.remainingForFreeShipping > 0) {
    shippingProgressHtml = `
      <div class="drawer-free-shipping-bar">
        <div class="free-shipping-text">
          <span>Ücretsiz kargo için <strong>${totals.remainingForFreeShipping.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL</strong> kaldı!</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${totals.freeShippingProgress}%"></div>
        </div>
      </div>
    `;
  } else {
    shippingProgressHtml = `
      <div class="drawer-free-shipping-bar reached">
        <div class="free-shipping-text">
          <span>🎉 Tebrikler! Siparişinizde <strong>Kargo Ücretsiz!</strong></span>
        </div>
      </div>
    `;
  }

  const itemsHtml = cart.map(item => {
    const safeId = String(item.id).replace(/'/g, "\\'");
    return `
    <div class="drawer-cart-item" data-cart-id="${item.id}">
      <img src="${item.webImage || item.image}" alt="${item.name}" class="drawer-item-img" onerror="this.onerror=null; this.src='${item.image}'" />
      <div class="drawer-item-details">
        <div class="drawer-item-title-row">
          <h4 class="drawer-item-title"><a href="product-detail.html?id=${item.productId}">${item.name}</a></h4>
          <button type="button" class="drawer-item-remove" onclick="removeFromCart('${safeId}')" title="Kaldır">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="drawer-item-variants">
          <span>Beden: ${item.size}</span> • <span>Renk: ${item.color}</span>
        </div>
        <div class="drawer-item-price-row">
          <div class="qty-control">
            <button type="button" class="qty-btn" onclick="updateCartQuantity('${safeId}', -1)">-</button>
            <span class="qty-val">${item.quantity}</span>
            <button type="button" class="qty-btn" onclick="updateCartQuantity('${safeId}', 1)">+</button>
          </div>
          <span class="drawer-item-price">${(item.price * item.quantity).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL</span>
        </div>
      </div>
    </div>
  `;
  }).join('');

  drawerBody.innerHTML = `
    ${shippingProgressHtml}
    <div class="drawer-cart-items-list">
      ${itemsHtml}
    </div>
  `;

  if (drawerFooter) {
    drawerFooter.innerHTML = `
      <div class="drawer-subtotal-row">
        <span>Ara Toplam:</span>
        <span class="subtotal-val">${totals.subtotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL</span>
      </div>
      <p class="drawer-shipping-note">Kargo ve indirimler ödeme aşamasında hesaplanır.</p>
      <div class="drawer-actions">
        <a href="cart.html" class="btn btn-outline-primary btn-block">Sepeti İncele</a>
        <a href="cart.html#orderForm" class="btn btn-primary btn-block">Siparişi Tamamla →</a>
      </div>
    `;
  }
}

function openCartDrawer() {
  const drawer = document.getElementById('cartDrawer');
  const overlay = document.getElementById('cartOverlay');
  if (drawer && overlay) {
    drawer.classList.add('active');
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
    renderCartDrawer();
  }
}

function closeCartDrawer() {
  const drawer = document.getElementById('cartDrawer');
  const overlay = document.getElementById('cartOverlay');
  if (drawer && overlay) {
    drawer.classList.remove('active');
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
}

// Hızlı satın al (Tekil ürünü sepete ekleyip sipariş formuna yönlendirir)
async function buyProductNow(product, size, color, quantity = 1) {
  if (!product) return;
  const ok = await addToCart(product, size, color, quantity);
  if (ok) {
    window.location.href = 'cart.html#orderForm';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  syncCartFromApi();
});

window.getCart = getCart;
window.syncCartFromApi = syncCartFromApi;
window.addToCart = addToCart;
window.quickAddToCart = quickAddToCart;
window.updateCartQuantity = updateCartQuantity;
window.removeFromCart = removeFromCart;
window.clearCart = clearCart;
window.getCartItemCount = getCartItemCount;
window.calculateCartTotals = calculateCartTotals;
window.updateCartBadges = updateCartBadges;
window.renderCartDrawer = renderCartDrawer;
window.openCartDrawer = openCartDrawer;
window.closeCartDrawer = closeCartDrawer;
window.getAppliedCoupon = getAppliedCoupon;
window.saveAppliedCoupon = saveAppliedCoupon;
window.validateCouponOnServer = validateCouponOnServer;
window.buyProductNow = buyProductNow;
