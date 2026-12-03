# Faz 2: UX, Esneklik ve Kullanılabilirlik Tasarımı

> **Proje:** QA Exploratory Co-Pilot  
> **Temel UX Hedefi:** Testçinin akışını bölmeden, **<30 saniyede** kanıtlı ve kurumsal güvenlikten geçmiş Jira bug taslağı üretmek.  
> **Form Faktörü:** Chrome/Edge **Side Panel** (canlı Web testi için) + **Tam Sayfa Evrensel Çalışma Alanı** (Mobil, API, şablon yönetimi ve oturum geçmişi için — aynı kod tabanından).

---

## 1. Temel Tasarım İlkeleri

Ekibin yeni bir AI aracını reddetmesinin bir numaralı sebebi **"ekstra iş yükü ve karışık kurulum"** algısıdır. Bu yüzden tasarım 5 katı ilkeye dayanır:

1. **Sıfır Kaybolma (Side Panel Önceliği):** Klasik tarayıcı eklentisi popup'ları sayfanın herhangi bir yerine tıklanınca kapanır ve testçiyi çileden çıkarır. Chrome/Edge **Side Panel** test edilen uygulamanın yanında sabit durur; testçi sayfayla etkileşime girerken kayıt akışını göz ucuyla izleyebilir.
2. **30 Saniye & Minimum Zorunlu Alan:** Bug yakalamak için 10 alan doldurulmaz. Testçi sadece 1 cümlelik kısa bir not yazar (hatta isteğe bağlıdır), gerisini yakalanan kanıtlardan sistem sentezler.
3. **Görünür Güvenlik (Trust-by-Design):** "Acaba token veya müşteri verisi gitti mi?" kaygısı adaptasyonu öldürür. LLM'e çağrı gitmeden önce hangi hassas verilerin maskelendiği net bir özetle gösterilir; ekran görüntüsü üzerinde tek fırçayla manuel bulanıklaştırma (blur) yapılabilir.
4. **Tek Tıkla Ekip Kurulumu (`team-config.json`):** Ekip üyeleri prompt, Jira şablonu veya maskeleme regex'i yazmakla uğraşmaz. Test lideri ortak konfigürasyonu tek dosya olarak paylaşır; diğerleri içe aktarır ve sadece kendi kişisel token'ını (gerekirse) girer.
5. **AI Yoksa da Değer Üret (Graceful Degradation):** LLM erişimi kesilirse veya henüz tanımlanmadıysa bile araç; kanıt toplama, maskeleme ve şablonlu ham Jira çıktısı üretmeye devam eder.

---

## 2. Üç Temel Kullanıcı Akışı (User Journeys)

### Akış A: Web Canlı Keşifsel Test (Chrome / Edge Side Panel)
```
[Oturumu Başlat]
      │  (Arka planda pasif halka tamponu: son 30 tıklama/URL,
      │   console hataları, 4xx/5xx network istekleri; şifre alanları hariç)
      ▼
[Normal Test Et] ──▶ Hata yakalandı!
      │
      ▼  (Tek tık "Bug Yakala" veya kısayol: Alt+Shift+B)
[Anlık Kanıt Paketi Oluşur]
  • Mevcut sekmenin ekran görüntüsü (isteğe bağlı kutu/ok/blur aracı)
  • Son 10-15 anlamlı kullanıcı adımı + URL + tarayıcı/çözünürlük bilgisi
  • İlgili Console & başarısız Network istekleri
      │
      ▼  (İsteğe bağlı 1 cümle not: "Kupon uygulayınca toplam eksiye düştü")
[Maskeleme Önizlemesi] ──▶ "2 token, 1 e-posta maskelendi ✓" ──▶ [AI ile Taslak Üret]
      │
      ▼
[Jira Bug Taslağı Hazır]
  • Tek tık: "Jira Wiki Markup Kopyala" (Jira Data Center)
  • Tek tık: "PAT ile Jira'da Taslak Aç" (Opsiyonel v2 / aktifse)
  • Tek tık: "Kanıt Paketi (.zip) İndir"
```

### Akış B: Mobil & API Kanıt Modu (Evrensel Dropzone — Tam Sayfa Sekme)
Mobil (iOS/Android) ve API testçileri tarayıcıda canlı kayıt yapmak zorunda değildir. Side Panel'deki **"Tam Ekran / Mobil & API Modu"** düğmesiyle açılan çalışma alanında:
1. **Yapıştır (`⌘+V`) veya Sürükle-Bırak:**
   * **Mobil için:** Ekran görüntüsü(leri), Android Logcat / iOS crash log `.txt`, Charles/Proxyman `.har` veya kısa ortam etiketi (`iOS 18.2 / iPhone 15 / App v4.12`).
   * **API için:** `.har` dosyası, Postman export, ham `cURL` komutu veya Request/Response JSON metni.
2. **Otomatik Tip Algılama:** Sistem bırakılan içeriğin Mobil mi, API mi, karma mı olduğunu anlar ve ilgili şablon alanlarını otomatik açar (ör. API ise Endpoint, HTTP Status, Maskelenmiş Payload özeti).
3. **Aynı Güvenlik & AI Hattı:** Maskeleme önizlemesi → AI analizi (*"Frontend mi / Backend mi / Veri hatası mı?"* ön değerlendirmesi dahil) → Jira Data Center Wiki Markup veya API taslağı.

### Akış C: Keşifsel Oturum Kapanışı (Session Charter Debrief)
Testçi 30–45 dakikalık manuel test oturumunu **"Oturumu Bitir"** diyerek kapattığında:
* Gezilen ekranlar/endpoint'ler,
* Yakalanan bug'lar ve alınan kısa gözlem notları ("Risk / Soru / Başarılı Akış" etiketli),
* Henüz test edilmemiş olası kenar durum önerileri
tek bir **Keşifsel Test Raporu** olarak özetlenir. Bu özet tek tıkla ilgili Jira Story veya Xray/Zephyr Test Execution yorumuna yapıştırılabilir.

---

## 3. Ekran Mimarisi (4 Sade Görünüm)

Karmaşık menüler yerine Side Panel ve Tam Ekran görünümünde **4 ana sekme/adım** bulunur:

```
┌─────────────────────────────────────────────────────┐
│  QA Co-Pilot   [Web ●] [Mobil/API]   ⚙️ Ayarlar     │
├─────────────────────────────────────────────────────┤
│  ● Oturum Aktif (14:22) — "Ödeme Akışı Smoke"       │
│  [ 📸 Bug Yakala ]  [ 📝 Not Ekle ]  [ ⏹ Bitir ]    │
├─────────────────────────────────────────────────────┤
│  CANLI KANIT AKIŞI (Otomatik Filtreli)              │
│  ├─ 14:20  Tıklama: "Kupon Uygula" butonu           │
│  ├─ 14:20  🔴 POST /api/cart/coupon → 500 (412ms)   │
│  ├─ 14:21  ⚠️ Console: TypeError: Cannot read...    │
│  └─ 14:21  📎 + Sürükle-Bırak / ⌘+V (Ekran/HAR/Log) │
├─────────────────────────────────────────────────────┤
│  HIZLI NOT (Opsiyonel)                              │
│  [ Geçersiz kupon girince sayfa dondu...          ] │
│                                                     │
│  🔒 3 hassas alan maskelendi (Önizle)               │
│  [ ✨ AI Bug Taslağı Üret ]   [ 📋 Ham Kopyala ]    │
└─────────────────────────────────────────────────────┘
```

### 4 Görünümün Özeti
1. **Yakala (Capture):** Canlı olay zaman çizelgesi, tek tık ekran görüntüsü + hızlı işaretleme (kırmızı çerçeve, ok ve **hassas alan gizleme için Blur fırçası**), sürükle-bırak/yapıştır alanı.
2. **Güvenlik Kapısı (Privacy Gate):** AI çağrısı öncesi açılır çekmece/kart. Maskelenen öğe sayısını kategoriye göre listeler (*Token: 2, TCKN: 1, E-posta: 1*). Kullanıcı herhangi bir log satırını veya görseli tek tıkla çıkarabilir.
3. **Taslak Stüdyosu (Draft Studio):**
   * Bölünmüş veya akıcı düzenlenebilir alanlar: **Başlık**, **Önem/Öncelik Önerisi**, **Ortam**, **Yeniden Üretme Adımları**, **Beklenen / Gerçekleşen**, **Teknik Kanıt Özeti**.
   * **Tek Tık İyileştirme Çipleri:** `Daha Kısa Yaz`, `Daha Teknik (Dev Odaklı)`, `İş Birimi / UAT Dili`, `İngilizceye Çevir`, `Şablon Değiştir`.
   * **Çıktı Çubuğu:** `Jira Wiki Kopyala (Data Center)` | `Markdown Kopyala (Cloud)` | `Jira'ya Gönder (PAT)` | `Kanıt .zip İndir`.
4. **Ayarlar & Şablonlar (Settings & Team Config):**
   * **Şablon Yöneticisi:** Ekibin Jira bug şablonunu tanımlama (ör. *Modül, Ortam, Müşteri Etkisi, Ön Koşul* gibi özel başlıklar).
   * **Maskeleme Kuralları:** Yerleşik kurallar + kurum içi özel desen ekleme (ör. müşteri numarası formatı, kurum içi domain maskeleme).
   * **Bağlantı Profilleri:** Onaylı Bulut LLM seçimi (Azure OpenAI / Vertex AI / Bedrock / Mock) ve Jira Data Center PAT bağlantısı.
   * **Dışa / İçe Aktar:** Gizli anahtarları dışarıda bırakan `team-config.json` paylaşımı.

---

## 4. Esneklik ve Özelleştirme Matrisi

Farklı ekiplerin (Core Banking, Mobil, E-Ticaret, Platform/API vb.) aynı aracı kendi alışkanlıklarına göre uyarlayabilmesi için 5 esneklik noktası tasarlanmıştır:

| Esneklik Boyutu | Nasıl Çalışır? | Ekibe Sağladığı Rahatlık |
| :--- | :--- | :--- |
| **Çıktı Şablonları** | JSON/Markdown tabanlı şablon profilleri (`Standart Bug`, `API Hata`, `UI/UX Görsel`, `UAT Geri Bildirimi`) | Her proje kendi Jira alan yapısına birebir uyan çıktı alır. |
| **Jira Biçim Geçişi** | Varsayılan **Jira Data Center Wiki Markup** (`h3.`, `{code:json}`, `*kalın*`); tek tıkla Jira Cloud Markdown | Jira sürümü değişse veya ekip içinde farklı Jira'lar olsa dahi araç bozulmaz. |
| **Platform Profili** | Web, Mobil (iOS/Android) ve API için farklı ortam metadata şablonları | Mobil testçi cihaz/OS sürümünü her seferinde sıfırdan yazmaz (son kullanılan profili hatırlar). |
| **Geri Bildirim Modu** | Bug dışında **"Ürün / AI Pilot Geri Bildirimi"** şablonu | Ekibin denediği 3. parti AI araçları veya yeni özellikler için de 30 saniyede yapılandırılmış geri bildirim toplanabilir. |
| **Çalışma Modu** | Sadece tarayıcıda lokal (sunucusuz) veya kurumsal paylaşımlı gateway üzerinden | Pilot aşamasında sıfır sunucu kurulumu; yaygınlaştırmada merkezi yönetim imkânı. |

---

## 5. Sürtünmeyi Sıfırlayan Küçük Ama Kritik Detaylar

* **Görsel Üstü Blur (Bulanıklaştırma) Fırçası:** Metin tabanlı maskeleme logları temizler ama ekran görüntüsünde müşteri adı veya hesap bakiyesi görünebilir. Dahili mini editörde 2 saniyede kutu çizip bulanıklaştırmak, testçinin başka bir ekran görüntüsü aracına (Snagit/Preview) geçme ihtiyacını bitirir.
* **Akıllı Gürültü Filtresi:** Web uygulamaları arka planda sürekli analytics, heartbeat veya 200 OK statik dosya istekleri atar. Kayıt motoru bunları otomatik eler; yalnızca son etkileşim penceresindeki **4xx/5xx hatalarını, timeout'ları ve console error'larını** öne çıkarır.
* **Kısayol Desteği:** `Alt + Shift + B` (Bug Yakala), `Alt + Shift + N` (Hızlı Gözlem Notu), `⌘ + V` (Panodaki ekran görüntüsünü/JSON'ı anında ekle).
* **Yerel Geçmiş (IndexedDB):** Tarayıcı kapansa bile son 20 oturum ve bug taslağı yerel olarak saklanır; veri kaybı yaşanmaz.

---

## 6. Faz 3'e Geçiş İçin Onay Noktası

Faz 2 tasarımıyla birlikte kullanıcı deneyimi, iki kanallı form faktörü (Side Panel + Evrensel Dropzone), güvenlik önizlemesi ve Jira Data Center öncelikli esneklik yapısı netleşti.

Bir sonraki adımda (**Faz 3: Teknik Altyapı ve AI Araç Stratejisi**) şunları detaylandıracağız:
1. Teknoloji yığını ve proje klasör yapısı (Extension MV3 + ortak UI + PII Redaction motoru + kurumsal LLM gateway/adaptörü + Jira Data Center PAT entegrasyonu),
2. Geliştirme ve test aşamalarında *bizim* keşfedip uygulayacağımız yapay zekâ araçları, kurallar ve otomatik değerlendirme (eval) hattı.
