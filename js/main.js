/**
 * Minoa Kids - Genel Site Fonksiyonları
 * Header, Menü, Toast, Favoriler, Arama, Kullanıcı Hesabı ve Bülten (Backend Entegre)
 */

let _wishlistCache = [];
let _currentUser = null;

// Favori Listesi (SQLite Senkron)
function getWishlist() {
  return _wishlistCache;
}

async function syncWishlistFromApi() {
  try {
    const res = await fetch('/api/wishlist');
    if (!res.ok) return _wishlistCache;
    const data = await res.json();
    _wishlistCache = Array.isArray(data.wishlist) ? data.wishlist : [];
    updateWishlistBadges();
    updateWishlistButtons();
    return _wishlistCache;
  } catch (e) {
    console.error('Favoriler yüklenemedi:', e);
    return _wishlistCache;
  }
}

async function toggleWishlist(productId, btnElement = null) {
  const idNum = parseInt(productId, 10);
  try {
    const res = await fetch('/api/wishlist/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: idNum })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'İşlem başarısız.', 'error');
      return;
    }

    _wishlistCache = Array.isArray(data.wishlist) ? data.wishlist : [];
    if (data.added) {
      if (btnElement) btnElement.classList.add('active');
      showToast('Ürün favorilere eklendi! ❤️', 'success');
    } else {
      if (btnElement) btnElement.classList.remove('active');
      showToast('Ürün favorilerden çıkarıldı.', 'info');
    }

    updateWishlistBadges();
    updateWishlistButtons();

    if (typeof isWishlistFilter !== 'undefined' && isWishlistFilter && typeof applyFilters === 'function') {
      applyFilters();
    }
  } catch (e) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

function updateWishlistBadges() {
  const list = getWishlist();
  const badges = document.querySelectorAll('.wishlist-count-badge');
  badges.forEach(b => {
    b.textContent = list.length;
    b.style.display = list.length > 0 ? 'inline-flex' : 'none';
  });
}

function updateWishlistButtons() {
  const list = getWishlist();
  document.querySelectorAll('.wishlist-btn').forEach(btn => {
    const card = btn.closest('.product-card') || btn.closest('[data-id]');
    if (card) {
      const pid = parseInt(card.getAttribute('data-id'), 10);
      if (list.includes(pid)) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    }
  });
}

// Toast Bildirim Sistemi
function showToast(message, type = 'success') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let iconSvg = '';
  if (type === 'success') {
    iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (type === 'error') {
    iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
  } else {
    iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
  }

  toast.innerHTML = `
    <span class="toast-icon">${iconSvg}</span>
    <span class="toast-msg">${message}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => toast.classList.add('visible'), 20);
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Mobil Menü Kontrolleri
function initMobileMenu() {
  const toggleBtn = document.getElementById('mobileMenuToggle');
  const drawer = document.getElementById('mobileMenuDrawer');
  const overlay = document.getElementById('mobileMenuOverlay');
  const closeBtn = document.getElementById('mobileMenuClose');

  if (!toggleBtn || !drawer || !overlay) return;

  function openMenu() {
    drawer.classList.add('active');
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeMenu() {
    drawer.classList.remove('active');
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }

  toggleBtn.addEventListener('click', openMenu);
  if (closeBtn) closeBtn.addEventListener('click', closeMenu);
  overlay.addEventListener('click', closeMenu);
}

// Header Scroll Efekti
function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;

  window.addEventListener('scroll', () => {
    if (window.scrollY > 40) {
      header.classList.add('is-sticky');
    } else {
      header.classList.remove('is-sticky');
    }
  });
}

// Arama Çubuğu Formu
function initSearchForm() {
  const searchForms = document.querySelectorAll('.header-search-form');
  searchForms.forEach(form => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type="search"]') || form.querySelector('input[type="text"]');
      if (input && input.value.trim() !== '') {
        const query = encodeURIComponent(input.value.trim());
        window.location.href = `products.html?search=${query}`;
      }
    });
  });
}

// Aktif Menü Linkini Vurgula
function highlightActiveNavLink() {
  const currentPath = window.location.pathname;
  const pageName = currentPath.substring(currentPath.lastIndexOf('/') + 1) || 'index.html';

  const navLinks = document.querySelectorAll('.nav-link, .mobile-nav-link');
  navLinks.forEach(link => {
    const href = link.getAttribute('href');
    if (!href) return;

    if (href === pageName || (pageName === '' && href === 'index.html')) {
      link.classList.add('active');
    } else if (href.includes('category=') && window.location.search.includes(href.split('?')[1])) {
      link.classList.add('active');
    }
  });
}

// Newsletter Kayıt Formu (Veritabanına Gerçek Kayıt)
function initNewsletter() {
  const newsletterForm = document.getElementById('newsletterForm');
  if (newsletterForm) {
    newsletterForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = newsletterForm.querySelector('input[type="email"]');
      if (!input || !input.value) return;

      try {
        const res = await fetch('/api/newsletter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: input.value.trim() })
        });
        const data = await res.json();
        if (res.ok) {
          showToast(data.message || 'Bültenimize kaydoldunuz!', data.alreadySubscribed ? 'info' : 'success');
          input.value = '';
        } else {
          showToast(data.error || 'Kayıt başarısız.', 'error');
        }
      } catch (err) {
        showToast('Sunucuya bağlanılamadı.', 'error');
      }
    });
  }
}

// =========================================================
// KULLANICI HESABI (GİRİŞ / KAYIT / PROFİL / SİPARİŞLERİM)
// =========================================================

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchCurrentUser(options = {}) {
  const prevId = _currentUser ? _currentUser.id : null;
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) return null;
    const data = await res.json();
    _currentUser = data.user || null;
    updateAccountButtonUI();
    const nextId = _currentUser ? _currentUser.id : null;
    if (!options.silent && prevId !== nextId) {
      document.dispatchEvent(new CustomEvent('minoa:auth-changed', { detail: _currentUser }));
    }
    return _currentUser;
  } catch (e) {
    return null;
  }
}

function getCurrentUser() {
  return _currentUser;
}

function updateAccountButtonUI() {
  const btn = document.getElementById('headerAccountBtn');
  if (btn) {
    const dot = btn.querySelector('.user-status-dot');
    if (_currentUser) {
      btn.title = `Hesabım (${_currentUser.fullName})`;
      btn.classList.add('is-logged-in');
      if (dot) dot.style.display = 'block';
    } else {
      btn.title = 'Giriş Yap / Kayıt Ol';
      btn.classList.remove('is-logged-in');
      if (dot) dot.style.display = 'none';
    }
  }

  const mobileLink = document.getElementById('mobileAccountLink');
  if (mobileLink) {
    mobileLink.textContent = _currentUser ? `Hesabım (${_currentUser.fullName})` : 'Hesabım / Giriş';
  }
}

function injectAccountUI() {
  const headerActions = document.querySelector('.header-actions');
  if (headerActions && !document.getElementById('headerAccountBtn')) {
    const accountBtn = document.createElement('button');
    accountBtn.id = 'headerAccountBtn';
    accountBtn.className = 'action-btn';
    accountBtn.type = 'button';
    accountBtn.title = 'Giriş Yap / Kayıt Ol';
    accountBtn.setAttribute('aria-label', 'Hesabım');
    accountBtn.innerHTML = `
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
        <circle cx="12" cy="7" r="4"></circle>
      </svg>
      <span class="user-status-dot" style="display: none;"></span>
    `;
    accountBtn.addEventListener('click', openAuthModal);
    headerActions.insertBefore(accountBtn, headerActions.querySelector('.cart-btn-wrapper'));
  }

  const mobileNav = document.querySelector('.mobile-nav-links');
  if (mobileNav && !document.getElementById('mobileAccountLink')) {
    const link = document.createElement('a');
    link.id = 'mobileAccountLink';
    link.href = '#';
    link.className = 'mobile-nav-link';
    link.textContent = 'Hesabım / Giriş';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const closeBtn = document.getElementById('mobileMenuClose');
      if (closeBtn) closeBtn.click();
      openAuthModal();
    });
    mobileNav.appendChild(link);
  }

  if (!document.getElementById('authModalOverlay')) {
    const modal = document.createElement('div');
    modal.id = 'authModalOverlay';
    modal.className = 'auth-modal-overlay';
    modal.innerHTML = `
      <div class="auth-modal" role="dialog" aria-label="Kullanıcı Hesabı">
        <div class="auth-modal-header">
          <h3 id="authModalTitle">Hesabım</h3>
          <button type="button" class="cart-drawer-close" onclick="closeAuthModal()" aria-label="Kapat">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div id="authModalBody"></div>
      </div>
    `;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAuthModal();
    });
    document.body.appendChild(modal);
  }
}

function openAuthModal() {
  const overlay = document.getElementById('authModalOverlay');
  if (!overlay) return;
  overlay.classList.add('active');
  document.body.style.overflow = 'hidden';
  if (_currentUser) {
    renderLoggedInModal('profile');
  } else {
    renderGuestAuthModal('login');
  }
}

function closeAuthModal() {
  const overlay = document.getElementById('authModalOverlay');
  if (!overlay) return;
  overlay.classList.remove('active');
  document.body.style.overflow = '';
}

function renderGuestAuthModal(tab = 'login') {
  const titleEl = document.getElementById('authModalTitle');
  const bodyEl = document.getElementById('authModalBody');
  if (!bodyEl) return;

  titleEl.textContent = tab === 'login' ? 'Giriş Yap' : 'Kayıt Ol';

  bodyEl.innerHTML = `
    <div class="auth-tabs">
      <button type="button" class="auth-tab-btn ${tab === 'login' ? 'active' : ''}" onclick="renderGuestAuthModal('login')">Giriş Yap</button>
      <button type="button" class="auth-tab-btn ${tab === 'register' ? 'active' : ''}" onclick="renderGuestAuthModal('register')">Kayıt Ol</button>
    </div>

    ${tab === 'login' ? `
      <form id="loginForm" onsubmit="handleLoginSubmit(event)">
        <div class="form-group">
          <label class="form-label" for="loginEmail">E-posta Adresi</label>
          <input type="email" id="loginEmail" class="form-control" placeholder="ornek@minoakids.com" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="loginPassword">Şifre</label>
          <input type="password" id="loginPassword" class="form-control" placeholder="••••••" required>
        </div>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top: 10px;">Giriş Yap</button>
      </form>
      <p style="font-size: 0.78rem; color: var(--text-muted); margin-top: 14px; text-align: center;">
        Demo Yönetici: <strong>admin@minoakids.com</strong> / <strong>123456</strong><br>
        Demo Müşteri: <strong>elif@minoakids.com</strong> / <strong>123456</strong>
      </p>
    ` : `
      <form id="registerForm" onsubmit="handleRegisterSubmit(event)">
        <div class="form-group">
          <label class="form-label" for="regFullName">Adınız ve Soyadınız</label>
          <input type="text" id="regFullName" class="form-control" placeholder="Örn: Ayşe Yılmaz" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="regEmail">E-posta Adresi</label>
          <input type="email" id="regEmail" class="form-control" placeholder="ayse@ornek.com" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="regPassword">Şifre (En az 6 karakter)</label>
          <input type="password" id="regPassword" class="form-control" minlength="6" placeholder="••••••" required>
        </div>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top: 10px;">Hesap Oluştur</button>
      </form>
    `}
  `;
}

async function renderLoggedInModal(tab = 'profile') {
  const titleEl = document.getElementById('authModalTitle');
  const bodyEl = document.getElementById('authModalBody');
  if (!bodyEl || !_currentUser) return;

  titleEl.textContent = `Merhaba, ${_currentUser.fullName}`;

  const adminBanner = _currentUser.role === 'admin'
    ? `<a href="admin.html" class="btn btn-caramel btn-block" style="margin-bottom: 16px;">Yönetim Paneline Git →</a>`
    : '';

  bodyEl.innerHTML = `
    ${adminBanner}
    <div class="auth-tabs">
      <button type="button" class="auth-tab-btn ${tab === 'profile' ? 'active' : ''}" onclick="renderLoggedInModal('profile')">Profilim</button>
      <button type="button" class="auth-tab-btn ${tab === 'orders' ? 'active' : ''}" onclick="renderLoggedInModal('orders')">Siparişlerim</button>
    </div>
    <div id="loggedInTabContent"></div>
    <button type="button" class="btn btn-outline-primary btn-block" style="margin-top: 16px;" onclick="handleLogoutClick()">Çıkış Yap</button>
  `;

  const container = document.getElementById('loggedInTabContent');
  if (tab === 'profile') {
    container.innerHTML = `
      <form onsubmit="handleProfileUpdate(event)">
        <div class="form-group">
          <label class="form-label">Ad Soyad</label>
          <input type="text" id="profName" class="form-control" value="${_currentUser.fullName || ''}" required>
        </div>
        <div class="form-group">
          <label class="form-label">Telefon</label>
          <input type="tel" id="profPhone" class="form-control" value="${_currentUser.phone || ''}" placeholder="05XX XXX XX XX">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Şehir</label>
            <input type="text" id="profCity" class="form-control" value="${_currentUser.city || ''}">
          </div>
          <div class="form-group">
            <label class="form-label">İlçe</label>
            <input type="text" id="profDistrict" class="form-control" value="${_currentUser.district || ''}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Açık Adres</label>
          <textarea id="profAddress" class="form-control">${_currentUser.address || ''}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Bilgilerimi Güncelle</button>
      </form>
    `;
  } else {
    container.innerHTML = '<p style="font-size: 0.88rem; color: var(--text-muted);">Siparişler yükleniyor...</p>';
    try {
      const res = await fetch('/api/orders/my');
      const data = await res.json();
      const orders = data.orders || [];
      window._myOrdersCache = orders;
      const addOrderHeader = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <span style="font-size:0.82rem; color:var(--text-muted);">${escapeHtml(_currentUser.email)} hesabına ait siparişler</span>
          <a href="products.html" class="btn btn-primary btn-sm" onclick="closeAuthModal()">+ Yeni Sipariş Ekle</a>
        </div>
      `;
      if (orders.length === 0) {
        container.innerHTML = addOrderHeader + '<p style="font-size: 0.9rem; color: var(--text-muted); text-align:center; padding: 20px 0;">Bu hesaba ait henüz kayıtlı siparişiniz bulunmuyor.</p>';
      } else {
        container.innerHTML = addOrderHeader + `<div class="my-orders-list">` + orders.map(o => {
          const canEdit = o.status !== 'Teslim Edildi' && o.status !== 'İptal Edildi';
          return `
          <div class="my-order-card" id="myOrderCard_${o.id}">
            <div class="my-order-top">
              <span>#${escapeHtml(o.order_code)}</span>
              <span class="status-pill ${o.status === 'Teslim Edildi' ? 'status-success' : (o.status === 'İptal Edildi' ? 'status-cancel' : '')}">${escapeHtml(o.status)}</span>
            </div>
            <div style="color: var(--text-muted); margin-bottom: 4px;">
              ${o.items.map(i => `${escapeHtml(i.product_name)} (${escapeHtml(i.size)}, x${i.quantity})`).join(', ')}
            </div>
            <div style="font-size:0.78rem; color:var(--text-light); margin-bottom: 6px;">
              ${escapeHtml(o.full_name)} • ${escapeHtml(o.phone)} • ${escapeHtml(o.city)}/${escapeHtml(o.district)} - ${escapeHtml(o.address)}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-weight:600;">
              <span>${new Date(o.created_at).toLocaleDateString('tr-TR')} • ${Number(o.grand_total).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL</span>
              <div style="display:flex; gap:6px;">
                ${canEdit ? `<button type="button" class="btn-edit-sm" onclick="openMyOrderEdit(${o.id})">Düzenle</button>` : ''}
                <button type="button" class="btn-danger-sm" onclick="deleteMyOrder(${o.id}, this)">Sil</button>
              </div>
            </div>
            <div id="myOrderEditBox_${o.id}" style="display:none; margin-top:10px; padding-top:10px; border-top:1px dashed var(--border-light);"></div>
          </div>
        `;
        }).join('') + `</div>`;
      }
    } catch (e) {
      container.innerHTML = '<p>Siparişler alınamadı.</p>';
    }
  }
}

function openMyOrderEdit(orderId) {
  const o = (window._myOrdersCache || []).find(item => item.id === orderId);
  const box = document.getElementById(`myOrderEditBox_${orderId}`);
  if (!o || !box) return;
  if (box.style.display === 'block') {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  box.innerHTML = `
    <form onsubmit="saveMyOrderEdit(event, ${o.id})">
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ad Soyad</label>
          <input type="text" id="myOrdName_${o.id}" class="form-control" value="${escapeHtml(o.full_name || '')}" required>
        </div>
        <div class="form-group">
          <label class="form-label">Telefon</label>
          <input type="text" id="myOrdPhone_${o.id}" class="form-control" value="${escapeHtml(o.phone || '')}" required>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Şehir</label>
          <input type="text" id="myOrdCity_${o.id}" class="form-control" value="${escapeHtml(o.city || '')}" required>
        </div>
        <div class="form-group">
          <label class="form-label">İlçe</label>
          <input type="text" id="myOrdDist_${o.id}" class="form-control" value="${escapeHtml(o.district || '')}" required>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Adres</label>
        <input type="text" id="myOrdAddr_${o.id}" class="form-control" value="${escapeHtml(o.address || '')}" required>
      </div>
      <div class="form-group">
        <label class="form-label">Sipariş Notu</label>
        <input type="text" id="myOrdNote_${o.id}" class="form-control" value="${escapeHtml(o.note || '')}" placeholder="Opsiyonel not...">
      </div>
      <div style="display:flex; gap:8px;">
        <button type="submit" class="btn btn-primary btn-sm">Kaydet</button>
        <button type="button" class="btn btn-outline-primary btn-sm" onclick="openMyOrderEdit(${o.id})">İptal</button>
      </div>
    </form>
  `;
}

async function saveMyOrderEdit(e, orderId) {
  e.preventDefault();
  const payload = {
    fullName: document.getElementById(`myOrdName_${orderId}`).value.trim(),
    phone: document.getElementById(`myOrdPhone_${orderId}`).value.trim(),
    city: document.getElementById(`myOrdCity_${orderId}`).value.trim(),
    district: document.getElementById(`myOrdDist_${orderId}`).value.trim(),
    address: document.getElementById(`myOrdAddr_${orderId}`).value.trim(),
    note: document.getElementById(`myOrdNote_${orderId}`).value.trim()
  };
  try {
    const res = await fetch(`/api/orders/my/${orderId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Sipariş güncellenemedi.', 'error');
      return;
    }
    showToast('Sipariş bilgileri güncellendi.', 'success');
    renderLoggedInModal('orders');
  } catch (err) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function deleteMyOrder(orderId, btnEl) {
  if (btnEl && btnEl.dataset.confirm !== '1') {
    btnEl.dataset.confirm = '1';
    btnEl.textContent = 'Emin misin? Sil';
    setTimeout(() => {
      if (btnEl && btnEl.isConnected && btnEl.dataset.confirm === '1') {
        btnEl.dataset.confirm = '0';
        btnEl.textContent = 'Sil';
      }
    }, 4000);
    return;
  }
  try {
    const res = await fetch(`/api/orders/my/${orderId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Sipariş silinemedi.', 'error');
      return;
    }
    showToast('Sipariş silindi.', 'info');
    renderLoggedInModal('orders');
  } catch (err) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function finishUserAuth(data, welcomeText) {
  if (data.token && typeof setMinoaAuthToken === 'function') {
    setMinoaAuthToken(data.token);
  }
  _currentUser = data.user;
  updateAccountButtonUI();
  if (typeof syncCartFromApi === 'function') await syncCartFromApi();
  await syncWishlistFromApi();
  document.dispatchEvent(new CustomEvent('minoa:auth-changed', { detail: _currentUser }));
  closeAuthModal();

  if (window._stayOnCartAfterLogin) {
    window._stayOnCartAfterLogin = false;
    showToast(welcomeText, 'success');
    return;
  }

  const path = window.location.pathname || '';
  const isHomePage = path === '/' || path.endsWith('/index.html') || path.endsWith('index.html');
  if (isHomePage) {
    showToast(welcomeText, 'success');
  } else {
    try {
      sessionStorage.setItem('minoa_welcome_toast', welcomeText);
    } catch (e) {}
    window.location.href = 'index.html';
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Giriş yapılamadı.', 'error');
      return;
    }

    await finishUserAuth(data, `Hoş geldiniz, ${data.user.fullName}!`);
  } catch (err) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const fullName = document.getElementById('regFullName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPassword').value;

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Kayıt oluşturulamadı.', 'error');
      return;
    }

    await finishUserAuth(data, 'Hesabınız oluşturuldu ve giriş yapıldı!');
  } catch (err) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function handleProfileUpdate(e) {
  e.preventDefault();
  const fullName = document.getElementById('profName').value.trim();
  const phone = document.getElementById('profPhone').value.trim();
  const city = document.getElementById('profCity').value.trim();
  const district = document.getElementById('profDistrict').value.trim();
  const address = document.getElementById('profAddress').value.trim();

  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, phone, city, district, address })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Güncellenemedi.', 'error');
      return;
    }
    _currentUser = data.user;
    updateAccountButtonUI();
    showToast('Profil bilgileriniz kaydedildi.', 'success');
    document.dispatchEvent(new CustomEvent('minoa:auth-changed', { detail: _currentUser }));
  } catch (err) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function handleLogoutClick() {
  await fetch('/api/auth/logout', { method: 'POST' });
  _currentUser = null;
  updateAccountButtonUI();
  showToast('Çıkış yapıldı.', 'info');
  closeAuthModal();
  if (typeof syncCartFromApi === 'function') await syncCartFromApi();
  await syncWishlistFromApi();
  document.dispatchEvent(new CustomEvent('minoa:auth-changed', { detail: null }));
}

// Sekmeler arası oturum ve sepet senkronizasyonu
let _lastTabSyncAt = 0;
async function syncSessionAcrossTabs(force = false) {
  const now = Date.now();
  if (!force && now - _lastTabSyncAt < 800) return;
  _lastTabSyncAt = now;

  const prevUserId = _currentUser ? _currentUser.id : null;
  await fetchCurrentUser();
  const nextUserId = _currentUser ? _currentUser.id : null;

  if (prevUserId !== nextUserId) {
    const overlay = document.getElementById('authModalOverlay');
    if (overlay && overlay.classList.contains('active')) {
      if (_currentUser) renderLoggedInModal('profile');
      else renderGuestAuthModal('login');
    }
  }

  if (typeof syncCartFromApi === 'function') await syncCartFromApi();
  await syncWishlistFromApi();
}

// Sayfa Başlatıcı
document.addEventListener('DOMContentLoaded', async () => {
  initMobileMenu();
  initHeaderScroll();
  initSearchForm();
  highlightActiveNavLink();
  initNewsletter();
  injectAccountUI();

  await fetchCurrentUser();
  await syncWishlistFromApi();

  if (typeof updateCartBadges === 'function') {
    updateCartBadges();
  }

  try {
    const welcomeToast = sessionStorage.getItem('minoa_welcome_toast');
    if (welcomeToast) {
      sessionStorage.removeItem('minoa_welcome_toast');
      showToast(welcomeToast, 'success');
    }
  } catch (e) {}
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    syncSessionAcrossTabs();
  }
});

window.addEventListener('focus', () => {
  syncSessionAcrossTabs();
});

window.addEventListener('storage', (e) => {
  if (e.key === 'minoa_auth_token' || e.key === 'minoa_guest_id') {
    syncSessionAcrossTabs(true);
  }
});

// Global nesneler
window.showToast = showToast;
window.toggleWishlist = toggleWishlist;
window.getWishlist = getWishlist;
window.syncWishlistFromApi = syncWishlistFromApi;
window.openAuthModal = openAuthModal;
window.closeAuthModal = closeAuthModal;
window.renderGuestAuthModal = renderGuestAuthModal;
window.renderLoggedInModal = renderLoggedInModal;
window.handleLoginSubmit = handleLoginSubmit;
window.handleRegisterSubmit = handleRegisterSubmit;
window.handleProfileUpdate = handleProfileUpdate;
window.handleLogoutClick = handleLogoutClick;
window.getCurrentUser = getCurrentUser;
window.fetchCurrentUser = fetchCurrentUser;
window.openMyOrderEdit = openMyOrderEdit;
window.saveMyOrderEdit = saveMyOrderEdit;
window.deleteMyOrder = deleteMyOrder;
