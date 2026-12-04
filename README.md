# QA Exploratory Co-Pilot

> **%100 İzin Verici Açık Kaynak (MIT) · Yerel PII Maskeleme · Araç-Agnostik Bulgu Paketi · Opsiyonel Dinamik Kurumsal Jira · Evrensel LLM Desteği**

Manuel ve keşifsel test süreçlerinde (**Web, Mobil, API**) ekran görüntüsü, tıklama adımları, hatalı `4xx/5xx` ağ istekleri, konsol/cihaz logları ve `cURL`/`HAR` kanıtlarını tek yerde toplayan; tüm hassas verileri **tarayıcı içinde yerelde maskeleyip** yapısal bulgu raporuna dönüştüren açık kaynak QA asistanı.

---

## Temel Yetenekler

1. **Araç-Agnostik Genel Bulgu Akışı (Jira Zorunlu Değil):**
   * Günlük test akışı **`1. Yakala → 2. Kontrol Et (Gizlilik) → 3. Bulgu Kaydı`** şeklinde Jira'ya bağımlı olmadan tamamlanır.
   * Çıktılar **Önizleme**, **Standart Markdown**, **Düz Metin**, **JSON** veya maskelenmiş tam kanıt **`.zip` paketi** olarak kopyalanır/indirilir (GitHub Issues, Linear, GitLab, Azure Boards, e-posta veya Slack'e doğrudan yapıştırılabilir).
   * Jira aktarımı **varsayılan olarak kapalıdır** (sade arayüz); `Ayarlar → Bulgu ekranında Jira aktarımını göster` anahtarıyla açılır.

2. **Opsiyonel Dinamik Kurumsal Jira Motoru (`packages/jira-kit` + `apps/gateway`):**
   * **Proje ve Bulgu Türüne Göre Dinamik Alanlar:** Farklı Jira projeleri (`PAY`, `MOB`, vb.) ve bulgu türleri (`Fonksiyonel`, `Regresyon`, `UI/UX`, `API/Entegrasyon`) kendi zorunlu `customfield_*` alanlarını ve koşullu kurallarını (ör. `Test Ortamı = Prod` → `Prod Olay / Değişiklik No` zorunlu) dinamik olarak uygular.
   * **Canlı `createmeta` + Ekip Profili Birleşimi:** Jira Data Center 9.x (otomatik 8.x fallback) ve **Jira Cloud (REST v3)** `createmeta` uç noktalarından (sayfalamalı) gelen zorunlu alanlar ile `config/team-config.example.json` profilleri deterministik biçimde birleştirilir. İstenen bulgu türü projede yoksa sessizce başka tür seçilmez; mevcut türler listelenir.
   * **Jira Cloud:** Basic Auth (e-posta + API token; e-posta zorunlu), açıklama alanı **ADF** olarak gönderilir.
   * **3 Fazlı İdempotent Aktarım:** `Issue Oluştur → Maskelenmiş Ekleri Yükle (X-Atlassian-Token: no-check) → İlişkili Kayıtları Bağla`. Kısmi hata durumunda yeni bug açmadan yalnızca başarısız ek/link tekrar denenir; Jira'da zaten var olan ek ve linkler yeniden yüklenmez.
   * **Çift Kayıt Koruması:** Her bulgu `qacp-<bulgu-id>` etiketiyle damgalanır; oluşturmadan önce ve bağlantı koptuğunda JQL ile mevcut kayıt aranır. Sonuç doğrulanamazsa `unknown` durumu döner ve körlemesine tekrar denenmez.
   * **Sıfır PAT Sızıntısı:** Jira PAT / API token asla `team-config.json` dosyasına veya `localStorage` içine yazılmaz (Web: yalnızca RAM belleği; Chrome/Edge Eklenti: uçucu `chrome.storage.session`).

3. **3 Katmanlı Yerel PII & Sır Maskeleme (`packages/redaction`):**
   * **Katman 1 (Yapısal):** `Authorization`, `Cookie`, `X-Api-Key` ve ada göre hassas sayılan başlıklar, iç içe JSON/URL anahtarları, `password=...` biçimleri (kapanmamış tırnak dahil), cURL `-u/-b/-H` ve HAR `name/value` çiftleri.
   * **Katman 2 (Checksum Doğrulamalı):** Algoritmik doğrulamalı **TCKN**, **Mod-97 TR IBAN**, **Luhn Kredi Kartı**, **JWT**, **API/Private Key**, e-posta ve telefon numaraları (masum sipariş/takip numaralarına dokunmaz).
   * **Katman 3 (Görsel Gizle & Vurgula):** Dahili HTML5 `<canvas>` editörüyle ekran görüntüsündeki hassas bölgeleri geri alınamaz pikselleme ile kalıcı gizleme, hata bölgelerini yüksek kontrastlı çerçeveyle vurgulama ve `Ctrl/⌘+Z` geri alma.

4. **Evrensel LLM Sağlayıcı Mimarisi (`packages/llm-adapters`) & Keşif Oturumu Özeti (`SessionReport`):**
   * **Çevrimdışı & Kişisel AI Üyelikleri:** `Mock / Offline`, **`BYO-Chat`** (ChatGPT Plus, Claude Pro, GitHub Copilot Chat için ToS-dostu maskelenmiş prompt kopyala → Zod doğrulamalı JSON yapıştır).
   * **Kurumsal Bulutlar:** Azure OpenAI, Azure Claude (AI Foundry). Google Vertex AI ve AWS Bedrock adaptörleri kodda bulunur ancak yalnızca Gateway üzerinden çalışacak şekilde tasarlandı; Gateway'de karşılık gelen rotalar henüz yok, bu yüzden **arayüzde gizlidir** (bkz. `docs/03` ADR-08).
   * **Geliştirici & Yerel Modeller:** GitHub Models, Anthropic Claude API, OpenAI API, Google Gemini API, **Ollama / LM Studio (`localhost`, %100 offline)**, OpenRouter / LiteLLM.
   * **Doğrudan UI Entegrasyonu & İptal:** `Ayarlar` üzerinden yalnızca oturum belleğinde tutulan API anahtarı (Web: RAM, Eklenti: `chrome.storage.session`) veya anahtarsız `Ollama` ile Adım 3'te **`AI ile Geliştir`** (gerçek `AbortController` iptali + otomatik Mock yedekleme bildirimi) ve **`Keşif oturumu özeti`** (`SessionReport` + Markdown kopyalama) çalışır.
   * Tüm LLM çağrıları `<UNTRUSTED_EVIDENCE>` prompt-injection izolasyonu, son savunma PII kontrolü ve otomatik Mock fallback korumasıyla çalışır. Altı HTTP sağlayıcıda zaman aşımı, kullanıcı iptali, 429/5xx için yeniden deneme ve kesilmiş çıktı hatası vardır; model çıktısı şemadan geçer, `evidenceRefs` gerçek kimliklerle kesiştirilir ve metin alanları yeniden maskelenir. Oturum özeti de aynı maskeleme hattından geçer.

5. **İki Çalışma Kanalı — Tek Ortak "Zero-Confusion" UI (`packages/ui`):**
   * **Chrome / Edge MV3 Side Panel (`apps/extension`):** Debugger uyarı bandı çıkarmadan sessiz `console.error`, `4xx/5xx` network, tıklama/gezinme/form gönderimi adımı kaydı (şifre ve hassas alan değerleri okunmaz) + `Alt+Shift+B` ile paneli açıp anlık bulgu yakalama. Yakalanan son bulgu IndexedDB'de saklanır ve panel yeniden açılınca geri yüklenir. Kayıt başlarken isteğe bağlı site izni istenir; yakalama çalışamıyorsa nedeni kısa bir ipucuyla gösterilir (sessiz arıza yok).
   * **Standalone Web Paneli (`apps/web`):** Eklenti kurmadan mobil ekran görüntüsü, Android Logcat (threadtime/brief) ve iOS crash raporu, `.har` (base64 gövde, bozuk girdiye dayanıklı) ve Chrome "Copy as cURL" (`$'...'`) kanıtlarını işleme.

---

## Hızlı Başlangıç

**Gereksinimler:** Node.js `>= 22.0.0` ve `pnpm 10+`

```bash
# 1. Bağımlılıkları kur
pnpm install

# 2. Standalone Web Panelini çalıştır (http://localhost:4173)
pnpm dev:web

# 3. Chrome / Edge MV3 Eklentisini derle (çıktı: apps/extension/dist)
pnpm build:ext
# Chrome/Edge'de: chrome://extensions -> Geliştirici Modu -> "Paketlenmemiş öğe yükle" -> apps/extension/dist seç

# 4. (Opsiyonel) Web Paneli için Kurumsal Jira CORS/SSRF BFF Gateway'ini başlat (http://127.0.0.1:8787)
# JIRA_ALLOWED_ORIGINS zorunludur (boşsa gateway başlamaz). Web paneli farklı origin'deyse CORS_ORIGIN ver.
JIRA_ALLOWED_ORIGINS="https://jira.kurum.internal" CORS_ORIGIN="http://localhost:4173" pnpm dev:gateway

# Docker ile (yayını yalnızca yerel arayüze bağla)
docker build -f apps/gateway/Dockerfile -t qa-copilot-gateway .
docker run --rm -p 127.0.0.1:8787:8787 -e JIRA_ALLOWED_ORIGINS="https://jira.kurum.internal" qa-copilot-gateway
```

**Gateway ortam değişkenleri:**

| Değişken | Anlamı |
| :--- | :--- |
| `JIRA_ALLOWED_ORIGINS` | **Zorunlu.** Virgülle ayrılmış izinli Jira origin listesi; boşsa gateway başlamaz (fail-closed). |
| `CORS_ORIGIN` | İzin verilecek web paneli origin'i. Verilmezse CORS kapalıdır. |
| `HOST` / `PORT` | Dinleme adresi (varsayılan `127.0.0.1`) ve portu (`8787`). |
| `ALLOW_INSECURE_DEV=1` | **Yalnızca geliştirme:** `http://` ve ham IP Jira adreslerine izin verir; web panel CORS'unu otomatik açar. |

> **Güvenlik notu:** Gateway kendi başına kimlik doğrulaması yapmaz; yalnızca yerel arayüze bağlanarak korunur. Dışa açacaksan ters proxy (TLS + erişim kontrolü) arkasına koy. DNS rebinding'e karşı koruma yoktur (izinli host güvenilir sayılır).

---

## Otomatik Kalite, Güvenlik ve Eval Kapıları

Her değişiklik aşağıdaki 8 otomatik kapıdan geçer (GitHub Actions CI ile de doğrulanır; CI ayrıca gateway duman testini ve Docker build + konteyner duman testini koşar):

| Komut | Ne Doğrular? |
| :--- | :--- |
| `pnpm typecheck` | Tüm 10 monorepo paketinde katı TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `pnpm test` | Çekirdek şemalar, pozitif+negatif PII testleri, Jira dinamik alan/client, prompt, LLM adaptörleri, eklenti ve Gateway birim testleri |
| `pnpm eval` | **25 sentetik altın vaka** + 6 düşmanca "kötü LLM" fikstürü üzerinde deterministik Hard-Gate'ler: PII=0 sızıntı (prompt, taslak, Wiki, `.zip`, Jira payload, oturum özeti), Prompt Injection izolasyonu, şema/Wiki geçerliliği, kanıt bağı (halüsinasyon). Gerçek LLM değil Mock ile koşar. |
| `pnpm build` | `apps/web`, `apps/extension` (MV3 `dist/`) ve `apps/gateway` (`dist/server.mjs`) üretim paketleri; enjekte edilen eklenti betikleri için boyut bekçisi |
| `pnpm test:e2e` | Playwright + `@axe-core/playwright`: **420px Side Panel & 1280px Desktop** (axe) ve **320–1280px düzen ölçümü** (taşma, satır kırılması, PAT bağlı Jira footer, hizalama), **Light & Dark**, **0 WCAG 2.1 AA ihlali**, **0 yatay taşma** + gerçek Chromium `--load-extension` MV3 testi (kayıt, sekme bağlamı, yakalama, IndexedDB geri yükleme). **Not:** e2e derlenmiş paketi sunar; kaynağı değiştirdiysen önce `pnpm build` çalıştır. |
| `pnpm license:check` | Tüm bağımlılık ağacında yalnızca izin verici OSS lisansları (`MIT`, `Apache-2.0`, `ISC`, `BSD`, `0BSD`, `Unlicense`, `CC0-1.0`, fontlar için `OFL-1.1`; dev-only istisnalar: `axe-core`/`@axe-core/playwright` MPL-2.0, `caniuse-lite` CC-BY-4.0; 0 copyleft/ticari ihlal) |
| `pnpm --filter @qa-copilot/gateway smoke` | Derlenmiş Gateway ESM paketinin `/health` başlatma testi (loopback port) |
| `pnpm secrets:check` | `gitleaks` ile tüm çalışma dizininde sıfır PAT/API anahtarı sızıntısı |

---

## Monorepo Yapısı

```text
qa-copilot/
├── apps/
│   ├── web/                # Standalone Web Paneli (Vite + React)
│   ├── extension/          # Chrome / Edge Manifest V3 Side Panel Eklentisi
│   └── gateway/            # Opsiyonel İnce Kurumsal Jira BFF (Hono + zorunlu allowlist + SSRF koruması + Dockerfile)
├── packages/
│   ├── core/               # Isomorphic EvidenceBundle & dinamik Jira TeamConfig Zod şemaları, HAR/cURL/Logcat ayrıştırıcılar
│   ├── redaction/          # Sıfır-ağ 3 katmanlı yerel PII/Secret maskeleme motoru
│   ├── jira-kit/           # Araç-agnostik rapor biçimlendiriciler (Markdown/Wiki/ADF), .zip paketleyici, createmeta + field resolver + Jira REST v2 (DC) / v3 (Cloud) istemcisi
│   ├── prompts/            # Versiyonlu prompt şablonları, <UNTRUSTED_EVIDENCE> izolasyonu, token kırpıcı
│   ├── llm-adapters/       # 12 sağlayıcı adaptörü (10'u arayüzde seçilebilir), dayanıklı HTTP, çıktı koruması, BYO-Chat & ResilientLlmClient
│   └── ui/                 # Paylaşılan Zero-Confusion tasarım sistemi & React ekranları (HostBridge)
├── evals/                  # 25 sentetik altın vaka, 6 kötü-LLM fikstürü, deterministik grader'lar & promptfoo üretim köprüsü
├── config/
│   └── team-config.example.json  # Çoklu proje (PAY/MOB) & bulgu türü (Fonksiyonel/Regresyon) örnek ekip şablonu
├── docs/                   # Faz 1–5 mimari/UX dokümanları, İyileştirme Planı (Dalga 1–8), Eklenti UX Benchmark & Öğrenme Günlüğü
└── prototype/index.html    # Kurulumsuz erken aşama etkileşimli UI prototipi
```

---

## Dokümantasyon ve Öğrenme Kaynakları

* **Faz 1:** [Fizibilite ve İhtiyaç Analizi](docs/01-fizibilite-ve-analiz.md)
* **Faz 2:** [UX, Esneklik ve Kullanılabilirlik Tasarımı](docs/02-ux-ve-esneklik-tasarimi.md)
* **Faz 3:** [Teknik Altyapı ve AI Araç Stratejisi](docs/03-teknik-mimari-ve-ai-stratejisi.md)
* **Faz 4:** [Görsel Tasarım Sistemi & İnteraktif UI Prototipi](docs/04-tasarim-sistemi-ve-ui-prototipi.md)
* **Faz 5:** [Geliştirme Süreci, Eval Stratejisi ve Pilot Planı](docs/05-gelistirme-sureci-ve-pilot-plani.md)
* **İyileştirme:** [Tasarım + İşlevsellik Denetimi ve Dalga 1–8 Planı](docs/06-iyilestirme-plani.md)
* **Benchmark:** [Eklenti UX Benchmark ve Dalga 8 Tasarımı](docs/07-eklenti-ux-benchmark-ve-tasarim.md)
* **Günlük:** [Öğrenme Günlüğü (`docs/learning-log.md`)](docs/learning-log.md)
* **Anayasa:** [Geliştirme & Tasarım Kuralları (`AGENTS.md`)](AGENTS.md)

## Bilinen Sınırlar (Dürüst Durum)

Bunlar kod ve CI düzeyinde test edildi; aşağıdakiler **canlı ortamda henüz doğrulanmadı**:

* Gerçek bulut LLM'leri (altı sağlayıcı yalnızca sahte `fetch` ile test edildi) ve gerçek **Jira Cloud / Data Center** örneği.
* Gerçek Chrome'da sayfa yüklenirken enjeksiyon zamanlaması, izin penceresi ve `Alt+Shift+B` ile panel açma (headless e2e bunları kapsamaz).
* `pnpm eval` gerçek bir modelin davranışını (PII geri yazma, injection'a uyma) ölçmez.
* Gateway kimlik doğrulaması yoktur; DNS rebinding korunmaz.

Ayrıntılar ve diğer sınırlar için [docs/06-iyilestirme-plani.md](docs/06-iyilestirme-plani.md) dosyasına bakın.

## Lisans

Bu proje **MIT Lisansı** altında %100 açık kaynak ve öğretici amaçlı olarak yayımlanmıştır. Ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.
