const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(path.join(__dirname, 'database.sqlite'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPassword(password) {
  return crypto.createHash('sha256').update('minoa_salt_' + String(password)).digest('hex');
}

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      city TEXT DEFAULT '',
      district TEXT DEFAULT '',
      address TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      category_label TEXT NOT NULL,
      price REAL NOT NULL,
      old_price REAL,
      rating REAL DEFAULT 5.0,
      reviews_count INTEGER DEFAULT 0,
      is_new INTEGER DEFAULT 1,
      is_bestseller INTEGER DEFAULT 0,
      is_organic INTEGER DEFAULT 1,
      image TEXT NOT NULL,
      web_image TEXT NOT NULL,
      gallery_json TEXT NOT NULL,
      sizes_json TEXT NOT NULL,
      colors_json TEXT NOT NULL,
      short_description TEXT NOT NULL,
      description TEXT NOT NULL,
      fabric TEXT NOT NULL,
      care TEXT NOT NULL,
      stock INTEGER DEFAULT 25,
      in_stock INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_key TEXT NOT NULL,
      cart_item_key TEXT NOT NULL,
      product_id INTEGER NOT NULL,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(client_key, cart_item_key),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_key TEXT NOT NULL,
      product_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(client_key, product_id),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      value REAL NOT NULL DEFAULT 0,
      label TEXT NOT NULL,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT UNIQUE NOT NULL,
      user_id INTEGER,
      client_key TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      note TEXT DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'Kapıda Ödeme',
      coupon_code TEXT,
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      shipping_fee REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Hazırlanıyor',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      price REAL NOT NULL,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  // Kullanıcıları ekle (Admin + Örnek Müşteri)
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, phone, city, district, address, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertUser.run(
      'Minoa Yönetici',
      'admin@minoakids.com',
      hashPassword('123456'),
      '0555 000 00 00',
      'İstanbul',
      'Kadıköy',
      'Bağdat Caddesi No: 184/A',
      'admin'
    );
    insertUser.run(
      'Elif Aydın',
      'elif@minoakids.com',
      hashPassword('123456'),
      '0555 123 45 67',
      'İstanbul',
      'Kadıköy',
      'Moda Caddesi No: 42 D: 5',
      'customer'
    );
  }

  // Kuponları ekle
  const couponCount = db.prepare('SELECT COUNT(*) AS count FROM coupons').get().count;
  if (couponCount === 0) {
    const insertCoupon = db.prepare(`
      INSERT INTO coupons (code, type, value, label, active) VALUES (?, ?, ?, ?, 1)
    `);
    insertCoupon.run('MINOA10', 'percent', 10, '%10 Hoş Geldin İndirimi');
    insertCoupon.run('MINIK20', 'percent', 20, '%20 Sezon Açılış İndirimi');
    insertCoupon.run('KARGO', 'free_shipping', 0, 'Ücretsiz Kargo Kuponu');
    insertCoupon.run('HOŞGELDİN', 'percent', 10, '%10 Bülten Hoş Geldin İndirimi');
  }

  // Ürünleri ekle (Mevcut 15 ürün)
  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const initialProducts = [
      {
        name: 'Müslin Keten Bebek Salopet Tulum',
        category: 'bebek',
        categoryLabel: 'Bebek (0-24 Ay)',
        price: 549,
        oldPrice: 699,
        rating: 4.9,
        reviewsCount: 38,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/muslin-salopet-tulum.jpg',
        webImage: 'images/products/muslin-salopet-tulum.jpg',
        gallery: ['images/products/muslin-salopet-tulum.jpg', 'images/products/product-3.svg'],
        sizes: ['3-6 Ay', '6-12 Ay', '12-18 Ay', '18-24 Ay'],
        colors: [{ name: 'Haki Yeşil', hex: '#687B6C' }, { name: 'Kum Beji', hex: '#D8CAB8' }],
        shortDescription: 'Doğal nefes alan keten müslin kumaş, ahşap düğmeli ve cepli bebek salopet tulum.',
        description: 'Bebeğinizin cildini terletmeyen doğal pamuk-keten karışımı kumaşından üretilmiştir. Rahat kalıbı, ayarlanabilir askı düğmeleri ve alt bez değiştirme kolaylığı sunan esnek paça yapısıyla miniklerin gün boyu özgürce hareket etmesini sağlar.',
        fabric: '%100 Doğal Pamuk & Keten (OEKO-TEX Standard 100)',
        care: '30°C hassas yıkama. Düşük ısıda tersten ütüleyiniz.',
        stock: 25
      },
      {
        name: 'Organik Pamuk Fırfırlı Triko Hırka',
        category: 'bebek',
        categoryLabel: 'Bebek (0-24 Ay)',
        price: 620,
        oldPrice: null,
        rating: 5.0,
        reviewsCount: 45,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/firfirli-triko-hirka.jpg',
        webImage: 'images/products/firfirli-triko-hirka.jpg',
        gallery: ['images/products/firfirli-triko-hirka.jpg', 'images/products/product-2.svg'],
        sizes: ['6-12 Ay', '12-18 Ay', '18-24 Ay', '2-3 Yaş'],
        colors: [{ name: 'Gül Kurusu', hex: '#D99B9B' }, { name: 'Krem', hex: '#FAF5EE' }],
        shortDescription: 'Kol uçları fırfır detaylı, doğal hindistan cevizi düğmeli yumuşacık organik pamuk hırka.',
        description: 'Yumuşacık antialerjik organik pamuk ipliğiyle dokunan bu pembe triko hırka, kol bileklerindeki sevimli volan detayları ve doğal ahşap düğmeleriyle her mevsim kıyafetlerin üzerine zarafet katar. Asla kaşındırmaz.',
        fabric: '%100 GOTS Sertifikalı Organik Pamuk Triko',
        care: '30°C benzer renklerle yıkayınız. Düz sererek kurutunuz.',
        stock: 20
      },
      {
        name: 'Örgü Bebek Tulum, Şapka & Patik Seti',
        category: 'bebek',
        categoryLabel: 'Bebek (0-24 Ay)',
        price: 690,
        oldPrice: 850,
        rating: 4.9,
        reviewsCount: 29,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/orgu-bebek-tulum-bere-seti.jpg',
        webImage: 'images/products/orgu-bebek-tulum-bere-seti.jpg',
        gallery: ['images/products/orgu-bebek-tulum-bere-seti.jpg', 'images/products/product-4.svg'],
        sizes: ['0-3 Ay', '3-6 Ay', '6-12 Ay'],
        colors: [{ name: 'Karamel Vizon', hex: '#A87D53' }, { name: 'Krem Bej', hex: '#F2E8DC' }],
        shortDescription: "Gökkuşağı nakışlı triko askılı tulum, sevimli ponponlu ayı kulaklı bere ve bağcıklı patik 3'lü set.",
        description: "Doğal pamuk yünü dokusunda, bebeklerin narin cildine özel olarak elde örülmüş hissi veren lüks 3'lü takım. Göğsündeki pastel gökkuşağı aplikesi, kulaklı ponpon beresi ve sıcacık patikleri ile doğum hediyesi ve özel günler için mükemmel bir set.",
        fabric: '%100 Kaşıntısız Organik Pamuk İpliği',
        care: '30°C yünlü programında veya elde ılık suyla yıkayınız.',
        stock: 18
      },
      {
        name: 'Vintage Çiçekli Keten Elbise',
        category: 'kiz-cocuk',
        categoryLabel: 'Kız Çocuk (2-8 Yaş)',
        price: 680,
        oldPrice: 840,
        rating: 5.0,
        reviewsCount: 62,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/Vintage Çiçekli Keten Elbise.jpg',
        webImage: 'images/products/Vintage Çiçekli Keten Elbise.jpg',
        gallery: ['images/products/Vintage Çiçekli Keten Elbise.jpg', 'images/products/product-5.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '5-6 Yaş', '7-8 Yaş'],
        colors: [{ name: 'Krem Çiçekli', hex: '#EFE5D8' }],
        shortDescription: 'Fırfır bebe yakalı, fiyonklu manşet detaylı nostaljik çiçek desenli keten elbise.',
        description: 'Zarif Fransız kırsal stilini yansıtan bu tasarım; fırfırlı büyük bebe yakası, minik fiyonk detayı ve dökümlü keten kumaşıyla kız çocukları için masalsı bir şıklık sunar. Doğum günleri ve özel gün çekimleri için en sevilen parçamızdır.',
        fabric: '%70 Doğal Keten, %30 Organik Pamuk',
        care: '30°C hassas yıkama. Tersten orta ayarda ütüleyiniz.',
        stock: 30
      },
      {
        name: 'Fiyonklu Keten Bluz & Pantolon Takım',
        category: 'kiz-cocuk',
        categoryLabel: 'Kız Çocuk (2-8 Yaş)',
        price: 720,
        oldPrice: 890,
        rating: 4.8,
        reviewsCount: 31,
        isNew: 1,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/fiyonklu-keten-ikili-takim.webp',
        webImage: 'images/products/fiyonklu-keten-ikili-takim.webp',
        gallery: ['images/products/fiyonklu-keten-ikili-takim.webp', 'images/products/product-6.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '5-6 Yaş'],
        colors: [{ name: 'Bal Karamel', hex: '#C68E63' }, { name: 'Taş Bej', hex: '#D8CAB8' }],
        shortDescription: 'Göğsü büyük fiyonklu, beyaz fistolu peplum bluz ve geniş paça rahat keten pantolon ikili takım.',
        description: 'Yaz günlerinin vazgeçilmezi olacak iki parçalı keten takım. Göğsündeki büyük keten fiyonk ve ön biyelerindeki beyaz fisto dantel işlemeler ile hem çok şık hem de serin tutan dökümlü bir yapıya sahiptir.',
        fabric: '%100 Taş Yıkanmış Doğal Keten',
        care: '30°C makinede yıkanabilir.',
        stock: 22
      },
      {
        name: 'Dantel Yakalı Kaşmir Triko Hırka',
        category: 'kiz-cocuk',
        categoryLabel: 'Kız Çocuk (2-8 Yaş)',
        price: 740,
        oldPrice: 920,
        rating: 5.0,
        reviewsCount: 47,
        isNew: 0,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/dantel-yakali-triko-hirka.webp',
        webImage: 'images/products/dantel-yakali-triko-hirka.webp',
        gallery: ['images/products/dantel-yakali-triko-hirka.webp', 'images/products/product-7.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '6-7 Yaş', '7-8 Yaş'],
        colors: [{ name: 'Pudra Gül', hex: '#B8828F' }, { name: 'Kırık Beyaz', hex: '#F9F5EF' }],
        shortDescription: 'Vintage işlemeli beyaz dantel bebe yaka, ajurlu örgü desenli ve ahşap düğmeli lüks hırka.',
        description: 'Geleneksel ajur örgü detayları ve el yapımı beyaz güpür dantel yakası ile elbiselerin ve gömleklerin üzerine eşsiz bir zarafet katıyor. Cildi okşayan kaşmir tuşeli pamuk ipliği sayesinde sıcacık tutar.',
        fabric: '%85 Organik Pamuk, %15 Yumuşak Kaşmir İpliği',
        care: 'Hassas yıkama programı ya da elde ılık suyla sererek kurutunuz.',
        stock: 19
      },
      {
        name: 'Kuşaklı Ekose Şort Etek',
        category: 'kiz-cocuk',
        categoryLabel: 'Kız Çocuk (2-8 Yaş)',
        price: 490,
        oldPrice: 590,
        rating: 4.8,
        reviewsCount: 24,
        isNew: 0,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/kusakli-ekose-sort-etek.jpg',
        webImage: 'images/products/kusakli-ekose-sort-etek.jpg',
        gallery: ['images/products/kusakli-ekose-sort-etek.jpg', 'images/products/product-8.svg'],
        sizes: ['3-4 Yaş', '4-5 Yaş', '5-6 Yaş', '7-8 Yaş'],
        colors: [{ name: 'Gri Ekose', hex: '#A8A6A4' }],
        shortDescription: 'Önü anvelop toka kemerli, içi rahat şortlu İskoç ekose desenli şort etek.',
        description: 'Hem şık etek görünümü hem de koşup oynarken maksimum hareket özgürlüğü sunan dahili şort tasarımı. Kemer tokası detayı ve pamuklu ekose kumaşıyla çizme ve botlarla harika kombinlenir.',
        fabric: '%100 Yumuşak Dokuma Pamuk Kumaş',
        care: '30°C makinede yıkanabilir.',
        stock: 28
      },
      {
        name: 'Hakim Yaka Keten Gömlek',
        category: 'erkek-cocuk',
        categoryLabel: 'Erkek Çocuk (2-8 Yaş)',
        price: 580,
        oldPrice: 690,
        rating: 4.9,
        reviewsCount: 52,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/hakim-yaka-keten-gomlek.webp',
        webImage: 'images/products/hakim-yaka-keten-gomlek.webp',
        gallery: ['images/products/hakim-yaka-keten-gomlek.webp', 'images/products/product-9.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '5-6 Yaş', '7-8 Yaş'],
        colors: [{ name: 'Kum Beji', hex: '#D8CAB8' }, { name: 'Kırık Beyaz', hex: '#F9F5F0' }],
        shortDescription: 'Hakim yaka, cepli, katlanabilir kol detaylı ve ahşap düğmeli doğal keten gömlek.',
        description: 'Küçük beyler için minimalist ve zamansız bir duruş. Taş yıkama keten dokusuyla sıcak havalarda nefes alır, şort ve keten pantolonlarla hem günlük hem de şık davetler için mükemmel uyum sağlar.',
        fabric: '%100 Doğal Saf Keten',
        care: '30°C makinede yıkayınız. Nemliyken tersten ütülenmesi önerilir.',
        stock: 32
      },
      {
        name: 'Askılı Keten Salopet Şort',
        category: 'erkek-cocuk',
        categoryLabel: 'Erkek Çocuk (2-8 Yaş)',
        price: 640,
        oldPrice: 790,
        rating: 5.0,
        reviewsCount: 39,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/askili-keten-salopet-sort.jpg',
        webImage: 'images/products/askili-keten-salopet-sort.jpg',
        gallery: ['images/products/askili-keten-salopet-sort.jpg', 'images/products/product-10.svg'],
        sizes: ['1-2 Yaş', '2-3 Yaş', '3-4 Yaş', '4-5 Yaş'],
        colors: [{ name: 'Açık Bej', hex: '#EDE3D5' }],
        shortDescription: 'Önü düğmeli, ayarlanabilir askılı ve pileli şık keten salopet şort.',
        description: 'Fotoğraf çekimleri ve doğum günleri için annelerin gözdesi. İki kademeli ayarlanabilir askıları sayesinde boy uzadıkça kullanılmaya devam eder. Beyaz gömlek ve tişörtlerle kombinlendiğinde tam bir prens havası yaratır.',
        fabric: '%85 Keten, %15 Organik Pamuk',
        care: '30°C hassas yıkama.',
        stock: 20
      },
      {
        name: 'Triko Polo Yaka Kazak',
        category: 'erkek-cocuk',
        categoryLabel: 'Erkek Çocuk (2-8 Yaş)',
        price: 590,
        oldPrice: null,
        rating: 4.8,
        reviewsCount: 27,
        isNew: 0,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/Triko Polo Yaka Kazak.avif',
        webImage: 'images/products/Triko Polo Yaka Kazak.avif',
        gallery: ['images/products/Triko Polo Yaka Kazak.avif', 'images/products/product-11.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '6-7 Yaş'],
        colors: [{ name: 'Açık Vizon', hex: '#C7B7A6' }, { name: 'Krem', hex: '#FAF6EF' }],
        shortDescription: 'İki düğmeli polo yaka, yumuşak pamuk triko kumaştan dökümlü erkek çocuk kazağı.',
        description: 'Yumuşak dokusuyla çocuğunuzu sarıp sarmalayan, polo yakasıyla zamansız bir hava katan şık triko kazak. Kot ve keten pantolonlarla kusursuz uyum sağlar.',
        fabric: '%100 Pamuk İpliği (Alerji yapmaz)',
        care: '30°C yünlü/hassas yıkama.',
        stock: 24
      },
      {
        name: 'Kanvas Keten Rahat Kesim Şort',
        category: 'erkek-cocuk',
        categoryLabel: 'Erkek Çocuk (2-8 Yaş)',
        price: 450,
        oldPrice: 550,
        rating: 4.8,
        reviewsCount: 23,
        isNew: 0,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/kanvas-rahat-kesim-sort.jpg',
        webImage: 'images/products/kanvas-rahat-kesim-sort.jpg',
        gallery: ['images/products/kanvas-rahat-kesim-sort.jpg', 'images/products/product-12.svg'],
        sizes: ['2-3 Yaş', '3-4 Yaş', '4-5 Yaş', '5-6 Yaş', '7-8 Yaş'],
        colors: [{ name: 'Kum Beji', hex: '#D8CAB8' }],
        shortDescription: 'Lastikli bağcıklı bel, çift yan cepli ferah ve dayanıklı keten şort.',
        description: 'Yaz aylarında çocukların koşup oynarken terlemesini önleyen ferah keten şort. Beli esnek lastikli ve pamuk kordonludur; kolayca giyilip çıkarılır.',
        fabric: '%100 Organik Keten-Pamuk Dokuma',
        care: '30°C çamaşır makinesinde yıkanabilir.',
        stock: 27
      },
      {
        name: 'Çiçek Aplikeli Deri İlk Adım Ayakkabısı',
        category: 'aksesuar',
        categoryLabel: 'Aksesuar & Ayakkabı',
        price: 680,
        oldPrice: 820,
        rating: 5.0,
        reviewsCount: 74,
        isNew: 1,
        isBestseller: 1,
        isOrganic: 0,
        image: 'images/products/cicekli-ilk-adim-ayakkabisi.webp',
        webImage: 'images/products/cicekli-ilk-adim-ayakkabisi.webp',
        gallery: ['images/products/cicekli-ilk-adim-ayakkabisi.webp', 'images/products/product-13.svg'],
        sizes: ['19 Numara (10-12 Ay)', '20 Numara (12-15 Ay)', '21 Numara (15-18 Ay)', '22 Numara (18-24 Ay)'],
        colors: [{ name: 'Işıltılı Pudra Pembe', hex: '#ECCEC8' }],
        shortDescription: 'Çiçek nakışlı çift cırt cırtlı, anatomik yumuşak tabanlı ortopedik ilk adım ayakkabısı.',
        description: 'Minik adımların dengeli ve sağlıklı gelişimi için ortopedist onaylı taban yapısı. Çift cırt cırtı sayesinde ayağı tam kavrar, yanlarındaki üç boyutlu çiçek aplikeleriyle elbiseleri tamamlar.',
        fabric: '%100 Hakiki Doğal Deri (Kromsuz, nefes alır)',
        care: 'Nemli bir bezle siliniz, makinede yıkamayınız.',
        stock: 16
      },
      {
        name: 'Hasır Fiyonklu Çocuk Güneş Şapkası',
        category: 'aksesuar',
        categoryLabel: 'Aksesuar & Ayakkabı',
        price: 340,
        oldPrice: 420,
        rating: 4.9,
        reviewsCount: 36,
        isNew: 1,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/hasir-fiyonklu-gunes-sapkasi.jpg',
        webImage: 'images/products/hasir-fiyonklu-gunes-sapkasi.jpg',
        gallery: ['images/products/hasir-fiyonklu-gunes-sapkasi.jpg', 'images/products/product-14.svg'],
        sizes: ['48 cm (1-3 Yaş)', '52 cm (3-6 Yaş)'],
        colors: [{ name: 'Doğal Hasır & Pembe Pötikare', hex: '#E2CEB5' }],
        shortDescription: 'Dalgalı kenarlı, pembe pötikare kurdeleli ve boyun bağcıklı el örgüsü hasır şapka.',
        description: 'Yaz güneşinden koruyan geniş dalgalı siperliği ve rüzgarda uçmasını önleyen boyun bağcığı ile hem çok sevimli hem de tam koruma sağlar.',
        fabric: '%100 Doğal Selüloz Kağıt Hasır',
        care: 'Hafif nemli bezle siliniz.',
        stock: 30
      },
      {
        name: '4 Kat Müslin Bebek Battaniyesi',
        category: 'aksesuar',
        categoryLabel: 'Aksesuar & Ayakkabı',
        price: 450,
        oldPrice: 560,
        rating: 5.0,
        reviewsCount: 88,
        isNew: 0,
        isBestseller: 1,
        isOrganic: 1,
        image: 'images/products/4-kat-muslin-bebek-battaniyesi.jpg',
        webImage: 'images/products/4-kat-muslin-bebek-battaniyesi.jpg',
        gallery: ['images/products/4-kat-muslin-bebek-battaniyesi.jpg', 'images/products/product-15.svg'],
        sizes: ['100 x 100 cm (Standart)'],
        colors: [{ name: 'Saf Beyaz', hex: '#FFFFFF' }],
        shortDescription: '100x100 cm boyutlarında, 4 katlı ultra yumuşak organik müslin kundak ve bebek battaniyesi.',
        description: 'Puset örtüsü, emzirme örtüsü, alt açma matı veya uyku battaniyesi olarak kullanılabilir. Dört katmanlı nefes alan müslin yapısı bebeği terletmeden sarıp sarmalar.',
        fabric: '%100 GOTS Sertifikalı Saf Pamuk Müslin',
        care: '30°C makinede yıkanabilir. Yıkandıkça yumuşar.',
        stock: 40
      },
      {
        name: "Kiraz Desenli Organik Pamuk Çorap 3'lü Paket",
        category: 'aksesuar',
        categoryLabel: 'Aksesuar & Ayakkabı',
        price: 260,
        oldPrice: null,
        rating: 4.9,
        reviewsCount: 41,
        isNew: 0,
        isBestseller: 0,
        isOrganic: 1,
        image: 'images/products/organik-corap-3lu-paket.jpg',
        webImage: 'images/products/organik-corap-3lu-paket.jpg',
        gallery: ['images/products/organik-corap-3lu-paket.jpg', 'images/products/product-16.svg'],
        sizes: ['0-1 Yaş', '1-2 Yaş', '2-4 Yaş'],
        colors: [{ name: 'Pembe & Beyaz Kirazlı Paket', hex: '#F0B6C0' }],
        shortDescription: 'Fırfırlı bilek lastikli, sevimli kiraz ve puantiye nakışlı 3 çift organik pamuk çorap seti.',
        description: 'Bileği sıkmayan yumuşak elastanlı fırfırlı üst yapısı ve dikişsiz burun özelliğiyle bebeğinizin ayaklarını rahatsız etmez. Bir pakette 3 farklı kiraz ve puantiye deseni yer alır.',
        fabric: '%85 Organik Pamuk, %12 Polyamid, %3 Elastan',
        care: '30°C çamaşır makinesinde yıkanabilir.',
        stock: 50
      }
    ];

    const insertProduct = db.prepare(`
      INSERT INTO products (
        name, category, category_label, price, old_price, rating, reviews_count,
        is_new, is_bestseller, is_organic, image, web_image, gallery_json,
        sizes_json, colors_json, short_description, description, fabric, care, stock, in_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    for (const p of initialProducts) {
      insertProduct.run(
        p.name,
        p.category,
        p.categoryLabel,
        p.price,
        p.oldPrice,
        p.rating,
        p.reviewsCount,
        p.isNew,
        p.isBestseller,
        p.isOrganic,
        p.image,
        p.webImage,
        JSON.stringify(p.gallery),
        JSON.stringify(p.sizes),
        JSON.stringify(p.colors),
        p.shortDescription,
        p.description,
        p.fabric,
        p.care,
        p.stock
      );
    }
  }

  // Başlangıç yorumları
  const reviewCount = db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count;
  if (reviewCount === 0) {
    const insertReview = db.prepare(`
      INSERT INTO reviews (product_id, author_name, rating, comment) VALUES (?, ?, ?, ?)
    `);
    insertReview.run(1, 'Elif A.', 5, 'Keten salopet tulumun kumaş kalitesi olağanüstü! Yıkandıkça yumuşacık oluyor.');
    insertReview.run(4, 'Zeynep D.', 5, 'Çiçekli keten elbise doğum günü çekimimizde harika göründü. Kalıbı tam yaşına göre.');
    insertReview.run(8, 'Merve K.', 5, 'Hakim yaka keten gömlek oğluma çok yakıştı, terletmeyen doğal bir dokusu var.');
  }
}

initDatabase();

module.exports = { db, hashPassword };
