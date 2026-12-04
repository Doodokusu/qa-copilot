# 06 — İyileştirme Planı (Tasarım + İşlevsellik Denetimi)

Kaynak: 3 paralel salt-okunur denetim (tasarım/UX, çekirdek akış, Jira/LLM/gateway). Bulguların çoğu çalıştırılarak doğrulandı; "kod okuma" işaretlileri çalıştırılmadı. Üçü bağımsız olarak yeniden doğrulandı (✔): gateway allowlist, `summarizeSession` maskeleme, gateway `dev` scripti.

Efor: S = birkaç saat, M = yarım-bir gün, L = birkaç gün. Her madde spec-first ilerler (önce test, sonra gerçekleme) ve `typecheck`, `test`, gerekirse `eval`/`license:check`/`secrets:check` yeşil olmadan kapanmaz.

## Dalga 1 — Güvenlik ve sıfır tolerans ihlalleri ✅ TAMAMLANDI (8/8, commit'ler `c7c117f` … `9b7f96a`)
| # | Madde | Paket | Efor |
|---|---|---|---|
| 1.1 | ✔ `summarizeSession` ham veriyi maskelemeden LLM'e gönderiyor → `ResilientLlmClient.summarizeSession` içinde `redactEvidenceBundle` + `redactText` | llm-adapters, prompts | S |
| 1.2 | ✔ Gateway allowlist boşken açık proxy → fail-closed; userinfo/query/fragment reddi; `redirect:'manual'`; `http` yalnızca açık dev bayrağıyla; IPv6/ondalık/hex IP engeli; CORS varsayılanı kapalı; `bodyLimit`; upstream timeout; `127.0.0.1` dinleme | gateway, jira-kit | M |
| 1.3 | ✔ Gateway çalışmıyor (`dev` ve Docker `CMD` çöküyor) → build adımı, çok aşamalı Dockerfile, `.dockerignore`, `/health` HEALTHCHECK, CI smoke testi | gateway | S |
| 1.4 | Wiki Markup / Markdown enjeksiyonu (`{code}`, `!img!`, `[~user]`, `h1.`, tablo `\|`) ve başlıkta satır sonu / 255+ karakter → `escapeWiki`, `{noformat}` içinde kaçış, Markdown'da uzun fence, başlık temizleme | jira-kit | M |
| 1.5 | Zip son kapı: tüm metinlere `redactText`, dosya adı benzersizleştirme, `..` reddi, MIME'a göre uzantı; ekran görüntüsünü her dışa aktarmada canvas'tan yeniden kodla (EXIF temizliği) | jira-kit, ui | M |
| 1.6 | Çift issue riski: oluşturmaya `qacp-<bundleId>` etiketi, hata/timeout'ta JQL ile kurtarma, `retryArtifacts` mevcut ek/linkleri atlasın, gateway `try/catch` + `status:'unknown'` | jira-kit, gateway | M |
| 1.7 | Hassas alan: tıklama etiketinde ham `innerText` okuma yasağı (contenteditable, textarea, ekrandaki değerler); `pin/otp` alt dizge yanlış pozitifleri; `passcode/ccv/token/ssn/...` eksikleri | extension | S |
| 1.8 | Şema doğrulaması çalışma zamanında yok (AGENTS.md §2): mesaj sınırlarında `safeParse`, `sender.id` kontrolü, `setBundle` öncesi parse, tercihler için Zod | extension, ui, core | M |

## Dalga 2 — Yakalama doğruluğu (çekirdek değer) ✅ TAMAMLANDI (6/6)
| # | Madde | Efor |
|---|---|---|
| 2.1 | Logcat: `threadtime`/`brief` biçimleri, seviye `E/F` harfinden, stack satırları, iOS crash frame'leri; gerçek fixture'lar | M |
| 2.2 | cURL: `$'...'`, `-b`, `-u`, `--json`, `--data-urlencode`, birleşik `-XPOST`, çoğul header; parse hatasında kullanıcıya mesaj | M |
| 2.3 | HAR: `null` girdi, base64 gövde, `_error`, `postData.params`, string status, gövde/hata sayısı kırpma, `crypto.randomUUID()` | M |
| 2.4 | Interceptor: `AbortError` atla, XHR `responseType` güvenli okuma, göreli URL'yi mutlaklaştır, içerik tabanlı GraphQL (batch dahil) | S |
| 2.5 | `team-config` yakalama ayarları (ring buffer, ignored domains) gerçekten uygulansın | S |
| 2.6 | `navigate` ve `submit` adımları, checkbox çifte kaydı, `tabUrl` güncelleme | S |

## Dalga 3 — Eklenti güvenilirliği ✅ TAMAMLANDI (4/4)
| # | Madde | Efor |
|---|---|---|
| 3.1 | `registerContentScripts` (`document_start`, `MAIN`) ile sayfa yüklenirken oluşan hataları da yakala | M |
| 3.2 | Host izni isteği + izin yokken `captureLimited` uyarısı (sessiz arıza yok) | M |
| 3.3 | Kalıcılık: yakalanan bulgu IndexedDB'ye, kısayolda `sidePanel.open`, açılışta son bulguyu geri yükle, kayıt başlatırken veri varsa onay | M |
| 3.4 | `storage.session` yazma yarışı: mesajları sıraya al, `PUSH_*` için `return false` | S |

## Dalga 4 — Tasarım ve UX ✅ TAMAMLANDI (9/9)
| # | Madde | Efor |
|---|---|---|
| 4.1 | "Kopyalandı" toast'ı `copyText` sonucuna bakmıyor → sonuca göre mesaj + butonda kalıcı geri bildirim | S |
| 4.2 | BlurModal: Escape, odak hapsi/geri verme, Pointer Events, canvas `aria-label`, `max-height`, hex renkleri token'a bağla (AGENTS.md §4.2 ihlali) | M |
| 4.3 | Ayarlar'daki team-config içe aktarma gerçek `<button>` olsun (klavye) | S |
| 4.4 | Sessiz hata yolları (kayıt başlamadı, yakalama null, dosya okunamadı/boş) için kısa Türkçe satır içi mesaj; toast için kalıcı `aria-live` kabı ve `role="alert"` hata alanı | M |
| 4.5 | Jira aktarım ekranı PAT yokken yalnızca "kopyala" göstersin; çift "Bulguya Dön" ve yinelenen "Blur Aç" kontrollerini kaldır | M |
| 4.6 | Üst çubukta "Kayıt açık" göstergesi + durdurma | S |
| 4.7 | Tek sözlük ("Bulgu"), "Zod/BugDraft/PII/JWT" jargonunu sadeleştir, `Ctrl+V / ⌘V` platforma göre | S |
| 4.8 | Erişilebilirlik: `aria-expanded` + açıklayıcı `aria-label` ("İncele"), stepper `<ol>`, kapalı Switch kontrastı ve 24px hedef, `fieldset/legend`, e2e'de işaretsiz durum | M |
| 4.9 | Maskeleme Switch'lerini kapatırken satır içi uyarı; Jira anahtarı team-config yoksa varsayılan kapalı; tema `prefers-color-scheme`, `prefers-reduced-motion`; boş ekranda tek satır 3 adım ipucu | S |

## Dalga 5 — LLM ve Jira derinliği ✅ TAMAMLANDI (6/6)
| # | Madde | Efor |
|---|---|---|
| 5.1 | LLM çıktı doğrulama: `evidenceRefs` ∩ gerçek ID, `redactionsApplied` rapordan ez, alanlara `redactText` ve `.max()`, özet için `json-guard` | M |
| 5.2 | Sağlayıcı başına `AbortSignal.timeout`, kullanıcı iptali, 429/5xx için 1-2 deneme, kesilmiş çıktıyı açık hata yap, görsel bayt sınırı, yapısal kırpma | M |
| 5.3 | createmeta: issuetype sayfalama, eşleşmezse sessiz `values[0]` yerine hata/seçim, `hasDefaultValue`, bilinmeyen şema tipi "desteklenmiyor" | M |
| 5.4 | Jira Cloud: e-posta zorunlu (Basic), ADF/uygun description biçimi, en az bir sahte-fetch testi | M |
| 5.5 | Eval: "kötü LLM" fixture'ları, gate'leri zip/Jira payload/özet çıktısına genişlet, promptfoo'yu üretim prompt'una bağla | M |
| 5.6 | Prompt delimiter regex (`/<\s*\/?\s*UNTRUSTED_EVIDENCE[^>]*>/gi`, sıfır genişlikli karakter), BYO-Chat'e `redactText` ve ilk dengeli JSON'u çıkarma | S |

## Dalga 6 — Tasarım altyapısı ve UI cilası ✅ TAMAMLANDI
Kaynak: UI analiz ajanı (36 ekran görüntüsü, 420/1280 × Light/Dark) + araç/skill araştırma ajanı. Bulgular bağımsız doğrulandı (font, footer, toast, token değerleri, Storybook referansları).

**Yapıldı ✅**
| Madde | Sonuç |
| :--- | :--- |
| Font | `tokens.css` Inter/JetBrains Mono adını yazıyordu (sonra Inter yerine IBM Plex Sans geçti, Dalga 7) ama hiçbiri yüklenmiyordu. Self-host (OFL-1.1), yalnızca latin + latin-ext; web ve eklentide e2e ile doğrulandı |
| Bileşen test altyapısı | happy-dom + Testing Library (jest-dom 6). jsdom reddedildi: alt bağımlılığı `lru-cache` BlueOak-1.0.0 (izinli liste dışı) |
| Bundle bütçesi | Side Panel JS/CSS/font bütçesi build'i düşürür; negatif durum doğrulandı (Dalga 6 anı: JS 452.6/560 KB, CSS 22.2/30 KB, font 188.9/240 KB; güncel değerler Dalga 7 tablosunda) |
| Jira footer / toast / hedefler | Footer 1+1 eylem; toast footer üstünde; link, seg ve stepper ≥ 32px; ölçüm tabanlı e2e |
| Tipografi ölçeği | 6 kademe (Dalga 6 anı; sonradan `--fs-2xl` eklendi, güncel 7), 35 CSS + 10 inline boyut taşındı; tasarım lint testi |
| Koyu tema | `--text-muted` artık `--text-secondary`'den ayrı (≥ 4.5:1) |
| Stepper | Tamamlanan adım ekran okuyucuya "(tamamlandı)" der |
| Marka kimliği ("Teknik Çalışma Tezgâhı") | Üst çubukta özel geometrik SVG mühür + ince monospace `tezgâh` damgası; ilk açılışta kesik çizgili `KANIT TEZGÂHI · YEREL` bırakma çerçevesi |
| 1280px masaüstü düzeni | İki kolonlu ilk açılış (`qc-onboarding-main` + `qc-onboarding-aside`), zenginleştirilmiş canlı Paket Özeti ve üst bar / stepper / ana başlık ortak sol ray hizası (`--container-max`, ölçüm e2e ile doğrulandı) |
| Ortak `StateView` & `HelpTip` bileşenleri | Boş / yükleniyor (skeleton + `prefers-reduced-motion`) / hata durumları için `StateView`; banner yığını yerine klavye/Escape/dış-tıklama destekli `?` ipucu `HelpTip` (`AGENTS.md §4.3`) |
| Token derinliği & çift odak halkası | `--space-1..8`, `--dur-fast/base/ease` (≤ 200ms), `--z-bar/tooltip/modal/toast` (ham sayısal `z-index` yasaklandı) ve `--focus-ring-gap` çift halkalı odak (`design-tokens.test.ts` + koyu tema ≥ 7:1 kontrast e2e) |
| Tam satır tıklanabilir checkbox | Adım 1 kanıt satırları tam yüzeyden seçilebilir; içindeki `İncele` / `Blur Aç` / `+ Dosya Ekle` butonlarına dokunmaz |
| Bileşen testi kapsamı | `BlurModal`, `SettingsView`, `JiraExportView`, `DynamicFieldInput` (yinelenen `role="group"` erişilebilirlik hatası yakalanıp giderildi), `AppShell`, `StateView`, `HelpTip` + `design-tokens` lint'i (11 dosya, 78 test) |
| Proje skill'leri & `CLAUDE.md` | `qa-copilot-design` §4–12 güncellendi; `qa-copilot-security-redaction`, `qa-copilot-release-verify` ve tek-kaynak `CLAUDE.md` köprüsü eklendi |

**Karar: Storybook** şimdilik eklenmedi (planda "Sonra"). Gerekçe: bileşen testi daha acil, 11.0.2 bir gün önce çıkmıştı ve React 19/Vite 6 uyumu ile lisans ağacı doğrulanamadı. **Piksel görsel regresyon** da bilinçli olarak yok: baseline işletim sistemine özgü; ölçüm tabanlı testler tercih edildi.

### Dalga 6 sonrası bilinen sınırlar
- Çift halkalı odak görünürlüğü hem açık hem koyu temada sayısal kontrast (≥ 7:1) ve `design-tokens.test.ts` ile doğrulandı; gerçek monitör/tarayıcı üzerinde insan gözüyle son kontrol pilot öncesinde yapılabilir.

### Dalga 5 sonrası bilinen sınırlar
- 5.2: Sağlayıcı zaman aşımı (`AbortSignal.timeout`), kullanıcı iptali, 429/5xx yeniden deneme ve kesilmiş çıktı (`length`/`max_tokens`/`MAX_TOKENS`) kontrolleri tüm 6 HTTP sağlayıcıda mock-fetch ile doğrulandı; canlı bulut API anahtarlarıyla ağ testi CI dışında isteğe bağlıdır.
- 5.4: Jira Cloud REST API v3 (`/rest/api/3/...`, Basic Auth, ADF v1 description, proje kapsamlı `/search/jql` + `/search` fallback) kapsamlı mock-fetch ve ADF ağaç doğrulayıcıyla test edildi; gerçek Atlassian Cloud tenant'ı üzerinde canlı deneme henüz yapılmadı.
- 5.5: `evals/promptfooconfig.yaml` gerçek üretim prompt hattına (`evals/promptfoo-prompt.mjs`) bağlandı ve doğrudan Node + Vitest ile doğrulandı; canlı çoklu bulut kıyaslaması (`npx promptfoo eval`) için kurumsal API anahtarları gereklidir.
- Karar #1: `vertex-ai` ve `aws-bedrock` tarayıcı ayarlarından gizlendi (eski kayıtta seçili kalmışsa satır içi uyarı gösterilir); adaptör kodu gelecekteki Gateway kullanımı için `packages/llm-adapters` içinde korunur.

### Dalga 3 sonrası bilinen sınırlar
- 3.1: `registerContentScripts` (document_start) bilinçli olarak SEÇİLMEDİ: betikleri her sekmeye ve tarayıcı yeniden başlatmalarına kalıcı enjekte eder (fetch/console her sekmede sarmalanır). Onun yerine kayıtlı sekmeye `status=loading` anında `injectImmediately` ile enjekte edilir. Bu, sayfa betiklerinden ÖNCE çalışmayı garanti etmez; gerçek sayfada zamanlama doğrulanmadı. Kesin çözüm: document_start kaydı + sekme başına bayrak (kayıtlı olmayan sekmede betik pasif).
- 3.2: İzin istemi `https://*/*` genişliğinde (kayıt sırasında başka origin'e geçince çalışması için). Gerçek bir izin penceresi e2e'de denenemedi (headless).
- 3.3: Yalnızca SON bulgu saklanır (geçmiş listesi yok); kota/IndexedDB hatası sessizce yutulur (bulgu yine panele gider).
- 3.4: Her olay tüm oturumu yeniden yazar ve yayınlar (yazma amplifikasyonu azaltılmadı).
- `Alt+Shift+B` ile paneli açma (`sidePanel.open`) gerçek tarayıcıda denenmedi; yalnızca kod yolu ve e2e'deki panel yakalaması test edildi.

### Dalga 2 sonrası bilinen sınırlar
- 2.1: ~~Logcat'te `W` satırları elenir; birden çok iOS crash test edilmedi.~~ Giderildi (Dalga 10): hata belirtisi taşıyan `W` satırı (timeout, failed, `*Exception`, denied…) `warn` düzeyinde yakalanır, sıradan `W` ("Skipped 31 frames") elenir; aynı dosyadaki iki iOS crash raporu iki ayrı hata üretir (testle kanıtlandı). Kalan: `W` anahtar kelime listesi sezgiseldir, yanlış pozitif/negatif görülürse `WARN_SIGNAL_RE` ayarlanır.
- 2.2: Windows `cmd` biçimli ("Copy as cURL (cmd)", `^` kaçışlı) komutlar desteklenmiyor; `-d @dosya` okunamaz, yalnızca uyarı verir.
- 2.3: HAR varsayılan sınırları 100 hata / 50.000 karakter gövde; `FileReader.readAsText` büyük dosyada ana iş parçacığını hâlâ tıkayabilir (Worker'a alınmadı). **Güncelleme:** ölçüldü, CPU sorun değil (77 MB ≈ 75 ms); asıl risk bellekti ve 100 MB üst sınırıyla kapatıldı (Dalga 10).
- 2.4: `console.warn` ve iframe içi olaylar yakalanmıyor; `content.js`/`page-interceptor.js` için 30 KB build bekçisi eklendi.
- 2.5: Eklenti ayarları panel açılana kadar eşzamanlanmaz (ilk kez team-config içe aktarmadan önce varsayılanlar geçerli).
- 2.6: SPA gezintisi `history` sarmalayıcısı sayfa betiği tarafından geçersiz kılınabilir; `storage.session` okuma-yazma yarışı Dalga 3.4'te giderilecek (tabUrl güncellemesi yazıcı sayısını artırdı).

### Dalga 1 sonrası bilinen sınırlar
- 1.2: DNS rebinding korunmuyor (allowlist'teki host güvenilir sayılır); gateway kimlik doğrulaması yok, yalnızca `127.0.0.1` dinleme.
- 1.3: Dockerfile yerelde derlenemedi (Docker kurulu değil); CI'daki `docker build` adımı ilk doğrulama olacak.
- 1.6: Jira indeks gecikmesi nedeniyle JQL kurtarması hemen sonra oluşmuş kaydı kaçırabilir; o durumda `failed` yerine `unknown` dönmesi için ek bekleme eklenebilir.
- 1.7: ~~Shadow DOM içindeki `change` olayı yakalanmıyor.~~ Giderildi (Dalga 10): composed olan `input` + `focusout` ile açık shadow root içindeki alan tek adım olarak kaydedilir (değer okunmaz; hassas alan yine engellenir); gerçek Chromium'da derlenmiş `content.js` ile doğrulandı. Kalan: **kapalı** (`mode: 'closed'`) shadow root içindeki alanlar ve iframe içi etkileşim kapsam dışı.
- 1.8: Gateway yanıtları (`JIRA_TEST_CONNECTION` vb.) ve `GET_SESSION_STATE` yanıtları hâlâ Zod'suz; kapanmamış tırnaklı değer sızıntısı ve köprülerdeki `[400,502]` testsizliği giderildi (ortak `interpretGatewayResponse`).

## Alınan kararlar
1. **Vertex AI / Bedrock:** arayüzde gizlendi (Dalga 5 ✅; adaptör kodu Gateway için korunur).
2. **Gateway kimlik doğrulama:** yalnızca `127.0.0.1` dinleme; paylaşımlı token yok.
3. **Stepper:** "Kontrol Et" atlanabilir kalır; yalnızca erişilebilirlik düzeltilir (4.8).
4. **Jira anahtarı:** ilk açılışta varsayılan kapalı (4.9).
5. **Marka kimliği:** "Teknik Çalışma Tezgâhı" (Dalga 6 ✅) → ardından **B yönü "İz" tasarım dili** (petrol yeşili tek vurgu + IBM Plex Sans + nokta ızgara + olay izi, Dalga 7 ✅).
6. **Eklenti UX Benchmark sınırları (Dalga 8):** Sayfaya yüzer araç çubuğu (SUT DOM kirliliği/CSP), 10+ araçlı çizim/tldraw, çok renkli rozet yığını, ağır animasyon ve sürekli arka plan video kaydı bilinçli olarak **reddedildi** (bkz. `docs/07-eklenti-ux-benchmark-ve-tasarim.md`).

## Önerilen sıra ve iş bölümü
Dalga 1 → 2 → 3 → 4 → 5. Paket bazlı ayrım (çakışma yok): Claude Code: Dalga 1 (llm-adapters, gateway, jira-kit) ve Dalga 2 (core). Antigravity: Dalga 4 (packages/ui). Eklenti işleri (1.7, 1.8, 3.x) sırayla, tek ajan.

## Dalga 7 — "İz" tasarım dili (B yönü) ✅ TAMAMLANDI

Kullanıcı kararı: tasarım dilini yeniden kurmak (öğrenci projesi izlenimi, kendine has kimlik, hizalama ve ölçek, ürünün ne yaptığını hissettirmek).

| Kalem | Sonuç |
|---|---|
| Yön seçimi | 3 statik prototip (Karartma, İz, Dosya) aynı gerçek içerikle çizildi; kullanıcı B (İz) dedi |
| Temel | Petrol vurgu paleti (açık ≥ 4.97:1, koyu ≥ 9.5:1), IBM Plex Sans, doku token'ları; `AGENTS.md` §4.2 "tek vurgu rengi" olarak güncellendi |
| Üst çubuk + stepper | Vektör marka mührü, çizgi üstünde noktalı stepper, `LiveBadge` (nabız, gerçek geçen süre, durdurma) |
| Canlı kayıt ekranı | `LiveSessionPanel`: durum, sayaç, sekme, tek birincil eylem |
| Bulgu kaydı | `EvidenceCard` (gerçek görsel + "Alan gizle"), `TimelineView` (maskelenmiş paketten `buildTimeline`), `ViewTabs` |
| Kalan ekranlar | İlk açılış, adım 1/2, paket özeti, Ayarlar, Jira, BlurModal yeni paleti/dili miras aldı; büyük harfli etiketler kaldırıldı (lint ile korunuyor) |
| Testler | UI 118 birim testi; ölçüm e2e: üst çubuk, canlı panel, bulgu kaydı, **tüm ekranlar taraması** (360–1280px). Her ölçüm testi mutasyonla doğrulandı |
| Bundle | JS 459.7/560 KB, CSS 30.9/**36** KB (30'dan yükseltildi: yeni tasarım sistemi), font 132/240 KB |

**Bilinen sınırlar**
- Canlı olay akışı (kayıt sırasında son adımlar) yok: `LiveSessionSnapshot` yalnızca sayaç taşıyor; eklenti sözleşmesi değişikliği gerektirir.
- Gerçek Chrome'da izin penceresi, `Alt+Shift+B`, yenilemede kayıt devamı hâlâ elle doğrulanmalı.
- Örnek ekran görüntüsünün kendi içindeki yazı (TCKN vb.) görsel gizleme yapılana kadar okunur; kanıt kartı bunu "gizlenen alan yok" ve "Alan gizle" ile açıkça gösteriyor.
- Görsel son kontrol pilot öncesi insan gözüyle yapılmalı (ekran görüntüleri otomatik taramadan farklı bir sinyal).

---

## Dalga 8 — Eklenti UX & Etkileşim Derinliği (Benchmark Analizinden) ✅ TAMAMLANDI (4/4)

Kaynak: Paralel iki araştırma ajanı (`Jam.dev`, `Tango`, `Requestly`, `axe DevTools`, `1Password`, `Raindrop.io`, `Loom` benchmark'ı + Dalga 7 kod tabanı denetimi). Tam teknik sözleşme ve Al/Uyarla/Reddet matrisi: [`docs/07-eklenti-ux-benchmark-ve-tasarim.md`](07-eklenti-ux-benchmark-ve-tasarim.md).

**Kısıtlar:** 0 yeni npm bağımlılığı · mevcut Side Panel bütçesi sabit (**JS ≤ 560 KB**, **CSS ≤ 36 KB**, **Enjekte ≤ 30 KB**) · 0 yeni manifest izni.

| # | Madde | Paket / Sahip | Durum |
| :--- | :--- | :--- | :---: |
| **8.1** | **320px alt sınır dayanıklılığı (WCAG 1.4.10 Reflow) + CSS tekilleştirme:** 320px üst bar (kayıt+bulgu), Adım 3 & PAT bağlı Jira footer (320px/360px dahil), 4'lü `ViewTabs`, `.qc-thumb-row`, `.qc-row-head`/`.qc-pill`, BYO-Chat, `SettingsView` başlığı, klavye erişimli kaydırılabilir `<pre tabIndex={0}>` + çift `@keyframes qc-pulse`/yinelenen CSS temizliği + E2E taraması `320–1280px` | `packages/ui`, `apps/web/e2e` (Antigravity) | ✅ **TAMAM** |
| **8.2** | **`BlurModal` 2-araçlı görsel düzenleyici:** `Gizle` (varsayılan blur) + `Vurgula` (çift halolu `--status-danger` kutu) + `Ctrl/⌘+Z` geri al + `blurredAreasCount` ≠ `highlightedAreasCount` güvenlik ayrımı + yeniden açılışta kümülatif gizleme sayısı düzeltmesi | `packages/ui` (Antigravity) | ✅ **TAMAM** |
| **8.3** | **Maskelenmiş kanıt inceleyici, Adım 2 kategori özeti & Adım 3 teknik JSON:** Adım 1'de ham `bundle` yerine **maskelenmiş** ağ/konsol açılır detayı (`durationMs`, başlık/gövde, tek tık maskelenmiş `Kopyala`, `×N` gruplama) + `.qc-detail-panel` checkbox tıklama koruması + adım eylem etiketi/silme + Adım 2 `byCategory` filtresi & görsel gizleme durumu + Adım 3 `TimelineView` "Tümünü göster" & katlanabilir teknik JSON | `packages/ui` (Antigravity) | ✅ **TAMAM** |
| **8.4** | **Eklenti aktif sekme bağlamı & native toolbar rozeti:** `background.ts` içinde `tabs.onActivated`/`tabs.onRemoved` (kapanan sekmede `getActiveTab()` karışımını engelle!), `LiveSessionSnapshot.tabContext`, `FOCUS_RECORDED_TAB` ("Sekmeye dön"), `chrome.action.setBadgeText`, arka plan uyarısının Adım 1'de korunması, platforma duyarlı kısayol (`⌥⇧B`/`Alt+Shift+B`) ve Ayarlar kısayol özeti | `apps/extension`, `packages/ui` köprüsü (Claude Code + Antigravity) | ✅ **TAMAM** |

### 8.1–8.3 uygulama notu (tamamlandı)
- **8.1 (320px Reflow + CSS tekilleştirme):** Çift `@keyframes qc-pulse`, yinelenen `.qc-dropzone`/`.qc-seg button` blokları temizlendi; `@media (max-width: 359px)` CSS kaskadının en sonuna alınarak 320px'te `ViewTabs`, header, stepper, footer ve PAT bağlı Jira footer'ı (ikon çökme + tek satır) korundu. Kaydırılabilir tüm `<pre className="qc-code">` bloklarına WCAG 2.1.1 klavye erişimi (`tabIndex={0}`) eklendi. Web E2E `30/30` (320–1280px tüm ekranlar + 320/360px PAT bağlı Jira footer + WCAG 2.1 AA Light/Dark) yeşil.
- **8.2 (`BlurModal` Gizle + Vurgula):** Varsayılan `Gizle` (kalıcı pikselizasyon) yanında çift halkalı yüksek kontrastlı `Vurgula` aracı (sıfır sabit hex, `--status-danger` + `--focus-ring-gap`) ve `Ctrl/⌘+Z` geri alma eklendi. `onSave`'in 2. parametresi yalnızca `blur` sayısını döner, `AppShell` yeniden açılışta `blurredAreasCount`'ı kümülatif toplar.
- **8.3 (Maskelenmiş Kanıt İnceleyici + Adım 2/3):** Adım 1 `NetworkErrorInspector` her zaman `redactEvidenceBundle` çıktısını tüketir (hata kategorisi işaretsizken bile ham PII göstermez/kopyalamaz), `×N` gruplar ve `.qc-detail-panel` içi tıklamalar satır checkbox'ını değiştirmez. `StepTimelineList` tek adım çıkarma destekler. Adım 2'de `byCategory` tıklanabilir filtre çipleri ve görsel gizleme durumu; Adım 3'te `TimelineView` "Tümünü göster / Daha az göster" ve varsayılan katlı "Teknik kanıt özeti (JSON)" eklendi.
- **Bundle & Kapılar:** Side Panel `JS 474.6/560 KB`, `CSS 34.9/36 KB`, `font 132.3/240 KB`; UI `146` birim/bileşen testi, Web E2E `30/30`, MV3 Eklenti E2E `3/3`, Gateway smoke OK, `154` paket `0` lisans ihlali, `0` gitleaks bulgusu.

### 8.4 uygulama notu (tamamlandı)
- **Hata düzeltmesi:** kayıtlı sekme kapanınca yakalama aktif sekmeye düşmüyordu; artık `resolveCaptureTab` ile kanıt yalnızca kayıtlı sekmeye aittir (kapalıysa ekran görüntüsü yok, son bilinen adres korunur). Gerçek Chromium e2e: eski kodda pakete diğer sekmenin adresi yazılıyordu, test bunu yakalıyor.
- **Sekme bağlamı:** `LiveSessionSnapshot.tabContext` (`active`/`background`/`closed`), `tabs.onActivated` ve `tabs.onRemoved`; panel tek satır ipucu + "Sekmeye dön" (`FOCUS_RECORDED_TAB`, yalnızca panel). Kapanış kalıcıdır ve eski "yakalama sınırlı" nedenini temizler.
- **Araç çubuğu rozeti:** kayıtta `●`, hata varsa sayı (99+), durunca boş. `chrome.action` ek izin istemez, sayfaya hiçbir şey enjekte edilmez.
- **Kısayol:** `⌥⇧B` / `Alt+Shift+B` platforma göre; Ayarlar'da (yalnızca eklenti) özet ve değiştirme yolu. Yakalama sonrası ekran görüntüsü sorunu Adım 1'de satır içi kalır.
- **Doğrulanmayan:** `tabs.get(...).active` değerinin izin verilmemiş gerçek bir http sitesinde de güvenilir olduğu yalnızca Chrome belgesine dayanıyor; e2e eklenti sayfalarıyla yapıldı. Gerçek Chrome'da elle doğrulanmalı.

---

## Dalga 9 — Canlı LLM Sağlayıcıları & Keşif Oturumu Özeti (`SessionReport`) UI Entegrasyonu ✅ TAMAMLANDI

| Bileşen | Uygulanan Sözleşme |
| :--- | :--- |
| **`packages/llm-adapters/src/factory.ts`** | Tek ortak `createLlmProvider` fabrikası (Ollama anahtarsız; OpenAI/GitHub Models/Anthropic/Azure/Gemini/OpenAI-uyumlu oturum anahtarıyla; `<kaynak>` yer tutucu ve `http/https` dışı protokol reddi; Vertex/Bedrock Gateway uyarısı) |
| **`packages/ui/src/host-bridge.ts` & `llm-runtime.ts`** | İsteğe bağlı `HostBridge.llm` sözleşmesi + React'sız/izomorfik `@qa-copilot/ui/llm-runtime` yürütücüsü (`ResilientLlmClient` yerel maskeleme, şema doğrulama, iptal ve Mock yedekleme) |
| **`apps/web` & `apps/extension`** | Web: oturumluk LLM API anahtarı yalnızca RAM closure'ında. Eklenti: uçucu `chrome.storage.session` + yalnızca Side Panel beyaz listeli `LLM_*` mesajları (`message-guard.ts`) + Service Worker içinde gerçek `AbortController` iptali + isteğe bağlı origin izni |
| **`SettingsView` & `AppShell` + `SessionSummaryCard`** | Ayarlar'da API anahtarı gerektiren sağlayıcılar için oturumluk parola alanı; Adım 3'te canlı `AI ile Geliştir` (`StateView` + `İptal` + sakin yedekleme notu + `Yerel taslağa dön`) ve varsayılan katlı `Keşif oturumu özeti` (`SessionReport` + Markdown kopyalama) |
| **Bundle & Testler** | Side Panel `JS 489.8/560 KB`, `CSS 34.9/36 KB` (+0 bayt CSS!), `font 132.3/240 KB`; UI `156`, LLM adaptörleri `34`, Web E2E `30/30` (`320–1280px`), MV3 Eklenti E2E `3/3`, Gateway smoke OK, `154` paket `0` lisans ihlali, `0` gitleaks bulgusu |

### Güvenlik düzeltmesi: ekran görüntüsü rızası ve LLM uç nokta kuralı
- **Bulgu (Dalga 5 kodu, canlı köprüyle erişilebilir oldu):** `buildBugDraftPrompt` en fazla 3 ekran görüntüsünü, gizlenip gizlenmediğine bakmadan vision isteğine ekliyordu; görseldeki TCKN/kart/e-posta bulut LLM'e okunur gidebilirdi.
- **Düzeltme:** `includeScreenshots` (varsayılan `false`) istem kurucudan UI'a kadar taşınır; UI'da açık onay kutusu ve "gizlenen alan yok" uyarısı. Düz `http` yalnızca loopback; kimlik bilgili adres reddedilir; izin penceresi aynı kuralla açılır.
- **Ek kenar durum sertleştirmesi:** Yeni görsel yükleme/yapıştırma, sağlayıcı/adres değişimi ve her tamamlanan istek sonrasında rıza kutusu otomatik sıfırlanır; API anahtarı yokken onay kutusu gizlenir; birden fazla görsel ekinde tüm görsellerin gizleme durumu kontrol edilir. `fetchWithResilience` varsayılan `redirect: 'error'` ile özel API anahtarı başlıklarının (`api-key`, `x-api-key`, `x-goog-api-key`) yönlendirmeyle sızmasını engeller. MV3 eklenti `optional_host_permissions` içine `http://127.0.0.1/*` eklendi ve `toChromeOriginPattern` port numarasını düşürerek geçerli Chrome eşleşme deseni üretir.
- **Doğrulama:** 4 katmanda birim/bileşen testleri + `320px`/`420px` Light & Dark canlı LLM görsel rızası WCAG 2.1 AA E2E testi.
- **Sınır:** Görseldeki piksel metni otomatik tespit edilemez (OCR yok); koruma kullanıcının rızasına ve "Alan gizle" akışına dayanır.

---

## Dalga 10 — Yakalama doğruluğu (bilinen sınırların giderilmesi) 🚧 DEVAM EDİYOR

| Madde | Sonuç |
| :--- | :--- |
| Logcat `W` uyarıları | Hata belirtisi taşıyan `W` satırı `warn` olarak yakalanır; sıradan `W` ve I/D/V satırları hâlâ elenir. UI bildirimi hata/uyarı sayısını ayırır |
| Birden çok iOS crash | Davranış zaten doğruydu; iki raporlu fixture + negatif (çökmeyen thread) testleri eklendi |
| Shadow DOM alan değişikliği | `shadow-input.ts` izleyicisi + `content.ts` `input`/`focusout` yolu; birim test + gerçek Chromium doğrulaması + eski kodla mutasyon karşılaştırması |
| Üst çubuk eylem boyutu | Yan panelde (<560px) Yeni Kayıt / Kılavuz / Ayarlar 32px ve ikonlar fiilen ~10–18px çiziliyordu: `.qc-btn-sm` yan dolgusu `padding: 0`ı eziyor, flex ikonu eziyordu. Hedef 40px (`--header-btn`), ikon 20px; 320px'te 32px. Ölçüm e2e 5 genişlikte; eski CSS'te 5/5 kırmızı, yenide yeşil. CSS 37,99/38 KB (bütçe yükseltilmedi) |
| AI yanıt sözleşmesi (denetim bulgusu 1+2) | **Bulgu:** gerçek sağlayıcı istemlerinde JSON alan adları/enum'lar yoktu (bug taslağında 10/10, oturum özetinde 6/6 alan eksik; yalnızca BYO-Chat'te vardı) ve doğrulama modelin bilemeyeceği alanları (`redactionsApplied`, `bugsCapturedCount`) zorunlu tutuyordu; gerçek modelde taslak şemada düşüp sessizce Mock'a dönebiliyordu. **Düzeltme:** tek kaynaklı `contract.ts` (alanlar `Record<keyof Şema,…>` ile derleme zamanında şemaya bağlı, enum'lar şemadan okunur) sistem istemine eklendi, BYO-Chat aynı kaynağı kullanır (`PROMPT_VERSION` 1.1.0); `output-normalize.ts` ile şema öncesi tolerans (büyük/küçük harf, eş anlamlı, metin→dizi, eksik sayaç) — **içerik uydurmaz**: bilinmeyen önem derecesi, eksik başlık/adım yine reddedilir. Model teknik kanıtı yazmaz; yerel deterministik özet eklenir, `bugsCapturedCount` paket sayısından gelir. Testler: drift bekçisi, tolerans pozitif/negatif, uçtan uca, `bad-llm-07` eval fixture'ı (mutasyonla doğrulandı) |
| AI hata şeffaflığı + bağlantı testi (denetim bulgusu 3+4+6) | **Bulgu:** her hata "openai HTTP 401" metnine iniyor, UI hepsini "AI yanıt vermedi" diye gösteriyordu; yanlış anahtar/model ile geçici kesinti ayırt edilemiyor, 401/404 sessizce Mock'a düşüyordu; `healthCheck` yalnızca "alan dolu mu" bakıyordu; `LLM_*` mesajları Zod'suzdu. **Düzeltme:** `errors.ts` (`LlmHttpError`, `classifyLlmError`, Türkçe `describeLlmFailure`, `throwIfNotOk` — gövde tek satır/≤200/anahtar+PII maskeli, 401/403'te gövde yok); kalıcı hata (auth/not-found/config) `LlmUserFacingError` ile açık, geçici hata Mock yedeği + `fallbackKind`/`fallbackMessage`; AppShell ve oturum özeti nedeni gösterir. `testLlmConnection` (4 HTTP sağlayıcıda `ping()`: küçük, kanıtsız, JSON-modsuz, yeniden denemesiz) + Ayarlar "Bağlantıyı Test Et" (web/eklenti köprüsü, eklentide `LLM_TEST_CONNECTION` + `LlmTestConnectionRequestSchema` `.strict()`). Vertex/Bedrock gateway tabanlı: `ping` yok, `healthCheck`'e düşer. CSS bütçesi değişmedi (37,99/38 KB), JS 520,9/560 KB |
| AI zaman aşımı ayarı (denetim bulgusu 5) | **Bulgu:** süre 30 sn'ye sabitti; yerel model (Ollama/LM Studio) ilk istekte yüklenirken aşılıyor, kullanıcı her seferinde Mock'a düşüyor ve değiştiremiyordu. **Düzeltme:** `timeouts.ts` tek kaynak (`resolveLlmTimeoutMs`): bulut 30 sn, yerel (ollama ya da loopback adres) 120 sn, kullanıcı değeri 5–600 sn'ye kıstırılır; geçersiz/0 = otomatik. `llmTimeoutSec` tercihi (`sanitizePreferences` aralığı doğrular), Ayarlar'da "Zaman aşımı (sn)" alanı (yazarken geçerli değer anında, aralık dışı odak çıkınca kıstırılır), taslak/özet/bağlantı testine `timeoutMs` olarak taşınır (`LlmTestConnectionRequestSchema` aralığı da sınırlar). Yeniden deneme ayarı bilinçli eklenmedi: yalnızca 429/5xx denenir, zaman aşımı denenmez. Ekip ayar dosyasına yazılmaz (yerel UX tercihi). CSS 37,99/38 KB, JS 522,5/560 KB |
| Canlı Gemini doğrulaması (denetim bulgusu 7) | Gerçek bir Google AI Studio anahtarı ve örnek paketle doğrulandı. **Sonuç:** bağlantı testi, oturum özeti ve taslak üretimi çalıştı; model sözleşmedeki 13 alanın tamamını birebir döndürdü (eksik/fazla alan yok, `evidenceRefs` gerçek ID'ler, e-posta maskelendi, yedeğe düşülmedi); yanlış anahtar → `auth`, anahtar sızmadı; yanlış model → `not-found`. **Bulgu:** `gemini-2.5-flash` yeni anahtarlara "artık yeni kullanıcılara açık değil" (404) döndürüyordu, yani Gemini API önayarı yeni kullanıcıda hiç çalışmıyordu. **Düzeltme:** `DEFAULT_GEMINI_API_MODEL = gemini-3.5-flash-lite` (tek sabit; önayar, fabrika ve sağlayıcı kullanır), 404 mesajı sağlayıcının ayrıntısını da gösterir. Gözlem: taslak ~17 sn, ping 1–7 sn; bazı modeller 15 sn'de zaman aşımına uğradı (`gemini-flash-latest`, `gemini-3.1-flash-lite`). **Doğrulanmadı:** Vertex AI önayarı hâlâ `gemini-2.5-flash` (ayrı katalog, kurumsal hesapla denenmeli); OpenAI/Anthropic/Azure/Ollama canlı denenmedi; Gemini'de yalnızca düz-metin JSON modu görüldü. **Süreç dersi:** `pnpm -s typecheck` hataları gizliyordu; önceki iki commit'te `llm-adapters` export çakışması ve test sahte köprülerinde eksik `testConnection` tür hataları vardı, burada düzeltildi ve kapı kuralına not düşüldü |
| `AppShell.tsx` bölünmesi — Aşama 1 (JSX) | **Bulgu:** tek dosya 2489 satırdı (≈900 satır durum/işleyici + ≈1460 satır JSX, 64 hook); her ekran değişikliği aynı dosyada çakışıyordu. **Ölçüm:** her JSX bölgesinin bileşen kapsamına bağımlılığı sayıldı (adım çubuğu 5, adım 2 → 9, özet paneli 8, alt çubuk 10, modal 9, başlık 14, adım 1 → 25, adım 3 → 46). **Düzeltme:** davranış değişmeden, yalnızca sunumsal bileşenler çıkarıldı: `AppHeader`, `FlowStepper`, `OnboardingView`, `CaptureStep` (adım 1), `PrivacyReviewStep` (adım 2), `ByoChatPanel`, `AiAssistPanel`, `DraftReportBody` (adım 3 parçaları), `BundleSummaryAside`, `FlowFooter`, `BlurTargetModal`; ortak türler `flow-types.ts`te. Koşullar (hangi ekranın görüneceği) ve tüm durum/işleyiciler `AppShell`de kaldı; bileşenler yalnızca prop alır. **AppShell 2489 → 1399 satır.** **Kanıt:** refaktör öncesi özgün koddan 21 durumun (açılış, adım 1/2/3, sekmeler, ton, AI sağlayıcıları, anahtar yok, BYO-Chat, rıza + blur modalı, kılavuz, ayarlar, Jira, eklenti canlı kayıt) `document.body.innerHTML` çıktısı alınıp her adımdan sonra karşılaştırıldı: 21/21 birebir aynı; mevcut 29 AppShell testi + 54 e2e + eklenti bütçesi yeşil. JS +3,7 KB (526/560 KB), CSS değişmedi |
| `AppShell.tsx` bölünmesi — Aşama 2 (kancalar) | **Düzeltme:** davranış değişmeden iki kanca çıkarıldı. `hooks/useLiveSession.ts`: canlı oturum/ekran görüntüsü durumu, bekleyen paketi geri yükleme + kalıcılaştırma, eklenti abonelikleri (`BUG_CAPTURED`, ekran görüntüsü), başlat/durdur/yakala/kaldır işleyicileri ve `lastAppliedCaptureIdRef` / `lastAppliedShotIdRef` / `skipNextPersistRef` yarış korumaları (efekt sırası korundu: geri yükle → kalıcılaştır → abonelik). `hooks/useAiDraft.ts`: iptal edilebilir AI isteği, ekran görüntüsü rızası (istek sonrası + görsel/sağlayıcı/adres değişince sıfırlanır), bekleyen isteği "Yeni Kayıt"/kaldırmada iptal. Kanca bağımlılıkları açık bir argüman nesnesidir; `resetDraftOverrides` `AppShell`de kalır (çok sayıda ekran durumunu sıfırladığı için). **AppShell 1399 → 1099 satır.** **Kanıt:** özgün koddan 21 durumun DOM çıktısı 3 kez tekrarlanabilir olduğu doğrulanıp her kancadan sonra karşılaştırıldı: 21/21 birebir aynı; geçici düzenek silindi. **Mutasyon kontrolü açığı bulundu ve kapatıldı:** yinelenen yakalama koruması, geri yüklemede `skipNextPersistRef`, "Yeni Kayıt"ta ve kaldırmada AI iptali bozulduğunda mevcut testler yeşil kalıyordu; 3 yeni test + 1 güçlendirilmiş test eklendi (çift yakalama artık `getSessionState` çağrı sayısıyla, geri yükleme `savePendingBundle` çağrılmamasıyla kanıtlanır) ve her mutasyonda kırmızıya döndüğü görüldü. Kalan: yeni AI isteğinin öncekini iptal etmesi arayüzden tetiklenemez (düğme "İptal"e dönüşür), savunma amaçlı korundu, testsiz. Kapılar: typecheck 0, 8 paket testi yeşil (UI 219), eval, lisans, gizli anahtar taraması, derleme, e2e web 50 + eklenti 4. JS 527,5/560 KB (+1,4 KB), CSS 37988/38000 |
| Teknik borç turu (ölç, sonra karar ver) | **Yöntem:** dört borç da önce ölçüldü; yalnızca ölçümün haklı çıkardığı değişiklik yapıldı. **Windows cmd cURL:** Chrome/Edge/Firefox "Copy as cURL (cmd)" çıktısı (`^"`, `^\^"`, satır sonu ` ^`, `^%`) POSIX ayrıştırıcıyla yanlış okunuyordu (URL'ye `^` yapışır, gövde bozulur). `tokenizeWindowsCmd`: iki katmanlı çözüm (cmd.exe kaçışları + MS C çalışma zamanı argv kuralları), biçim otomatik ayırt edilir; bash biçimi etkilenmez. 6 yeni test (CRLF/LF, gövde içi satır sonu, `%`, gerçek tırnak içinde `^` korunur); 4 mutasyon denendi: biri eşdeğer mutant çıktı (gereksiz dal sadeleştirildi), biri test boşluğu gösterdi (düz tırnak içi `^`) ve test eklendi. **HAR → Worker: yapılmadı.** Ölçüm: 77 MB / 10.000 kayıt ≈ 75 ms, 230 MB ≈ 190 ms (CPU sorun değil); gerçek risk sınırsız okumanın belleği idi → `MAX_TEXT_INGEST_BYTES` = 100 MB üst sınırı: dosya belleğe okunmadan neden (boyut + sınır) ve çözümle reddedilir; sınır dahil kabul edilir. **`storage.session` yazma sıklığı: değişiklik yok.** Ölçüm: tipik oturum 8,8 KB (olay başına yazma ihmal edilebilir), dolu tampon (50 adım + 30 ağ hatası × 2 KB gövde + 30 konsol) 152 KB / ≈0,2 ms serileştirme; yalnızca 100 olaylık patlama + dolu tamponda ≈15 MB toplam yazma. Birleştirme (debounce) eklemek MV3 service worker kesilirse olay kaybettirir; olay kaybı yazma maliyetinden kötü, bu yüzden bırakıldı. Yeniden bakma eşiği: gerçek kullanımda oturum > ≈100 KB sürekli. **CSS bütçesi 38 → 40 KB:** pay 12 bayta inmişti; 204 sınıfın hiçbiri kullanımsız (kaynakta kesin eşleşme), kalan 3 yinelenen gövde farklı medya sorgularında (birleştirme ≈ 100 B). Belgeler ve derleme betiği güncellendi; ölçülen 37.988 / 40.000 |
| `AppShell.tsx` bölünmesi — Aşama 3 (kanıt alımı + BYO) | **Düzeltme:** `hooks/useEvidenceIngest.ts` (dosya seçici/sürükle-bırak, metin yapıştırma, global ⌘V/Ctrl+V; `pasteBlocked` ile Ayarlar/Jira/blur/kılavuzda yok sayma) ve `hooks/useByoChat.ts` (maskelenmiş istemi kopyala, yanıtı doğrula/uygula). **AppShell 1099 → 944 satır** (özgün 2489). **Kanıt:** özgün koddan 18 durumun DOM çıktısı (dosya, HAR, görsel, boş dosya, yapıştırma, kutu, BYO) 3 kez tekrarlanabilir doğrulanıp karşılaştırıldı: 18/18 aynı. **Mutasyon kontrolü açığı:** 8 koruma (EXIF silme, görsel üst sınırı, `pasteBlocked`, metin alanı hedefini yok sayma, boş dosya uyarısı, sessiz içerik, BYO hata uyarısı, BYO maskeleme) bozulduğunda mevcut testler yeşil kalıyordu: bu alanın AppShell testlerinde neredeyse hiç kapsamı yoktu. `AppShell.ingest.test.tsx` ile 10 test eklendi (JPEG EXIF/GPS silinir ve tarama verisi korunur, 8 görsel sınırı, boyut sınırı, boş/boşluk içerik, yapıştırma kuralları, BYO istemde ham TCKN/e-posta yok, geçersiz/geçerli yanıt); 9 mutasyonun tümü kırmızıya döndü. gitleaks, test sabitindeki `SECRET` adını genel anahtar saydı (yanlış pozitif): allowlist eklenmeden sabit yeniden adlandırıldı. JS 529,0/560 KB |
| Cila turu (premium his) | **Gözlem:** uygulama koyu temada açılış/adım 1-3 incelendi; kodda doğrulandı: toast dolu `--accent` kullanıp birincil düğmeyle yarışıyordu, tek animasyon nabızdı (adım geçişi sert), `::selection`/kaydırma çubuğu/`text-wrap` yoktu, açılış sürükle-bırak alanında "iz" motifi yoktu. **Yapılan:** (1) toast yükseltilmiş nötr yüzey + 6px vurgu noktası + 160 ms giriş; (2) adım içeriği opaklık geçişi (`qc-fade`, konum kaydırmaz); (3) `::selection`, `accent-color`, `caret-color`, ince kaydırma çubuğu, başlıkta `balance`/açıklamada `pretty`; (4) açılışta kayıt hattı + düğüm motifi (hover/bırakmada vurguya döner) ve masaüstünde dikey denge (`clamp(…, 7vh, …)`). **Test dersi:** axe geçiş bitmeden ölçünce ara opaklığı kontrast ihlali sandı (web 4 + eklenti 1 e2e kırıldı); ürün kontrastı değişmedi. Çözüm uygulama koduna değil ölçüme: `settleAnimations` (sonsuz olmayan animasyonları bekler) iki spec'te axe'ten önce çağrılır. CSS 37.988 → 39.104 / 40.000 bayt; kalan pay 896 bayt. Açık/koyu tema ve 420 px gözle kontrol edildi |
| Cila turu 2 (başarı anı + özet hiyerarşisi) | **Yapılan:** (5) kopyalama başarı anı: "Raporu Kopyala" düğmesinde ve Paket Özeti durum satırında ✓ ikonu (`qc-pop`, ikon ölçeği .6→1, 160 ms), durum metni "Rapor panoya kopyalandı"; (6) Paket Özeti hiyerarşisi: maskelenen veri sayısı kv satırından çıkıp özetin ilk okunan rakamı oldu (`.qc-summary-hero`: büyük rakam + "hassas veri yerelde maskelendi" başlığı; sıfırken "maskelenecek hassas veri bulunmadı"), durum satırı adıma göre "Sıradaki: …" / "Kopyalamaya veya .zip indirmeye hazır"; (7) açık tema Adım 1-3 (1280 px) ve 420 px Adım 2-3 gözle denetlendi, kusur bulunmadı. **Test:** `BundleSummaryAside.test.tsx` (4 test, 3 mutasyonla doğrulandı). CSS 39.104 → 39.675 / 40.000 bayt; **kalan pay 325 bayt** — sonraki CSS eklemeleri bütçe artışı ya da sadeleştirme gerektirir |
| Azure Claude (Foundry) 405 | **Bulgu:** kullanıcı Foundry'de 405 (Method Not Allowed) aldı. **Neden:** adaptör girilen adresi olduğu gibi POST ediyordu; kaynak adresi ya da `/anthropic` kökü yapıştırılınca sunucu yöntemi reddediyordu. **Düzeltme:** `completeAnthropicEndpoint` (factory) bilinen eksik biçimleri tamamlar (kök, `/anthropic`, `/v1`, `/anthropic/v1` → tam `/messages` yolu; sorgu korunur), özel geçit yolu ve zaten tam adres dokunulmaz. 405 artık `not-found` sınıfı: "adres bulunamadı" der ve sessizce Mock'a düşmez. 5 yeni test, 4 mutasyonla doğrulandı. **Foundry 401/403:** kullanıcı eklentide 403 sonra 401 aldı; çalışan `RegressionAssistant` istemcisiyle (x-api-key, anthropic-version 2023-06-01, `/anthropic/v1/messages`, model=deployment) protokol birebir aynı çıktı, tek fark tarayıcı kaynaklı `Origin` başlığı (doğrulanamadı). Nedeni görmek için kullanıcı onayıyla 401/403 gövdesi artık gösteriliyor (tek satır, ≤200 karakter, anahtar ve PII maskeli; düz anahtar testi + 4 mutasyon). **LiteLLM vekili (gerçek bulgu):** 401/403 gövdesi görününce adresin Foundry değil kurumsal bir LiteLLM vekili olduğu anlaşıldı ("No anthropic credential is configured on this proxy… LiteLLM virtual key is not forwarded"). `/anthropic/...` vekilin geçiş yoludur (istemcinin Anthropic anahtarını bekler); tamamlama bu öneki körlemesine eklediği için kök adres yanlış yola gidebiliyordu. **Düzeltme:** `/anthropic` yalnızca `*.services.ai.azure.com` ana bilgisayarında eklenir, diğer adreslerde yalnızca `/v1/messages` tamamlanır (gevşek son ek ve `includes` mutasyonları testle yakalanır). **Açık:** Foundry gerçek kaynakla hâlâ doğrulanmadı |
| Claude çıktı kesilmesi | **Bulgu:** LiteLLM üzerinden Claude'a bağlanınca taslakta "Yanıt token sınırında kesildi" çıktı. **Neden:** Anthropic ve Bedrock adaptörleri çıktıyı elle 2048 (taslak) / 1024 (özet) token ile sınırlıyordu; Claude'un Türkçe 13 alanlı JSON'u bunu aşıyor. Diğer sağlayıcılarda tavan konmadığı için etkilenmediler. **Düzeltme:** ortak `DRAFT_MAX_OUTPUT_TOKENS = 4096`, `SUMMARY_MAX_OUTPUT_TOKENS = 2048` (`http-utils.ts`); iki adaptör de bunları kullanır. Foundry kota notu: kullandıkça öde ~8.000 çıktı token/dk, 4096 tek çağrıya sığar. 3 yeni test (`output-token-limits.test.ts`), 3 mutasyonla doğrulandı. Gerçek Claude ile uçtan uca henüz doğrulanmadı |
| Beklenen / Gerçekleşen düzenleme | **Bulgu (kullanıcı):** Adım 3'te iki alan salt okunurdu; yapay zeka yokken "Beklenen" hep aynı genel cümle, "Gerçekleşen" ilk hatalı istekten türetiliyordu, testçi kendi gözlemini yazamıyordu. **Düzeltme:** Önizlemede iki alan `qc-textarea` oldu (`customExpected/customActual`, `maxLength` 2000 = şema); boşaltılırsa otomatik metne döner (şema `min(1)`), ton değişince korunur, yeni AI/BYO taslağında sıfırlanır. **Güvenlik bulgusu:** "Raporu Kopyala" yolu taslağı yeniden maskelemiyordu (yalnızca .zip son kapısı vardı), elle yazılan başlık maskesiz panoya gidebiliyordu. `draft` türetmesi artık başlık + iki yeni alanı `redactText`'ten geçirir; ham metin yalnızca kutuda kalır. `AppShell.draft-edit.test.tsx` (7 test), 5 mutasyonla doğrulandı. CSS değişmedi (39.675 / 40.000), `.qc-textarea` yeniden kullanıldı. Gözle kontrol edildi |
| Anlamlı tıklama adımları + olay türü simgeli zaman çizgisi | **Bulgu (kullanıcı):** bazı adımlar yalnızca "div öğesine tıklandı" diyordu; "Neler yaşandı" düğümleri hepsi aynıydı. **Tıklama etiketi:** `click-context.ts` yapısal bağlamı toplar (rol/etiket, kardeşler arası sıra, `data-testid`, `aria-controls`/`aria-activedescendant` ya da son 10 sn içinde odaklanan alanın ETİKETİ, bölüm/liste adı); `describeClickStep` öncelik sırasıyla etiket üretir (ad → test kimliği → option/li/satır/hücre şablonu → `tag#id` → alan/bölüm bağlamı → yedek). `cursor` KALITIMLI olduğundan önce yapısal rol, sonra en dıştaki imleç ipucu aranır. **Gizlilik kuralı değişmedi:** etkileşimli olmayan öğenin metni ve alan değeri okunmaz (kart no/IBAN riski); etiketlerde 6+ hane maskelenir. **Zaman çizgisi:** 8 olay türü (tıklama, giriş, gezinme, gönderim, gizli alan, ağ, konsol, uyarı) ayrı simge; renk yalnızca önemi taşır, tür adı sr-only; birden çok grup varsa sayaçlı Tümü/Adımlar/Ağ/Konsol süzgeci (`aria-pressed`). **Ölçüm:** +23 birim testi (707), gerçek Chromium e2e (div öneri listesi, ARIA, tablo, testid; sayfa metni/rakam sızmaz), düğüm 20px + simge ortalama + süzgeç düğmesi ölçümü (320–1280px); 15 mutasyonun hepsi yakalandı (7 etiket, 5 zaman çizgisi, 3 gerçek-Chromium). **CSS bütçesi 40 → 42 KB:** simgeli düğümler +212 B ile payı 113 bayta indirdi; ölçülen 39.887 / 42.000. **Yapılmadı (karar bekliyor):** alan değerinin KAYNAĞINI (eski kayıt/otomatik doldurma) değer okumadan algılama ve isteğe bağlı maskeli değer kaydı gizlilik kararıdır; zaman çizgisinden kanıta atlama ve olaylar arası "+N sn" boşlukları sonraya bırakıldı. |

**Kalan AI denetim bulguları (sıradaki):** diğer sağlayıcılarda (OpenAI, Anthropic, Azure, Ollama/LM Studio, Vertex) canlı doğrulama. **Sağlayıcı-yerel yapılandırılmış çıktı bilerek yapılmadı:** bugün OpenAI/Azure `json_object`, Gemini/Vertex `responseMimeType: application/json` kullanıyor (Anthropic yalnızca istem sözleşmesi); Gemini'de 13/13 alan uyumu ölçüldü ve gevşek çıktıyı `output-normalize` + Mock yedeği zaten karşılıyor. Yerel şema (`json_schema` strict, `responseSchema`, tool use) sağlayıcıya göre farklı alt küme ister, hatalı şema yeni bir hata sınıfı (400) getirir ve anahtarsız doğrulanamaz. Başlama koşulu: (1) o sağlayıcıda gerçek anahtarla ölçülmüş bir uyumsuzluk oranı, (2) şemanın `@qa-copilot/prompts` sözleşmesinden üretilmesi (çift kaynak yok), (3) canlı doğrulama. Windows PowerShell'in "Copy as cURL" biçimi cURL değil `Invoke-WebRequest` üretir; desteklenmiyor.

**`AppShell.tsx`:** bölünme tamamlandı (2489 → 944 satır). Kalan ≈940 satırın çoğu türetilmiş değerler (`useMemo`), `resetDraftOverrides` ve JSX koşullarıdır; Adım 3'te alan düzenleme (başlık/kategori) ve alt kartlar `AppShell` içinde kalır. Daha fazla bölmenin kazancı düşük ve her adım yeni bir mutasyon kontrolü açığı riski taşır.
