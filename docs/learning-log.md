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
  * **Minimum İzin & Sıfır Debugger Bandı:** `sidePanel`, `activeTab`, `storage`, `scripting` izinleriyle (global `<all_urls>` istemeden) yalnızca aktif test sekmesinde `MAIN` world (`page-interceptor.js`) ve `ISOLATED` world (`content.js`) enjeksiyonu; `chrome.tabs.captureVisibleTab` + `Alt+Shift+B` kısayolu.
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
