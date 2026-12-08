# Öğrenme Günlüğü (Learning Log)

Bu dosya, **QA Exploratory Co-Pilot** projesini geliştirirken edindiğimiz teknik, UX, güvenlik ve AI mühendisliği derslerini kayıt altına alır.

---

## Giriş 1 — Planlama ve İnteraktif UI Prototipi (Faz 1–5)

* **Ne Denedik?** Tek satır uygulama kodu yazmadan önce Faz 1–5 dokümantasyonu ve sıfır bağımlılıklı tıklanabilir HTML prototipi (v1 → v2) ürettik.
* **Ne Öğrendik?**
  1. **Kodlamadan önce prototip hayat kurtarır:** Kâğıt üzerinde çok mantıklı görünen 4 kategorili kanıt ekranı gerçek 420px genişlikte açıldığında *ilk kez kullanan bir kişi için* görsel kargaşa ve yönlendirme belirsizliği yarattı. Bunu React/MV3 kodunu yazmadan yakaladık.
  2. **Renk ve bilgi kısıtı şart:** Aynı ekranda çok sayıda renkli rozet ve bilgilendirme kutusu kullanmak yardımcı olmak yerine dikkat dağıtıyor. Günlük test akışı ile teknik yapılandırmanın (`Azure/Mock`, `REST v2`) %100 ayrılması gerekiyor.
  3. **Tasarım kalitesi otomatik testle garanti edilir:** Öznel beğeni yerine repo içi tasarım skill'i (`.agents/skills/qa-copilot-design/SKILL.md`) + `Playwright` + `axe-core` + `Storybook` ile objektif kalite kapısı kurmak gerekiyor.
* **Sprint 0 Kararı:** Kodlamaya başlamadan önce `MIT LICENSE`, `pnpm license:check` otomatik lisans kapısı, `gitleaks` sır taraması ve `AGENTS.md` anayasasını temele yerleştirdik.

---

## Giriş 2 — Dilim 1: Çekirdek Veri Modeli (`packages/core`) & Yerel PII Motoru (`packages/redaction`)

* **Ne Kurduk?** Yalnızca 3 izin verici açık kaynak paketi (`typescript`, `zod`, `vitest`) ile sıfır ağ ve sıfır `chrome.*` bağımlılıklı isomorphic çekirdeği tamamladık (**20/20 birim testi yeşil, 53 paket lisans denetimi temiz**).
* **Canlı Yaşadığımız 3 Mühendislik Dersi:**
  1. **`pnpm` Phantom Dependency Koruması:** `packages/redaction` içinde `zod` kullandığımızda `pnpm` hemen *"bunu kendi `package.json`'ına açıkça ekle"* diyerek uyardı. Klasik `npm`'de gözden kaçabilecek gizli bağımlılık hatasını daha ilk dakikada engelledik.
  2. **Çevrimdışı Deterministik Lisans Denetimi:** `pnpm licenses list` dış store erişimine bağımlıydı; `scripts/check-licenses.mjs` doğrudan `node_modules/.pnpm` taraması yapacak şekilde geliştirilince hem internetsiz hem 20ms'de çalışır hale geldi.
  3. **`gitleaks` İlk Günden İşini Yaptı:** Test dosyasına yazdığımız örnek `curl -H 'Authorization: Bearer ...'` satırını (`curl-auth-header`) anında yakaladı. İstisna (allowlist) açmak yerine sentetik test değerini runtime'da birleştirerek sıfır istisnalı güvenlik standardını koruduk.

---

## Giriş 3 — Dilim 2: `packages/jira-kit`, Zero-Confusion `packages/ui`, `apps/web` & Otomatik UI/UX Testi

* **Ne Kurduk?**
  * `packages/jira-kit`: Deterministik Jira Data Center Wiki Markup & Cloud Markdown dönüştürücü + `fflate` tabanlı maskelenmiş `.zip` kanıt paketleyici.
  * `packages/ui` & `apps/web`: 5 Zero-Confusion kuralına bağlı, günlük akış (`Yakala → Kontrol Et → Aktar`) ile `Ayarlar`ı %100 ayıran gerçek çalışan React + Vite Web Paneli (`HostBridge` soyutlamasıyla).
  * Otomatik UI/UX Test Hattı: `Playwright` + `@axe-core/playwright` ile 420px ve 1280px genişliklerinde Light/Dark WCAG 2.1 AA kontrast, yatay taşma ve 0 PII sızıntı denetimi.
* **Canlı Yaşadığımız 2 Öğretici Yakalama:**
  1. **Lisans Kapısı `caniuse-lite` (`CC-BY-4.0`) Yakaladı:** `@vitejs/plugin-react` alt bağımlılığından gelen build-time tarayıcı veri tablosu otomatik raporlandı; yalnızca dev/build kapsamına notuyla izin verilerek `GPL/AGPL/BSL/SSPL/ELv2` yasağı korundu (114 paket, 0 ihlal).
  2. **`@axe-core/playwright` Gerçek Dark Mode Flash Bug'ını Yakaladı:** `.qc-btn` üzerindeki `transition: background 0.12s ease` kuralı, koyu temaya geçerken metin anında beyaz olduğu halde arka planı 120ms boyunca beyaz bırakıp `1.1:1` kontrast parlaması yaratıyordu. Otomatik test bu gözden kaçabilecek görsel hatayı anında buldu ve düzelttik.

---

## Giriş 4 — Dilim 3: Chrome / Edge MV3 Side Panel Eklentisi (`apps/extension`)

* **Ne Kurduk?**
  * Yalnızca **+1 yeni paket (`@types/chrome`, MIT)** ekleyerek mevcut `Vite + React` hattıyla tam çalışan Manifest V3 Side Panel eklentisi (`apps/extension/dist`) ürettik.
  * **Minimum İzin & Sıfır Debugger Bandı:** `sidePanel`, `activeTab`, `storage`, `scripting` izinleriyle (kurulumda global `<all_urls>` istemeden; `<all_urls>` yalnızca isteğe bağlıdır ve kullanıcı "Site izni ver"e tıklarsa istenir, çünkü `captureVisibleTab` tek site izniyle çalışmaz) yalnızca aktif test sekmesinde `MAIN` world (`page-interceptor.js`) ve `ISOLATED` world (`content.js`) enjeksiyonu; `chrome.tabs.captureVisibleTab` + `Alt+Shift+B` kısayolu.
  * **Kayıt Anı Güvenliği & Halka Tampon:** `isSensitiveInput` ile `password`, `cc-*`, `one-time-code`, `cvv`, `otp`, `pin`, `tckn`, `iban` alanlarının değerleri asla okunmaz; `chrome.storage.session` ile MV3 Service Worker uyku kayıpları önlenir.
* **Canlı Doğrulama:** `Playwright` persistent-context ile `apps/extension/dist` gerçek Chromium'a `--load-extension` olarak yüklendi; Service Worker, `chrome.storage.session` canlı kayıt akışı ve 420px Side Panel **0 WCAG AA ihlali + 0 taşma** ile geçti.

---

## Giriş 5 — Dilim 4: Model-Agnostik Kurumsal LLM Adaptörü & 25 Vakalık Eval Hattı (`evals/`)

* **Ne Kurduk?**
  * `packages/prompts`: Versiyonlu sistem prompt'u, `<UNTRUSTED_EVIDENCE>` sınır kaçış koruması (`escapeUntrustedDelimiters`), akıllı baş+son log kırpma ve `SessionReportSchema`.
  * `packages/llm-adapters`: Tek `LlmProvider` arayüzü altında **Azure OpenAI**, **Google Vertex AI**, **AWS Bedrock (Converse API)** ve **Mock**; ayrıca son savunma PII kontrolü + bulut kesintisinde otomatik `Mock` yedeğine düşen `ResilientLlmClient` (**0 yeni harici bağımlılık!**).
  * `evals/`: **25 %100 sentetik altın vaka** (8 Web, 5 Mobil, 5 API, 4 PII/Prompt Injection tuzağı, 3 Halüsinasyon tuzağı), 4 deterministik Hard-Gate grader (`pnpm eval`) ve 3 bulutu yan yana kıyaslamaya hazır `evals/promptfooconfig.yaml`.
* **Canlı Yaşadığımız 2 Mühendislik Dersi:**
  1. **Delimiter Tekilliği Testi:** `userPrompt` giriş cümlesinde `<UNTRUSTED_EVIDENCE>` kelimesini açıklamak için tekrar yazmıştık; test hemen *"tüm prompt'ta tam olarak 1 açılış + 1 kapanış etiketi olmalı"* kuralıyla bunu yakalayıp daha temiz bir izolasyon sağladı.
  2. **Monorepo Vitest Paralelliği:** Aynı anda paralel çalışan iki `vitest` süreci nadir de olsa worker timeout'una düşebiliyor; `pnpm -r --workspace-concurrency=1` ile tüm 6 test paketi toplam <2 saniyede %100 kararlı koşuyor.

---

## Giriş 6 — Dilim 4.5: Evrensel LLM Sağlayıcı Mimarisi (Azure Claude, GitHub Models, Ollama & BYO-Chat)

* **Ne Ekledik?** Aracı yalnızca 3 kurumsal bulutla sınırlamak yerine genel kullanıma açtık (sıfır yeni harici bağımlılık!):
  * **Azure Claude (AI Foundry)** & **Anthropic Claude API** (`AnthropicMessagesProvider`)
  * **GitHub Models** (GitHub PAT / Copilot ekosistemi), **OpenAI**, **Ollama / LM Studio (%100 yerel offline)** ve **OpenRouter/LiteLLM** (`OpenAiCompatibleProvider`)
  * **Google Gemini API (AI Studio)** (`GeminiApiProvider`)
  * **BYO-Chat ("Kendi AI Sohbetim"):** Kişisel ChatGPT Plus / Claude Pro / Copilot Chat web üyeliklerini ToS riski olmadan kullanabilmek için tek tık maskelenmiş prompt kopyalama + Zod doğrulamalı JSON geri alma akışı.

---

## Giriş 7 — Dilim 5: Araç-Agnostik Bulgu Akışı, Dinamik Kurumsal Jira Motoru & Opsiyonel Hono Gateway

* **Neden Bu Değişiklik Yapıldı?**
  1. Her QA ekibi Jira kullanmıyor; kullanıcıların kanıt toplayıp maskeledikten sonra araçtan bağımsız biçimde (Markdown / Düz Metin / JSON / `.zip`) süreci bitirebilmesi gerekiyordu.
  2. Kurumsal Jira kullanan ekiplerde ise projeden projeye (`PAY` vs `MOB`) ve bulgu türünden bulgu türüne (`Fonksiyonel` vs `Regresyon`) zorunlu `customfield_*` alanları ve koşullu kurallar (ör. `Prod` ortamında Incident No zorunluluğu) kökten değişiyor.
* **Ne Kurduk?**
  * **Özel Mimari Tasarım (`jira-export-architect`):** Önce uçtan uca kontrat, wire-format kuralları ve SSRF/PAT güvenlik sınırları tasarlandı.
  * **`packages/core` & `config/team-config.example.json` (v1.1.0):** `jira` bloğu opsiyonel oldu; PAT/sır barındıran config'i reddeden `.superRefine()` kuralı ve `PAY` + `MOB` proje/bulgu türü profilleri eklendi.
  * **`packages/jira-kit`:** Araç-agnostik `formatStandardMarkdown` / `formatPlainText` / `formatFindingJson`, `createmeta` 9.x→8.x ayrıştırıcısı, koşullu dinamik alan çözücü (`resolveJiraFields` + wire-format serileştirici) ve 3 fazlı idempotent `JiraRestClient`.
  * **`apps/gateway`:** `Hono` (MIT) tabanlı stateless kurumsal BFF + SSRF IP/origin beyaz listesi + `Dockerfile`.
  * **`packages/ui` + `apps/web` + `apps/extension`:** Adım 3 artık araç-agnostik **Bulgu Kaydı** ekranı; Jira ise `Jira'ya Aktar →` ile açılan ayrı ve `Ayarlar`'dan tamamen gizlenebilen dinamik bir aktarım ekranı. PAT Web'de yalnızca RAM'de, Eklentide yalnızca `chrome.storage.session`'da tutuluyor.
* **Canlı Yaşadığımız Mühendislik Dersi:**
  * **WCAG Landmark Disiplini:** `JiraExportView` içinde `<main>` altına `<footer className="qc-footer">` yerleştirmek yerine `role="region"` kullanarak semantik landmark çakışmasını daha test koşmadan önledik.
  * **HTTP 400 Alan Hatalarının Korunması:** Gateway'den dönen Jira HTTP 400 yanıtı ham hata yerine yapısal `JiraSubmissionResult.fieldErrors` olarak geçirildiği için kurumsal ScriptRunner / sunucu doğrulama mesajları doğrudan ilgili form alanının altında görünüyor.

---

## Giriş 8 — Dalga 1–5 Sertleştirme Programı Tamamlandı (Güvenlik, Yakalama, Eklenti, WCAG AA, LLM & Jira Cloud)

* **Ne Yaptık?** Bağımsız 3 paralel denetim sonucunda çıkarılan `docs/06-iyilestirme-plani.md` yol haritasının tamamını (5 Dalga, **33/33 madde**) sıfır yeni üretim bağımlılığıyla tamamladık:
  * **Dalga 1 & 2:** `summarizeSession` maskeleme, Gateway fail-closed SSRF + Docker ESM build & CI konteyner smoke, Jira Wiki/Markdown kaçışı, `.zip` son kapı + EXIF temizliği, idempotent Jira aktarımı, Logcat/cURL/HAR/GraphQL ayrıştırıcı sertleştirmesi.
  * **Dalga 3:** MV3 Eklenti güvenilirliği (`storage.session` sıralı yazım, host izni ve `captureLimited` uyarısı, `document_start` / `injectImmediately`, IndexedDB son bulgu kalıcılığı).
  * **Dalga 4:** Zero-Confusion UX & WCAG 2.1 AA denetimi (BlurModal klavye/odak kararlılığı, `aria-expanded`/`<ol>`/`<fieldset>`, Light & Dark `prefers-color-scheme`, Jira varsayılan kapalı).
  * **Dalga 5:** LLM çıktı doğrulama (`evidenceRefs` ∩ gerçek ID, yerel `redactionsApplied` ezme, çıktı PII temizliği, `.max()` sınırları), tüm HTTP sağlayıcılarda timeout/iptal/retry/truncation + yapısal JSON kırpma + 4 MB/EXIF görsel sınırı, `createmeta` sayfalama + `JiraIssueTypeNotFoundError` + `hasDefaultValue` + `'unsupported'` tipi, tam Jira Cloud REST v3 + ADF v1 desteği, "kötü LLM" eval fikstürleri + `.zip`/Jira/özet Hard Gate'leri + gerçek `promptfoo-prompt.mjs` bağlantısı ve arayüzde Vertex/Bedrock gizleme.
* **Canlı Yaşadığımız 3 Önemli Ders:**
  1. **Yapısal Maskeleme > Ham Metin Maskelemesi:** `JSON.stringify` sonrası `redactText` çalıştırmak kaçışlı tırnak (`\"`) içeren parolalarda JSON'u bozabiliyordu; `zip-builder` ve `redactTechnicalEvidenceJson` içinde önce yapısal `redactObject` / `redactHeaders`, sonra serileştirme uygulamak hem geçerli JSON hem 0 PII garantisi verdi.
  2. **Doğrulama Hatası vs. Belirsiz Ağ Hatası Ayrımı:** Gateway'de Jira Cloud eksik e-posta hatası `try/catch` içinde yakalanırsa yanlışlıkla `status: 'unknown'` (502) dönecekti; istek doğrulanırken önce HTTP 400 dönmek mükerrer kayıt uyarısının yalnızca gerçek ağ belirsizliğinde çıkmasını sağladı.
  3. **Sıfır Bağımlılıkla Paralel Mühendislik:** Paket sınırları net tutulduğunda (`packages/jira-kit` ↔ `packages/prompts` + `packages/llm-adapters` + `evals` ↔ `packages/ui` + `apps/gateway`), birden fazla uzman ajan sıfır dosya çakışmasıyla paralel çalışıp toplam **312 birim + 35 eval + 5 Playwright WCAG AA** testini tek seferde yeşile taşıyabiliyor.

---

## Giriş 9 — Dalga 7–9: "İz" Tasarım Dili, Eklenti UX Benchmark'ı (320px/Blur+Vurgula/Maskelenmiş İnceleyici) & Canlı LLM + Oturum Özeti UI

* **Ne Kurduk?**
  * **Dalga 7 ("İz"):** Petrol yeşili tek vurgu paleti, self-hosted IBM Plex Sans + JetBrains Mono değişken fontları, `LiveBadge`, `LiveSessionPanel`, `EvidenceCard`, `TimelineView`, WAI-ARIA `ViewTabs` ve `360–1280px` ölçüm E2E kapıları.
  * **Dalga 8 (4/4 Tamamlandı):**
    * **8.1:** WCAG 1.4.10 Reflow `320px` alt sınır dayanıklılığı, PAT bağlı Jira footer ikon çökmesi, çift CSS temizliği ve kaydırılabilir `<pre tabIndex={0}>` klavye erişimi.
    * **8.2:** `BlurModal` 2-araçlı görsel düzenleyici (`Gizle` + çift halkalı `Vurgula` + `Ctrl/⌘+Z` geri alma + `blurredAreasCount` güvenlik ayrımı ve kümülatif sayaç).
    * **8.3:** Adım 1'de ham `bundle` yerine her zaman `redactEvidenceBundle` çıktısını gösteren/kopyalayan `NetworkErrorInspector` (`×N` gruplama, `.qc-detail-panel` checkbox koruması) + `StepTimelineList` tek adım çıkarma + Adım 2 `byCategory` filtresi + Adım 3 `TimelineView` genişletme & katlanabilir teknik JSON.
    * **8.4:** Kayıtlı sekme bağlamı (`resolveCaptureTab`, `tabContext`, `FOCUS_RECORDED_TAB`), native `chrome.action` rozeti, platforma duyarlı kısayol ve kısayol/yayın yarışı koruması.
  * **Dalga 9 (Canlı LLM & `SessionReport` UI):** `createLlmProvider` fabrikası, React'sız `@qa-copilot/ui/llm-runtime` alt paketi, `HostBridge.llm` (Web: RAM, Eklenti: `chrome.storage.session` + Service Worker `AbortController` iptali + `message-guard` beyaz listesi), `SettingsView` oturum API anahtarı ve Adım 3 `AI ile Geliştir` + `SessionSummaryCard` (`SessionReport`).
* **Canlı Yaşadığımız 3 Öğretici Ders:**
  1. **CSS Kaskad Sırası 320px'te Kendini Gösterir:** `@media (max-width: 359px)` bloğu dosyanın ortasında kaldığında, aşağıda tanımlanan `.qc-tabs`/`.qc-tab` kuralları medya sorgusunu eziyordu; `320px` otomatik ölçüm testi bunu anında yakaladı.
  2. **Kaydırılabilir Kod Blokları Klavye Erişimi İster (`scrollable-region-focusable`):** `.qc-code` üzerine `max-height + overflow-y: auto` eklenince `axe-core` klavye kullanıcılarının bu bölgeye odaklanamayacağını (WCAG 2.1.1) uyardı; tüm `<pre className="qc-code">` öğelerine `tabIndex={0}` eklenmesi hem gerçek klavye kaydırmayı hem 0 WCAG ihlalini sağladı.
  3. **Alt Paket (Subpath Export) ile Sıfır Lockfile & Sıfır React Sızıntısı:** `@qa-copilot/ui/llm-runtime` alt paketi, `background.js` Service Worker'ına React taşımadan ve `pnpm-lock.yaml`'a yeni bağımlılık eklemeden canlı LLM yürütücüsünü Web ve Eklenti arasında paylaşmamızı sağladı.

---

## Giriş 10 — Ajanlarla çalışma yöntemi: seçilen ana hata ve kanıta sadık AI referansı (5 Aralık 2026)

Commit'ler: `ee245fc` (Aşama 0, ajan zemini) · `29a5968` (Aşama 1) · `a209be0` (Aşama 2). Uygulayan Claude Code, bağımsız inceleyen Codex.

| | Aşama 1: seçilen ana hata AI istemine | Aşama 2: yalnız gönderilen kanıta referans |
| --- | --- | --- |
| **Tahmin** | Bütçe `networkErrors`'ı baştan kırptığı için 29 tekrar + sonda 503'te ödeme hatası elenir; seçimi isteme taşımak yeter. Açık soru: sabitlenen kayıt son yerin yerine mi geçer, ek mi olur? | `evidenceRefs` tüm paketle kesiştiği için elenmiş kayda referans kabul edilir. |
| **Gözlem** | Tahmin doğruydu. İnceleme iki girdiyi gösterdi: iki HAR aynı `har-1` kimliğini üretiyor; bütçeyi tek başına dolduran konsol kaydı son aşamada seçimi siliyor ama odak yönergesi kalıyordu. | Tahmin doğruydu. İlk düzeltmedeki alt dizi araması, başka metindeki kaçışlı tırnakla maskelenmiş kimliği "görülmüş" saydı; doğrudan Mock seçimi yerel referansları kırptı. |
| **Karar** | Kimlik taşınır (dizin değil); sabitlenen kayıt son yerin yerine geçer ve kronoloji korunur; belirsiz kimlik yok sayılır; yönerge yalnız gönderilen kayıt için yazılır. | Kesişim: builder'ın bildirdiği küme ∩ son istemden yapısal okunan kimlikler. Mock taslak tüm paketle doğrulanır. |
| **Kanıt** | `prompts.test.ts` "ana ağ hatası" bloğu (mutasyon kontrollü), `llm-runtime.test.ts`, `AppShell.ai-primary-error.test.tsx`, eval yoğun vaka + `gradePinnedNetworkErrorSent`. | `prompts.test.ts` "kimliklerini bildirir", `resilience-and-guards.test.ts` (kaçışlı tırnak, doğrudan Mock), eval `bad-llm-08` + uzak modelde "yalnız gönderilen kimlik" kapısı. |

* **Yöntem dersi:** Kendi testlerim kendi düşündüğüm senaryoyu doğruladı; bağımsız inceleyici düşünmediğim girdiyi buldu. "Bu küme yalnız küçülür" gibi bir gerekçe doğrulama değildir; karşı örnek aranır. İnceleyiciye kabul ölçütü, kapsam dışı ve aranacak risk sınıfları verilince bulgular somut ve doğrulanabilir geldi.
* **Talimat dersi:** Kod tarafından denetlenen sayı ("25 altın vaka") doğru kaldı, denetlenmeyen ("6 fikstür") eskidi. Talimata komut yazılır, değişen rakam yazılmaz.

## Giriş 11 — BYO-Chat aynı sözleşmeye bağlandı; inceleyici değişince yöntem değişmedi (5 Aralık 2026)

* **Sorun:** "AI ile Geliştir" seçilen ana hatayı taşıyor ve referansları gönderilen kanıtla sınırlıyordu, kopyala-yapıştır yolu (BYO-Chat) ikisini de yapmıyordu. Aynı kural iki yerde ayrı yazılınca biri geride kalmıştı.
* **Karar:** Son maskeleme ve kimlik çıkarımı tek yardımcıya (`final-prompt.ts`) taşındı; iki yol da onu kullanır. `parseByoChatResponse` kopyalama kaydı (`ByoChatGrounding`) olmadan çağrılamaz: tür sistemi unutmayı engeller. Kayıt kopyalanan pakete bağlıdır; başka paket yüklenince ya da kopyalama yoksa hiçbir referans kabul edilmez.
* **İnceleme:** Codex kullanım sınırındaydı; aynı istem salt okunur `claude -p` oturumuna verildi. Bulgu: paket değişince kayıt sıfırlanmıyordu (örnek veri sabit `n1` taşıdığı için gerçek). Düzeltildi, mutasyonla testlendi.
* **Ders:** Yöntemin değerli kısmı inceleyicinin markası değil, girdisi: kabul ölçütü, kapsam dışı, risk sınıfları ve diff. Ayrıca "kendi süzgecini tekrar sayan" eval kontrolü totolojidir; kapı, panoya giden metinden bağımsız okunan kümeyle kuruldu.

## Giriş 12 — Sessiz hatayı kullanıcı adımıyla yeniden üretmek (5 Aralık 2026)

* **Sorun:** İki HAR art arda eklenince ikisi de `har-1` üretiyordu. İstem tarafındaki savunma belirsiz seçimi doğru biçimde yok sayıyordu; sonuç, testçinin seçtiği ana hatanın AI'a hiç ulaşmaması ve bunu kimsenin görmemesiydi.
* **Karar:** Düzeltme kaynağa yakın, tek birleştirme noktasında (`mergeIngestResult`): yalnız çakışan yeni kayıt `-2`, `-3`… eki alır, var olan kimliğe dokunulmaz. İstemdeki "tam bir kez" denetimi savunma olarak kalır.
* **Kanıt:** Birim testi saf fonksiyonu; AppShell testi gerçek adımları (iki HAR yapıştır → ikinci dosyadan hatayı seç → AI ile Geliştir) sınar. AppShell testi düzeltmeden önce tam olarak "iki kayıt, tek kimlik" noktasında kırıldı; hook'taki bağlantı kaldırılınca yine kırılıyor.
* **Ders:** Güvenli tarafta kalan savunma, hatayı gizleyebilir. Savunmanın tetiklendiği durumu kullanıcı adımıyla yeniden üretmek, düzeltilecek yeri (kaynak mı, savunma mı) gösterdi.

## Giriş 13 — Sınıra şema koymanın asıl riski: geçerli isteği reddetmek (5 Aralık 2026)

* **Sorun:** Eklentide panelden servis çalışanına giden `LLM_GENERATE_DRAFT` ve `LLM_SUMMARIZE_SESSION` yalnız tür beyaz listesiyle kabul ediliyordu; kanıt paketi ve maskeleme kuralları Zod'dan geçmeden LLM hattına gidiyordu (AGENTS.md §2).
* **Karar:** Şemalar `llm-adapters/src/request-schemas.ts`'te (`.strict()`, anahtar alanı yok, `requestId` dahil); bağlantı testiyle ortak hedef alanları tek yerde. Reddedilen LLM isteğinde panel Chrome'un İngilizce "port closed" hatası yerine Türkçe nedeni alır. `RedactionOptions` isteğe bağlı alanları `T | undefined` oldu; motor yalnız `=== false` ile kapattığı için davranış aynı (testle kanıtlandı).
* **Asıl risk ve kanıtı:** Güvenlik sınırının ters yüzü, gerçek kullanıcının geçerli isteğini reddetmektir. e2e bu mesajı hiç sınamıyordu. Üç bekçi eklendi: panelin gerçek köprüsünden çıkan mesajı JSON gidiş-dönüşüyle sınırdan geçiren test; şema ile istek tipleri arasında iki yönlü tip eşitliği (tipe alan eklenip şemaya eklenmezse derleme düşer); web'den farklı davranan sınırın (500 karakterlik başlık) kaldırılması.
* **Ders:** "Negatifler reddediliyor" yarım kanıttır; pozitif yolun gerçek üreticiyle geçtiğini de göstermek gerekir. İnceleyici, benim varsaydığım "e2e bunu kapsıyor" iddiasını değil, kodu okudu; e2e'nin kapsamını ben de grep ile doğrulayınca boşluk ortaya çıktı.

## Giriş 14 — Sınırı tamamlamak: tek göndericiyi gidiş-dönüşle kanıtlamak (5 Aralık 2026)

* **Sorun:** Giriş 13'ten sonra Jira, anahtar, iptal ve oturum mesajları hâlâ yalnız tür beyaz listesiyle geçiyordu; Jira aktarımı bulgu verisini dış sisteme taşıyor.
* **Karar:** Panel mesajlarının hepsi tam mesaj şemasından geçer (`panel-message-schemas.ts`, yalnız servis çalışanında; side panel JS bütçesi değişmedi). Şemasız tür kalırsa derleme düşer. Yalnız boşluktan oluşan PAT/anahtar reddedilir (kabul edilseydi işleyici kayıtlı anahtarı silip başarı dönerdi).
* **Kanıt:** Panelin bütün mesajları tek dosyadan (`extension-bridge.ts`) çıkıyor. Gidiş-dönüş testi köprünün her mesajlaşma yöntemini çağırır ve "şeması olan her tür en az bir kez üretildi mi" diye de bakar; böylece test boşuna geçemez. Mutasyonlar: eski geçiş, fazla sıkı şema, eksik şema girdisi (derleyici eksik türü adıyla gösterdi).
* **Ders:** Bir sınırı kanıtlamanın en ucuz yolu, göndericinin tek olduğunu bulup onu doğrudan sınamak. Test kapsamını "neyi denedim" değil "denenmesi gereken her şey denendi mi" sorusuyla ölçmek boşuna geçen testi önler.

## Giriş 15 — Güvenlik kaçışı da girdiyi bozabilir; sonra da yavaşlatabilir (5 Aralık 2026)

* **Sorun:** Ayraç kaçışı (`escapeUntrustedDelimiters`) serileştirilmiş kanıt JSON'una uygulanıyordu. Bir değerdeki kapanmamış `<UNTRUSTED_EVIDENCE`, sonraki değerdeki `>` ile birleşip aradaki JSON yapısını yutuyordu: kanıt bloğu geçersiz oluyor, modele hiçbir kanıt kimliği gitmiyordu. Masum bir not (`toplam > 0`) yetiyordu.
* **Karar (930ce04):** Kaçış serileştirmeden önce her değere ve anahtara uygulanır. JSON ayırıcıları (`"`, `,`, `:`) etiket adını bölemediği için değerler arasında etiket oluşamaz; ikinci bir metin geçişine gerek kalmaz. Temiz veride istem birebir aynı, `PROMPT_VERSION` değişmedi.
* **İnceleme ve ikinci düzeltme (3d1a5ae):** Bağımsız inceleyici izolasyonda açık bulmadı ama desenin karesel geri izlediğini söyledi. Ölçünce doğrulandı: `<` + 100k boşluk ≈ 7,5 sn, her bütçe turunda tekrar. Tek, sınırlı desen (`[\s/]*`, en fazla 256 karakter öznitelik) ≈ 1 ms. `__proto__` başlık adı sessizce düşüyordu (`defineProperty` ile yazılıyor); kaçış sonrası çakışan anahtarlar birbirini eziyordu (` #n` eki, taban başına sayaç). İkinci incelemede çakışma döngüsünün de karesel olduğu çıktı; düzeltildi ve süre testiyle bağlandı.
* **Kanıt:** Altı mutasyonun hepsi en az bir testi kırdı. İlginç ayrıntı: ReDoS testi ilk denemede düzeltmeden sonra da yavaştı, çünkü testin kendi iddiası eski deseni kullanıyordu. Süre testi ısınma ve üç ölçümün en küçüğüyle CI'da kararlı tutuldu.
* **Ders:** Güvenlik dönüşümü de bir veri dönüşümüdür: yapıyı bozmamalı, girdi büyüklüğüne karşı doğrusal kalmalı. "Hangi girdi bunu bozar?" yanında "hangi girdi bunu yavaşlatır?" diye de sorulur. Bir ölçüm, "risk düşük" tahmininden hızlı karar verdirir.

## Giriş 16 — Dalgalardan sonra gelen özellikleri gözle denetlemek (5 Aralık 2026)

* **Sorun:** Tasarım dalgaları A–E bittikten sonra işlev odaklı 7 UI özelliği eklendi; hiçbiri tasarım öz-denetiminden geçmemişti. CSS bütçesinde 40 B kalmıştı.
* **Yöntem:** Uygulama yerleşik tarayıcıda örnek vakayla açıldı; Adım 1–3, Ayarlar ve AI/BYO-Chat panelleri 320, 420 ve 1280 px'te ekran görüntüsü ve DOM ölçümüyle (taşma taraması, hesaplanmış stil, düğme sınıfları) incelendi. Her bulgu kaynakta doğrulandı.
* **Bulgular ve düzeltmeler (6df55f2, 0da1249):** (1) "Beklenen/Gerçekleşen" simgesi metne yapışıktı: simge sonradan `<label>` içine girince başlığın flex aralığı uygulanmaz olmuştu. Kimse fark etmemişti çünkü hiçbir test ölçmüyordu; e2e boşluğu 0 px ölçtü. (2) BYO-Chat'te "Taslağa Uygula" dolu birincil düğmeydi (ekranda iki baskın düğme) ve boş kutuda tıklanabiliyordu. (3) "JSON Yanıt Yapıştır" → "Yanıtı Yapıştır" (+ `aria-expanded`). (4) "Yerel taslakta ana hata" → "Ana hata olarak seç": seçim AI istemini de yönlendirdiği için eski ad yanıltıyordu. (5) "Ağ & Console" → "Ağ & Konsol" (aynı ekrandaki rozetle tutarlı).
* **CSS bütçesi:** Kullanılmayan sınıf yok (Dalga A temizliği almıştı). Aynı gövdeli kuralları birleştirmenin teorik tavanı ≈ 850 B, ama çoğu farklı medya sorgusunda ve sıralamayı bozma riski taşıyor. Düzeltmeler sıfır CSS ile yapıldı (simge JSX'te etiket dışına alındı); CSS 43.960 B'de kaldı.
* **Ders:** Bir tasarım kuralı (simge–metin aralığı) yalnız CSS'te yaşıyorsa, DOM yapısını değiştiren masum bir erişilebilirlik düzeltmesi (`<label>` sarmalama) onu sessizce bozar. Düzen kuralları ölçümle korunur. Ayrıca bütçe darken önce "bu düzeltme CSS gerektiriyor mu?" diye sorulur; çoğu zaman yapı değişikliği yeter.

## Giriş 17 — Aynı bilgiyi iki yerde tutmak: yapısal alan ve serbest metin (5 Aralık 2026)

* **Sorun:** Yerel taslağın ön değerlendirme cümlesi kanıt kimliğiyle bitiyordu ("… 500 döndü (n1)."). Bu metin dört rapor biçimine ve Jira'ya gidiyor; HAR'dan gelen "har-3" gibi kimlikler okur için anlamsız.
* **Karar (kullanıcı onayıyla):** Kimlik metinden kaldırıldı. Kanıtla bağ zaten yapısal `evidenceRefs` alanında (ve .zip'teki `finding-report.json`'da) duruyor; metindeki kopya yalnızca tekrar ediyordu.
* **Kanıt:** Kimliği "hangi hata seçildi" diye okuyan iki test, kimlik yerine adresle doğrulayacak şekilde değiştirildi. Yeni testler dört rapor biçiminde de kimlik olmadığını ve bağın `evidenceRefs`'te korunduğunu doğrular. İki mutasyon (ağ ve konsol cümlesine kimliği geri koymak) testleri kırdı. Tarayıcıda raporda kimlik kalmadığı görüldü.
* **Ders:** Test, kodun iç ayrıntısını (kimlik metinde) doğrulamak için kullanılınca o ayrıntı ürün davranışına dönüşür ve sorgulanmaz olur. Testin asıl niyeti ("doğru hata seçildi mi?") kullanıcıya görünen şeyle (adres) doğrulanmalı.

## Giriş 18 — Prototipten koda: önce ölçü, sonra katlama (5 Aralık 2026)

* **Sorun:** Adım 3 (Bulgu Kaydı) 420×900'de 2.654 px (2,9 ekran) uzunluğundaydı ve ana alanda 21 düğme vardı. Raporu kopyalamak isteyen testçi kanıt kartını, zaman çizgisini ve oturum özetini kaydırarak geçiyordu.
* **Yöntem:** İki düzen yönü repo dışında, tasarım tuvalinde prototiplendi (A: aynı sayfa, ikincil bölümler katlanır; B: üç sekme). Kullanıcı A'yı seçti. Uygulama dalgalara bölündü; her dalganın kazancı tarayıcıda ölçülüp e2e çıtasına yazılıyor.
* **Dalga A1:** Kanıt kartı, zaman çizgisi ve keşif oturumu özeti tek bir "Kanıt ve zaman çizgisi" satırının arkasına alındı (varsayılan kapalı, `aria-expanded` + `aria-controls`). Kapalıyken satır ne sakladığını söyler ("5 olay, ekran görüntüsü ve oturum özeti"). Sıfır yeni CSS; mevcut `qc-handoff-row` deseni kullanıldı.
* **Kanıt:** 2.654 → 1.813 px, 21 → 14 düğme. Yeni e2e çıtası: ≤ 1.900 px ve ≤ 14 düğme (her dalgada düşer; hedef ≤ 1.350 px, ≤ 10 düğme). Mutasyon: bölümü varsayılan açık yapmak iki bileşen testini kırdı.
* **Gizlilik ayrıntısı:** Katlama, gizlenmemiş kişisel veri içeren ekran görüntüsünü de gözden kaldırıyor. Bu yüzden e2e, bölüm kapalıyken "Paylaşılacaklar"da "alan gizlenmedi" uyarısının görünür kaldığını ayrıca doğrular: sadeleştirme yanlış güvence üretmemeli.
* **Ders:** "Daha sade" bir hedef değil; "kaç ekran, kaç düğme" bir hedeftir ve teste yazılabilir. Bir şeyi katlarken "katlanan şey bir uyarı taşıyor muydu?" diye sorulur.

## Giriş 19 — Bütçe dolunca önce derleyiciye bakmak (5 Aralık 2026)

* **Sorun:** Dalga A1'den sonra yan panel JS'i 558.975 / 560.000 B'deydi; sonraki tasarım dalgaları için 1 KB pay kalmıştı. Bütçeyi yükseltmek son çare ve kullanıcı kararı.
* **Yöntem:** Aynı Vite ayarlarıyla, modül başına boyut raporlayan küçük bir eklentiyle repo dışında derlendi. Uygulama kodunda ölü modül çıkmadı (React-DOM ve Zod en büyük kalemler, ikisi de gerekli). Sonra çıktı dosyasının kendisine bakıldı: 41 kez tekrar eden aynı lucide-react lisans başlığı (≈ 6,9 KB) ve Chrome 114'ün zaten anladığı sözdizimini eski tarayıcılar için indirgeyen varsayılan hedef (≈ 4,5 KB).
* **Karar:** `legalComments: 'eof'` (bildirim korunur, bir kez yazılır) ve hedefin manifest'teki `minimum_chrome_version`'dan okunması (Side Panel API zaten 114 ister; alan manifest'e açıkça eklendi, betik ≥ 114 değilse durur). Kaynak kod değişmedi.
* **Kanıt:** JS 558.975 → 547.625 B (−11.350), CSS 43.960 → 43.789 B. Paketlenmiş dosyada lucide bildirimi 1, React bildirimleri 5 kez duruyor. Tüm kapılar ve e2e (Playwright'ın Chromium'unda eklenti) yeşil. Ölçüm başka bir yöntemi de eledi: tembel yükleme (lazy) parçaları bütçenin saydığı `sidepanel-*.js` dışına taşırdı; bu, ölçüyü kandırmak olurdu.
* **Ders:** Bayt bütçesi dolduğunda ilk soru "hangi kodu sileyim?" değil, "derlenmiş çıktıda ne var?" olmalı. Çıktıyı okumak, kaynağı okumanın göstermediği israfı (tekrarlanan yorumlar, gereksiz sözdizimi indirgemesi) gösterir.

## Giriş 20 — Katlanan şey ne söylüyordu? (5 Aralık 2026)

* **Sorun:** A1'den sonra Adım 3 hâlâ 1.813 px ve 14 düğmeydi. Ölçünce dağılım belli oldu: rapor kartı 978 px (yalnız Beklenen/Gerçekleşen 318), Paylaşılacaklar 333 px, biçim sekmeleri + ton ≈ 100 px.
* **Dalga A2:** Biçim sekmeleri ve yazım tonu "Biçim ve yazım tonu" satırının arkasına alındı. Kapalı satır neyin kopyalanacağını söyler ("Markdown, standart ton"; Önizleme Markdown kopyaladığı için öyle yazar). Satır, açılınca sekmelerin hemen üstünde kalır, yani içerik tetikleyicinin üstünde açılmaz. Sekmeler kapalıyken rapor gövdesi `tabpanel` rolünü bırakır: aksi hâlde DOM'da olmayan bir sekmeye işaret ederdi (bu, ayrı bir mutasyonla korunuyor).
* **Dalga A3:** Paylaşılacaklar altı etiket–değer satırı ve dört aynı işi yapan "Değiştir" yerine çipler + tek "Değiştir" oldu. Gizlilik satırları (görselde gizlenen alan, kontrol durumu, sayfa adresi) çip yapılmadı, metin olarak kaldı. "Görselde alan gizlenmedi." birincil renkte ve kalın: sadeleştirme uyarıyı sessizleştirmemeli.
* **Kanıt:** 1.813 → 1.603 px, 14 → 5 düğme (düğme hedefi karşılandı). JS +788 B, CSS −97 B (artık kullanılmayan `.qc-share-val` silindi). Üç mutasyon (biçim varsayılan açık, gizlenmedi uyarısı yok, sarkan tabpanel) testleri kırdı. Tüm kapılar ve e2e yeşil.
* **Dürüst durum:** Yükseklik hedefi (≤ 1.350 px) tutmadı. Kalan yükün çoğu raporun kendisi: Beklenen/Gerçekleşen kutuları, alan meta satırları, ön değerlendirme. Bunu katlamak testçinin asıl işini gizlemek olur; ayrı bir tasarım kararı ister.
* **Ders:** Katlarken iki soru: (1) katlanan şey bir uyarı ya da seçim mi taşıyordu? Taşıyorsa kapalı hâl onu söylemeli. (2) Erişilebilirlik ilişkileri (aria-controls, tabpanel) kapalı hâlde de doğru mu? İkisi de teste yazılabilir.

## Giriş 21 — Gizlemeden kısaltmak ve hedefin tutmadığını söylemek (5 Aralık 2026)

* **Sorun:** A2/A3 sonrası Adım 3 hâlâ 1.603 px'ti; kalan yükün çoğu rapor kartının kendisiydi (930 px). Kartın içeriği testçinin asıl işi; katlanamaz.
* **Ölçüm:** Her alanın altında yalnız "otomatik" yazan bir durum satırı vardı (3 × 30 px). Önizlemenin ilk satırındaki tür çipi, hemen üstteki "Bulgu Türü" seçimini tekrar ediyordu. Sayfa alt başlığı iki satırdı.
* **Dalga A4:** Alan durumu (otomatik / AI önerisi / düzenlendi, maskeleme ve sayaç rozetleri) etiketle aynı satıra taşındı; dar ekranda etiketin altına kırılır. `aria-describedby` bağı aynı kaldı. Tekrar eden tür çipi kaldırıldı; "N veri maskelendi" ortam satırının başına geçti. Alt başlık tek satır oldu ("Raporu gözden geçir, sonra kopyala veya .zip indir."). Hiçbir bilgi kaldırılmadı ya da gizlenmedi.
* **Kanıt:** 1.603 → 1.482 px (kontrol atlanmış yol; e2e bunu ölçer), Kontrol Et'ten geçen normal akışta 1.412 px. CSS +105 B, JS +5 B. Bir satır içi stil kalktı (çıta 91 → 90). İki mutasyon (kutu baş satıra alınırsa, tür çipi geri gelirse) testleri kırdı. İlk yazılan "baş satır" testi değişiklikten önce de geçiyordu: üst öğe alanı da kapsıyordu. "Kutu baş satırda değil" iddiası eklenince doğru sebeple düştü.
* **Dürüst durum:** 1.350 px (1,5 ekran) hedefi tutmadı; normal akışta 62 px, ölçülen yolda 132 px eksik. Kalanı kapatmanın yolları içerik gizlemek (Ön Değerlendirme, adımlar) ya da kartları birleştirmek; bunlar sadeleştirme değil, ödün olur. Çıta 1.500 px'e çekildi ve bu not koda yazıldı.
* **Ders:** Hedef sayısı karar vermeye yarar, tapınılacak bir şey değildir. Ölçüm, hedefe varan yolun artık kullanıcıdan bir şey alacağını gösteriyorsa durup bunu söylemek gerekir. Bir de: yeni testin önce düştüğünü görmeden ona güvenme.

* **Karar (sonradan):** Kullanıcı 1.500 px'i Adım 3 hedefi olarak kabul etti. e2e yorumu buna göre güncellendi; çıta artık bir "geçici durak" değil, gerilemeye karşı bekçi.

## Giriş 22 — README kimin için? (5 Aralık 2026)

* **Sorun:** README 238 satırdı; ilk ekranın altı geliştirici ayrıntısıydı (kalite kapıları tablosu, ağ geçidi ortam değişkenleri, sağlayıcı adres kuralları). Aracı tanımak isteyen bir testçi "ne işe yarar, nasıl kurarım" cevabını arada kaybediyordu. Test sayıları gibi her değişiklikte eskiyen rakamlar da içindeydi (808 birim, 70 e2e: gerçek sayılar çoktan farklıydı).
* **Karar:** README tek okura yazıldı: aracı ilk kez gören kişi. Sıra: ne işe yarar → üç adımda nasıl çalışır → neden (gizlilik, araç bağımsızlığı, isteğe bağlı AI) → 2 dakikada kurulum → dürüst durum → geliştiriciye kısa yol. 238 → 84 satır. Teknik bölümlerin hiçbiri silinmedi; `docs/gelistirici-rehberi.md`'ye taşındı ve eskiyen sayılar çıkarıldı. README sabit sürüm numarası da yazmıyor (sürüm becerisi güncellendi).
* **Görseller:** Akış görseli ve bulgu kaydı ekranları (açık/koyu) yeni Adım 3 düzeniyle, örnek vakayla gerçek uygulamadan Playwright ile yeniden alındı. Akış görseli uygulamanın kendi yazı tipi ve token'larıyla aynı belgede birleştirildi. İlk denemede "Örnek vaka yüklendi" bildirimi içeriğin üstüne binmişti; betik bildirimin kaybolmasını bekleyecek şekilde düzeltildi. Kullanılmayan `paylasilacaklar.png` kaldırıldı.
* **Kanıt:** İki dosyadaki 43 yerel bağlantı ve başlık çapası betikle doğrulandı (0 hata).
* **Ders:** Bir belge birden çok okura hizmet etmeye çalışınca hiçbirine iyi hizmet etmez. Belgede sayı yazacaksan, o sayıyı kimin güncel tutacağını da yaz; tutamıyorsan yazma.

## Giriş 23 — Sürümü hazırlamadan önce son yayını doğrula (5 Aralık 2026)

* **Sorun:** "v0.3.12'yi hazırla" isteği, v0.3.11'in yayınlandığı varsayımıyla geldi. `docs/06`'da "Sürüm v0.3.11 hazırlığı" satırı ve sürüm dosyalarında 0.3.11 vardı. Ama `git tag` ve `gh release view v0.3.11` ikisi de boş döndü: v0.3.11 hazırlanmış, hiç etiketlenmemişti. Son yayın v0.3.10'du.
* **Karar:** v0.3.12 notları v0.3.10'dan bu yana olan her şeyi anlatır ve bunu ilk satırda söyler; aksi hâlde v0.3.11'in içeriği (servis izleme, cURL kopyalama, izleme dışı hata sayacı) hiçbir sürüm notunda görünmezdi.
* **Sürüm notu:** Şimdiye kadar Release gövdesi `--generate-notes` ile üretiliyordu. Bu repo PR kullanmadığı için gövde tek satırdı: değişiklik karşılaştırma bağlantısı. Artık `docs/surum-notlari/v<sürüm>.md` varsa `release.yml` onu gövdeye koyar, karşılaştırma bağlantısı altında kalır; dosya yoksa eski davranış sürer. Notlar commit başlıklarından değil, testçinin fark edeceği değişikliklerden yazıldı.
* **Kanıt:** Bütün kapılar yeşil (typecheck, test, eval, build, gateway smoke, license, secrets, e2e web 76 / eklenti 9); `pnpm pack:ext` 0.3.12 adlı zip üretti, içindeki manifest 0.3.12 ve `minimum_chrome_version` 114.
* **Ders:** Belgedeki "hazırlandı" satırı, bir şeyin yayınlandığının kanıtı değildir. Kaynağın kendisine sor (`git tag`, `gh release list`). Otomatik üretilen notların ne ürettiğine de bir kez bak; bu repoda neredeyse hiçbir şey üretmiyordu.

## Giriş 24 — İç yolu testçinin diline çevirmek (5 Aralık 2026)

* **Sorun:** Adım 2'de her maskelenen verinin altında maskeleme motorunun iç yolu yazıyordu: `networkErrors[0].requestBody.email`, `files[0](network.har).log.entries[3]…`. Bu, geliştirici için doğru ama testçi için anlamsız: sıfırdan başlayan indeks, İngilizce şema alanları, iç içe JSON yolu.
* **Karar:** Yol değiştirilmedi (motor, rapor ve testler ona dayanıyor); yalnızca ekranda çevrildi. `describeRedactionLocation` yolu ayrıştırır ve maskelenmiş paketten hangi istek olduğunu okur: *Ağ hatası POST /api/cart/coupon, istek gövdesi (email alanı)*. Sorgu dizesi ve indeks atılır, uzun yol kısaltılır. Kullanıcı adımları "Adım 2" yerine *Yeniden üretme adımı 2* olarak anılır, çünkü bu ekranın adı zaten Adım 2. Tanımadığı yolu uydurmaz, olduğu gibi gösterir.
* **Kanıt:** 9 saf mantık testi ve 1 bileşen testi önce kırmızıydı. Uçtan uca test gerçek motoru her yol biçimine dokunan bir pakette çalıştırıp hiçbir çıktıda iç yol kalmadığını denetliyor; elle yazılmış örneklerin kaçırabileceği biçimleri (önceden maskelenmiş değer taraması `requestHeaders.Authorization` gibi) böyle yakalanır. 6 mutasyon düştü. 420 ve 320 px'te gözle ve ölçümle bakıldı: satır iki satıra kırılıyor, taşma yok. JS +2.510 B.
* **Bir kaza:** Mutasyon denerken bileşen dosyasını `git checkout` ile geri almak, o dosyadaki henüz commit edilmemiş değişikliği de sildi. Testler sonraki koşuda hemen bunu gösterdi ve değişiklik yeniden uygulandı. Mutasyonu geri almak için yedek kopya kullan, `git checkout` kullanma.
* **Ders:** Bir verinin "doğru" olması onu gösterilebilir yapmaz. Ekran, okuyucunun zaten bildiği şeye (hangi istek, hangi dosya) bağlanmalı; iç kimlik yalnızca makineler içindir.

## Giriş 25 — Başlık ne, alt satır nerede (5 Aralık 2026)

* **Sorun:** Adım 2'de yer satırı sadeleşince başlıklar göze battı: "E-posta Deseni", "TCKN (Checksum)", "API Key Prefix", "PEM Private Key", "Query parametresi (token)", "cURL çerez (-b)". Bunlar kuralın nasıl çalıştığını anlatıyordu, testçinin ne bulunduğunu değil. Bazıları alt satırla aynı şeyi iki kez söylüyordu: "Hassas HTTP Başlığı (Authorization)" ve hemen altında "istek başlığı (Authorization)".
* **Karar:** Başlık ne bulunduğunu söyler ("E-posta adresi", "TC kimlik numarası", "Oturum belirteci (JWT)"), alt satır nerede bulunduğunu. Başlık bir başlık, parametre ya da alan adını yalnızca alt satır onu gösteremiyorsa taşır: serbest metinde yakalanan `password=…` için "Gizli değer (password)", yapısal başlık için yalnızca "Gizli başlık değeri". Ad, motorun kaynağında değişti; hiçbir test ya da tüketici eski adlara bağlı değildi (eval yalnızca hata mesajında alıntılıyor).
* **Kanıt:** 5 yeni test önce kırmızıydı. Biri her kuralı tetikleyip hiçbir adın teknik/İngilizce terim taşımadığını denetliyor. 4 mutasyon düştü (biri sed eşleşmediği için boşa gitti, Python ile yeniden yapıldı). Tüm kapılar yeşil; JS +220 B.
* **Yan bulgu:** Önceki girişteki uçtan uca bekçi HAR `{ name, value }` çifti için `headers(Cookie)` kalıntısını kaçırmıştı, çünkü yasak listesi yalnızca indeks ve şema adlarını arıyordu. Liste `kelime(` parçasını da kapsayınca test hemen düştü; satır artık "içerik (Cookie alanı)". gitleaks de testteki `curl -u kullanıcı:parola` literal'ine takıldı; değer parçalardan kuruldu.
* **Ders:** Bir mutasyon testini "düştü" diye saymadan önce mutasyonun gerçekten uygulandığını doğrula. Bekçi testin yasak listesi, aradığın hatanın biçimleri kadar iyidir; yeni bir biçim görünce önce listeyi genişlet, testin düştüğünü gör, sonra düzelt.

## Giriş 26 — İlk gerçek kullanımın bulduğu dört eksik (5 Aralık 2026)

* **Sorun:** Kullanıcının ilk manuel testi, birçok tasarım turundan sonra hâlâ açık dört sorun buldu: AI beklerken bir şey olduğu görünmüyordu, Jira'ya giden başlık düzenlenemiyordu, bağlantı testi geri bildirimi zayıf ve tutarsızdı, Jira açıklamasında tarayıcı sürümü ve işletim sistemi yoktu.
* **Neden kaçtı:** (1) Örnek vaka gerçek yakalamadan zengindi (`Chrome 131 · macOS 15` elle yazılmıştı); eklenti aslında yalnızca "Chrome" yazıyordu. (2) Hiç gerçek bir Jira kaydı açıp gövdesine bakmadık. (3) Bekleme durumunu "var mı" diye test ettik, "görünüyor mu" diye değil: iskelet çizgisinin zeminle kontrastı yaklaşık 1,1:1'di. (4) Gündem tasarım konseptinden geldi, kullanıcı yolculuğundan değil; gerçek Jira ve AI servisleri olmadan başarı yolları hiç yaşanmadı.
* **Yapılan:** `65b3577` tarayıcı adı ve ana sürümü + işletim sistemi (istemci ipuçlarıyla Windows 10/11 ve macOS sürümü; UA'daki dondurulmuş sürüm uydurulmaz). `bd66118` Jira ekranında düzenlenebilir başlık (255 karakter sınırı, öneriye dön). `e986681` AI bekleme durumu: dönen gösterge, geçen saniye, ne gönderildiği; AI yanıtı testçinin düzenlediği başlığı artık silmiyor. `7b57acd` Jira ve AI bağlantı testi aynı kalıcı sonuç satırını kullanıyor (sürüyor / simgeli yeşil başarı / satır içi hata); ayar değişince sonuç temizleniyor. Yeni CSS yalnızca dönen gösterge (`.qc-spin`, azaltılmış harekette durur); sonsuz animasyon izin listesi testte.
* **Kanıt:** Her iş için test önce kırmızıydı (browser-env hariç: test ve kod birlikte yazıldı, ardından 4 mutasyonla telafi edildi). Son iş için 4 mutasyon düştü. Tüm kapılar yeşil (e2e web 76, eklenti 9). CSS 43.973 / 44.000 (son işte değişmedi), JS 554.703 / 560.000. Bekleme ve başarı durumları önizlemede sahte gecikmeli yanıtla 420 ve 320 px'te gözle görüldü.
* **Açık kalan (kullanıcı kararı):** Etiket: "rastgele" görünen `qacp-<id>` çift kayıt korumasıdır; sabit `extension-qacopilot` etiketi yanına eklenebilir ama yerine geçemez. Jira açıklamasının yeniden düzeni önce önce/sonra örneğiyle gösterilecek.
* **Ders:** Örnek veri gerçek veriden zengin olduğunda doğrulama yalan söyler. Bir özelliği "bitti" saymadan önce gerçek çıktısına (Jira kaydının gövdesi, eklentinin yakaladığı ortam) en az bir kez bak; durumları yalnızca var olduklarına göre değil, görünür olduklarına göre test et.

## Giriş 27 — AI önerisi geldiğinde testçinin metnini korumak (5 Aralık 2026)

* **Sorun:** Ekran düzenlenen alanların korunacağını söylüyordu. AI ve BYO-Chat yanıtı geldiğinde Beklenen ve Gerçekleşen sıfırlanıyordu. BYO-Chat ayrıca başlığı sıfırlıyordu. Eski bileşen testi bu sıfırlamayı bekliyordu.
* **Karar:** AI ve BYO-Chat yeni öneriyi uygular. Testçinin düzenlediği başlık, bulgu türü, Beklenen ve Gerçekleşen korunur. Alanın güncel önerisi **Öneriye dön** ile alınabilir.
* **Kanıt:** İki regresyon testi eski kodda kırıldı ve düzeltmeden sonra geçti. Gecikmeli sentetik AI yanıtıyla Chromium'da aynı testçi metni ekranda, panoda, indirilen ZIP'in JSON raporunda ve yerel Jira taklidine giden açıklamada doğrulandı.
* **Ders:** Bir test arayüzde verilen sözle çelişiyorsa yeşil sonuç eski davranışı korur. Kabul ölçütü hem testçinin yazdığı metnin yaşadığını hem yeni önerinin gerçekten uygulandığını sınamalı.

## Giriş 28 — Bağlantı sonucu hangi ayara ait? (5 Aralık 2026)

* **Sorun:** Adres değişince sonuç satırı temizleniyordu. Önceki istek geç döndüğünde aynı satıra yeniden yazabiliyordu. Oturumda aktif bir anahtar yenisiyle değiştirildiğinde de bağlantının durumu temizlenmiyordu.
* **Karar:** Jira ve AI her denemeyi ayrı izler. İlgili ayar veya oturum anahtarı değiştiğinde sonuç temizlenir ve eski yanıt geçersiz olur. Yalnızca güncel denemenin başarı ya da hatası görünür.
* **Kanıt:** Dört regresyon testi eski kodda kırıldı. Chromium'da Jira B'nin başarısı, A'nın geç yanıtından sonra ekranda kaldı. AI B'ye gerçekten istek gönderilip yanıt alınana kadar başarı görünmedi.
* **Ders:** Bir sonuç satırını temizlemek, bekleyen işlemin artık o satıra ait olmadığını belirtmez. Asenkron durumları ters yanıt sırası ve aktif anahtarı değiştirme adımıyla sınamak gerekir.

## Giriş 29 — Görsel alanı klavyeyle seçip kaydetmek (5 Aralık 2026)

* **Sorun:** Tab ve Escape görsel düzenleyicide çalışıyordu. Klavyeyle gizlenecek bölge seçilemiyordu; axe taraması yine geçiyordu.
* **Karar:** Görsel alanı Tab sırasına alındı. Enter seçimi başlatır ve ekler, oklar taşır, Shift ve oklar boyutlandırır, Escape devam eden seçimi iptal eder. Gizle ve Vurgula aynı seçim kontrollerini kullanır. İptal edilen önizleme gizlenen alan sayısına girmez.
* **Kanıt:** 320 px açık ve koyu temada seçim, odak dönüşü ve yatay taşma ölçüldü. Yeni uçtan uca test, seçili bölgedeki iki farklı pikselin kaydedilen PNG'de eşitlendiğini ve dışarıdaki kontrol piksellerinin korunduğunu denetler. Aynı klavye akışı derlenmiş MV3 eklentisinde de tamamlandı.
* **Ders:** Erişilebilirlik taramasına görev testi ekle. Görsel gizlemede başarıyı, sayaçla birlikte çıktıdaki pikseller üzerinden doğrula.

## Giriş 30 — Karşılama ekranında ilk eylemi belirginleştirmek (5 Aralık 2026)

* **Sorun:** Web’de dosya seçme eylemi, sürükleme ve yapıştırma açıklamasıyla aynı satırdaydı. Dar eklenti panelinde büyük dosya alanı kayıt düğmesiyle yarışıyordu. Masaüstü rehberi kabul edilen biçimleri tekrar ediyordu.
* **Karar:** Web’de **Dosya seç** yerleşik bir düğme olarak öne çıktı. Eklentide **Aktif Sekmede Kaydı Başlat** tek birincil eylem ve dosya alanı daha küçük. Örnek vaka iki yüzeyde de ayrı bir bağlantı düğmesi olarak erişilebilir. Rehber uygulamanın adım adlarını kullanır.
* **Kanıt:** 320 px eklenti başlangıç içeriği 82 px kısaldı. 320, 420 ve 1280 px önizlemelerinde yatay taşma görülmedi. Dosya seçici klavyeyle açılır ve bırakılan HAR Adım 1’e geçer. Yan panel CSS’i 43.973’ten 43.918 bayta düştü.
* **Ders:** İki giriş yolu olan bir ekranda ilk eylemi kullanılan yüzeye göre seç. Erişilebilir ad, eylemi kısa söylemeli. Biçimler ve kısayol açıklama olarak ayrıca okunabilir.

## Giriş 31 — Ağ hatasını incelerken listeyi yerinde tutmak (5 Aralık 2026)

* **Sorun:** Adım 1’de ilk isteğin ayrıntısı açıldığında sekiz hatalık HAR listesindeki hedef satır 383 px aşağı kayıyordu. Hedefi ana hata olarak seçene kadar sayfa 718 px kaydı.
* **Karar:** Web’de 1100 px’den itibaren ağ hataları solda, tek açık istek ayrıntısı sağda. Klavyeyle açışta odak ayrıntı başlığına, Escape ile isteğin satırına gider. Ana hata seçimi kendi düğmesinden yapılır. Dar web ve eklentide ayrıntı satırın altında açılır.
* **Kanıt:** 1280 × 800 Chromium’da aynı sentetik HAR ve aynı dört eylemle satır kayması ve sayfa kaydırması 0 px oldu. Seçilen 404 rapor başlığına taşındı, ekranda ve panoda e-posta maskelendi. Koyu temadaki rozet kontrastı listeye nötr yüzey verilince axe taramasından geçti. Web ve MV3 uçtan uca testleri yeşil. Eklenti CSS’i 43.918 bayt, JS’i 557.052 bayt.
* **Ders:** Ayrıntıyı ayırmanın etkisini aynı kanıtla, satır konumunu ve çıkan raporu birlikte ölçerek denetle. Bu ölçüm yerleşimi sınar. Ekipte bulgu hazırlama süresi ayrı bir kullanım ölçümüdür.

## Giriş 32 — v0.3.13 adayını dağıtım ZIP’iyle doğrulamak (5 Aralık 2026)

* **Kapsam:** GitHub sürüm listesinde son yayımlanan sürüm `v0.3.12`. Sonraki yakalama, maskeleme, AI/Jira ve arayüz iyileştirmeleri `v0.3.13` adayında toplandı.
* **Kanıt:** Kaynak manifesti, paket sürümü, arşiv manifesti ve kılavuz eşleşiyor. Sürüm adayının ZIP’i temiz Chromium profiline yüklendi. Ayarlar’da sürüm görüldü, HAR e-postası maskelendi ve ana hata olarak seçilen 404 rapor başlığına taşındı.
* **Ders:** Derlenmiş klasörü test etmek uygulamayı, dağıtım ZIP’ini açıp yüklemek kullanıcının kurulum yolunu doğrular. Paketleyici çıktı dizinini her çalışmada yeniden oluşturduğu için önceki ZIP’i koruyarak geçici dizinde paketledik.

## Giriş 33 — Yakalanan olguyu modele yeniden yazdırma (6 Aralık 2026)

* **Sorun:** v0.3.13 tarayıcı sürümünü ve işletim sistemini yakalamaya başladı, ama AI ve BYO-Chat taslağında ortam satırı modelin yazdığı metinden geliyordu. Mevcut BYO testindeki örnek yanıt bunu zaten gösteriyordu: yakalanan "Chrome 131 · macOS 15 · 1440×900 · adres" satırı "Chrome 131"e iniyordu. Model sürümü yanlış da yazabilirdi; alanı hiç yazmazsa taslak reddedilip yerel yedeğe düşülüyordu.
* **Karar:** Ortam, maskeleme sayısı gibi yakalanan bir olgudur. Yanıt sözleşmesi artık bu alanı modelden istemiyor ("yazma; sistem ekler"). API yolunda değer maskelenmiş paketten yazılıyor. BYO-Chat'te istem kopyalanırken kaydediliyor (`ByoChatGrounding.environmentSummary`); kopyalama yoksa güncel maskelenmiş paketten alınıyor. Yerel taslak, AI ve BYO artık aynı `formatEnvironmentSummary` fonksiyonunu kullanıyor. Alan eksikse taslak reddedilmiyor.
* **Kanıt:** 4 paket testi ve 2 arayüz iddiası önce kırmızıydı. Bu iddialar sohbetin kısalttığı satırın yerine yakalanan satırın geldiğini ve adresteki gizli değerin maskeli kaldığını denetliyor. 5 mutasyon tek tek düştü. Tüm kapılar yeşil (e2e web 82, eklenti 9). JS 557.569 / 560.000 (+517 B; 2.431 B kaldı).
* **Bir kaza:** İlk mutasyon turunda zsh, `for f in $F` döngüsünde değişkeni boşluklardan bölmedi. Yedekler hiç alınmadı ve mutasyonlar üst üste birikti. Her mutasyonun ne değiştirdiği bilindiği için elle geri alındı ve testler yeniden yeşile döndü. Son üç mutasyon bash dizisiyle, yedeğin alındığı doğrulanarak tek tek yeniden denendi.
* **Ders:** Modelin yazdığı her alan "yorum" değildir. Bir alanın değeri zaten yakalanmışsa modele yeniden yazdırmak, kopyalama hatası için davetiyedir; sözleşmeden çıkar ve yerelden doldur. Mutasyon betiğinde yedeği aldığını doğrulamadan mutasyona başlama.

## Giriş 34 — Kaydın ortamı, onu açanın değil kaydedenindir (6 Aralık 2026)

* **Sorun:** Boş oturuma yüklenen bir HAR, ortamını paneli açan tarayıcıdan alıyordu. Windows'ta Firefox kullanan bir ekip arkadaşının gönderdiği HAR, raporda testçinin kendi macOS Chrome'u olarak görünüyordu. Bu, bir önceki işte AI'ın uydurmasını engellediğimiz bilginin yanlış kaynaktan gelmesiydi.
* **Karar:** `parseHar` kaynak ortamı dosyanın kendisinden okur. Tarayıcı ve işletim sistemi istek başlıklarındaki `User-Agent` ile `sec-ch-ua*` istemci ipuçlarından gelir (Chromium); bunlar yoksa `log.browser` kullanılır (Firefox). Adres sayfa başlığından (Chrome oraya adresi yazar) ya da ilk isteğin adresinden alınır. Dosyada bulunmayan bilgi uydurulmaz; bu durumda panelin tarayıcısı da yazılmaz. Canlı kayıt içeren bir oturuma eklenen HAR yalnızca kanıt ekler ve yakalanan ortamı değiştirmez. Adres her zamanki gibi maskelemeden geçer. Ortam tarayıcı ve işletim sistemi adından ibarettir, kişisel veri değildir.
* **Kanıt:** 5 çekirdek testi ve 1 arayüz testi önce kırmızıydı. Arayüz testi, ortam satırında test ortamının kendi bilgisinin ("Linux") yazdığını gösterdi. İki bekçi baştan yeşil, çünkü bugünkü doğru davranışı koruyorlar: yakalanan ortam korunuyor, HAR adresindeki gizli değer maskeleniyor. 6 mutasyon tek tek düştü; bu kez yedeklerin alındığı mutasyondan önce doğrulandı. Tüm kapılar yeşil (e2e web 82, eklenti 9).
* **Bütçe:** JS 558.617 / 560.000 (+1.048 B). 1.383 B kaldı; sıradaki birkaç iş bütçe kararı gerektirebilir.
* **Ders:** "Varsayılan" bir değer (panelin tarayıcısı) yanlış olduğunda "bilinmiyor"dan daha kötüdür, çünkü doğru görünür. Bir kanıtın ortamı, kanıtı üreten yerden okunmalı.

## Giriş 35 — Bütçe neyi korur? (6 Aralık 2026)

* **Durum:** Yan panel JS'inde 1.383 B, CSS'te 82 B pay kalmıştı; sıradaki her özellik derlemeyi düşürecekti. Kullanıcı kararı: büyümenin dramatik bir sebebi yoksa engel kaldırılır.
* **Ölçüm:** Paket kaynak haritasıyla ayrı dizine derlendi ve baytlar paketlere dağıtıldı: react-dom %38, `packages/ui` %30, zod %10, diğer iç paketler %15, fflate/lucide/react ≈ %5. Beklenmedik bağımlılık ya da kopya paket yok; büyüme özellik kodundan geliyor. Paket ağdan değil eklentiden yüklenir (gzip ≈ 169 KB).
* **Karar:** JS 560 → 640 KB, CSS 44 → 48 KB. Gerekçe `build-extension.mjs` yorumunda; beceriler, `DESIGN.md` ve geliştirici rehberi aynı sayılara çekildi. Bekçinin hâlâ çalıştığı bilerek düşük bütçeyle denendi: derleme düştü.
* **Ders:** Bir bekçinin neyi yakalamak için var olduğunu yaz. Bu bütçe, büyük bir bağımlılığın sessizce girmesini yakalamak içindir; her özellikte bayt pazarlığı yapmak için değil. Eşik bu amaca göre seçilirse hem işe yarar hem iş durdurmaz.

## Giriş 36 — "İlk kez kullanan" ve "özenli görünen" ölçülebilir olunca (6 Aralık 2026)

* **Sorun:** Ertelenen üç tasarım işi (dar Adım 1'de üç kat kutu, önizleme sekmesinin kopyalama biçimiyle karışması, akışta AI sağlayıcı adı) tek tek düzeltilebilirdi. Ancak neye göre "bitti" deneceğini söyleyen bir ölçüt yoktu.
* **Karar:** Kullanıcının iki temeli tasarım becerisinin §1'ine ölçütler hâlinde yazıldı. Temel 1: ilk bulgu en fazla 4 tıklama sürer ve hiçbir karar dayatılmaz; her ekranda tek birincil eylem; çıkmaz yok; jargon yok. Temel 2: metin 4,5:1, gösterge 3:1 kontrast; en fazla iki kat kutu; durumlar görünür; açık ve koyu tema eşit. Sürüm doğrulama becerisine "gerçek çıktıya bak" bölümü eklendi: denetlenemeyen çıktı "doğrulanmadı" olarak raporlanır.
* **Kanıt:** Renk çiftleri tablosu (`contrast-pairs.test.ts`) metin dışı göstergeleri de ölçüyor; muaf tutulan her çift gerekçesiyle yazılı. Test, muaf çiftin hâlâ eşiğin altında olduğunu da doğruluyor, böylece eskiyen muafiyet görünür kalıyor. Tablo iki kusur buldu. Jira "alanlar okunuyor" durumu yalnızca 3:1 eşiğinin altında kalan iskelet çizgisiyle görünüyordu; şimdi dönen gösterge de var. Dönen gösterge esnek satırda 16×21 px'lik bir ovale dönüşüyordu (AI beklemesinde de); `flex: none` ile düzeldi. Tıklama bütçesi ve kutu derinliği e2e'de ölçülüyor.
* **Ders:** "Kolay" ve "özenli" sıfat olarak kalınca her iş kendi ölçüsüyle biter. Sayıya dönünce eski kusurlar da görünür olur. Bu kez iki kusur, aranmadıkları hâlde bulundu.

## Giriş 37 — Görünümü kopyalama biçiminden ayırmak (6 Aralık 2026)

* **Sorun:** Bulgu Kaydı'nda "Önizleme / Markdown / Düz metin / JSON" sekmeleri iki ayrı soruyu birleştiriyordu: "ne görüyorum" ve "ne kopyalanacak". Markdown sekmesinde düzenleme alanı kayboluyor, kullanıcının yazdığı metin bir seçimle gizleniyordu.
* **Karar:** Rapor her zaman düzenlenebilir önizleme olarak görünür. Kopyalama biçimi, biçim panelinde yazım tonunun yanında bir segment grubudur. Kopyalanacak metin istenirse "Kopyalanacak metni göster" ile açılır. `ViewTabs` silindi; bugün gerçek bir görünüm ayrımı olmadığı için sekme de yok. Sağlayıcı adı akıştan çıktı, yalnızca Ayarlar'da duruyor. Adım 1 ayrıntısındaki kod kutusu sol çizgiye indirildi, böylece kutu derinliği 3'ten 2'ye düştü.
* **Kanıt:** "Kopyalama biçimi görünümü değiştirmez" e2e testi biçimi değiştirip düzenleme alanının yerinde kaldığını ölçüyor. 320 px'te biçim ve ton satırlarının aynı düzende kaldığı da ölçülüyor; ilk denemede etiket seçeneklerin üstüne kaymıştı. Satır içi stil sayısı 90'dan 83'e indi. Türkçe metin taraması (`ui-copy.test.ts`) "..." kullanımını ve akışa sızan İngilizce terimleri düşürüyor. Bu tarama 6 dosyada "..." ve bir "charter" sızıntısı buldu.
* **Ders:** Bir kontrol iki soruya birden cevap veriyorsa birini sessizce bozar. Önce soruları ayır, sonra her birine en küçük kontrolü ver.

## Giriş 38 — Durum "var" değil, "görünüyor" olmalı (6 Aralık 2026)

* **Sorun:** Birim testleri durumun DOM'da olduğunu doğruluyordu, ama ekranda görüldüğünü doğrulamıyordu. Oval gösterge ve iskeletle yetinen Jira durumu bu boşluktan geçmişti.
* **Karar:** `state-gallery.spec.ts`, beş durumu (boş, dolu, maskelendi, yükleniyor, hata) gerçek uygulamada tetikliyor. Her biri 320, 420 ve 1280 px'te, açık ve koyu temada ölçülüyor (30 test). Gösterge görünür alana kaymalı, alanı olmalı ve giriş animasyonundan sonra tam opak olmalı. Sayfa yana taşmamalı. Görüntüler inceleme için `test-results/state-gallery/` altına yazılıyor; kapı piksel karşılaştırmaz.
* **Kanıt:** Uyarı kutusunun opaklığını düşüren mutasyon testi düşürdü. Üç tuzak çıktı. Giriş animasyonu sırasında ölçülen opaklık yanlış alarm verdi; animasyonlar bitene kadar beklendi. Dönen gösterge hiç durmadığı için Playwright'ın kendi kaydırması zaman aşımına düştü; DOM'un kaydırması kullanıldı. İlk sürüm Node API'si kullandığı için tür denetimi kapısı düştü; diğer testler gibi fikstür dosyasına geçildi. Tüm kapılar yeşil: birim 1.092, e2e web 127, eklenti 9. JS 557.840 / 640.000, CSS 43.408 / 48.000.
* **Ders:** "Gösterildi" ile "görüldü" farklıdır: boyut, konum ve opaklık ölçülmeden durum kanıtlanmış sayılmaz. Görüntü insana ölçülemeyeni gösterir. Bu kez iki kez yinelenen hata mesajı, ekranda kalan bildirim ve karışık büyük harf kullanımı görüldü.

## Giriş 39 — Bir mesaj, bir yer (6 Aralık 2026)

* **Sorun:** Durum galerisi aynı mesajın birden çok yerde söylendiğini gösterdi. Bozuk HAR'da uyarı ve bildirim aynı cümleyi yineliyordu; cümle de ayrıştırıcının iç mesajını parantez içinde taşıyordu: "HAR okunamadı (Geçersiz HAR JSON formatı.); …". "Örnek vaka yüklendi" bildirimi, ekranın tamamı zaten değiştiği hâlde not alanının üstünde kalıyordu. Bu bildirimin içeriği örttüğü daha önce de görülmüş, ama düzeltilen ürün değil ekran görüntüsü betiği olmuştu (Giriş 22). Adım 3'te atlanan gizlilik kontrolü üç ayrı metinde söyleniyordu.
* **Karar:** Eylem isteyen uyarı satır içinde kalır ve bildirimle yinelenmez; bildirim yalnızca eylem gerektirmeyen sonuçlar içindir. Hata metni ne olduğunu ve ne yapılacağını söyler: "HAR dosyası yarım ya da bozuk. Düz metin olarak eklendi; HAR'ı yeniden dışa aktarıp tekrar deneyebilirsin." Örnek vaka bildirimsiz yüklenir; odak yeni adımın başlığına geçtiği için ekran okuyucu değişikliği yine duyar. Atlanan kontrolü yalnızca Adım 3'ün uyarısı, **Kontrol Et** bağlantısıyla birlikte söyler. Paylaşılacaklar bölümü kontrolü yalnızca yapıldıysa yazar; özet paneli diğer adımlardaki gibi sıradaki adımı gösterir. Adım çubuğundaki "!" ve ekran okuyucu notu ise adımın durumudur, yinelenen bir mesaj değildir; olduğu gibi kaldı.
* **Kanıt:** 7 yeni test önce kırmızıydı. Eski davranışı geri getiren 7 mutasyonun hepsi testleri düşürdü; yedekler her seferinde doğrulandı. Eski davranışı koruyan 4 test yeni kurala göre yeniden yazıldı. Örnek vaka bildirimini yeniden çizim tetikleyicisi olarak kullanan odak testi, artık temiz bir HAR ekleyerek bildirim üretiyor. Her commit'te 8 kapı çalıştı. Son durumda birim 1.099, e2e web 127, eklenti 9 test geçti. JS 557.725 / 640.000. Galerinin yeni görüntülerinde üç düzeltme de görüldü.
* **Ders:** Bir mesajı ikinci kez söylemek onu güçlendirmez, kullanıcıya "bunlar farklı mı?" sorusunu sordurur. Bir sorun ekran görüntüsünde göze batıyorsa düzeltilecek olan betik değil, üründür.

## Giriş 40 — Ekrandaki işaret, sayılanla aynı olmalı (6 Aralık 2026)

* **Sorun:** İki küçük tutarsızlık kalmıştı. AI yanıtı beklenirken İptal düğmesi, durdurduğu şeyden ("AI yanıtı bekleniyor") önce, kendi satırında duruyordu. Adım 1'de yalnızca bir HAR varken boş kategoriler (görsel, hata, adım) işaretli görünüyor, alt çubuk ise "1 kategori seçili" diyordu. Doğru olan alt çubuktu: boş kategori pakete hiçbir şey eklemez.
* **Karar:** Bekleme satırı önce durumu, sonunda İptal'i gösteriyor; düğme canlı bölgenin dışında, bu yüzden güncellemelerde duyurulmuyor. Eskiden "AI ile Geliştir" yerinde İptal'e dönüştüğü için odak kendiliğinden korunuyordu. Artık ikisi ayrı öğe olduğundan odak başta İptal'e, yanıt gelince ya da iptal edilince "AI ile Geliştir"e taşınıyor. Kullanıcı odağı başka yere götürdüyse odak çalınmıyor. Boş kategoriler işaretsiz ve devre dışı; nedenini satırın kendi alt yazısı söylüyor. Satırın üstü çizilmiyor, çünkü kullanıcı bir şeyi dışlamadı. Boş satıra tıklamak seçimi değiştirmiyor.
* **Kanıt:** 6 yeni test önce kırmızıydı. 320 px'te durum metni tüm genişliği alıp İptal'i alt satıra itti; e2e ölçümü bunu yakaladı ve durum bloğunun genişliği sıfır tabandan başlatılınca düzeldi. Bir mutasyon ilk turda yaşadı: boş satıra tıklama koruması kaldırılınca hiçbir test düşmedi. Çünkü gizlice değişen seçim, ekranda görünmüyordu. Gerçek zarar sonradan ortaya çıkıyordu: hata kaydı gelince kategori işaretsiz kalıyordu. Test bu senaryoyla güçlendirildi ve mutasyon artık düşüyor. Her commit'te 8 kapı çalıştı. Son durumda birim 1.104, e2e web 127, eklenti 9 test geçti. JS 558.310 / 640.000, CSS 43.719 / 48.000.
* **Ders:** Ekranda gösterilen değer (işaret) ile hesaplanan değer (sayı) tek bir kaynaktan gelmeli. Yaşayan bir mutasyon, testin yanlış yere baktığını gösterir. Görünmeyen bir durum değişikliği ancak sonucunun göründüğü an ölçülebilir.
* **Ek (aynı gün):** Oturum Özeti kartında da İptal aynı biçimde yükleniyor durumunun üstündeydi. Kart aynı bekleme satırına geçti. Odak taşıma, iki panelin ortak kullandığı `useSwapFocus` hook'una alındı. Bir kaza da oldu: önceki commit'te Prettier, projede ayar dosyası olmadığı için kendi varsayılanıyla çalıştı ve `AiAssistPanel.tsx` çift tırnağa döndü. Dosya eski biçiminden yeniden kuruldu. Ders: bu repoda dosyayı toptan biçimlendirme; yalnızca değiştirdiğin satırları düzenle.

## Giriş 41 — Cümle düzeni ve dönen kutunun boyu (6 Aralık 2026)

* **CI dersi:** Push'tan sonra CI, dönen göstergenin boyut testini düşürdü: 16 px beklenirken 18–19,6 px ölçüldü. Test, sürekli dönen bir öğenin dış kutusunu ölçüyordu. Döndürülmüş karenin dış kutusu açıya göre büyür; yerelde ölçüm hep dönüşün başına denk geldiği için fark edilmemişti. Boyut artık dönüşten etkilenmeyen yerleşim ölçüsünden (offset) okunuyor, merkez ise dış kutudan; dönüş merkezi değiştirmez. Test beş tekrarda 30/30 geçti ve eski oval kusuru hâlâ yakalıyor. Ders: hareket eden bir öğeyi ölçerken hareketin ölçüye karışıp karışmadığını sor. Yerelde geçen bir ölçüm, zamanlamaya bağlıysa kanıt değildir.
* **Cümle düzeni:** 79 düğme, başlık ve etiket cümle düzenine çekildi: akış, Jira'ya aktarma ve Ayarlar. Kural `ui-copy.test.ts` içinde ölçülüyor. Büyük harf yalnızca şu yerlerde kalıyor: ilk kelime, nokta ya da iki noktadan sonrası, özel adlar ve tuş adları (`PROPER` listesi), tamamı büyük kısaltmalar ve akışın üç adım adı. Adım adları AGENTS.md'deki ürün adlarıdır. Tarama sırasında çıkarıcının `&amp;` içeren metinleri, içerdikleri `;` yüzünden kod sanıp atladığı ortaya çıktı; bu düzeltildi. İlk kapı turunda tıklama bütçesi testi düştü, çünkü döngü birincil düğmede büyük harfe duyarlı `/Kopyala/` arıyordu. Tek bir etiketi eski hâline döndüren mutasyon kuralı düşürüyor. Tüm kapılar yeşil: birim 1.109, e2e web 130, eklenti 9.
* **Kapsam dışı bırakılan:** Kopyalanan rapor ve Jira çıktısındaki başlıklar ("Bulgu Türü:") ve bulgu türü adları ("Fonksiyonel Bulgu") başlık düzeninde kaldı. Bunlar çıktı biçimidir ve ekibin Jira kayıtlarını etkiler; değiştirmek ayrı bir karardır. Bulgu türü adları arayüzdeki seçimde de görünüyor.
* **Ders:** Bir metin kuralı, kendisine bağlı testleri de görünür kılar. Etiketi büyük-küçük harfe duyarlı arayan testler bu değişiklikte ortaya çıktı.

## Giriş 42 — Süreci başlatan düğme bunu hissettirmeli (6 Aralık 2026)

* **Sorun:** Eklentinin ilk ekranındaki "Aktif sekmede kaydı başlat" düğmesi, kullanıcının deyişiyle fazla resmi ve bilgilendirici duruyordu. Etiket hangi sekmenin kaydedileceğini açıklamaya çalışıyor, düğme de diğer birincil düğmelerden farksız, sabit bir ikonla duruyordu. Oysa bu düğme bütün süreci başlatıyor.
* **Karar:** Etiket "Kaydı başlat" oldu. Hangi sekmenin kaydedileceğini altındaki açıklama satırı söylüyor: "Bu sekmedeki adımlar, ağ ve konsol hataları kayda alınır." Satır düğmeye `aria-describedby` ile bağlı. Lucide ikonu yerine CSS ile çizilmiş bir kayıt işareti var: halka ve küçük bir iç nokta. Başlangıç ekranı açıldığında halka bir kez dışa doğru dalgalanıyor (davet). Üzerine gelince ya da klavyeyle odaklanınca nokta halkayı dolduruyor; basınca düğme hafifçe içe çöküyor. Kayıt bu düğmeyle başladıysa "Kayıt açık" yanındaki canlı nokta bir kez yanıyor; böylece işaret kaydın kendisine dönüşüyor. Panel kayıt sürerken yeniden açılırsa yanma oynamıyor, çünkü başlatma anı o panelde yaşanmadı. Hepsi tek seferlik, en fazla 400 ms sürüyor ve yalnızca transform ile opaklığı oynatıyor. Parlama ya da sonsuz döngü yok. Reduced-motion altında davet hiç oynamıyor, çünkü gecikmesi kısaltılmayan süre boyunca halkayı gösterirdi.
* **Kanıt:** 4 yeni birim testi önce kırmızıydı. `design-tokens.test.ts` artık her an seçicisinin animasyon adını okuyor ve o keyframe'in yalnızca transform ve opaklık içerdiğini doğruluyor; önceden yalnızca mühürün keyframe'i denetleniyordu. Eklenti e2e'si gerçek Chromium'un animasyon nesnelerinden ölçüyor: davetin tek sefer ve 400 ms içinde oynadığını, hover'da noktanın dolduğunu, reduced-motion altında davetin hiç oynamadığını ve canlı noktanın yanmasının sonlu olduğunu doğruluyor. 5 mutasyonun hepsi testleri düşürdü; yedekler doğrulandı. 8 kapı yeşil: birim 1.113, e2e web 130, eklenti 9. JS 558.644 / 640.000, CSS 44.836 / 48.000. İlk kare şeridinde dalga ve hover dolması koyu temada silik kaldı. Başlangıç opaklığı, yayılma ve dinlenmedeki nokta küçüklüğü buna göre ayarlandı.
* **Ders:** Hareket bilgi taşıyorsa kural ihlali değil, kuralın amacıdır. Burada taşıdığı bilgi "buradan başlar" ve "başladı". Etikete sığmayan açıklama, düğmeyi ağırlaştırmak yerine bağlı açıklama satırına gider.

## Giriş 43 — Canlılık veriden gelir; geçiş gecikme getirmemeli (8 Aralık 2026)

* **Sorun:** Arayüz sakin ama bir şey olduğunu her zaman hissettirmiyordu. En belirgin örnek AI yanıtıydı: "Taslak AI ile güncellendi." diyordu ama neyin değiştiğini söylemiyordu.
* **Karar:** Her tepki gerçek bir değişime bağlandı. AI yanıtı değişen alanları sayıp adlandırıyor, alanın kendisinde rozet ve tek seferlik vurgu var. Tamamlanan adımın çizgisi doluyor, sayılar değişince yerine oturuyor, .zip indirilince düğme onaylıyor.
* **Denenip bırakılan:** Adımlar arası yön bilgili kayma için View Transitions. Tarayıcı önce eski ekranın görüntüsünü alıp güncellemeyi bir sonraki kareye bırakıyor. Tıklamadan hemen sonra ölçen 11 e2e testi eski ekranı okudu. Testleri bekletmek mümkündü, ama aynı gecikme gerçek kullanıcıda odak ve art arda tıklamayı da etkilerdi. Veri taşımayan bir süs için bu bedel ödenmedi.
* **Kanıt:** Yeni testler önce kırmızıydı, 19 mutasyonun hepsi sonunda düştü. Reduced-motion kuralı birim testinde geçiyordu ama gerçek Chromium'da çalışmıyordu: aynı özgüllükteki temel kural dosyada sonra geldiği için onu eziyordu. Bunu e2e yakaladı.
* **Ders:** Hareket, neyin değiştiğini göstermiyorsa gürültüdür. Bilgi her zaman metinde de bulunmalı, hareket yalnızca dikkati oraya çekmeli. CSS kuralının "var olması" ile "uygulanması" farklıdır; kaskadı ancak gerçek tarayıcı doğrular.
