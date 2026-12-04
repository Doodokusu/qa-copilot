# Faz 4: Görsel Tasarım Sistemi & İnteraktif UI Prototipi

> **ARŞİV (v1, Faz 4 anı):** Güncel kaynak `packages/ui/src/styles/tokens.css` ve `.agents/skills/qa-copilot-design/SKILL.md`. Bu dosyadaki renk, boyut, adım adları ve araç önerileri güncel değildir (ör. Indigo palet, yarım piksel boyutlar, "Kanıtlar → Gizlilik Onayı → Jira Taslağı" adımları).

> **Proje:** QA Exploratory Co-Pilot  
> **Durum:** Taslak v1 (Tasarım anayasası + canlı tıklanabilir prototip)  
> **Lisans İlkesi:** %100 izin verici açık kaynak (`MIT` / `ISC` / `SIL OFL 1.1`) — ücretli tasarım aracı veya kapalı bileşen kütüphanesi bağımlılığı yok.  
> **Önceki Fazlar:** [Faz 1 — Fizibilite](01-fizibilite-ve-analiz.md) · [Faz 2 — UX Tasarımı](02-ux-ve-esneklik-tasarimi.md) · [Faz 3 — Teknik Mimari](03-teknik-mimari-ve-ai-stratejisi.md)

---

## 1. Neden Kodlamadan Önce Tasarım Sistemi & Prototip Aşaması Yapıyoruz?

Birçok yazılım projesinde önce backend/eklenti yazılır, arayüz sona bırakılır. Bunun neden pahalı bir hata olduğunu **Neden → Sonuç** zinciriyle görelim:

| Yapılan Karar | Neden Yapıyoruz? | Beklenen Sonuç / Kazanç |
| :--- | :--- | :--- |
| **Token Tabanlı Design System (`tokens.css`)** | AI kodlama ajanları veya farklı geliştiriciler her yeni ekranda kendi renk/boşluk/köşe değerlerini uydurursa ürün kısa sürede "yama gibi" tutarsız görünür. | Tüm ekranlar tek bir renk/tipografi/spacing sözleşmesine uyar; Light ↔ Dark tema geçişi tek değişken setiyle hatasız çalışır. |
| **400px Side Panel Öncelikli Tasarım** | 1440px masaüstü ekranda güzel duran bir form, 400px Chrome Side Panel'e sıkıştırıldığında butonlar kırpılır ve yatay kaydırma oluşur. | En dar alan (400px) tasarımın tabanı olur; geniş ekran (1280px+) bunu iki sütunlu Split-View ile ferahlatır. |
| **Kodlamadan Önce Tıklanabilir Prototip** | Statik metin/wireframe üzerinde "30 saniyede bug yakalama hissi" ölçülemez. | MV3 veya API kodu yazmadan önce test ekibi gerçek tarayıcıda tıklayıp akışı dener; gereksiz/yanlış UI kararları **maliyet sıfırken** düzeltilir. |
| **Tüm Durumların (States) Baştan Tanımlanması** | Sadece "mutlu yol" (happy path) tasarlanırsa boş ekran, AI zaman aşımı veya maskeleme uyarısı gibi anlarda kullanıcı ne yapacağını bilemez. | Her ekran için 5 standart durum (*Boş, Aktif, Yükleniyor, Hata, Maskelendi*) baştan netleşir. |

---

## 2. Görsel Estetik Yönü: "Calm Precision" (Sakin Hassasiyet — v2 Yükseltmesi)

QA Exploratory Co-Pilot bir tanıtım sitesi değil; testçinin gün boyu açık tutacağı bir **operasyonel çalışma tezgâhıdır (workbench)**. İlk prototip değerlendirmesinden sonra görsel dilimiz **6 katı kurala** yükseltilmiştir:

1. **Sıfır Görsel Gürültü & Emoji Yerine Keskin SVG İkonlar:** Dekoratif gradyanlar, ağır gölgeler, "kutu içinde kutu" yoğunluğu ve amatör emoji etiketleri kullanılmaz. Tüm durum ve aksiyonlar tek çizgi kalınlığında (`1.75px` stroke) temiz vektör ikonlarla ifade edilir.
2. **Rehberli 3 Adım & Net Yönlendirme (Guided Flow):** Kullanıcı hiçbir an *"şimdi ne yapmalıyım?"* diye düşünmez. Üstte net 3 adımlı ilerleme çubuğu (**1. Kanıtlar → 2. Gizlilik Onayı → 3. Jira Taslağı**) bulunur; her adımın tepesinde 1 satırlık yalın açıklama ve altta tek baskın ileri aksiyonu yer alır.
3. **Şeffaf Kanıt & Dosya Envanteri (Evidence Manifest):** Sistemin arka planda neleri topladığı (Ekran Görüntüsü, Kullanıcı Adımları, Ağ & Console Hataları, Ortam & Ek Dosyalar) ve neleri **asla** toplamadığı (şifre, CVV, OTP) 4 yalın kategori satırı halinde açıkça görünür; her öğe açılıp incelenebilir ve tek anahtarla paketten çıkarılabilir.
4. **Progresif Açıklama (Progressive Disclosure):** Ekran görüntüsü blur editörü, ham JSON logları ve detaylı maskeleme farkları (diff) ana ekranı boğmaz — kullanıcı tıkladığında odaklı çekmece/modal olarak açılır.
5. **Yalnızca Anlam Taşıyan Renkler (Semantic Color Only):** Arayüzün %90'ı ferah nötr yüzeylerden oluşur. Renk yalnızca 4 anlam için devreye girer:
   * **Kayıt Aktif / Kritik Hata (`5xx`, Crash):** Dikkat gerektiren canlı durum.
   * **Güvenlik / Maskeleme Onaylı (`Privacy Gate`):** *"Hassas veriler temizlendi, güvendesin"* hissi.
   * **Uyarı / Eksik Bilgi (`4xx`, Console Warn, Missing Info):** İnceleme önerisi.
   * **Birincil Aksiyon / AI Sentezi (`Primary / Accent`):** Sayfada aynı anda yalnızca 1 baskın birincil buton.
6. **Okunabilir Önizleme + Ham Biçim İkilisi:** Draft Studio kullanıcıyı doğrudan soğuk Jira Wiki Markup koduna boğmaz; varsayılan olarak temiz, okunabilir bir **Görsel Bug Kartı** gösterir, tek tıkla **Jira DC Wiki / Cloud Markdown** koduna geçilir. İlk günden **Light + Dark Mode** yerleşiktir.

### 2.1. İlk Kullanıcı İçin "Sıfır Kafa Karışıklığı" (Zero-Confusion) Kuralları

v2 prototip değerlendirmesinde tespit edilen yönlendirme ve görsel kargaşa risklerini kalıcı olarak engellemek için 5 katı kural belirlenmiştir:

| Sorun Alanı | Yasaklanan Örüntü (Anti-Pattern) | Bağlayıcı Kural (Gerçek Uygulamada) |
| :--- | :--- | :--- |
| **İlk Kullanım Netliği** | Açılışta birçok sekme, teknik etiket ve aynı anda birden fazla başlangıç yolu sunmak | Her ekranda **tek birincil odak (Single Primary Task)**. İlk kez açan kullanıcı 2 saniyede *"Ne test ediyorsun?"* sorusuna yanıt verip tek tıkla başlar. |
| **Renk Disiplini** | Aynı görünümde kırmızı, sarı, yeşil, mavi, mor rozetlerin bir arada bağırması | **%90 sakin monokrom temel.** Normal etiketler nötr gri tonlarda kalır; canlı renk yalnızca 1) sayfadaki tek birincil butonda, 2) gerçek hata veya güvenlik onayında kullanılır. |
| **Bilgilendirme Alanları** | Üst üste gelen bilgi banner'ları, uyarı kutuları ve uzun açıklama paragrafları | Banner/kutu yığını yasaktır. Yönlendirme yalnızca gerektiği yerde 5–8 kelimelik yalın başlık veya isteğe bağlı `?` ipucu (tooltip) olarak verilir. |
| **Buton & Anahtar Seçimi** | Aynı satırda hem akordeon oku hem switch toggle hem alt aksiyon butonları bulundurmak | **Switch** yalnızca anında değişen ayarlarda (ör. Koyu Tema); **Checkbox** pakete öğe seçerken kullanılır. Her ekranda en fazla **1 birincil + 1 ikincil** aksiyon görünür. |
| **Akış ↔ Ayar Ayrımı** | Günlük test ekranında `Azure/Mock`, `REST v2`, şablon/sağlayıcı detaylarını göstermek | Günlük test akışı (**Yakala → Kontrol Et → Aktar**) ile teknik yapılandırma (**Ayarlar**) %100 ayrı yaşar; yapılandırma günlük akışı asla bölmez. |

### 2.2. Açık Kaynak Tasarım Skill'leri ve Otomatik UI/UX Kalite Test Hattı

Tasarımın kalitesi öznel beğeniye bırakılmaz; repo içi tasarım skill'i (`.agents/skills/qa-copilot-design/SKILL.md`) ve 4 açık kaynak test katmanıyla doğrulanır:
1. **Tasarım Öz-Denetim Skill'i:** `pbakaus/impeccable` (Apache-2.0) ve `frontend-design` prensiplerinden uyarlanan `clarify` (anlaşılırlık), `distill` (yalınlaştırma), `critique` (ilk kullanıcı gözüyle eleştiri) ve `polish` (görsel tutarlılık) kontrol listesi.
2. **Düzen & Taşma (`Playwright` ölçüm testleri):** 420px ve 1280px genişliklerinde yatay taşma, sıkışan/çok satıra kırılan buton, toast–footer çakışması ve dokunma hedefi boyutu **ölçülür** (`apps/web/e2e/ui-layout.spec.ts`). Piksel karşılaştırması bilinçli olarak kullanılmıyor: baseline işletim sistemi ve font render farkına bağlı olduğundan CI'da kararsız. Storybook şimdilik yok (planda "Sonra").
3. **Erişilebilirlik & Kontrast (`@axe-core/playwright`):** WCAG 2.1 AA kontrast, etiket ve klavye odak sırası doğrulaması (0 kritik ihlal).
4. **UX & Tepki Hızı (`Lighthouse CI`) + Canlı Chrome Denetimi (`Chrome DevTools MCP`):** Accessibility ≥ 95 hedefi ve gerçek tarayıcıda canlı ekran görüntüsüyle görsel doğrulama.

---

## 3. Tasarım Token Sözleşmesi (`tokens.css`)

Tüm `packages/ui` bileşenleri ve [interaktif prototip](../prototype/index.html) aşağıdaki açık kaynak tasarım token'larını kullanır. Renk çiftleri **WCAG 2.1 AA (minimum 4.5:1 metin kontrastı)** hedefiyle seçilmiştir.

### 3.1. Renk Token'ları (Light & Dark)

| Token | Light Mode | Dark Mode | Kullanım Amacı |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | `#0B0F17` | Ana arka plan zemini |
| `--bg-surface` | `#FFFFFF` | `#111827` | Kartlar, çekmeceler, girdi alanları |
| `--bg-subtle` | `#F1F5F9` | `#1A2234` | İkincil yüzeyler, kod/log zeminleri, hover |
| `--border-subtle` | `#E2E8F0` | `#243044` | Kart kenarlıkları, ayırıcı çizgiler |
| `--text-primary` | `#0F172A` | `#F1F5F9` | Ana başlıklar ve birincil metin |
| `--text-secondary` | `#475569` | `#94A3B8` | Yardımcı etiketler, meta bilgiler |
| `--text-muted` | `#64748B` | `#64748B` | Zaman damgaları, yer tutucu (placeholder) |
| `--accent-primary` | `#4F46E5` | `#6366F1` | Birincil aksiyon & AI sentezi (Indigo) |
| `--accent-hover` | `#4338CA` | `#818CF8` | Birincil buton hover |
| `--status-safe` | `#059669` | `#34D399` | PII maskelendi, güvenli geçiş, başarılı kopya |
| `--status-danger` | `#DC2626` | `#F87171` | Canlı kayıt noktası, 5xx/crash, silme |
| `--status-warn` | `#D97706` | `#FBBF24` | 4xx, console uyarısı, eksik kanıt notu |

### 3.2. Tipografi & Ölçü Token'ları (Açık Kaynak Fontlar — SIL OFL 1.1)

* **UI Fontu (`--font-sans`):** `'IBM Plex Sans Variable', 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
* **Kod / Log / Jira Wiki Fontu (`--font-mono`):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
* **Sayısal Hizalama:** Zaman damgaları (`14:20:08`), HTTP durumları (`500`) ve yanıt süreleri (`412ms`) mutlaka `font-variant-numeric: tabular-nums` ile çizilir; böylece zaman çizelgesi sütunları jilet gibi hizalı kalır.
* **Yazı Boyutu Ölçeği:**
  * `11px` (`0.6875rem`): Rozetler (badges), kısayol ipuçları (`Alt+Shift+B`), zaman damgaları
  * `12.5px` (`0.78rem`): Monospace log satırları, JSON/Jira Wiki önizlemesi
  * `13.5px` (`0.84rem`): Side Panel gövde metni, butonlar, form alanları
  * `15px–16px`: Bölüm ve görünüm başlıkları
* **Boşluk (Spacing) & Köşe (Radius):** Katı **4px ızgara** (`4, 8, 12, 16, 20, 24px`). Kartlar `10px`, buton/girdi alanları `7px`, rozetler `999px` (pill).

---

## 4. İki Form Faktörü Yerleşim Mimarisi (Side Panel vs. Tam Sayfa)

Aynı `packages/ui` bileşen ağacı iki farklı genişlikte farklı ergonomiye bürünür:

### 4.1. Form Faktörü A: Chrome / Edge Side Panel (`380px – 440px`)
* **Neden tek sütun + yapışkan alt çubuk?** Testçi sayfa içinde gezinirken scroll yapsa dahi *"kaç hassas alan maskelendi"* bilgisi ve **"AI ile Taslak Üret"** düğmesi her an başparmak/fare mesafesinde kalmalıdır.
* **Bölge Dağılımı (Yukarıdan Aşağıya):**
  1. **Üst Çubuk (`48px`, sticky):** Logo/Başlık + Kanal Seçici (`Web` / `Mobil-API`) + Tema + `⌘K` + Ayarlar.
  2. **Oturum Kontrol Şeridi:** Canlı sayaç (`● 14:22`) + `📸 Bug Yakala` + `📝 Not` + `⏹ Bitir`.
  3. **Akış Alanı (scrollable):** Seçili adım görünümü (**Yakala** → **Privacy Gate** → **Draft Studio**).
  4. **Alt Eylem Çubuğu (sticky):** Maskeleme rozeti (`🔒 3 alan maskelendi`) + Birincil CTA (`✨ AI Taslak Üret`) + İkincil (`📋 Ham Kopyala`).

### 4.2. Form Faktörü B: Tam Sayfa Evrensel Çalışma Alanı (`1280px+`)
* **Neden 2 sütunlu Split-View?** Mobil ekran görüntüleri, uzun Logcat kayıtları veya HAR/JSON dosyaları dar panelde okunmaz. Geniş ekranda sol sütun **Kanıt & Maskeleme Çalışma Alanı** (sürükle-bırak + büyük `<canvas>` Blur Editörü + Privacy Gate), sağ sütun ise **Canlı Draft Studio & Jira Data Center Wiki Önizlemesi** olarak yan yana durur. Testçi solda bir log satırını çıkardığında sağdaki önizleme anında güncellenir.

---

## 5. 4 Ana Ekranın Bileşen ve Durum Matrisi

Her ekran geliştirilmeden önce şu **5 zorunlu UI durumu** tanımlanır:

| Ekran | 1. Boş (Empty) | 2. Aktif / Dolu | 3. Yükleniyor (Loading) | 4. Hata / Yedek (Fallback) | 5. Güvenlik (Redacted) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Yakala (Capture)** | Net 1 cümle rehber + *"Oturumu Başlat"* veya *"Ekran görüntüsü / HAR / cURL yapıştır (`⌘+V`)"* alanı | Zaman çizelgesinde tıklamalar, kırmızı `500` API çağrısı, sarı `Console` hatası + küçük ekran görüntüsü önizlemesi | Ekran görüntüsü yakalanırken anlık deklanşör parlaması + dosya ayrıştırma (HAR/Logcat) göstergesi | Sekmeye erişim izni yoksa tek tık *"Bu sekme için izin ver"* veya *"Manuel dosya bırak"* yönlendirmesi | Şifre alanı olayı kilit ikonuyla (*"Şifre alanına veri girildi — kaydedilmedi"*) görünür |
| **2. Görsel Blur Editörü** | Görsel eklenmemişse kompakt *"Ekran Görüntüsü Al / Yapıştır"* kartı | `<canvas>` üzerinde fareyle dikdörtgen çizerek **geri alınamaz pikselizasyon/blur**, kırmızı çerçeve ve *"Geri Al / Temizle"* araç çubuğu | Yüksek çözünürlüklü PNG ölçeklenirken (<1600px) kısa işlem etiketi | Desteklenmeyen dosya formatında net uyarı (*"PNG, JPEG, WebP desteklenir"*) | *"Görsel EXIF temizlendi & 2 alan geri alınamaz biçimde bulanıklaştırıldı ✓"* |
| **3. Güvenlik Kapısı (Privacy Gate)** | Henüz hassas veri bulunmadıysa *"0 hassas alan tespit edildi — yine de incele"* | Kategori rozetleri (`JWT: 1`, `TCKN: 1`, `E-posta: 1`) + sarı/yeşil vurgulu maskelenmiş diff önizlemesi + satır bazlı çıkar (`✕`) anahtarı | Büyük HAR dosyası yerel taranırken milisaniyelik ilerleme çubuğu | Özel regex geçersizse yalnızca ilgili kuralı uyarıp yerleşik kurallarla devam etme | Kullanıcı onay kutusu/tıkı olmadan dış LLM çağrısı **kilitlidir** |
| **4. Taslak Stüdyosu (Draft Studio)** | Henüz taslak üretilmediyse önceki oturumdan son taslağa hızlı erişim | Düzenlenebilir Başlık, Önem, Adımlar, Beklenen/Gerçekleşen, Triyaj hipotezi + **Tek Tık İyileştirme Çipleri** (`Daha Kısa`, `Dev Odaklı`, `İngilizce`) + **Jira Wiki / Cloud MD** sekmesi | Dönen boş ikon yerine 3 aşamalı canlı durum (*"Maskeleme doğrulandı → Adımlar sentezleniyor → Jira Wiki biçimlendiriliyor"*) | LLM zaman aşımı/erişim hatasında otomatik **Ham Şablon / Mock** taslağa düşüş + net bilgilendirme banner'ı | Çıktıda `[REDACTED:*]` etiketleri korunur; eksik bilgi varsa sarı `missingInformation` uyarı kutusu çıkar |

---

## 6. Klavye Kısayolları ve Erişilebilirlik Standartları

* **Global & Uygulama İçi Kısayollar:**
  * `Alt + Shift + B`: Anlık Bug Yakala (ekran görüntüsü + son kanıtlar)
  * `Alt + Shift + N`: Hızlı Keşifsel Gözlem Notu ekle
  * `⌘ + K` / `Ctrl + K`: Komut Paleti (*Şablon Değiştir, Jira Wiki Kopyala, Tema Değiştir, Yeni Oturum*)
  * `⌘ + V` / `Ctrl + V`: Panodaki ekran görüntüsünü, cURL komutunu veya JSON metnini doğrudan kanıta ekle
  * `Escape`: Açık modal / Privacy Gate / Komut Paletini kapat
* **Erişilebilirlik (WCAG 2.1 AA — `axe-core` ile CI Kontrolü):**
  * Tüm etkileşimli öğelerde belirgin `:focus-visible` halkası.
  * Renk körlüğü güvenliği: Hiçbir durum yalnızca renkle ifade edilmez; her renk yanında mutlaka **ikon + kısa metin etiketi** (`500 ERR`, `MASKELENDİ`, `UYARI`) taşır.
  * Minimum metin kontrastı `4.5:1`, büyük metin ve ikon kontrastı `3:1`.

---

## 7. Repo İçi Tasarım Anayasası (Ajan & Geliştirici Kuralları)

Kodlama aşamasında AI ajanlarının ve geliştiricilerin tasarım tutarlılığını koruması için `AGENTS.md` içine eklenecek bağlayıcı UI kuralları:
1. Bileşen içinde sabit hex renk (`#123456`) yazmak yasaktır; yalnızca `tokens.css` semantik değişkenleri kullanılır.
2. Her yeni görünüm hem `400px` (Side Panel) hem `1280px` (Web) genişliğinde yatay taşma olmadan (`overflow-x: hidden` hilesi yapmadan!) çalışmak zorundadır.
3. Her etkileşimli veri ekranı **Boş, Yükleniyor, Hata ve Maskelendi** durumlarını içermek zorundadır.
4. `packages/ui` içinde hiçbir `chrome.*` çağrısı yapılamaz; tüm tarayıcı yetenekleri `HostBridge` üzerinden soyutlanır.

---

## 8. Canlı İnteraktif UI Prototipi (`prototype/index.html`)

Kurumsal lisans riski oluşturmadan (sıfır ücretli araç, sıfır build adımı, %100 saf HTML + CSS + Vanilla JS) doğrudan tarayıcıda açılıp test edilebilen bir **tıklanabilir prototip** hazırlanmıştır: [prototype/index.html](../prototype/index.html).

### Prototipte Neleri Canlı Deneyebiliriz?
1. **Viewport Anahtarı:** Üst şeritten tek tıkla **Chrome Side Panel (400px)** görünümü ile **Tam Ekran Mobil/API (Split-View)** görünümü arasında geçiş.
2. **Light / Dark Mode Geçişi:** `tokens.css` değişkenlerinin her iki temadaki kontrast ve okunabilirlik testi.
3. **Canlı Web Testi & Mobil/API Modu:** Örnek e-ticaret ödeme hatası (500 API + Console TypeError + tıklama izi) ve örnek Mobil/API vakası (`cURL` + Logcat).
4. **Çalışan `<canvas>` Blur Editörü:** Örnek ekran görüntüsü üzerinde fareyle sürükleyerek hassas müşteri bilgisini gerçek pikselizasyonla bulanıklaştırma ve geri alma.
5. **İnteraktif Privacy Gate:** Maskelenen öğeleri kategoriye göre görme, örnek ham vs. maskelenmiş karşılaştırmayı inceleme ve tek tek satır dahil/hariç bırakma.
6. **Draft Studio & Jira Data Center Wiki Çıktısı:** Tek tıkla `Daha Kısa`, `Dev Odaklı`, `İngilizce` çiplerini deneme, **Jira Wiki Markup ↔ Cloud Markdown** geçişi ve panoya kopyalama.
7. **`⌘K` / `Ctrl+K` Komut Paleti:** Klavyeden hızlı gezinme deneyimi.

---

## 9. Faz 5'e Geçiş

Tasarım sistemi token'ları, iki form faktörlü yerleşim mimarisi, 5 zorunlu ekran durumu ve tıklanabilir prototip tamamlandı. Ekip prototipi tarayıcıda inceleyip onayladıktan sonra **Faz 5 (`docs/05-gelistirme-sureci-ve-pilot-plani.md`)** ile geliştirme yol haritasını (Vertical Slices), eval veri seti kurulumunu ve ekip içi pilot planını netleştireceğiz.
