# Faz 5: Geliştirme Süreci, Eval Stratejisi ve Pilot Planı

> **Proje:** QA Exploratory Co-Pilot  
> **Durum:** Taslak v1 (Uygulama ve pilot kılavuzu)  
> **Amaç:** Tasarımı tamamlanan ürünü **düşük riskli, öğretici ve ölçülebilir dikey dilimler (Vertical Slices)** halinde geliştirmek; kalite/lisans/eval kapılarıyla güvenceye almak ve gerçek QA ekibinde pilotlamak.  
> **Önceki Fazlar:** [Faz 1 — Fizibilite](01-fizibilite-ve-analiz.md) · [Faz 2 — UX Tasarımı](02-ux-ve-esneklik-tasarimi.md) · [Faz 3 — Teknik Mimari](03-teknik-mimari-ve-ai-stratejisi.md) · [Faz 4 — Tasarım Sistemi & Prototip](04-tasarim-sistemi-ve-ui-prototipi.md)

---

## 1. Neden "Dikey Dilimler (Vertical Slices)" ile Geliştiriyoruz?

Klasik yaklaşımda önce haftalarca altyapı, sonra tüm UI, en son entegrasyon yazılır; ürün ancak en sonda çalışır hale gelir. Bunun yerine **Dikey Dilim** stratejisi izliyoruz:

* **Neden?** Her dilimin sonunda çalışan, elle denenebilir ve birim/eval testinden geçmiş somut bir çıktı elde etmek istiyoruz. Ayrıca paketleri ilk günden yığmak yerine **ihtiyaç anında (Just-in-Time)** kurarak her kütüphanenin rolünü öğreniyoruz.
* **Sonuç:** Daha **Dilim 2** sonunda (eklenti veya bulut LLM anahtarı beklemeden) Mobil/API ve Web HAR kanıtlarını maskeleyip Jira Data Center Wiki Markup üreten çalışan bir ürünümüz olur; risk en başından sıfırlanır.

---

## 2. Sprint 0 ve 5 Dikey Dilim Yol Haritası

### Sprint 0 — Altyapı, Açık Kaynak Lisans Kapısı & Ajan Anayasası
* **Ne Yapacağız?**
  * Yerel eksik araçların kurulumu (`pnpm`, `gitleaks`).
  * `pnpm-workspace.yaml` monorepo iskeleti (`apps/`, `packages/`, `evals/`, `config/`).
  * Kök dosya standartları: `LICENSE` (**MIT**), `AGENTS.md` (mimari & tasarım kuralları), `.gitignore`, `config/team-config.example.json`.
  * Otomatik lisans kontrol betiği (`pnpm licenses list --json` ile beyaz liste dışı paketleri reddeden kapı) ve `gitleaks` pre-commit sır taraması.
* **Neden İlk Adım Bu?** Güvenlik, lisans temizliği ve kod standartları sonradan eklenmez; temele konulduğunda sonraki tüm kodlama adımlarını otomatik korur.
* **Bitti Tanımı (DoD):** `pnpm test`, `pnpm typecheck`, `pnpm license:check` ve `gitleaks detect` komutları sıfır hatayla geçer.

---

### Dilim 1 — Çekirdek Veri Modeli & Yerel PII Maskeleme Motoru
* **Paketler:** `packages/core` (kanıt şemaları, HAR/cURL/Logcat/iOS parser, gürültü filtresi) + `packages/redaction` (3 katmanlı deterministik maskeleme).
* **Yeni Açık Kaynak Bağımlılıklar:** `zod`, `vitest` (sıfır tarayıcı veya bulut SDK bağımlılığı!).
* **Neden İlk İş Mantığı Dilimi Bu?** Ürünün kurumsal güven temeli **yerel maskelemedir**. Bunu arayüzden bağımsız saf TypeScript + yüksek test kapsamıyla bitirmek, üst katmanların tamamına %100 güven verir.
* **Bitti Tanımı (DoD):**
  * TCKN (10/11. hane checksum), IBAN (Mod-97), Kredi Kartı (Luhn), JWT, Bearer/Cookie/Header, E-posta, TR telefon ve özel ekip regex'leri için pozitif + negatif (false-positive) `Vitest` testleri **%100 yeşil**.
  * Sentetik adversarial veri setinde **%0 PII sızıntısı**.

---

### Dilim 2 — Ortak UI, Görsel Blur Editörü & Evrensel Web Paneli (İlk Çalışan Demo!)
* **Paketler:** `packages/ui` (`HostBridge` arayüzü + `tokens.css` + Yakala / Canvas Blur / Privacy Gate / Draft Studio) + `packages/jira-kit` (Wiki Markup & Cloud Markdown formatter + `.zip` paketleyici) + `apps/web` (Standalone Mobil/API çalışma alanı).
* **Yeni Açık Kaynak Bağımlılıklar:** `react`, `vite`, `tailwindcss`, `shadcn/ui`, `lucide-react`, `zustand`, `cmdk`, `sonner`, `fflate`, `idb`.
* **Neden Eklentiden Önce Web Paneli?** `packages/ui` bileşenlerini normal tarayıcıda geliştirmek ve doğrulamak çok daha hızlıdır; ayrıca IT eklenti onayı gerektirmeden Mobil & API testçileri için **ilk kullanılabilir MVP** ortaya çıkar (Mock / Ham Kopyala moduyla).
* **Bitti Tanımı (DoD):**
  * Sürükle-bırak / `⌘+V` ile HAR, cURL, Logcat ve ekran görüntüsü yüklenebiliyor.
  * `<canvas>` üzerinde geri alınamaz pikselizasyon/blur çalışıyor ve EXIF temizleniyor.
  * Privacy Gate onayından sonra tek tıkla Jira Data Center Wiki Markup kopyalanıp maskelenmiş `.zip` indirilebiliyor.
  * 410px ve 1280px görünümlerinde Light/Dark tema + `axe-core` kontrast kontrolü geçiyor.

---

### Dilim 3 — Chrome / Edge MV3 Side Panel Eklentisi
* **Paketler:** `apps/extension` (`ExtensionBridge` + Side Panel + Content Script + `MAIN` world hata özeti + `background.ts` halka tamponu).
* **Yeni Açık Kaynak Bağımlılıklar:** `wxt` (MIT).
* **Neden Bu Sırada?** `packages/ui`, `packages/redaction` ve `packages/jira-kit` zaten test edilip hazır olduğu için eklenti katmanı yalnızca ince bir **"Web Otomatik Yakalayıcı"** olarak bağlanır; sıfır kod tekrarı olur.
* **Bitti Tanımı (DoD):**
  * Chrome ve Edge'de `Load unpacked` ile kurulup Side Panel olarak açılıyor.
  * Şifre/CVV/OTP alanlarının değerleri **hiçbir koşulda okunmuyor**.
  * Debugger uyarı bandı çıkarmadan 4xx/5xx istekleri, console hataları ve tıklamalar yakalanıyor; `Alt+Shift+B` ile tek tık paketleniyor.
  * Playwright persistent-context E2E testi uçtan uca geçiyor.

---

### Dilim 4 — Model-Agnostik Kurumsal LLM Adaptörü & Eval Hattı
* **Paketler:** `packages/prompts` (versiyonlu sistem/görev prompt'ları + `<UNTRUSTED_EVIDENCE>` izolasyonu + Zod şemaları) + `packages/llm-adapters` (Azure OpenAI, Vertex AI, AWS Bedrock, Mock) + `evals/` (`promptfooconfig.yaml`, 25–30 sentetik altın vaka, özel TS grader'lar).
* **Yeni Açık Kaynak Bağımlılıklar:** `vercel/ai` (`ai`, `@ai-sdk/azure`, `@ai-sdk/google-vertex`, `@ai-sdk/amazon-bedrock`), `promptfoo`.
* **Neden LLM'i Eval İle Birlikte Kuruyoruz?** Prompt yazıp göz kararı beğenmek yerine ilk günden **sayısal kalite kapısı** kuruyoruz. Kurum hangi bulut sağlayıcısını seçerse seçsin aynı altın veri setiyle objektif kalite/hız/maliyet karnesi çıkarabiliyoruz.
* **Bitti Tanımı (DoD):**
  * **Katman 1 (Hard Gate):** %0 PII sızıntısı, %100 Zod şema & Wiki Markup geçerliliği, %100 `evidenceRefs` bütünlüğü.
  * **Katman 2 (Promptfoo Judge):** Halüsinasyon yokluğu ≥ 4.5/5, yeniden üretilebilirlik ≥ 4.2/5; prompt injection tuzak vakalarının %100'ünde savunma başarılı.
  * LLM kesildiğinde otomatik **Mock / Ham Şablon** fallback sorunsuz çalışıyor.

---

### Dilim 5 — Jira Data Center PAT API & Opsiyonel Kurumsal Gateway (BFF)
* **Paketler:** `packages/jira-kit` (REST API v2: `myself`, `createmeta`, `issue`, `attachments`, `issueLink`) + `apps/gateway` (`Hono` — Vertex AI IAM, AWS Bedrock SigV4, Jira CORS köprüsü, metadata-only denetim izi).
* **Yeni Açık Kaynak Bağımlılıklar:** `hono` (MIT).
* **Neden En Son Dilim?** Pilot ekip Dilim 2–4 ile zaten "Kopyala & Yapıştır" (Seviye 1) üzerinden %80+ değerini almaya başlar. Doğrudan Jira API ve merkezi Gateway, yaygınlaştırma ve tam otomasyon aşamasını tamamlar.
* **Bitti Tanımı (DoD):**
  * Test Jira projesinde kişisel PAT ile tek tıkla taslak bug açılıp maskelenmiş ekran görüntüsü + `.zip` kanıt eklenebiliyor ve Story / Xray / Zephyr kaydına bağlanabiliyor.
  * PAT asla `team-config.json` içine yazılmıyor.

---

## 3. Her PR İçin Otomatik Kalite & Güvenlik Kapıları (CI Quality Gates)

Geliştirme boyunca güveni korumak için her değişiklikte şu 5 otomatik kapı çalışır:

| Kapı | Araç | Geçiş Koşulu | Neden Önemli? |
| :--- | :--- | :---: | :--- |
| **1. Tip & Sözleşme** | `tsc --noEmit` + `Zod` | 0 hata | Paketler arası veri sözleşmesinin bozulmasını önler. |
| **2. PII & Birim Test** | `Vitest` | %100 yeşil · **%0 PII sızıntısı** | Maskeleme motorunda en küçük regresyonu anında durdurur. |
| **3. Lisans Beyaz Listesi** | `pnpm licenses list` | Yalnızca izinli OSS lisansları | Yanlışlıkla GPL/BSL/ticari alt-bağımlılık girmesini engeller. |
| **4. Sır Taraması** | `Gitleaks` | 0 sızan anahtar/PAT | Geliştiricinin yanlışlıkla kendi Jira PAT veya cloud key'ini commit etmesini önler. |
| **5. UI & Prompt Eval** | `Playwright` + `Promptfoo` | E2E yeşil · Judge eşiği geçer | Hem arayüz kırılmalarını hem LLM kalite düşüşünü yakalar. |

---

## 4. 4 Haftalık Ekip İçi Pilot Planı

MVP (Dilim 1–4) tamamlandığında aracı bir anda tüm şirkete açmak yerine **kontrollü, ölçülebilir 4 haftalık bir pilot** yürütüyoruz:

### Pilot Kadrosu (Önerilen)
* **3–5 Gönüllü QA Uzmanı:** En az 1 Web ağırlıklı, 1 Mobil ağırlıklı, 1 API ağırlıklı testçi.
* **1–2 Yazılım Geliştirici (Geri Bildirim Partneri):** Gelen bug kayıtlarının *"ilk okumada tekrar üretilebilirliğini"* değerlendirmek için.
* **1 QA Lead / Koordinatör:** `team-config.json` şablon yönetimi ve haftalık 15 dk geri bildirim oturumu.

### Haftalık Akış

| Hafta | Odak | Somut Aktiviteler | Neden Bu Sıra? |
| :--- | :--- | :--- | :--- |
| **Hafta 1 — Baz Ölçüm (Baseline)** | Araçsız mevcut durum | Pilot ekibin 1 hafta boyunca açtığı bug'larda ortalama kayıt süresi (ör. 12–15 dk) ve geliştiriciden *"bilgi eksik"* dönüş sayısı not alınır. | Öncesi ölçülmezse sonrasındaki kazanım sadece "hissiyat" olarak kalır. |
| **Hafta 2 — Güvenli Isınma** | Kurulum + Seviye 1 (Mock / Ham + Wiki Kopyala) | `unpacked` eklenti kurulumu + tek dosya `team-config.json` içe aktarımı. Ekip önce yakalama, blur ve Privacy Gate akışına alışır. | AI kalitesinden bağımsız olarak UX sürtünmesi ve maskeleme güveni doğrulanır. |
| **Hafta 3 — Canlı AI & Jira Akışı** | Kurumsal Onaylı LLM + (varsa) PAT Taslak | Gerçek test oturumlarında AI bug taslağı, iyileştirme çipleri ve keşifsel oturum özeti kullanılır; her taslakta pasif `👍/👎` notu alınır. | Gerçek hayat senaryolarında halüsinasyon ve zaman kazanımı ölçülür. |
| **Hafta 4 — Analiz, Eval Flywheel & Karar** | Hata analizi & Go/No-Go | En çok düzeltme gerektiren 5–10 vaka **anonimleştirilip sentetikleştirilerek** `evals/datasets/` içine eklenir; prompt/şablon iyileştirilir ve pilot raporu çıkarılır. | Pilotun bulguları kalıcı regresyon testine dönüşür; yaygınlaştırma kararı veriye dayanır. |

---

## 5. Başarı Metrikleri (KPI) ve Yaygınlaştırma (Go / No-Go) Kriterleri

Faz 1 hedefleriyle birebir bağlı pilot karar tablosu:

| KPI | Hedef (Yaygınlaştırma Eşiği) | Nasıl Ölçülecek? |
| :--- | :---: | :--- |
| **Bug Kayıt Süresi Kazanımı** | **≥ %60 azalma** (örn. 14 dk → <4 dk) | Hafta 1 (baz) vs. Hafta 3–4 ortalama kayıt süresi |
| **Taslak Kullanılabilirlik Oranı** | **≥ %80** büyük düzenleme olmadan kullanım | Draft Studio `👍/👎` + kopyalama öncesi düzenleme gözlemi |
| **Geliştirici Kalite Geri Bildirimi** | *"Tekrar üretilemedi / bilgi eksik"* dönüşlerinde belirgin düşüş | Pilot sonrası 2 dakikalık geliştirici mini anketi + Jira etiketleri |
| **Güvenlik & Gizlilik** | **0 PII / Token sızıntısı** | Privacy Gate denetim özetleri + Promptfoo güvenlik eval'i |
| **Gönüllü Adaptasyon** | Pilot ekibin ≥ %75'inin haftada en az 3 gün gönüllü kullanması | Haftalık kısa retro notları |

---

## 6. Öğrenme Günlüğü (Learning Log) — Ekip İçi Bilgi Birikimi

Bu proje kâr amacı gütmeyen, öğretici bir girişim olduğu için her dilim kapanışında kısa bir **Öğrenme Notu** (`docs/learning-log.md`) tutacağız:
* *Bu dilimde hangi açık kaynak aracı / AI pratiğini denedik?*
* *Beklenmedik hangi teknik veya UX engeliyle karşılaştık, nasıl çözdük?*
* *Aynı işi tekrar yapsaydık neyi farklı yapardık?*

---

## 7. Planlama Kapanışı → Sprint 0'a Hazırız!

Faz 1'den Faz 5'e kadar tüm planlama, UX, mimari, açık kaynak lisans güvencesi, tasarım sistemi, canlı UI prototipi ve pilot stratejimiz tamamlandı.

Bir sonraki somut adımımız **Sprint 0**:
1. Bilgisayarda eksik olan `pnpm` ve `gitleaks` araçlarını kurmak,
2. Monorepo iskeletini, **MIT `LICENSE`**, **`AGENTS.md`** ve **otomatik lisans kontrol betiğini** oluşturmak,
3. Ardından **Dilim 1** ile ilk gerçek kodumuzu (`packages/core` + `packages/redaction` + `Vitest` testleri) yazmaya başlamak.
