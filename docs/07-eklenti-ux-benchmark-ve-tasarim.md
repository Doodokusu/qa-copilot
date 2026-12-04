# 07 — Eklenti UX Benchmark Analizi & Dalga 8 Etkileşim Tasarımı

> **Amaç:** Tarayıcı eklentisi ekosisteminde tasarımıyla referans kabul edilen ürünlerin (`Jam.dev`, `Tango`, `Marker.io`, `Bird Eats Bug`, `Requestly`, `axe DevTools`, `Silktide`, `1Password`, `Raindrop.io`, `Loom`, `VisBug`) olumlu örüntülerini, mevcut **Dalga 7 ("İz" tasarım dili)** kod tabanımız ve anayasamız (`AGENTS.md`, `qa-copilot-design/SKILL.md`) ışığında elemek ve **Dalga 8** için doğrudan uygulanabilir teknik tasarım sözleşmesine dönüştürmek.
>
> **Kısıtlar:** **0 yeni npm bağımlılığı** · Side Panel bütçesi sabit (**JS ≤ 560 KB**, **CSS ≤ 36 KB**, **Font ≤ 240 KB**, enjekte betik **≤ 30 KB**) · **WCAG 2.1 AA + 1.4.10 Reflow (320px)** · **Sıfır PII sızıntısı**.

---

## 1. Mevcut Kod Tabanı Baz Çizgisi (Dalga 7 Sonrası)

| Ölçüm / Alan | Güncel Durum (`3b92171`) | Tespit Edilen Boşluk |
| :--- | :--- | :--- |
| **Bundle kullanımı** | JS `459.7/560 KB` · CSS `30.9/36 KB` · Font `132.3/240 KB` · Enjekte `6.2` & `5.3/30 KB` | `ui.css` içinde 4 yinelenen kural (çift `@keyframes qc-pulse`, `.qc-dropzone`, `.qc-seg button`, `prefers-reduced-motion`) temizlenirse kazanç ölçülmedi (iddia edilen ~350 B doğrulanmadı); Dalga 8 mevcut bütçe içinde kalır. |
| **Dar görünüm kapsamı** | E2E ölçüm taraması **360–1280px** (`ui-layout.spec.ts`, `extension.spec.ts`) | Chrome Side Panel **320px**'e daralır; 320px'te üst bar (kayıt+bulgu), Adım 3 & PAT-bağlı Jira footer (360px'te de!), 4'lü `.qc-tabs`, `.qc-thumb-row`, `.qc-row-head`/`.qc-pill` ve BYO-Chat butonları taşar/kırpılır. |
| **Canlı kayıt bağlamı** | `background.ts` yalnızca `tabs.onUpdated` dinler; `onActivated`/`onRemoved`/toolbar badge yok | Başka sekmeye geçince panel eski sekmeyi aktif gibi gösterir; kayıtlı sekme kapanırsa `captureBugNow()` aktif sekmeye düşüp **iki sekmenin kanıtını karıştırabilir** (`background.ts:257-259`). |
| **Adım 1 kanıt inceleme** | `NetworkError`/`ConsoleError` şeması gövde, başlık, süre ve stack tutar ama UI sadece `method url → status` gösterir | Üstelik `AppShell.tsx:1039-1057` ham `bundle` okur (maskelenmiş paketten okunmalı); `.qc-detail-panel` içi metne tıklamak üstteki checkbox'ı yanlışlıkla değiştirir. |
| **Adım 2 gizlilik özeti** | `RedactionReport.byCategory` hesaplanıyor ama UI'da kullanılmıyor | 20+ bulgu düz liste oluşturur; `{f.location} · Önizleme` hem teknik path jargonu hem `SKILL.md §13` orta nokta yasağını ihlal eder; görsel blur durumu Adım 2'de görünmez. |
| **Görsel düzenleyici (`BlurModal`)** | Yalnızca Blur + butonlu `Geri Al`; `AppShell`'in `BlurModal` `onSave` işleyicisi `blurredAreasCount`'ı yeniden açılışta ezer | Hatayı gösteren hafif **Vurgula (kutu)** aracı ve `Ctrl/⌘+Z` kısayolu eksik. |

---

## 2. Al / Uyarla / Reddet Matrisi (14 Benchmark Örüntüsü)

| # | Örüntü | Kaynak Eklenti(ler) | Karar | Neden (`AGENTS.md` / `SKILL.md` Gerekçesi) | Etki |
| :---: | :--- | :--- | :---: | :--- | :---: |
| 1 | **320px Side Panel Reflow + Ölçüm Kapısı** | Chrome Side Panel, Raindrop.io | **AL** | Chrome daraltma alt sınırı ~320px (WCAG 1.4.10); PAT bağlı Jira footer dahil tüm ekranlarda sıfır taşma | **Yüksek** |
| 2 | **Canlı Kayıt Sekme Bağlam Farkındalığı** (`onActivated`/`onRemoved` + "Sekmeye dön") | Loom, Chrome Side Panel | **AL** | İlk 3 Saniye Kuralı (*"Şu an ne oluyor?"*); sıfır yeni manifest izniyle iki sekme karışmasını önler | **Yüksek** |
| 3 | **Kategori Bazlı Gizlilik Özeti & Temiz Önizleme** (`byCategory` + görsel blur durumu) | 1Password, axe DevTools | **AL** | `CLARIFY` (jargonsuz), `§2.4` progresif açıklama, `§13` orta nokta yasağı; tek bakışta metin+görsel güven onayı | **Yüksek** |
| 4 | **`BlurModal` 2-Araçlı Yükseltme: Gizle + Vurgula (Kutu) + `Ctrl/⌘+Z`** | Jam.dev, Tango | **UYARLA** | Saf Canvas (0 bağımlılık); yalnızca 2 araç (ok/metin/serbest çizim yok); `blurredAreasCount` ≠ `highlightedAreasCount` | **Yüksek** |
| 5 | **Dar Panel Maskelenmiş Ağ/Konsol İnceleyici & Tek Tık Kopyala** | Requestly, JSON Viewer | **UYARLA** | Şema zaten dolu; varsayılan kapalı progresif akordeon + **maskelenmiş** kopyalama + tekrar gruplama (`×N`) | **Orta** |
| 6 | **Adım Zaman Çizelgesi Netliği & Tekil Adım Ayıklama + "Tümünü Göster"** | Tango | **UYARLA** | "İz" motifiyle uyumlu eylem etiketi + `sensitive-input-blocked` kilit işareti + Adım 3 `hiddenCount` açma | **Orta** |
| 7 | **Native Tarayıcı Toolbar Rozeti (`chrome.action.setBadgeText`)** | Loom, Bird Eats Bug | **UYARLA** | Side Panel kapalıyken kayıt/hata farkındalığı; sıfır DOM enjeksiyonu, 0 KB enjekte betik maliyeti | **Orta** |
| 8 | **Platforma Duyarlı Kısayol İpuçları (`⌥⇧B`/`Alt+Shift+B`) & Ayarlar Özeti** | Raindrop.io, Jam.dev | **UYARLA** | `SKILL.md §6` klavye önceliği ve `§2.3` Akış↔Ayar ayrımı (`chrome://extensions/shortcuts` yalnızca Ayarlar'da) | **Orta** |
| 9 | **Adım 3 Önizlemede Katlanabilir Teknik JSON Özeti + `.qc-code` Yükseklik Sınırı** | Requestly | **UYARLA** | Ağır ağaç/syntax kütüphanesi yerine varsayılan kapalı tek satır çekmece + `max-height: 360px` | **Orta** |
| 10 | **Sayfaya Yüzer Araç Çubuğu (Floating On-Page Widget)** | VisBug, Loom, Marker.io | **REDDET** | SUT DOM'unu ve ekran görüntüsünü kirletir; kurumsal CSP/TrustedTypes ile çakışır; ≤30 KB enjeksiyon sınırını deler | **Yüksek** *(risk)* |
| 11 | **Çok Renkli Durum & Öncelik Rozet Matrisi** | Silktide, axe DevTools | **REDDET** | `AGENTS.md §4.2` ve `SKILL.md §13` yasaklar: tek vurgu rengi (`--accent` petrol yeşili) + yalnızca gerçek hatada kırmızı | **Yüksek** *(disiplin)* |
| 12 | **10+ Araçlı Çizim Editörü / `tldraw` SDK** | Jam.dev, Marker.io | **REDDET** | Ticari/kaynak-kısıtlı lisans (`AGENTS.md §1`), 560 KB JS bütçesi ve Zero-Confusion ihlali | **Yüksek** *(lisans)* |
| 13 | **Ağır Animasyonlar, Kamera Balonu / Motion Kütüphanesi** | Loom, Tango | **REDDET** | `SKILL.md §7`: hareket kütüphanesi ve >200ms animasyon yasak | **Düşük** |
| 14 | **Sürekli Arka Plan Ekran/Video Kaydı (5 dk Replay)** | Bird Eats Bug, Jam.dev | **REDDET** | `AGENTS.md §3` şifre/CVV/TCKN blokajı video karelerinde garanti edilemez (KVKK/PCI riski) | **Yüksek** *(güvenlik)* |

---

## 3. Teknik Tasarım Sözleşmeleri (Dalga 8)

### 3.1 — 320px Alt Sınır Dayanıklılığı (`8.1`)
`320px` genişlikte dış kenar boşluğu `--space-3` (12px → `296px` içerik alanı) ile şu kritik taşmalar kapatılır:
1. **Üst çubuk (kayıt açık + bulgu var):** `@media (max-width: 359px)` içinde `.qc-header` padding `12px`, `.qc-brand` kompakt (`--fs-md`), `.qc-live-group` `height: 32px; padding: 0 2px 0 8px`, `.qc-live-stop` `28×28` → toplam `~278px ≤ 296px`.
2. **Yapışkan alt çubuk:**
   * Adım 3 (`AppShell.tsx`): ≤ 359px'te `.qc-footer` padding `8px 12px`, buton yatay padding `10px` ve `--fs-xs` → `~270px ≤ 296px`.
   * Jira Aktarımı (PAT bağlı, `JiraExportView` PAT bağlı alt çubuk): İkincil kopyala düğmesine `qc-btn-collapse-sm` + `aria-label` + `<span className="qc-btn-label">` uygulanır (≤ 399px'te `36px` ikon-buton; `Jira Kaydı Oluştur` tek baskın metinli CTA kalır → `~232px`).
3. **Adım 3 `ViewTabs` & Stepper:** ≤ 359px'te `.qc-main` yatay padding `12px`, `.qc-tabs` padding `0 8px`, `.qc-tab` `--fs-xs` (`padding: 0 2px`) → 4 sekme eşit genişlikte, sıfır kırpılma (`"Markdown"` / `"Düz Metin"`). Stepper `--fs-xs`.
4. **Kart içi sarma:** `.qc-thumb-row { flex-wrap: wrap }` (≤ 359px'te thumb `84×48`), `.qc-row-head { flex-wrap: wrap; row-gap: var(--space-1) }`, `.qc-pill { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }`, `.qc-two-col { grid-template-columns: minmax(0, 1fr) }` + `min-width: 0`, BYO-Chat buton grubuna `flexWrap: 'wrap'`, `SettingsView` başlığına `flex-wrap: wrap; gap: 8px`, `JiraExportView` belirsiz durum düğmesi `"Kontrol Ettim, Forma Dön"`.
5. **Yinelenen CSS temizliği (`ui.css`):** `@keyframes qc-pulse` iki kez tanımlı ve **içerikleri farklı** (ilki opacity 1→0.35, ikincisi 0.9→0.45). CSS'te sonraki tanım kazandığı için bugün görünen davranış ikincisidir; birleştirirken ikincisi korunur, aksi halde canlı nokta animasyonu değişir. `.qc-dropzone`, `.qc-seg button` ve `prefers-reduced-motion` blokları tekilleştirilir. 320px için yeni bir medya bloğu açılmaz: `ui.css` sonundaki mevcut `@media (max-width: 359px)` bloğu genişletilir.

### 3.2 — `BlurModal` 2-Araçlı Görsel Düzenleyici (`8.2`)
* **Araç sınırı:** Yalnızca `Gizle` (varsayılan — kalıcı pikselleme) ve `Vurgula` (kırmızı çerçeve) — mevcut `.qc-seg` kontrolüyle sunulur (0 yeni ikon bağımlılığı: `EyeOff`, `Square`).
* **Güvenlik sözleşmesi (geriye dönük uyumlu):**
  ```ts
  export type AnnotationTool = 'blur' | 'highlight';
  export interface BlurModalSaveSummary {
    blurredAreasCount: number;
    highlightedAreasCount: number;
  }
  // onSave(redactedDataUrl, blurredAreasCount, summary?)
  ```
  * İkinci parametre **yalnızca** gizlenen (`blur`) alan sayısını taşır; yalnızca vurgu kutusu çizilmişse `blurredAreasCount === 0` kalır (`EvidenceCard` ve Paket Özeti yanlışlıkla "alan gizlendi" göstermez).
  * `AppShell.tsx` yeniden düzenlemede önceki gizleme sayısını ezmez: `(f.blurredAreasCount ?? 0) + count`.
* **Çizim sırası & Sıfır sabit hex:** Önce tüm `blur` alanları piksellenir, sonra `highlight` çerçeveleri çözünürlüğe uyarlı kalınlıkla (`max(3, round(cw / 260))`) ve çift kontrast halosuyla (`--focus-ring-gap` + `--status-danger`) çizilir. Sürükleme önizlemesinde `ctx.globalAlpha = 0.16` + `--status-danger` kullanılır (Light temada opak `--status-danger-soft` görüntüyü kapatmaz).
* **Klavye & A11y:** `Escape` kapatır; `Ctrl+Z` / `⌘+Z` kronolojik yığından son işlemi geri alır (`onKeyDown` fonksiyonel `setAnnotations` ile odak efekti `[]` kalır). WCAG 2.1.4 gereği tek karakterli modifier'sız kısayol **eklenmez**.

### 3.3 — Maskelenmiş Ağ/Konsol İnceleyici, Adım Zaman Çizelgesi & Adım 2 Güven Özeti (`8.3`)
1. **Güvenlik ön koşulu:** Adım 1'deki tüm hata önizlemeleri ve tek tık **"Kopyala"** işlemleri **yalnızca maskelenmiş paketten** (`redactionResult.sanitized` / anlık `redactEvidenceBundle`) beslenir — ham `bundle` asla kopyalanmaz.
2. **Checkbox koruma düzeltmesi:** `handleSelectableRowClick` `.qc-detail-panel` içindeki tıklamaları yoksayar; inceleme metnine tıklamak checkbox'ı bozmaz.
3. **Adım 1 Ağ/Konsol İnceleyici (`EvidenceInspectors.tsx`):** Her ağ hatası için kontrollü `<button aria-expanded>` çekmecesi (durum rozeti, metod, `durationMs`, kısaltılmış yol, tek tık maskelenmiş `Kopyala`, açılınca maskelenmiş tam URL + başlıklar + JSON-formatlı 1.500 karakter kırpılmış istek/yanıt gövdesi) ve aynı URL+status tekrarlarında `×N` gruplama. Konsolda `source:line` ve açılır `stack`.
4. **Adım 1 Adımlar & Adım 3 Zaman Çizelgesi:** Eylem türü etiketi (`Tıkla`, `Girdi`, `Sayfa`, `Form`, `Engellendi` + kilit simgesi), gereksiz tek adımı paketten çıkarma ve `TimelineView.tsx`'te `hiddenCount` için `"Tümünü göster"` açılır bağlantısı.
5. **Adım 2 Kategori Özeti (`byCategory`):** Üstte sade kategori sayaçları (`TCKN 2`, `E-posta 1` vb.), her satırda orta nokta olmadan sade Türkçe konum adı + maskeli önizleme çifti, ekran görüntüsü varsa tek satır görsel gizlilik durumu (`Blur Aç` bağlantısıyla).
6. **Adım 3 Teknik JSON:** `Önizleme` sekmesi altında varsayılan kapalı `"Teknik kanıt özeti (JSON)"` + `Kopyala`; `.qc-code` üzerine `max-height: 360px; overflow-y: auto`.

### 3.4 — Eklenti Aktif Sekme Bağlamı & Native Toolbar Rozeti (`8.4`) ✅ uygulandı (`cd22d0e` ve devamı)
* **Sıfır yeni manifest izni:** `chrome.tabs.onActivated`, `chrome.tabs.onRemoved`, `chrome.tabs.get(tabId)`, `chrome.tabs.update(tabId, { active: true })` ve `chrome.action.setBadgeText` ek `"tabs"` izni gerektirmez.
* **Sözleşme (`host-bridge.ts`, `messages.ts`, `message-guard.ts`):**
  * `LiveSessionSnapshot.tabContext?: 'active' | 'background' | 'closed'`
  * `HostBridge.focusRecordedTab?(): Promise<void>` (`FOCUS_RECORDED_TAB` — `PANEL_ONLY_TYPES`)
* **Arka plan korumaları (`background.ts`):**
  * Başka sekmeye geçilince `tabContext: 'background'`; geri dönünce `'active'`.
  * İzlenen sekme kapanınca `recording: false`, `tabContext: 'closed'` (toplanan adımlar/hatalar korunur).
  * `captureBugNow()` kayıtlı sekme kapalıysa **asla `getActiveTab()`'a düşmez** (iki sekmenin kanıtı karışmaz).
  * `chrome.action.setBadgeText` kayıt açıkken ambient işaret / hata sayısı gösterir, durunca temizler.
* **UI (`LiveSessionPanel.tsx`, `AppShell.tsx`, `SettingsView.tsx`):**
  * `tabContext === 'background'` iken tek satır yalın mesaj: `Kayıtlı sekme arka planda.` + `Sekmeye dön` (`.qc-text-link`).
  * Sekme adresi sade `alan-adi/yol` biçiminde (tam URL `title`'da); kısayol ipucu platforma göre (`⌥⇧B` / `Alt+Shift+B`), Ayarlar'da 2 satırlık kısayol bilgisi.
  * Arka plandayken yakalama yapılırsa Adım 1'e geçildiğinde `'background-tab'` uyarısı kaybolmadan satır içi `inlineAlert` olarak görünür.

---

## 4. Dalga 8 İş Bölümü, Bütçe & Doğrulama Planı

| # | Paket | Sahip | Efor | Temel Testler (Spec-First) |
| :---: | :--- | :--- | :---: | :--- |
| **8.1** | 320px alt sınır + PAT bağlı Jira footer + CSS tekilleştirme | Antigravity | S | `ui-layout.spec.ts` **320px** tüm ekranlar + PAT bağlı Jira footer + `design-tokens.test.ts` |
| **8.2** | `BlurModal` Gizle + Vurgula + `Ctrl/⌘+Z` + kümülatif sayım | Antigravity | M | `BlurModal.test.tsx` (2 araç, `⌘Z`, `blurredAreasCount` ayrımı, odak) + WCAG AA |
| **8.3** | Adım 1 maskelenmiş inceleyici/zaman çizelgesi + Adım 2 `byCategory` + Adım 3 teknik JSON | Antigravity | M | `EvidenceInspectors.test.tsx` (PII=0 kopyalama + checkbox korunması), `AppShell.test.tsx`, `TimelineView.test.tsx` |
| **8.4** | Eklenti sekme bağlamı (`onActivated`/`onRemoved`) + `focusRecordedTab` + toolbar badge + platform kısayolları | Claude Code | M | `tab-context.test.ts` (kapanan sekme karışmama testi), `message-guard.test.ts`, `LiveSessionPanel.test.tsx`, `extension.spec.ts` (320px + 420px) |

### Tahmini Bütçe Etkisi (Limit Artırımı Yok)
* **Yeni bağımlılık:** `0` (`pnpm license:check` değişmez).
* **Side Panel JS:** `459.7 KB` + `~6.0 KB` ≈ **`465.7 / 560 KB`** (`~94 KB` pay).
* **Side Panel CSS:** `30.88 KB` + `~2.2 KB` − `~0.35 KB` ≈ **`32.73 / 36 KB`** (`~3.3 KB` pay).
* **Enjekte betikler (`content.js` / `page-interceptor.js`):** Değişmez (`6.2` & `5.3 / 30 KB`).
