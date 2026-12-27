# Çocuk Giyim E-Ticaret Sitesi

Bebek ve çocuk giyim ürünleri için geliştirilmiş; kategori bazlı vitrin, ürün detay sayfası, beden/renk seçimi, sepet yönetimi ve yönetici paneli barındıran e-ticaret web uygulaması.

## Ne İşe Yarar?

Müşterilerin bebek, kız çocuk, erkek çocuk ve aksesuar kategorilerinde ürün araması, beden ve renk seçerek sepete eklemesi, kargo eşiği hesaplamasıyla sipariş oluşturması için tasarlanmıştır. Yönetici panelinden ürünler, kullanıcılar ve siparişler izlenebilir.

## Öne Çıkan Özellikler

- **Kategori ve Vitrin Yönetimi:** Bebek, kız çocuk, erkek çocuk ve aksesuar kategorileri; yeni gelenler ve çok satanlar listesi.
- **Zengin Ürün Detay Sayfası:** Ürün galerisi, beden/renk seçenekleri, kumaş ve bakım talimatları ile stok bilgisi.
- **Sepet & Kargo Hesaplama:** Misafir veya üye olarak sepete ekleme, belirli tutar üzerinde ücretsiz kargo hesaplama ve sipariş oluşturma.
- **Yönetici Paneli (`admin.html`):** Ürün, sipariş ve kullanıcı kayıtlarını tek ekrandan yönetme.

## Kullanılan Teknolojiler

- **Backend:** Node.js (`>= 22.5.0`, yerleşik `node:sqlite`), Express.js
- **Veritabanı:** SQLite (ilk çalıştırmada `database.sqlite` otomatik oluşturulur ve örnek ürünlerle doldurulur)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript

## Kurulum ve Çalıştırma

```bash
npm install
npm start
```

Uygulama varsayılan olarak **`http://localhost:3000`** adresinde çalışır. *(Windows'ta `baslat.bat` dosyası ile de başlatabilirsiniz.)*

## Örnek Test Hesapları

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Yönetici** | `admin@minoakids.com` | `123456` |
| **Müşteri** | `elif@minoakids.com` | `123456` |
