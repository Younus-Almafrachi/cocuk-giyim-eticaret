/**
 * Minoa Kids - Ürün Veri Tabanı ve Yardımcı Fonksiyonlar
 * Ürünler artık Backend API (/api/products) ve SQLite veritabanından dinamik olarak gelir.
 */

const API_BASE = (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '3000'))
  ? 'http://localhost:3000'
  : '';

function getMinoaGuestId() {
  try {
    let gid = localStorage.getItem('minoa_guest_id');
    if (!gid || !/^[a-f0-9]{16,64}$/i.test(gid)) {
      const bytes = new Uint8Array(16);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      gid = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('minoa_guest_id', gid);
    }
    return gid;
  } catch (e) {
    if (!window._minoaMemGuestId) {
      window._minoaMemGuestId = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    }
    return window._minoaMemGuestId;
  }
}

function getMinoaAuthToken() {
  try {
    return localStorage.getItem('minoa_auth_token') || '';
  } catch (e) {
    return window._minoaMemAuthToken || '';
  }
}

function setMinoaAuthToken(token) {
  try {
    if (token) localStorage.setItem('minoa_auth_token', token);
    else localStorage.removeItem('minoa_auth_token');
  } catch (e) {
    window._minoaMemAuthToken = token || '';
  }
}

const _originalFetch = window.fetch.bind(window);
window.fetch = async function(input, init = {}) {
  const isApi = typeof input === 'string' && input.startsWith('/api/');
  if (!isApi) {
    return _originalFetch(input, init);
  }

  const rawPath = input;
  const targetUrl = API_BASE ? (API_BASE + rawPath) : rawPath;
  const headers = new Headers(init.headers || {});
  if (!headers.has('X-Guest-Id')) {
    headers.set('X-Guest-Id', getMinoaGuestId());
  }
  const authToken = getMinoaAuthToken();
  if (authToken && !headers.has('X-Auth-Token')) {
    headers.set('X-Auth-Token', authToken);
  }

  const nextInit = {
    ...init,
    headers,
    credentials: 'include'
  };

  const response = await _originalFetch(targetUrl, nextInit);

  if (rawPath === '/api/auth/login' || rawPath === '/api/auth/register') {
    if (response.ok) {
      try {
        const d = await response.clone().json();
        if (d && d.token) setMinoaAuthToken(d.token);
      } catch (e) {}
    }
  } else if (rawPath === '/api/auth/logout') {
    setMinoaAuthToken('');
  } else if (rawPath === '/api/auth/me' && response.ok) {
    try {
      const d = await response.clone().json();
      if (d && !d.user && authToken && authToken === getMinoaAuthToken()) {
        setMinoaAuthToken('');
      }
    } catch (e) {}
  }

  return response;
};

window.getMinoaAuthToken = getMinoaAuthToken;
window.setMinoaAuthToken = setMinoaAuthToken;

let CATEGORIES_DATA = [
  { id: 'all', name: 'Tüm Ürünler', count: 0 },
  { id: 'bebek', name: 'Bebek (0-24 Ay)', count: 0, image: 'images/products/muslin-salopet-tulum.jpg', desc: 'Hassas tenler için %100 organik pamuk ve müslin salopetler' },
  { id: 'kiz-cocuk', name: 'Kız Çocuk (2-8 Yaş)', count: 0, image: 'images/products/Vintage Çiçekli Keten Elbise.jpg', desc: 'Vintage çiçekli elbiseler, keten takımlar ve dantel yakalı trikolar' },
  { id: 'erkek-cocuk', name: 'Erkek Çocuk (2-8 Yaş)', count: 0, image: 'images/products/askili-keten-salopet-sort.jpg', desc: 'Hakim yaka keten gömlekler, askılı salopetler ve polo kazaklar' },
  { id: 'aksesuar', name: 'Aksesuar & Ayakkabı', count: 0, image: 'images/products/hasir-fiyonklu-gunes-sapkasi.jpg', desc: 'Çiçek aplikeli ilk adım ayakkabıları, hasır şapkalar ve müslin battaniyeler' }
];

let PRODUCTS_DATA = [];
let _productsLoadedPromise = null;
let _productsApiError = false;

async function loadProductsFromApi(force = false) {
  if (_productsLoadedPromise && !force && PRODUCTS_DATA.length > 0) {
    return _productsLoadedPromise;
  }

  _productsLoadedPromise = (async () => {
    try {
      _productsApiError = false;
      const res = await fetch('/api/products');
      if (!res.ok) throw new Error('Ürünler yüklenemedi');
      const data = await res.json();
      PRODUCTS_DATA = Array.isArray(data.products) ? data.products : [];
      window.PRODUCTS_DATA = PRODUCTS_DATA;

      if (data.counts) {
        CATEGORIES_DATA.forEach(cat => {
          if (typeof data.counts[cat.id] === 'number') {
            cat.count = data.counts[cat.id];
          }
        });
      }
      return PRODUCTS_DATA;
    } catch (err) {
      _productsApiError = true;
      _productsLoadedPromise = null;
      console.error('Ürün API hatası:', err);
      const warnHtml = '<div style="grid-column:1/-1; padding:24px; border:1px solid #E5D7C6; border-radius:12px; background:#FDF9F3; text-align:center; color:#5D4A3A;">Sunucuya bağlanılamadı. Lütfen terminalde <code>node server.js</code> komutunu çalıştırıp <strong>http://localhost:3000</strong> adresinden açın.</div>';
      const feat = document.getElementById('featuredProductsGrid');
      const catGrid = document.getElementById('catalogProductsGrid');
      if (feat && !feat.children.length) feat.innerHTML = warnHtml;
      if (catGrid && !catGrid.children.length) catGrid.innerHTML = warnHtml;
      return PRODUCTS_DATA;
    }
  })();

  return _productsLoadedPromise;
}

// Yardımcı Fonksiyonlar
function getAllProducts() {
  return PRODUCTS_DATA;
}

function getProductById(id) {
  const numericId = parseInt(id, 10);
  return PRODUCTS_DATA.find(p => p.id === numericId) || null;
}

function getProductsByCategory(category) {
  if (!category || category === 'all') return PRODUCTS_DATA;
  return PRODUCTS_DATA.filter(p => p.category === category);
}

function getFeaturedProducts(limit = 8) {
  return PRODUCTS_DATA.filter(p => p.isBestseller || p.isNew).slice(0, limit);
}

function getNewArrivals(limit = 4) {
  return PRODUCTS_DATA.filter(p => p.isNew).slice(0, limit);
}

function getRelatedProducts(productId, limit = 4) {
  const current = getProductById(productId);
  if (!current) return PRODUCTS_DATA.slice(0, limit);
  return PRODUCTS_DATA
    .filter(p => p.id !== current.id && (p.category === current.category || p.isBestseller))
    .slice(0, limit);
}

function formatPrice(price) {
  if (typeof price !== 'number') return '0,00 TL';
  return price.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' TL';
}

function filterProducts({ category = 'all', search = '', minPrice = 0, maxPrice = Infinity, size = '', sort = 'default' }) {
  let list = [...PRODUCTS_DATA];

  if (category && category !== 'all') {
    list = list.filter(p => p.category === category);
  }

  if (search && search.trim() !== '') {
    const q = search.toLowerCase().trim();
    list = list.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.shortDescription.toLowerCase().includes(q) ||
      p.categoryLabel.toLowerCase().includes(q) ||
      p.fabric.toLowerCase().includes(q)
    );
  }

  list = list.filter(p => p.price >= minPrice && p.price <= maxPrice);

  if (size && size !== 'all') {
    list = list.filter(p => p.sizes.some(s => s.toLowerCase().includes(size.toLowerCase())));
  }

  switch (sort) {
    case 'price-asc':
      list.sort((a, b) => a.price - b.price);
      break;
    case 'price-desc':
      list.sort((a, b) => b.price - a.price);
      break;
    case 'name-asc':
      list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      break;
    case 'newest':
      list.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0));
      break;
    case 'rating':
      list.sort((a, b) => b.rating - a.rating);
      break;
    default:
      list.sort((a, b) => (b.isBestseller ? 1 : 0) - (a.isBestseller ? 1 : 0));
      break;
  }

  return list;
}

function renderProductCard(product) {
  const discountBadge = product.oldPrice
    ? `<span class="badge badge-discount">-%${Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}</span>`
    : '';
  const newBadge = product.isNew ? `<span class="badge badge-new">Yeni</span>` : '';
  const organicBadge = product.isOrganic ? `<span class="badge badge-organic">Organik</span>` : '';
  const stockBadge = !product.inStock ? `<span class="badge" style="background:#7A695C;color:#fff;">Tükendi</span>` : '';

  return `
    <article class="product-card" data-id="${product.id}">
      <div class="product-card-media">
        <a href="product-detail.html?id=${product.id}" class="product-img-link" aria-label="${product.name}">
          <img 
            src="${product.webImage || product.image}" 
            alt="${product.name}" 
            loading="lazy"
            class="product-img"
            onerror="this.onerror=null; this.src='${product.image}'"
          />
        </a>
        <div class="product-badges">
          ${stockBadge}
          ${newBadge}
          ${organicBadge}
          ${discountBadge}
        </div>
        <button type="button" class="wishlist-btn" onclick="toggleWishlist(${product.id}, this)" title="Favorilere Ekle" aria-label="Favorilere Ekle">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
        </button>
        ${product.inStock ? `
          <button type="button" class="quick-add-btn" onclick="quickAddToCart(${product.id})" title="Hızlı Sepete Ekle">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
            Sepete Ekle
          </button>
        ` : ''}
      </div>
      <div class="product-card-body">
        <span class="product-category">${product.categoryLabel}</span>
        <h3 class="product-title">
          <a href="product-detail.html?id=${product.id}">${product.name}</a>
        </h3>
        <div class="product-rating">
          <span class="stars">★★★★★</span>
          <span class="rating-val">${product.rating}</span>
          <span class="rating-count">(${product.reviewsCount})</span>
        </div>
        <div class="product-price-box">
          <span class="current-price">${formatPrice(product.price)}</span>
          ${product.oldPrice ? `<span class="old-price">${formatPrice(product.oldPrice)}</span>` : ''}
        </div>
        <div class="product-sizes-hint">
          ${product.sizes.slice(0, 3).map(s => `<span class="size-pill">${s}</span>`).join('')}
          ${product.sizes.length > 3 ? `<span class="size-pill-more">+${product.sizes.length - 3}</span>` : ''}
        </div>
      </div>
    </article>
  `;
}

// Global nesneye aktarım
window.PRODUCTS_DATA = PRODUCTS_DATA;
window.CATEGORIES_DATA = CATEGORIES_DATA;
window.loadProductsFromApi = loadProductsFromApi;
window.getAllProducts = getAllProducts;
window.getProductById = getProductById;
window.getProductsByCategory = getProductsByCategory;
window.getFeaturedProducts = getFeaturedProducts;
window.getNewArrivals = getNewArrivals;
window.getRelatedProducts = getRelatedProducts;
window.formatPrice = formatPrice;
window.filterProducts = filterProducts;
window.renderProductCard = renderProductCard;
