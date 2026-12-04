# 08 — Tasarım Keşfi & Sadeleştirme Denetimi (Aşama 0)

> **Durum:** Aşama 0 (keşif). Ürün koduna dokunulmadı; yalnızca ölçüm ve gözlem. Bu belge **karar değil bulgu** içerir; konsept (Aşama 1) buradan türetilecek.
> **Amaç:** Ürünün kullanım deneyimini, hareket/geri bildirim hissini, renk ve etkileşim dilini "sıradan bir AI çıktısı" olmaktan çıkarmak; bunu yaparken kodu **sadeleştirmek**.
> **Yöntem:** (1) Kod/CSS ölçümü, (2) çalışan web derlemesinin ekran incelemesi (koyu tema, 1100 px), (3) kaynak taraması. Sınırlar en altta.

---

## 1. Mevcut durum: güçlü yanlar

| Alan | Ölçüm |
| :--- | :--- |
| Token disiplini | `ui.css` içinde **0** sabit renk (`#hex`/`rgb`), tüm renk/aralık/yarıçap/hareket token'lardan gelir |
| Ölü CSS | 196 sınıfın **0**'ı kullanılmıyor; yinelenen gövde **1** (≈104 B) |
| Hareket | Tek süre ailesi (`--dur-fast` 120 ms, `--dur-base` 160 ms) + tek eğri; `prefers-reduced-motion` tek noktada kapatır |
| Erişilebilirlik | axe 0 ihlal, kontrast ve klavye odağı testli, 320–1280 px ölçümleri |
| Tip ölçeği | `--fs-2xs … --fs-2xl` (7 kademe), tüm `font-size` bunlardan |

Yani temel sağlam. Sorun "kötü" olması değil, **ayırt edici olmaması**.

## 2. Gözlem: neden "olağan" duruyor?

Koyu temada onboarding → kanıt seçimi → gizlilik kontrolü → bulgu kaydı ekranları incelendi (zaman çizgisi dahil).

1. **Tüm kartlar aynı ağırlıkta.** Aynı yüzey, aynı kenarlık, aynı yarıçap; hiyerarşiyi yalnızca başlık boyutu taşıyor. Hangi kartın "ana an" olduğu yüzeyden anlaşılmıyor.
2. **Hareket dili yok, hareket var.** Yalnızca dört animasyon: `qc-fade`, `qc-enter`, `qc-pop`, `qc-pulse`. Hepsi aynı eğri ve süre; geçişler "durum değişti" der ama "ne oldu" demez.
3. **Kayıt anı en zayıf yer.** Canlı kayıt göstergesi 8 px'lik sonsuz nabız noktasından ibaret (`qc-live-dot`, 1,6 sn). Olay yakalandığında hiçbir geri bildirim yok: sayaç sessizce değişiyor.
4. **Başarı ve tamamlama anları yok.** "Raporu Kopyala" sonrası küçük bir bildirim dışında bir an yaratılmıyor; bulgu kaydı bitince ürün sessiz.
5. **Tipografi sesi yok.** IBM Plex Sans + JetBrains Mono doğru seçimler ama kullanım varsayılan: mono yalnızca kod ve saatlerde, rakamlar ve sayaçlar (ör. "4", "1 / 1 / 3") için bir tipografik karakter tanımlanmamış.
6. **Renk statik.** Petrol vurgu doğru ama yüzeyler düz; derinlik/ışık tonları el ile hex olarak girilmiş (kontrast testleri için bilinçli), türetme mantığı yok.
7. **Boş ve geçiş durumları jenerik.** Yükleme, boş durum ve hata durumları şablon (ikon + başlık + açıklama).

> Not: Bu gözlemler web derlemesine ve koda dayanır. Eklentinin gerçek yan paneli (canlı kayıt) bu turda ekran olarak incelenmedi; canlı kayıt bulgusu (3) CSS/TSX okumasından çıkarıldı.

## 3. Sadeleştirme bulguları (ölçülü)

| # | Bulgu | Ölçüm | Öneri |
| :--- | :--- | :--- | :--- |
| S1 | **Satır içi stil** tasarım sistemini deliyor | `packages/ui` TSX'inde **153** `style={{…}}`; en çok `JiraExportView` 28, `GuideModal` 28, `SettingsView` 25, `BundleSummaryAside` 13. En sık: `marginTop: 0` ×16, `margin: 0` ×11, `color: var(--text-secondary)` ×10, `fontWeight: 600` ×9 | Yinelenen desenleri birkaç token'lı yardımcı sınıfa topla (`.qc-stack`, `.qc-muted`…); kalanı bileşen sınıfına taşı. Ek kazanç: tema/hareket sistemi tek yerden uygulanır |
| S2 | **Ölçek dışı aralıklar** | `gap: 6px` ×12, `padding/gap: 2px` ×12, `gap: 10px` ×5, `padding: 14px` ×2 … (≈38 kullanım) | 2/6/10/14 px'i `--space-*` ölçeğine ekle ya da 4/8/12'ye yuvarla |
| S3 | **Erişilemeyen sağlayıcılar** | `providers/vertex-ai.ts` (140 satır) ve `aws-bedrock.ts` (134 satır) yalnızca testlerde kullanılıyor; `factory.ts` ikisi için "Gateway üzerinden" hatası fırlatıyor, Gateway'de bu sağlayıcılara dair kod **yok**, Ayarlar listesinde seçilebilir değiller | **Karar bekliyor:** kaldır (≈274 satır + testler) ya da Gateway desteğini yap. Belgelerde (docs/03, 05, 06) geçiyor, kaldırılırsa güncellenir |
| S4 | **Kullanılmayan dışa aktarımlar** | `parseAndValidateBugDraftJson`, `MAX_RING_STEPS`, `MAX_RING_ERRORS`, `BuildBugDraftPromptOptions` hiçbir üretim dosyasında kullanılmıyor (yalnızca tanım) | Sil ya da gerekçeli bırak |
| S5 | **Çok büyük bileşenler** | `JiraExportView` 1040, `AppShell` 993, `SettingsView` 668, `CaptureStep` 449, `BlurModal` 413 satır | Tasarım dalgası bu dosyalara dokunacağı için, dokunulan yerde böl (ayrı iş olarak değil) |
| S6 | **Yinelenen CSS gövdesi** | `.qc-live-label` iki yerde (≈104 B) | Birleştir |
| S7 | Bağımlılıklar | Gerçekten kullanılmayan paket **yok** (tarayıcının işaretlediği `@types/*`, `react-dom`, `@testing-library/dom` eş/tip bağımlılıkları) | İşlem yok |

**Beklenti yönetimi:** Bu sadeleştirmeler CSS bütçesini tek başına rahatlatmaz (S6 ≈100 B; S1 satır içi stilleri sınıfa taşımak CSS'i artırabilir). Bütçe, tasarım dalgasında ayrıca ele alınacak.

**Not:** Zaman çizgisinde ağ/konsol satırlarında **"Kanıtı aç"** artık var; bu, v0.3.9'dan sonra gelen `0ba4682` commit'iyle eklendi (v0.3.9'da yoktu). Dolayısıyla v0.3.9 raporundaki "kanıta atlama sonraya bırakıldı" o gün doğruydu. Hâlâ yapılmayan: olaylar arası "+N sn" boşlukları.

## 4. Kaynak taraması (özet)

Aşağıdakiler arama sonuçlarının özetidir; tam sayfalar açılıp okunmadı. Kullanmadan önce kaynağında doğrulanacak.

* **Linear (tema sistemi):** Tema üretimi HSL'den LCH'ye taşınmış; tema 98 değişken yerine üç girdiyle (taban rengi, vurgu rengi, kontrast) üretiliyor ve kontrast değişkeni yüksek kontrastlı temaları otomatik veriyor. [Linear](https://linear.app/blog/how-we-redesigned-the-linear-ui) **Ders:** bizde yüzey/metin tonları el ile hex; algısal uzayda (OKLCH) az girdiden türeten bir üretici ve çıktıyı hex'e yazan betik, hem tutarlılık hem kontrast garantisi verir (testlerimiz hex bekliyor).
* **Jam (hata bildirimi eklentisi):** "Instant Replay": DOM anlık görüntüleri tarayıcıda yerel tutulur, paylaşım açıkça seçilene kadar gitmez; son iki dakika geriye dönük yakalanır, iki tıkla paylaşılır. [Chrome Web Store](https://chromewebstore.google.com/detail/jam/iohjgamcilhbgmhbnllfolmkmmekfmci) **Ders:** "geriye dönük yakalama" bir ürün fikri (tasarım değil) ve gizlilik duruşumuzla uyumlu olabilir; bu bir gizlilik kararı, şimdilik yalnızca not.
* **Hareket süreleri:** Emil Kowalski'nin yazıları ve türev özetler düğme basma için kabaca 100–160 ms, ease-out'u varsayılan önerir; [web.dev](https://web.dev/articles/choosing-the-right-easing) daha büyük geçişler için 200–500 ms aralığını verir. [Emil Kowalski](https://emilkowal.ski/ui/great-animations). **Ders:** mevcut ≤ 200 ms kuralı (token'lar 120/160 ms) küçük geri bildirim için doğru, tek seferlik "an" animasyonları için kısıtlayıcı (bkz. §6).
* **CSS `linear()` ile yay hissi:** Chrome belgelerine göre yay/sıçrama eğrileri CSS'te doğrudan yok ama `linear()` ile yaklaşılabilir; Chrome 113 / Firefox 112 / Safari 17.2 destek veriyor, desteklemeyen tarayıcı için standart eğri yedek yazılır. [Chrome for Developers](https://developer.chrome.com/docs/css-ui/css-linear-easing-function) **Ders:** JS kütüphanesi olmadan yaylı hissiyat mümkün; sıfır bağımlılık ve JS payı kaygısı yok.

**Henüz yapılmadı:** Marker.io, Loom, Raycast, Things, Playwright Trace Viewer ve Chrome DevTools Recorder'ın ekran incelemesi. Ekranlar yalnızca incelenip not alınacak; görsel kopyalanmayacak.

## 5. Konsept için hipotezler (karar değil)

1. **İz çizgisi tek omurga:** Kayıt → zaman çizgisi → rapor boyunca aynı ince "iz" çizgisi sürsün; olay geldikçe çizgide bir tik oluşsun, rapora geçerken çizgi "mühürlensin". (İz motifi zaten var; şimdi ekranlar arası süreklilik kazanır.)
2. **Hareket dili token'ları:** 3 süre (anlık geri bildirim / geçiş / an), 2 eğri (ease-out + `linear()` yay) ve "olay başına bir kez" kuralı. Süs amaçlı sonsuz animasyon yok.
3. **Üretilmiş palet:** OKLCH'de üç girdiyle yüzey/metin/vurgu türet, hex'e yaz, mevcut kontrast testleri aynen korusun.
4. **Tipografik ses:** Sayaçlar, saatler ve sürelerde tabular/mono "ölçüm aleti" sesi; başlıklarda optik iyileştirme. Yeni font ailesi eklemeden.
5. **"Yapmayacaklarımız" listesi (AI klişeleri):** mor-mavi gradyan, her yerde cam efekti, tüm kartlarda aynı gölge/yarıçap, emoji ikon, jenerik hero kartı, anlamsız sürekli animasyon.
6. **Tek unutulmaz an:** Kaydı durdurup raporu hazırlama ve kopyalama sonrası "mühür" anı (≤400 ms, bir kez).

## 6. Onay gerektiren iki kısıt (AGENTS.md bağlayıcı)

1. **Hareket sınırı** (bağlayıcı kural: tasarım skill'i §7, "yalnızca CSS, ≤ 200 ms"): Önerim: anlık geri bildirim ≤200 ms kalsın; olay başına bir kez oynayan "an" animasyonları ≤400 ms olsun (sürekli döngüler hâlâ yalnızca canlı kayıt göstergesi için). Ayrıntı: [docs/09](09-tasarim-konsepti.md) §9.
2. **CSS bütçesi:** 39,9 / 42 KB. Sadeleştirme (S1–S2, S6) sonrası gerçek pay ölçülüp gerekirse gerekçeli yükseltme önerilecek.

## 7. Sınırlar

* Ekran incelemesi tek tarayıcı (uygulama içi), koyu tema, 1100 px; açık tema ve dar (320–480 px) görünüm bu turda görsel olarak incelenmedi (ölçümlü e2e testleri var).
* Eklenti yan paneli (canlı kayıt) kodla incelendi, ekran olarak değil.
* Kullanıcı (pilot) geri bildirimi bu aşamada yok; Aşama 4'te görev süresi + SUS ile toplanacak.
* Kaynak taraması arama özetlerine dayanır.

## 8. Sonraki adım

Aşama 1 tamamlandı: [docs/09-tasarim-konsepti.md](09-tasarim-konsepti.md). Sıradaki: Aşama 2 prototipi (canlı kayıt anı, mühür anı, input durumları).
