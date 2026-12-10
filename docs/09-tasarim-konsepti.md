# 09 — Tasarım Konsepti: "İz, canlı bir ölçüm aleti" (Aşama 1)

> **Durum:** Konsept önerisi. Kod yok; Aşama 2 bu belgeden prototiplenecek. Girdi: [docs/08](08-tasarim-kesif-ve-denetim.md) bulguları.
> **Kural çerçevesi:** AGENTS.md ve [tasarım skill'i](../.agents/skills/qa-copilot-design/SKILL.md) bağlayıcıdır. Bu belge yalnızca **iki kuralın değişmesini** önerir (§9); onaylanmadan hiçbiri uygulanmaz.
> **Yeni bağımlılık: 0.** Hareket ve renk yalnızca CSS (+ çok küçük React kodu) ile yapılır.

---

## 1. Tek cümle

**Ürün bir test oturumunu bir ölçüm aleti gibi kaydeder: sakin, hassas, güven veren; ama bir şey yakaladığı an bunu hissettirir.**

Bugünkü arayüz sakin ve hassas ama *hissettirmiyor* (docs/08 §2). Konsept, sakinliği bozmadan **olay anına** tepki ekler: hareket süs değil, **veri değişiminin işareti** olur.

## 2. Beş ilke

| # | İlke | Somut anlamı | Yasak karşılığı |
| :-- | :-- | :-- | :-- |
| 1 | **Ölç, süsleme** | Her hareket ve renk, gerçek bir durum değişimine bağlı | Veriye bağlı olmayan sürekli animasyon, süs gradyanı |
| 2 | **Tek omurga: iz çizgisi** | Kayıt → zaman çizgisi → rapor boyunca aynı çizgi dili sürer | Ekran başına ayrı görsel dil |
| 3 | **Olay başına bir kez** | Bir olay bir tepki üretir, sonra sessizlik | Sonsuz döngüler (yalnızca canlı kayıt noktası) |
| 4 | **Hassasiyet görünür** | 1 px kıl çizgiler, tabular rakamlar, mono "ölçüm" sesi | Yumuşak, belirsiz, aşırı yuvarlak formlar |
| 5 | **Güven gösterilir, söylenmez** | Maskeleme ve "mühür" anı biçimle anlatılır | "%100 güvenli!" türü büyük iddialı metin |

## 3. Yapmayacaklarımız (AI klişeleri)

Mor-mavi gradyan • her yüzeyde cam (blur) efekti • tüm kartlarda aynı gölge ve yarıçap • emoji ikon • jenerik hero kartı • yüzen etiketler • "parıltı/konfeti" kutlamaları • ürünle ilgisiz soyut dekor • Inter/Roboto varsayılanı • anlamsız mikro-animasyon yığını. Her prototip bu listeye karşı gözden geçirilir.

## 4. İmza öğeler (5 tane, fazlası yok)

### 4.1 İz şeridi (canlı kayıt)
Canlı kayıt kahraman kartında (zamanlayıcının altında) sabit yükseklikli (24 px), `aria-hidden` bir şerit. Her yakalanan olay sağdan yeni bir **tık** olarak girer, şerit sola kayar.

* Tık türü sayaç farkından çıkar (protokol değişikliği yok): `stepsCount` artışı → normal tık (vurgu), `errorsCount` artışı → uzun, tehlike renkli tık, `noiseFilteredCount` artışı → çok soluk kısa tık ("gürültü süzüldü" ürün değerini gösterir).
* Hareket: tık girişi `transform` + `opacity`, **≤160 ms**, yalnızca o tık. Şerit tamamen doluysa en eski tık opaklıkla çıkar.
* Boşken şerit düz bir hat (`--border-subtle`); yani "iz" kayıt başlayınca canlanır.
* Ekran okuyucu: şerit gizli; sayaçlar zaten `aria-label` ile okunuyor. Olay başına anons **yok** (yoğun sayfalarda gürültü olmasın).
* `prefers-reduced-motion`: tık hareketsiz belirir.

### 4.2 Sayaç tıkı
Sayaç değerleri değiştiğinde rakam **bir kez** 2 px yukarıdan oturur ve ~120 ms vurgu rengiyle başlar, sonra normale döner. Hata sayacı artınca aynı tık tehlike renginde. (Mevcut `.qc-live-stats b` üzerine; yeni DOM yok.)

### 4.3 Mühür anı
Rapor ilk kez hazır olduğunda (Adım 3 girişi) iz şeridinin sıkıştırılmış hâli "Bulgu kaydı" başlığının yanında belirir ve sonuna **bir uç işareti** yay hissiyle (`linear()` eğrisi, ≈400 ms, **bir kez**) oturur. Anlamı: "iz kapandı, rapor mühürlendi". Yeniden render, sekme değişimi, kopyalama bu animasyonu **tekrarlamaz**. `prefers-reduced-motion`: uç işareti doğrudan yerinde.

### 4.4 Kart ağırlıkları
> **Uygulandı (Dalga C):** `odak` = her adımın ana kartı (Adım 1 kanıt seçimi, Adım 2 maskeleme listesi, Adım 3 rapor); `mühürlü` = kontrol tamamlandığında Paylaşılacaklar özeti ("etkileşim azaltılmış" kısmı **uygulanmadı**: Değiştir bağlantıları açık kalır, çünkü kapsamı düzeltmek temel akış). Stepper çizgisi: atlanan/eskiyen kontrol kesikli çizgi + `!` ile işaretlenir.
Üç yüzey ağırlığı (şimdi hepsi tek ağırlıkta):

| Ağırlık | Ne zaman | Görünüm |
| :-- | :-- | :-- |
| **sakin** (varsayılan) | Bilgi kartları | Mevcut yüzey |
| **odak** | O adımın ana görevi (tek) | `--accent-border` kenarlık + ince vurgu yıkaması |
| **mühürlü** | Tamamlanmış bölüm | `--bg-subtle`, küçük onay işareti, etkileşim azaltılmış |

Kural: bir ekranda en fazla **1** odak kart.

### 4.5 Alan durumları (input)
Dokuz durum tek şemada tanımlanır; renk tek başına taşımaz, ikon/etiket de var.

| Durum | Davranış |
| :-- | :-- |
| boşta / üzerinde / odak | Odak halkası mevcut çift halka; girişte 120 ms yumuşak geçiş |
| dolu | Etiket ve değer arasında net hiyerarşi |
| **kaynak rozeti** | Beklenen/Gerçekleşen için "otomatik" ↔ "düzenlendi" küçük rozet |
| **maskelendi** | Alana yazılan hassas değer maskelenince satır içi kilit rozeti (120 ms belirir) |
| sınır | Karakter sayacı tabular; sınıra yaklaşınca metin + ikon (renk tek başına değil) |
| geçersiz / devre dışı | Mevcut anlam renkleri + metin |

**Uygulama notu (Dalga D):** kaynak rozeti, maskelendi rozeti, sınır sayacı ve 120 ms geçiş uygulandı (Başlık/Beklenen/Gerçekleşen). Ek olarak düzenlenmiş alanda **geri alma** eylemi eklendi (*Otomatik metne dön* / *Öneriye dön*). *geçersiz / devre dışı* ve *dolu* hiyerarşisi ayrıca uygulanmadı: bu alanlarda geçersiz veya devre dışı durum yok.

## 5. Renk sistemi: OKLCH'den türetilen palet

**Ölçüm (docs/08'den sonra yapıldı):** Mevcut elle yazılmış hex paleti zaten algısal uzayda tutarlı. Nötr yüzeyler ve metinler **hue 232–249°**, vurgu ailesi **hue 200–205°** civarında; koyu tema yüzey açıklıkları L = 0,177 → 0,217 → 0,258 → 0,306 (adımlar ≈ 0,04–0,05, düzenli), açık temada L = 1,0 → 0,974 → 0,955 → 0,929 (adımlar düzensiz). Yani türetici üretmek **uygulanabilir** ve mevcut görünümü bozmadan düzenlilik kazandırır.

**Tasarım:**
* `scripts/gen-tokens.mjs`: girdiler **nötr hue**, **vurgu hue + chroma**, **kontrast** (normal / yüksek). Çıktı: `tokens.css` içindeki işaretli bir blokta **6 haneli hex** (testlerimiz hex bekliyor, bu korunur).
* Aynı betik **kontrast kapısını** içerir: her çift (metin/yüzey, kontrol kenarlığı, odak halkası) WCAG eşiğini geçmezse çıktı yazılmaz. Mevcut `tokens` testleri ayrıca aynen çalışır.
* **CI/yerel senkron kontrolü:** üretilen blok ≠ commit edilmiş blok ise `pnpm typecheck` değil ama `pnpm test` içinde bir test düşer (elle düzenlenmesini engeller).
* **Yüksek kontrast teması:** `prefers-contrast: more` için üçüncü bir üretim; erişilebilirlik kazanımı (bugün yok). Linear'ın "kontrast değişkeni" yaklaşımından ilham, ayrıntısı bizim ölçülerimizle.
* **Gradyanlar:** Vurgu yıkamaları `linear-gradient(in oklch, …)` ile yapılır (sRGB'de ortası grileşir). Yalnızca vurgu→yüzey; ikinci bir hue **yok** (tek vurgu kuralı korunur).
* Anlam renkleri (tehlike/uyarı) mevcut hue'larını korur (25°, 46°); üretici yalnızca açıklık/chroma'yı eşitler.

**Uygulama notu (Dalga E):** yüksek kontrast, `gen-tokens` üreticisi olmadan **elle yazılmış geçersiz kılma bloğu** olarak uygulandı (`tokens.css` sonu); koruma, token'ları çözüp WCAG oranlarını hesaplayan birim testi ve gerçek Chromium axe AAA taramasıdır. OKLCH üretici ve "üretilen blok ≠ commit edilen blok" senkron testi **uygulanmadı** (bütçe payı 483 B kaldı; ihtiyaç doğarsa ayrı iş). Gradyanların `in oklch` yapılması da ayrı kaldı.

## 6. Hareket dili

Üç katman, iki eğri. Süs yok.

| Token | Süre | Ne için | Kural |
| :-- | :-- | :-- | :-- |
| `--dur-fast` | 120 ms (mevcut) | basma, odak, kısa durum değişimi | — |
| `--dur-base` | 160 ms (mevcut) | geçiş, tık girişi, belirme | — |
| `--dur-moment` | **400 ms (yeni)** | **mühür**, kayıt daveti, canlı noktanın yanması gibi tek seferlik an | olay başına bir kez; yalnızca `transform/opacity` |

* **Eğri 1** `--dur-ease`: mevcut `cubic-bezier(0.2, 0, 0, 1)` (ease-out ailesi).
* **Eğri 2** `--ease-spring`: `linear()` yay eğrisi, yalnızca "an"da. Ölçüm: sönüm oranı 0,7, ≈410 ms, tepe %4,6 aşım, 14 duraklı hâli **≈107 bayt** (parça-parça doğrusal yaklaşım hatası ≤ 0,016). Destek: Chrome 113+, Firefox 112+, Safari 17.2+ (Chrome belgelerine göre); desteklemeyen tarayıcı önceki `cubic-bezier` bildirimine düşer.
* **Sonsuz animasyon yalnızca:** canlı kayıt noktası (mevcut) ve yükleme iskeleti. Başka yok.
* **Ölçülebilir kurallar (Playwright):** (1) tüm animasyonlar `getAnimations()` ile ≤ 160 ms, `.is-moment` ≤ 400 ms; (2) sonsuz olanlar listedekiler; (3) `prefers-reduced-motion` altında olay sonrası etkin animasyon sayısı 0; (4) animasyon sonunda düzen kayması 0 (şerit sabit yükseklik).

## 7. Tipografi sesi

Yeni aile yok. İki ses, net iş bölümü:

* **Plex Sans (söz):** başlıklar, açıklamalar, düğmeler. ≥ 18 px başlıklarda hafif negatif harf aralığı (`-0.01em`, mevcut zamanlayıcıdaki gibi).
* **JetBrains Mono (ölçüm):** zamanlayıcı, saatler, olay sayaçları, süreler (ms), URL/HTTP durumları. Hepsi `tabular-nums`; sıfırlar eşit genişlikte olduğu için sayaç "tık"ı zıplamaz.
* Sayaç `--fs-2xl` yalnızca canlı zamanlayıcıda kalır (mevcut kural). Yeni boyut yok.

## 8. Eklenti yan paneline özel kararlar

* **Genişlik:** 320–480 px. İz şeridi `min-width: 0` ve oransal; taşma yok.
* **Kayıt anı mikro-hiyerarşisi:** zamanlayıcı → iz şeridi → sayaçlar → sekme/URL → ekran görüntüleri. Tek birincil eylem kuralı değişmez.
* **Sayfa içeriğine dokunma yok:** bu konsept yalnızca yan panel/web arayüzünü ilgilendirir; içerik betiği (`content.js`, ≤ 30 KB) etkilenmez, yakalama gizliliği kuralları aynen kalır.

## 9. Onay gerektiren kural değişiklikleri

> Not (düzeltme): Önceki mesajlarımda "160 ms sınırı" demiştim. Bağlayıcı kural aslında [tasarım skill'i §7](../.agents/skills/qa-copilot-design/SKILL.md): **"yalnızca CSS, ≤ 200 ms"** (token'lar 120/160 ms). Öneri buna göre yazıldı.

1. **Hareket (SKILL §7) — KARAR VERİLDİ (kullanıcı onayıyla, T4 ile uygulandı):** "≤ 200 ms" yerine → *anlık geri bildirim ≤ 200 ms; **olay başına bir kez** oynayan "an" animasyonu ≤ 400 ms (`--dur-moment`)*; sonsuz döngü yalnızca canlı kayıt noktası ve iskelette.
2. **CSS bütçesi (karar: 42 → 44 KB, Dalga B sonrası):** Dalga B gerçekte +976 B tüketti (tahmin 0,8 KB); kalan 769 B, C–E tahmini ≈ 1,4 KB için yetmediğinden bütçe kullanıcı onayıyla 44 KB'a çıkarıldı (pay yalnızca tasarım dalgaları içindir). Özgün tahmin:  Şimdi 39,9 / 42 KB. İmza öğeler için kaba tahmin ≈ **+2,3 KB** (iz şeridi 0,6; sayaç tıkı 0,2; yay token'ı 0,1; mühür 0,3; alan durumları 0,6; kart ağırlıkları 0,3; stepper çizgisi 0,15). Sadeleştirme (docs/08 S1, S2, S6) bunu kısmen dengeler, S1 ise artırabilir. **Gerçek rakam Aşama 2'de ölçülür**; gerekirse gerekçeli bir yükseltme önerilir. JS payı (26 KB) iz şeridi bileşeni ve sayaç kancası için yeterli (tahmin 2–3 KB).

## 10. Dalga planı (her dalga tüm kapılardan geçer, ayrı sürüm)

| Dalga | İçerik | Çıktı |
| :-- | :-- | :-- |
| **A — Temel** | Sadeleştirme S1/S2/S6, hareket token'ları, `gen-tokens` + senkron testi | Davranış değişmez, kod ve token temizliği; bütçe ölçümü |
| **B — Kayıt anı** | İz şeridi, sayaç tıkı, canlı kayıt düzeni | En görünür kazanım; gerçek Chromium ölçümlü e2e |
| **C — Mühür & ağırlıklar** | Mühür anı, kart ağırlıkları, stepper çizgisi | Adım 3 hissiyatı |
| **D — Alan durumları** | Dokuz durum, kaynak/maskeli rozet, sayaç | Input deneyimi |
| **F — Tepki ve süreklilik** (8 Ara 2026) | AI'nın değiştirdiği alanların sayı + adla bildirimi, "AI güncelledi" rozeti ve tek seferlik vurgu; adım çizgisinin dolması; paket özeti ve gizlilik adımında sayaç tıkı; .zip için yerinde onay | **Uygulandı.** Yön bilgili içerik kayması (View Transitions) denendi, ölçüm testlerini ve odağı bozduğu için çıkarıldı |
| **E — Yüksek kontrast & cila** | `prefers-contrast: more`, açık tema/dar görünüm gözden geçirme | Erişilebilirlik kazanımı. **Uygulandı** (üretici hariç, bkz. §5 notu) |

Aşama 2 (prototip) **B'yi** önce yapar: konseptin en çok risk taşıyan ve en çok değer katan parçası.

## 11. Doğrulama (Aşama 4)

* **Pilot:** 3 görev (kayıt başlat/bulgu yakala, gizliliği doğrula, rapor kopyala) × görev süresi; **SUS**; tek soru: "Kayıt sırasında aracın çalıştığından ne kadar emin oldun? (1–5)". Hepsi elle toplanır, uygulamaya izleme eklenmez.
* **Önce/sonra:** v0.3.9 ile karşılaştırma.
* **Otomatik:** kontrast kapısı (açık, koyu, yüksek kontrast), axe 0, 320–1280 px ölçümleri, animasyon bütçesi testi, reduced-motion testi.

## 12. Riskler

| Risk | Önlem |
| :-- | :-- |
| Hareket gürültüye dönüşür | "Olay başına bir kez" ve süre kapıları testle zorunlu; yoğun olay patlamasında şerit tık sayısını sınırlar (en çok 1 tık / 120 ms, kalanı toplu) |
| Ekran okuyucu kullanıcıları yeni öğelerden etkilenir | Şerit `aria-hidden`; bilgi zaten sayaçlarda |
| CSS bütçesi | Önce sadeleştir, sonra ölç, gerekirse gerekçeli yükselt |
| `linear()` desteklemeyen tarayıcı | `cubic-bezier` yedek bildirimi |
| Üretici ile test hex'lerinin ayrışması | Üretilen blok için senkron testi; kontrast kapısı üreticide |
| Kapsam şişmesi | 5 imza öğe, fazlası yok; her dalga ayrı sürüm ve geri alınabilir |
