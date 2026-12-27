const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { db, hashPassword } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const FREE_SHIPPING_THRESHOLD = 500;
const STANDARD_SHIPPING_FEE = 49;

app.use(express.json());

// Dosyadan (file://) veya farklı yerel porttan açılımlarda API çalışsın
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Auth-Token, X-Guest-Id');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.static(__dirname, {
  etag: false,
  lastModified: false,
  setHeaders: (res, filePath) => {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
  }
}));

// Basit cookie ayrıştırıcı
function parseCookies(req) {
  const list = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach(cookie => {
    const parts = cookie.split('=');
    const key = parts.shift()?.trim();
    const rawVal = parts.join('=');
    let val = rawVal;
    try {
      val = decodeURIComponent(rawVal);
    } catch (e) {
      val = rawVal;
    }
    if (key) list[key] = val;
  });
  return list;
}

// Kullanıcı oturumu ve ziyaretçi kimliği middleware
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  const cookies = parseCookies(req);
  const headerToken = req.headers['x-auth-token'];
  const candidateTokens = [];
  if (headerToken && headerToken !== 'null' && headerToken !== 'undefined') {
    candidateTokens.push(headerToken);
  }
  if (cookies.minoa_token && !candidateTokens.includes(cookies.minoa_token)) {
    candidateTokens.push(cookies.minoa_token);
  }
  req.candidateTokens = candidateTokens;

  req.user = null;
  for (const token of candidateTokens) {
    const row = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.phone, u.city, u.district, u.address, u.role, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `).get(token);

    if (row) {
      req.user = {
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        phone: row.phone,
        city: row.city,
        district: row.district,
        address: row.address,
        role: row.role,
        createdAt: row.created_at
      };
      req.authToken = token;
      break;
    }
  }

  const headerGuestId = req.headers['x-guest-id'];
  let guestId = (headerGuestId && /^[a-f0-9]{16,64}$/i.test(headerGuestId))
    ? headerGuestId
    : cookies.minoa_guest;

  if (!guestId || !/^[a-f0-9]{16,64}$/i.test(guestId)) {
    guestId = crypto.randomBytes(16).toString('hex');
  }
  if (cookies.minoa_guest !== guestId) {
    res.append('Set-Cookie', `minoa_guest=${guestId}; Path=/; Max-Age=2592000; SameSite=Lax`);
  }

  req.guestId = guestId;
  req.guestKey = `guest_${guestId}`;
  req.clientKey = req.user ? `user_${req.user.id}` : req.guestKey;
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Bu işlem için giriş yapmanız gerekmektedir.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Bu işlem için yönetici yetkisi gereklidir.' });
  }
  next();
}

// Giriş/kayıt sonrası misafir sepetini ve favorilerini kullanıcı hesabına aktar
function mergeGuestDataToUser(guestKey, userId) {
  const userKey = `user_${userId}`;

  const guestCart = db.prepare('SELECT * FROM cart_items WHERE client_key = ?').all(guestKey);
  for (const item of guestCart) {
    const existing = db.prepare(
      'SELECT id, quantity FROM cart_items WHERE client_key = ? AND cart_item_key = ?'
    ).get(userKey, item.cart_item_key);

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?').run(item.quantity, existing.id);
    } else {
      db.prepare(`
        INSERT INTO cart_items (client_key, cart_item_key, product_id, size, color, quantity)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(userKey, item.cart_item_key, item.product_id, item.size, item.color, item.quantity);
    }
  }
  db.prepare('DELETE FROM cart_items WHERE client_key = ?').run(guestKey);

  const guestWish = db.prepare('SELECT product_id FROM wishlist_items WHERE client_key = ?').all(guestKey);
  for (const w of guestWish) {
    db.prepare('INSERT OR IGNORE INTO wishlist_items (client_key, product_id) VALUES (?, ?)').run(userKey, w.product_id);
  }
  db.prepare('DELETE FROM wishlist_items WHERE client_key = ?').run(guestKey);
}

// Veritabanı ürün satırını frontend formatına çevir
function formatProductRow(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    categoryLabel: row.category_label,
    price: Number(row.price),
    oldPrice: row.old_price !== null ? Number(row.old_price) : null,
    rating: Number(row.rating),
    reviewsCount: Number(row.reviews_count),
    isNew: Boolean(row.is_new),
    isBestseller: Boolean(row.is_bestseller),
    isOrganic: Boolean(row.is_organic),
    image: row.image,
    webImage: row.web_image,
    gallery: JSON.parse(row.gallery_json || '[]'),
    sizes: JSON.parse(row.sizes_json || '[]'),
    colors: JSON.parse(row.colors_json || '[]'),
    shortDescription: row.short_description,
    description: row.description,
    fabric: row.fabric,
    care: row.care,
    stock: Number(row.stock),
    inStock: Boolean(row.in_stock) && Number(row.stock) > 0
  };
}

function getCategoryLabel(category) {
  const map = {
    'bebek': 'Bebek (0-24 Ay)',
    'kiz-cocuk': 'Kız Çocuk (2-8 Yaş)',
    'erkek-cocuk': 'Erkek Çocuk (2-8 Yaş)',
    'aksesuar': 'Aksesuar & Ayakkabı'
  };
  return map[category] || 'Diğer';
}

function getCartItemsForClient(clientKey) {
  const rows = db.prepare(`
    SELECT c.id AS db_id, c.cart_item_key, c.product_id, c.size, c.color, c.quantity,
           p.name, p.category_label, p.price, p.old_price, p.image, p.web_image, p.stock
    FROM cart_items c
    JOIN products p ON p.id = c.product_id
    WHERE c.client_key = ?
    ORDER BY c.id ASC
  `).all(clientKey);

  return rows.map(r => ({
    id: r.cart_item_key,
    dbId: r.db_id,
    productId: r.product_id,
    name: r.name,
    categoryLabel: r.category_label,
    price: Number(r.price),
    oldPrice: r.old_price !== null ? Number(r.old_price) : null,
    image: r.image,
    webImage: r.web_image,
    size: r.size,
    color: r.color,
    quantity: Number(r.quantity),
    stock: Number(r.stock)
  }));
}

// =========================================================
// KULLANICI İŞLEMLERİ (KAYIT, GİRİŞ, ÇIKIŞ, PROFİL)
// =========================================================

app.post('/api/auth/register', (req, res) => {
  try {
    const { fullName, email, password, phone = '', city = '', district = '', address = '' } = req.body;
    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Ad soyad, e-posta ve şifre zorunludur.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(400).json({ error: 'Bu e-posta adresi ile zaten bir hesap bulunuyor.' });
    }

    const result = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, phone, city, district, address, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'customer')
    `).run(
      String(fullName).trim(),
      normalizedEmail,
      hashPassword(password),
      String(phone).trim(),
      String(city).trim(),
      String(district).trim(),
      String(address).trim()
    );

    const userId = Number(result.lastInsertRowid);
    if (Array.isArray(req.candidateTokens)) {
      for (const oldTok of req.candidateTokens) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(oldTok);
      }
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId);

    mergeGuestDataToUser(req.guestKey, userId);

    const userRow = db.prepare('SELECT id, full_name, email, phone, city, district, address, role FROM users WHERE id = ?').get(userId);
    res.append('Set-Cookie', `minoa_token=${token}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax`);
    res.status(201).json({
      token,
      user: {
        id: userRow.id,
        fullName: userRow.full_name,
        email: userRow.email,
        phone: userRow.phone,
        city: userRow.city,
        district: userRow.district,
        address: userRow.address,
        role: userRow.role
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Kayıt işlemi sırasında bir hata oluştu.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'E-posta ve şifre gereklidir.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);

    if (!userRow || userRow.password_hash !== hashPassword(password)) {
      return res.status(401).json({ error: 'E-posta adresi veya şifre hatalı.' });
    }

    if (Array.isArray(req.candidateTokens)) {
      for (const oldTok of req.candidateTokens) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(oldTok);
      }
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userRow.id);

    mergeGuestDataToUser(req.guestKey, userRow.id);

    res.append('Set-Cookie', `minoa_token=${token}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax`);
    res.json({
      token,
      user: {
        id: userRow.id,
        fullName: userRow.full_name,
        email: userRow.email,
        phone: userRow.phone,
        city: userRow.city,
        district: userRow.district,
        address: userRow.address,
        role: userRow.role
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Giriş sırasında bir hata oluştu.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (Array.isArray(req.candidateTokens)) {
    for (const tok of req.candidateTokens) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(tok);
    }
  }
  if (req.authToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
  }
  res.append('Set-Cookie', 'minoa_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
  res.json({ success: true });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user || null });
});

app.put('/api/auth/profile', requireAuth, (req, res) => {
  const { fullName, phone = '', city = '', district = '', address = '' } = req.body;
  if (!fullName || !String(fullName).trim()) {
    return res.status(400).json({ error: 'Ad soyad boş bırakılamaz.' });
  }

  db.prepare(`
    UPDATE users SET full_name = ?, phone = ?, city = ?, district = ?, address = ? WHERE id = ?
  `).run(
    String(fullName).trim(),
    String(phone).trim(),
    String(city).trim(),
    String(district).trim(),
    String(address).trim(),
    req.user.id
  );

  const updated = db.prepare('SELECT id, full_name, email, phone, city, district, address, role FROM users WHERE id = ?').get(req.user.id);
  res.json({
    user: {
      id: updated.id,
      fullName: updated.full_name,
      email: updated.email,
      phone: updated.phone,
      city: updated.city,
      district: updated.district,
      address: updated.address,
      role: updated.role
    }
  });
});

// =========================================================
// ÜRÜNLER CRUD (LİSTELEME, DETAY, EKLEME, GÜNCELLEME, SİLME)
// =========================================================

app.get('/api/products', (req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY id ASC').all();
  const allProducts = rows.map(formatProductRow);

  const counts = {
    all: allProducts.length,
    bebek: allProducts.filter(p => p.category === 'bebek').length,
    'kiz-cocuk': allProducts.filter(p => p.category === 'kiz-cocuk').length,
    'erkek-cocuk': allProducts.filter(p => p.category === 'erkek-cocuk').length,
    aksesuar: allProducts.filter(p => p.category === 'aksesuar').length
  };

  res.json({ products: allProducts, counts });
});

app.get('/api/products/:id', (req, res) => {
  const productId = parseInt(req.params.id, 10);
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!row) {
    return res.status(404).json({ error: 'Ürün bulunamadı.' });
  }

  const reviews = db.prepare(`
    SELECT id, product_id, author_name, rating, comment, created_at
    FROM reviews WHERE product_id = ? ORDER BY id DESC
  `).all(productId);

  res.json({
    product: formatProductRow(row),
    reviews: reviews.map(r => ({
      id: r.id,
      productId: r.product_id,
      authorName: r.author_name,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at
    }))
  });
});

app.post('/api/products', requireAdmin, (req, res) => {
  try {
    const {
      name,
      category,
      price,
      oldPrice = null,
      image = 'images/products/product-1.svg',
      sizes = ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş'],
      colors = [{ name: 'Doğal Bej', hex: '#D8CAB8' }],
      shortDescription,
      description,
      fabric = '%100 Organik Pamuk',
      care = '30°C hassas yıkama.',
      stock = 25,
      isNew = true,
      isBestseller = false,
      isOrganic = true
    } = req.body;

    if (!name || !category || !price || !shortDescription) {
      return res.status(400).json({ error: 'Ürün adı, kategori, fiyat ve kısa açıklama zorunludur.' });
    }

    const parsedSizes = Array.isArray(sizes)
      ? sizes
      : String(sizes).split(',').map(s => s.trim()).filter(Boolean);

    const parsedColors = Array.isArray(colors) ? colors : [{ name: String(colors || 'Doğal'), hex: '#D8CAB8' }];
    const cleanImage = String(image).trim() || 'images/products/product-1.svg';

    const result = db.prepare(`
      INSERT INTO products (
        name, category, category_label, price, old_price, rating, reviews_count,
        is_new, is_bestseller, is_organic, image, web_image, gallery_json,
        sizes_json, colors_json, short_description, description, fabric, care, stock, in_stock
      ) VALUES (?, ?, ?, ?, ?, 5.0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      String(name).trim(),
      String(category).trim(),
      getCategoryLabel(category),
      Number(price),
      oldPrice ? Number(oldPrice) : null,
      isNew ? 1 : 0,
      isBestseller ? 1 : 0,
      isOrganic ? 1 : 0,
      cleanImage,
      cleanImage,
      JSON.stringify([cleanImage]),
      JSON.stringify(parsedSizes.length ? parsedSizes : ['Standart']),
      JSON.stringify(parsedColors),
      String(shortDescription).trim(),
      String(description || shortDescription).trim(),
      String(fabric).trim(),
      String(care).trim(),
      Math.max(0, parseInt(stock, 10) || 0)
    );

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(result.lastInsertRowid));
    res.status(201).json({ product: formatProductRow(created) });
  } catch (err) {
    res.status(500).json({ error: 'Ürün eklenirken hata oluştu.' });
  }
});

app.put('/api/products/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Ürün bulunamadı.' });
  }

  const {
    name = existing.name,
    category = existing.category,
    price = existing.price,
    oldPrice = existing.old_price,
    image = existing.image,
    sizes,
    shortDescription = existing.short_description,
    description = existing.description,
    fabric = existing.fabric,
    care = existing.care,
    stock = existing.stock,
    isNew = Boolean(existing.is_new),
    isBestseller = Boolean(existing.is_bestseller),
    isOrganic = Boolean(existing.is_organic)
  } = req.body;

  const sizesJson = sizes
    ? JSON.stringify(Array.isArray(sizes) ? sizes : String(sizes).split(',').map(s => s.trim()).filter(Boolean))
    : existing.sizes_json;

  const cleanImage = String(image).trim() || existing.image;
  const stockNum = Math.max(0, parseInt(stock, 10) || 0);

  db.prepare(`
    UPDATE products SET
      name = ?, category = ?, category_label = ?, price = ?, old_price = ?,
      image = ?, web_image = ?, sizes_json = ?, short_description = ?, description = ?,
      fabric = ?, care = ?, stock = ?, in_stock = ?, is_new = ?, is_bestseller = ?, is_organic = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    String(category).trim(),
    getCategoryLabel(category),
    Number(price),
    oldPrice !== null && oldPrice !== '' ? Number(oldPrice) : null,
    cleanImage,
    cleanImage,
    sizesJson,
    String(shortDescription).trim(),
    String(description).trim(),
    String(fabric).trim(),
    String(care).trim(),
    stockNum,
    stockNum > 0 ? 1 : 0,
    isNew ? 1 : 0,
    isBestseller ? 1 : 0,
    isOrganic ? 1 : 0,
    id
  );

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ product: formatProductRow(updated) });
});

app.delete('/api/products/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Ürün bulunamadı.' });
  }
  res.json({ success: true });
});

// =========================================================
// ÜRÜN YORUMLARI
// =========================================================

app.get('/api/products/:id/reviews', (req, res) => {
  const productId = parseInt(req.params.id, 10);
  const rows = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC').all(productId);
  res.json({
    reviews: rows.map(r => ({
      id: r.id,
      productId: r.product_id,
      authorName: r.author_name,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at
    }))
  });
});

app.post('/api/products/:id/reviews', (req, res) => {
  const productId = parseInt(req.params.id, 10);
  const product = db.prepare('SELECT id, rating, reviews_count FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Ürün bulunamadı.' });
  }

  const { authorName, rating, comment } = req.body;
  const finalAuthor = (req.user ? req.user.fullName : authorName || '').trim();
  const ratingNum = Math.min(5, Math.max(1, parseInt(rating, 10) || 5));

  if (!finalAuthor || !comment || !String(comment).trim()) {
    return res.status(400).json({ error: 'İsim ve yorum alanı zorunludur.' });
  }

  const result = db.prepare(`
    INSERT INTO reviews (product_id, user_id, author_name, rating, comment)
    VALUES (?, ?, ?, ?, ?)
  `).run(productId, req.user ? req.user.id : null, finalAuthor, ratingNum, String(comment).trim());

  const newCount = Number(product.reviews_count) + 1;
  const newRating = Number(((Number(product.rating) * Number(product.reviews_count) + ratingNum) / newCount).toFixed(1));
  db.prepare('UPDATE products SET reviews_count = ?, rating = ? WHERE id = ?').run(newCount, newRating, productId);

  const created = db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({
    review: {
      id: created.id,
      productId: created.product_id,
      authorName: created.author_name,
      rating: created.rating,
      comment: created.comment,
      createdAt: created.created_at
    },
    productRating: newRating,
    reviewsCount: newCount
  });
});

// =========================================================
// SEPET İŞLEMLERİ (VERİTABANINA GERÇEK KAYIT)
// =========================================================

app.get('/api/cart', (req, res) => {
  res.json({ items: getCartItemsForClient(req.clientKey) });
});

app.post('/api/cart', (req, res) => {
  const { productId, size, color, quantity = 1 } = req.body || {};
  const pid = parseInt(productId, 10);
  const qty = Math.max(1, parseInt(quantity, 10) || 1);

  if (!Number.isInteger(pid) || pid <= 0) {
    return res.status(400).json({ error: 'Geçersiz ürün kimliği.' });
  }

  const productRow = db.prepare('SELECT * FROM products WHERE id = ?').get(pid);
  if (!productRow) {
    return res.status(404).json({ error: 'Ürün bulunamadı.' });
  }
  const availableStock = Number(productRow.stock);
  if (availableStock <= 0 || !productRow.in_stock) {
    return res.status(400).json({ error: 'Bu ürün stokta tükenmiştir.' });
  }

  const sizes = JSON.parse(productRow.sizes_json || '[]');
  const colors = JSON.parse(productRow.colors_json || '[]');
  const defaultColor = (colors[0] && (colors[0].name || colors[0])) || 'Doğal';
  const selectedSize = String(size || sizes[0] || 'Standart').trim();
  const selectedColor = String(color || defaultColor).trim();
  const cartItemKey = `${pid}_${selectedSize}_${selectedColor}`
    .replace(/\s+/g, '_')
    .replace(/['"`\\<>]/g, '');

  const existing = db.prepare(
    'SELECT id, quantity FROM cart_items WHERE client_key = ? AND cart_item_key = ?'
  ).get(req.clientKey, cartItemKey);

  const nextQty = (existing ? existing.quantity : 0) + qty;
  if (nextQty > availableStock) {
    return res.status(400).json({ error: `Bu üründen stokta en fazla ${availableStock} adet bulunmaktadır.` });
  }

  if (existing) {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
  } else {
    db.prepare(`
      INSERT INTO cart_items (client_key, cart_item_key, product_id, size, color, quantity)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.clientKey, cartItemKey, pid, selectedSize, selectedColor, nextQty);
  }

  res.json({ items: getCartItemsForClient(req.clientKey) });
});

app.put('/api/cart/:itemKey', (req, res) => {
  const itemKey = req.params.itemKey;
  const existing = db.prepare(`
    SELECT c.id, c.quantity, p.stock
    FROM cart_items c
    JOIN products p ON p.id = c.product_id
    WHERE c.client_key = ? AND (c.cart_item_key = ? OR CAST(c.id AS TEXT) = ?)
  `).get(req.clientKey, itemKey, itemKey);

  if (!existing) {
    return res.status(404).json({ error: 'Sepet ürünü bulunamadı.' });
  }

  const body = req.body || {};
  let newQty = existing.quantity;
  if (body.delta !== undefined && !Number.isNaN(Number(body.delta))) {
    newQty += Number(body.delta);
  } else if (body.quantity !== undefined && !Number.isNaN(Number(body.quantity))) {
    newQty = Number(body.quantity);
  }

  if (newQty <= 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(existing.id);
  } else if (newQty > Number(existing.stock)) {
    return res.status(400).json({ error: `Stokta en fazla ${existing.stock} adet bulunmaktadır.` });
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(newQty, existing.id);
  }

  res.json({ items: getCartItemsForClient(req.clientKey) });
});

app.delete('/api/cart/:itemKey', (req, res) => {
  const itemKey = req.params.itemKey;
  db.prepare('DELETE FROM cart_items WHERE client_key = ? AND (cart_item_key = ? OR CAST(id AS TEXT) = ?)')
    .run(req.clientKey, itemKey, itemKey);
  res.json({ items: getCartItemsForClient(req.clientKey) });
});

app.delete('/api/cart', (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE client_key = ?').run(req.clientKey);
  res.json({ items: [] });
});

// =========================================================
// FAVORİLER (WISHLIST)
// =========================================================

app.get('/api/wishlist', (req, res) => {
  const rows = db.prepare('SELECT product_id FROM wishlist_items WHERE client_key = ? ORDER BY id ASC').all(req.clientKey);
  res.json({ wishlist: rows.map(r => r.product_id) });
});

app.post('/api/wishlist/toggle', (req, res) => {
  const pid = parseInt(req.body.productId, 10);
  if (!pid) return res.status(400).json({ error: 'Geçersiz ürün.' });

  const existing = db.prepare('SELECT id FROM wishlist_items WHERE client_key = ? AND product_id = ?')
    .get(req.clientKey, pid);

  let added = false;
  if (existing) {
    db.prepare('DELETE FROM wishlist_items WHERE id = ?').run(existing.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO wishlist_items (client_key, product_id) VALUES (?, ?)').run(req.clientKey, pid);
    added = true;
  }

  const rows = db.prepare('SELECT product_id FROM wishlist_items WHERE client_key = ? ORDER BY id ASC').all(req.clientKey);
  res.json({ added, wishlist: rows.map(r => r.product_id) });
});

// =========================================================
// KUPONLAR
// =========================================================

app.post('/api/coupons/validate', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ error: 'Lütfen bir kupon kodu giriniz.' });
  }
  const coupon = db.prepare('SELECT code, type, value, label FROM coupons WHERE code = ? AND active = 1').get(code);
  if (!coupon) {
    return res.status(404).json({ error: 'Geçersiz veya süresi dolmuş kupon kodu.' });
  }
  res.json({ coupon });
});

app.get('/api/coupons', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
  res.json({ coupons: rows });
});

app.post('/api/coupons', requireAdmin, (req, res) => {
  const { code, type = 'percent', value = 10, label } = req.body;
  if (!code || !label) {
    return res.status(400).json({ error: 'Kupon kodu ve açıklama zorunludur.' });
  }
  try {
    const cleanCode = String(code).trim().toUpperCase();
    const result = db.prepare('INSERT INTO coupons (code, type, value, label, active) VALUES (?, ?, ?, ?, 1)')
      .run(cleanCode, type, Number(value) || 0, String(label).trim());
    const created = db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(result.lastInsertRowid));
    res.status(201).json({ coupon: created });
  } catch (err) {
    res.status(400).json({ error: 'Bu kupon kodu zaten mevcut.' });
  }
});

app.delete('/api/coupons/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ success: true });
});

// =========================================================
// SİPARİŞ OLUŞTURMA, TAKİP VE YÖNETİM
// =========================================================

app.post('/api/orders', requireAuth, (req, res) => {
  const {
    fullName,
    phone,
    city,
    district,
    address,
    note = '',
    paymentMethod = 'Kapıda Ödeme',
    couponCode = ''
  } = req.body;

  if (!fullName || !phone || !city || !district || !address) {
    return res.status(400).json({ error: 'Lütfen tüm zorunlu teslimat bilgilerini doldurunuz.' });
  }

  const cartItems = getCartItemsForClient(req.clientKey);
  if (cartItems.length === 0) {
    return res.status(400).json({ error: 'Sepetinizde ürün bulunmamaktadır.' });
  }

  for (const item of cartItems) {
    if (item.stock < item.quantity) {
      return res.status(400).json({ error: `"${item.name}" için yeterli stok yok (Kalan stok: ${item.stock}).` });
    }
  }

  const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  let discountAmount = 0;
  let validCoupon = null;
  if (couponCode && String(couponCode).trim()) {
    const cleanCode = String(couponCode).trim().toUpperCase();
    validCoupon = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(cleanCode);
    if (validCoupon) {
      if (validCoupon.type === 'percent') {
        discountAmount = (subtotal * Number(validCoupon.value)) / 100;
      } else if (validCoupon.type === 'fixed') {
        discountAmount = Math.min(Number(validCoupon.value), subtotal);
      }
    }
  }

  let shippingFee = STANDARD_SHIPPING_FEE;
  if (subtotal >= FREE_SHIPPING_THRESHOLD || (validCoupon && validCoupon.type === 'free_shipping')) {
    shippingFee = 0;
  }

  const grandTotal = Math.max(0, subtotal - discountAmount + shippingFee);
  const orderCode = 'MNK-' + Math.floor(100000 + Math.random() * 900000);

  try {
    db.exec('BEGIN');

    const orderResult = db.prepare(`
      INSERT INTO orders (
        order_code, user_id, client_key, full_name, phone, city, district, address,
        note, payment_method, coupon_code, subtotal, discount_amount, shipping_fee, grand_total, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Hazırlanıyor')
    `).run(
      orderCode,
      req.user ? req.user.id : null,
      req.clientKey,
      String(fullName).trim(),
      String(phone).trim(),
      String(city).trim(),
      String(district).trim(),
      String(address).trim(),
      String(note).trim(),
      String(paymentMethod).trim(),
      validCoupon ? validCoupon.code : null,
      subtotal,
      discountAmount,
      shippingFee,
      grandTotal
    );

    const orderId = Number(orderResult.lastInsertRowid);
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, price, size, color, quantity)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const updateStock = db.prepare(`
      UPDATE products
      SET stock = MAX(0, stock - ?),
          in_stock = CASE WHEN stock - ? <= 0 THEN 0 ELSE 1 END
      WHERE id = ?
    `);

    for (const item of cartItems) {
      insertItem.run(orderId, item.productId, item.name, item.price, item.size, item.color, item.quantity);
      updateStock.run(item.quantity, item.quantity, item.productId);
    }

    db.prepare('DELETE FROM cart_items WHERE client_key = ?').run(req.clientKey);

    // Giriş yapmış kullanıcının adres bilgisini güncel tut
    if (req.user && (!req.user.phone || !req.user.address)) {
      db.prepare('UPDATE users SET phone = ?, city = ?, district = ?, address = ? WHERE id = ?')
        .run(String(phone).trim(), String(city).trim(), String(district).trim(), String(address).trim(), req.user.id);
    }

    db.exec('COMMIT');

    const savedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const savedItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);

    res.status(201).json({ order: savedOrder, items: savedItems });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Sipariş kaydedilirken bir hata oluştu.' });
  }
});

app.get('/api/orders/my', requireAuth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const withItems = orders.map(order => ({
    ...order,
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id)
  }));
  res.json({ orders: withItems });
});

app.put('/api/orders/my/:id', requireAuth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!order) {
    return res.status(404).json({ error: 'Sipariş bulunamadı.' });
  }
  if (!['Hazırlanıyor', 'Onaylandı'].includes(order.status)) {
    return res.status(400).json({ error: 'Yalnızca Hazırlanıyor veya Onaylandı durumundaki siparişler düzenlenebilir.' });
  }
  const {
    fullName = order.full_name,
    phone = order.phone,
    city = order.city,
    district = order.district,
    address = order.address,
    note = order.note
  } = req.body || {};

  if (!String(fullName).trim() || !String(phone).trim() || !String(city).trim() || !String(district).trim() || !String(address).trim()) {
    return res.status(400).json({ error: 'Teslimat alanları boş bırakılamaz.' });
  }

  db.prepare(`
    UPDATE orders SET full_name = ?, phone = ?, city = ?, district = ?, address = ?, note = ?
    WHERE id = ? AND user_id = ?
  `).run(
    String(fullName).trim(),
    String(phone).trim(),
    String(city).trim(),
    String(district).trim(),
    String(address).trim(),
    String(note || '').trim(),
    id,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  res.json({ order: updated });
});

app.delete('/api/orders/my/:id', requireAuth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!order) {
    return res.status(404).json({ error: 'Sipariş bulunamadı.' });
  }
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
  const restoreStock = db.prepare('UPDATE products SET stock = stock + ?, in_stock = 1 WHERE id = ?');
  for (const item of items) {
    restoreStock.run(item.quantity, item.product_id);
  }
  db.prepare('DELETE FROM orders WHERE id = ? AND user_id = ?').run(id, req.user.id);
  res.json({ success: true });
});

app.get('/api/orders/track/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const order = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(code);
  if (!order) {
    return res.status(404).json({ error: 'Bu sipariş koduna ait kayıt bulunamadı.' });
  }
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.json({
    order: {
      order_code: order.order_code,
      full_name: order.full_name,
      city: order.city,
      district: order.district,
      payment_method: order.payment_method,
      subtotal: order.subtotal,
      discount_amount: order.discount_amount,
      shipping_fee: order.shipping_fee,
      grand_total: order.grand_total,
      status: order.status,
      created_at: order.created_at,
      items
    }
  });
});

app.get('/api/orders', requireAdmin, (req, res) => {
  const orders = db.prepare(`
    SELECT o.*, u.email AS account_email, u.full_name AS account_name
    FROM orders o
    LEFT JOIN users u ON u.id = o.user_id
    ORDER BY o.id DESC
  `).all();
  const withItems = orders.map(order => ({
    ...order,
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id)
  }));
  res.json({ orders: withItems });
});

app.post('/api/orders/admin', requireAdmin, (req, res) => {
  const {
    fullName,
    phone,
    city,
    district,
    address,
    paymentMethod = 'Kapıda Ödeme',
    status = 'Hazırlanıyor',
    note = '',
    productId,
    size = '',
    quantity = 1
  } = req.body || {};

  if (!fullName || !phone || !city || !district || !address || !productId) {
    return res.status(400).json({ error: 'Alıcı bilgileri ve ürün seçimi zorunludur.' });
  }

  const pid = parseInt(productId, 10);
  const qty = Math.max(1, parseInt(quantity, 10) || 1);
  const productRow = db.prepare('SELECT * FROM products WHERE id = ?').get(pid);
  if (!productRow) {
    return res.status(404).json({ error: 'Seçilen ürün bulunamadı.' });
  }
  if (Number(productRow.stock) < qty) {
    return res.status(400).json({ error: `"${productRow.name}" için yeterli stok yok (Stok: ${productRow.stock}).` });
  }

  const allowedStatuses = ['Hazırlanıyor', 'Onaylandı', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi'];
  const finalStatus = allowedStatuses.includes(status) ? status : 'Hazırlanıyor';
  const sizes = JSON.parse(productRow.sizes_json || '[]');
  const colors = JSON.parse(productRow.colors_json || '[]');
  const finalSize = String(size || sizes[0] || 'Standart').trim();
  const finalColor = (colors[0] && (colors[0].name || colors[0])) || 'Doğal';

  const subtotal = Number(productRow.price) * qty;
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const grandTotal = subtotal + shippingFee;
  const orderCode = 'MNK-' + Math.floor(100000 + Math.random() * 900000);

  try {
    db.exec('BEGIN');
    const orderRes = db.prepare(`
      INSERT INTO orders (
        order_code, user_id, client_key, full_name, phone, city, district, address,
        note, payment_method, coupon_code, subtotal, discount_amount, shipping_fee, grand_total, status
      ) VALUES (?, NULL, 'admin_manual', ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, ?, ?, ?)
    `).run(
      orderCode,
      String(fullName).trim(),
      String(phone).trim(),
      String(city).trim(),
      String(district).trim(),
      String(address).trim(),
      String(note).trim(),
      String(paymentMethod).trim(),
      subtotal,
      shippingFee,
      grandTotal,
      finalStatus
    );

    const orderId = Number(orderRes.lastInsertRowid);
    db.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, price, size, color, quantity)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(orderId, productRow.id, productRow.name, Number(productRow.price), finalSize, finalColor, qty);

    db.prepare(`
      UPDATE products
      SET stock = MAX(0, stock - ?),
          in_stock = CASE WHEN stock - ? <= 0 THEN 0 ELSE 1 END
      WHERE id = ?
    `).run(qty, qty, productRow.id);

    db.exec('COMMIT');
    const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.status(201).json({ order: created });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Sipariş eklenirken bir hata oluştu.' });
  }
});

app.put('/api/orders/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Sipariş bulunamadı.' });
  }
  const {
    fullName = existing.full_name,
    phone = existing.phone,
    city = existing.city,
    district = existing.district,
    address = existing.address,
    paymentMethod = existing.payment_method,
    status = existing.status,
    note = existing.note
  } = req.body || {};

  const allowed = ['Hazırlanıyor', 'Onaylandı', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi'];
  const finalStatus = allowed.includes(status) ? status : existing.status;

  db.prepare(`
    UPDATE orders
    SET full_name = ?, phone = ?, city = ?, district = ?, address = ?, payment_method = ?, status = ?, note = ?
    WHERE id = ?
  `).run(
    String(fullName).trim(),
    String(phone).trim(),
    String(city).trim(),
    String(district).trim(),
    String(address).trim(),
    String(paymentMethod).trim(),
    finalStatus,
    String(note || '').trim(),
    id
  );

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  res.json({ order: updated });
});

app.put('/api/orders/:id/status', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { status } = req.body;
  const allowed = ['Hazırlanıyor', 'Onaylandı', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Geçersiz sipariş durumu.' });
  }
  const info = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  if (info.changes === 0) return res.status(404).json({ error: 'Sipariş bulunamadı.' });
  res.json({ success: true, status });
});

app.delete('/api/orders/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
  const restoreStock = db.prepare('UPDATE products SET stock = stock + ?, in_stock = 1 WHERE id = ?');
  for (const item of items) {
    restoreStock.run(item.quantity, item.product_id);
  }
  db.prepare('DELETE FROM orders WHERE id = ?').run(id);
  res.json({ success: true });
});

// =========================================================
// BÜLTEN VE İLETİŞİM MESAJLARI
// =========================================================

app.post('/api/newsletter', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Lütfen geçerli bir e-posta adresi giriniz.' });
  }

  const existing = db.prepare('SELECT id FROM newsletter_subscribers WHERE email = ?').get(email);
  if (existing) {
    return res.json({ alreadySubscribed: true, message: 'Bu e-posta adresi bültenimize zaten kayıtlı. İlk sipariş kuponunuz: HOŞGELDİN' });
  }

  db.prepare('INSERT INTO newsletter_subscribers (email) VALUES (?)').run(email);
  res.status(201).json({ success: true, message: 'Bültenimize başarıyla kaydoldunuz! İndirim kuponunuz: HOŞGELDİN' });
});

app.get('/api/newsletter', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM newsletter_subscribers ORDER BY id DESC').all();
  res.json({ subscribers: rows });
});

app.delete('/api/newsletter/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM newsletter_subscribers WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ success: true });
});

app.post('/api/contact', (req, res) => {
  const { fullName, email, subject, message } = req.body;
  if (!fullName || !email || !subject || !message) {
    return res.status(400).json({ error: 'Lütfen tüm iletişim alanlarını doldurunuz.' });
  }
  const result = db.prepare(`
    INSERT INTO contact_messages (full_name, email, subject, message)
    VALUES (?, ?, ?, ?)
  `).run(String(fullName).trim(), String(email).trim(), String(subject).trim(), String(message).trim());

  res.status(201).json({ success: true, id: Number(result.lastInsertRowid) });
});

app.get('/api/contact', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  res.json({ messages: rows });
});

app.delete('/api/contact/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ success: true });
});

// =========================================================
// YÖNETİM PANELİ KULLANICILAR VE ÖZET İSTATİSTİKLER
// =========================================================

app.get('/api/users', requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.city, u.district, u.address, u.role, u.created_at,
           COUNT(o.id) AS order_count,
           COALESCE(SUM(CASE WHEN o.status != 'İptal Edildi' THEN o.grand_total ELSE 0 END), 0) AS total_spent
    FROM users u
    LEFT JOIN orders o ON o.user_id = u.id
    GROUP BY u.id
    ORDER BY u.id DESC
  `).all();
  res.json({ users });
});

app.put('/api/users/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT id, full_name, email, phone, city, district, address, role FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  }
  const {
    fullName = existing.full_name,
    phone = existing.phone,
    city = existing.city,
    district = existing.district,
    address = existing.address,
    role = existing.role
  } = req.body || {};

  if (!String(fullName).trim()) {
    return res.status(400).json({ error: 'Ad soyad boş bırakılamaz.' });
  }
  const nextRole = role === 'admin' ? 'admin' : 'customer';
  if (req.user.id === id && nextRole !== 'admin') {
    return res.status(400).json({ error: 'Kendi yönetici rolünüzü düşüremezsiniz.' });
  }

  db.prepare(`
    UPDATE users SET full_name = ?, phone = ?, city = ?, district = ?, address = ?, role = ?
    WHERE id = ?
  `).run(
    String(fullName).trim(),
    String(phone || '').trim(),
    String(city || '').trim(),
    String(district || '').trim(),
    String(address || '').trim(),
    nextRole,
    id
  );

  const updated = db.prepare('SELECT id, full_name, email, phone, city, district, address, role, created_at FROM users WHERE id = ?').get(id);
  res.json({ user: updated });
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (req.user.id === id) {
    return res.status(400).json({ error: 'Kendi aktif yönetici hesabınızı silemezsiniz.' });
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  }
  res.json({ success: true });
});

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const subscriberCount = db.prepare('SELECT COUNT(*) AS c FROM newsletter_subscribers').get().c;
  const messageCount = db.prepare('SELECT COUNT(*) AS c FROM contact_messages').get().c;
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(grand_total), 0) AS total FROM orders WHERE status != 'İptal Edildi'").get().total;

  res.json({
    productCount,
    orderCount,
    userCount,
    subscriberCount,
    messageCount,
    totalRevenue
  });
});

app.listen(PORT, () => {
  console.log(`Minoa Kids sunucusu çalışıyor: http://localhost:${PORT}`);
});
