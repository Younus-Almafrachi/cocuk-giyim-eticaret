# Minoa Kids – Çocuk Giyim E-Ticaret Web Uygulaması

Çocuk ve bebek giyim ürünleri için tasarlanmış; ürün detay sayfaları, beden/renk seçimi, sepet & kargo hesaplama ve admin paneline sahip full-stack e-ticaret web uygulaması.

## Özellikler

- **Modern Vitrin & Kategori Yapısı:** Bebek, kız çocuk, erkek çocuk ve aksesuar kategorileri, yeni ürünler ve çok satanlar listesi.
- **Ürün Detay & Filtreleme:** Beden, renk, kumaş/bakım bilgileri ve stok durumu gösterimi.
- **Sepet & Sipariş Yönetimi:** Ücretsiz kargo eşiği hesaplama, misafir ve üye sepeti, sipariş oluşturma.
- **Yönetici Paneli (`admin.html`):** Ürün, kullanıcı ve sipariş takibi.

## Teknolojiler

- **Backend:** Node.js (`>= 22.5.0`, yerleşik `node:sqlite`), Express.js
- **Veritabanı:** SQLite (`database.sqlite` ilk çalıştırmada otomatik oluşturulur)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript

## Kurulum ve Çalıştırma

```bash
npm install
npm start
```

Uygulama varsayılan olarak **`http://localhost:3000`** adresinde çalışır. (Windows'ta `baslat.bat` ile de başlatabilirsiniz.)

## Örnek Test Hesapları

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Yönetici** | `admin@minoakids.com` | `123456` |
| **Müşteri** | `elif@minoakids.com` | `123456` |
