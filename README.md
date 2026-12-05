<p align="center">
  <img src="apps/extension/public/icons/icon-128.png" width="72" height="72" alt="QA Co-Pilot simgesi">
</p>

<h1 align="center">QA Co-Pilot</h1>

<p align="center">
  <b>Hatayı gördüğün an tek tıkla yakala. Kişisel veriler bilgisayarından çıkmadan maskelensin,<br>
  paylaşılabilir bulgu kaydı hazır olsun.</b>
</p>

<p align="center">
  <a href="https://github.com/muhomerucar/qa-copilot/actions/workflows/ci.yml"><img src="https://github.com/muhomerucar/qa-copilot/actions/workflows/ci.yml/badge.svg" alt="CI durumu"></a>
  <a href="https://github.com/muhomerucar/qa-copilot/releases/latest"><img src="https://img.shields.io/github/v/release/muhomerucar/qa-copilot?label=s%C3%BCr%C3%BCm&color=007c85" alt="Son sürüm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/lisans-MIT-007c85" alt="Lisans: MIT"></a>
</p>

<p align="center">
  <a href="https://github.com/muhomerucar/qa-copilot/releases/latest"><b>⬇ Son sürümü indir</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="docs/pilot-rehberi.md">Pilot rehberi</a>
  &nbsp;&nbsp;&nbsp;
  <a href="docs/kullanim-kilavuzu.md">Kullanım kılavuzu</a>
</p>

![Üç adımlı akış: kanıtları yakala, hassas verileri kontrol et, bulgu kaydını paylaş](docs/assets/akis.png)

## Neden QA Co-Pilot?

* **Kanıt tek yerde.** Ekran görüntüsü, tıklama adımları, hatalı `4xx/5xx` istekleri, konsol hataları, `HAR`, `cURL` ve mobil loglar (Logcat, iOS crash) tek bir bulgu paketinde toplanır.
* **Gizlilik varsayılan.** TCKN, IBAN, kart numarası, e-posta ve erişim anahtarları tarayıcında maskelenir. Şifre, kart ve tek kullanımlık kod alanlarının değeri hiç okunmaz. Ekran görüntüsündeki kişisel bilgiyi yerleşik araçla kalıcı olarak gizlersin. Kullanım istatistiği toplanmaz.
* **Araç bağımsız.** Rapor Markdown, düz metin, JSON ya da maskelenmiş `.zip` olarak çıkar; GitHub, Linear, Azure Boards, Slack ya da e-postaya yapıştırılır. Jira (Data Center ve Cloud) ve AI desteği isteğe bağlıdır.
* **Açık kaynak.** MIT lisanslı; yalnızca izin verici lisanslı bağımlılıklar kullanılır.

## 2 dakikada kur (Node gerekmez)

1. [Son sürümün](https://github.com/muhomerucar/qa-copilot/releases/latest) (güncel: **v0.3.11**) `qa-copilot-extension-v0.3.11.zip` dosyasını indir ve kalıcı bir klasöre aç.
2. Chrome'da `chrome://extensions` (Edge'de `edge://extensions`) → **Geliştirici modu** → **Paketlenmemiş öğe yükle** → `qa-copilot-extension` klasörünü seç.
3. Araç çubuğundan QA Co-Pilot'u sabitle ve aç. İlk deneme için **Örnek vakayla dene**.

Windows ve macOS farkları, güncelleme ve geri bildirim için: [Pilot rehberi](docs/pilot-rehberi.md).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/bulgu-kaydi-koyu.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/bulgu-kaydi.png">
    <img src="docs/assets/bulgu-kaydi.png" alt="Bulgu kaydı ekranı: başlık, bulgu türü, Önizleme/Markdown/Düz Metin/JSON sekmeleri, yazım tonu, maskelenmiş rapor ve paket özeti" width="860">
  </picture>
  <br><sub>Masaüstü web paneli (açık/koyu tema otomatik uyumlu): başlık yanında mühür, biçim sekmeleri, yazım tonu, maskelenmiş rapor ve paket özeti tek bakışta.</sub>
</p>

---

## Temel Yetenekler

> **v0.3.11 ile gelenler:** seçtiğin servisleri izleme (isteğe bağlı anahtar, hata veren servisleri tek tıkla ekleme, liste dışı kalan hataların ayrı sayılması), hatalı isteği cURL olarak kopyalama ve izleme kimliği yakalama. **v0.3.10 ile gelenler:** adım modeli (konum ≠ tamamlanma), Paylaşılacaklar özeti ve güvenli silme, canlı kayıt iz şeridi ve mühür, kart ağırlıkları, alan durumları ve yüksek kontrast desteği.

1. **Araç-Agnostik Genel Bulgu Akışı (Jira Zorunlu Değil):**
   * Günlük test akışı **`1. Yakala → 2. Kontrol Et (Gizlilik) → 3. Bulgu Kaydı`** şeklinde Jira'ya bağımlı olmadan tamamlanır.
   * **Maskelenmiş Kanıt İnceleyici:** Adım 1'de ağ/konsol hataları her zaman yerelde maskelenmiş biçimde açılır, yinelenen hatalar `×N` olarak gruplanır, tek tıkla maskelenmiş metin kopyalanır, hatalı istek **cURL olarak kopyalanabilir** (maskeli, yer tutucular komutta işaretlenir), yanıttaki izleme kimliği (`x-request-id`, `traceparent` vb.) geliştiricinin log araması için gösterilir ve istenmeyen kullanıcı adımları tek tek çıkarılabilir. Adım 2'de maskeleme kategorilerine göre filtreleme (`byCategory`) ve görsel gizleme durumu yer alır.
   * Adım 3'te başlık, tür ve **Beklenen / Gerçekleşen** alanları düzenlenebilir (yazdığın metin rapora girmeden maskelenir); maskelenmiş kanıt kartı ve genişletilebilir olay zaman çizgisi (*"Neler yaşandı"*; rapor önde kalsın diye **Kanıtı göster** satırının arkasında), varsayılan katlı teknik kanıt JSON özeti ve 4 görünüm (**Önizleme**, **Standart Markdown**, **Düz Metin**, **JSON**) ile maskelenmiş tam **`.zip` paketi** sunulur (GitHub Issues, Linear, GitLab, Azure Boards, e-posta veya Slack'e doğrudan yapıştırılabilir).
   * **Konum ile tamamlanma ayrıdır:** Adım 2'yi görmeden doğrudan Bulgu Kaydı'na atlarsan *Kontrol Et* "tamamlandı" sayılmaz; stepper (ekran okuyucu notu dahil), paket özeti ve rapor başındaki uyarı bunu söyler. Kontrolden sonra kapsam (kategori, dosya, olay sayısı) değişirse "yeniden kontrol gerekli" olur; durum kayıtla birlikte saklanır ve geri yüklenir.
   * **Paylaşılacaklar özeti:** Kopyala / `.zip` / Jira öncesi gerçekten gidecek olan listelenir: ekran görüntüsü (kaç alan gizlendi; gizlenmediyse bunu açıkça söyler), hatalar, adımlar, ek dosyalar, **maskelenmiş sayfa adresi** (taslağa her zaman girer) ve gizlilik kontrolü durumu. Tek **Değiştir** ile Adım 1'e dönülür. Sayılar gönderilecek maskelenmiş paketten gelir.
   * **Güvenli silme ve klavye:** **Yeni Kayıt**, paketi, saklanan bulguyu ve taslağı geri alınamaz sildiği için önce onay ister (odak güvenli seçenek **Vazgeç**'te; `Esc` vazgeçer). Adım değişince klavye odağı yeni adımın başlığına taşınır.
   * Jira aktarımı **varsayılan olarak kapalıdır** (sade arayüz); `Ayarlar → Bulgu ekranında Jira aktarımını göster` anahtarıyla açılır.

2. **Opsiyonel Dinamik Kurumsal Jira Motoru (`packages/jira-kit` + `apps/gateway`):**
   * **Proje ve kayıt tipi Jira'dan gelir:** Proje listesi kullanıcının Jira'sından aranabilir olarak gelir (örnek/sabit proje yok), kayıt tipi projenin gerçek tiplerinden seçilir (varsayılan *Bug*, yoksa *Hata*); son seçim hatırlanır.
   * **Zorunluluğu yalnızca Jira belirler:** Data Center 9.x (otomatik 8.x fallback) ve **Jira Cloud (REST v3)** `createmeta` şeması okunur; gönderimi yalnızca Jira'nın zorunlu tuttuğu boş alan durdurur. `team-config.json` proje profilleri alanları otomatik doldurur ve öne çıkarır, hiçbir alanı zorunlu yapmaz. Canlı şemada olmayan alan gönderilmez; Jira reddederse alan adı ve Jira'nın gerekçesi gösterilir.
   * **Jira Cloud:** Basic Auth (e-posta + API token; e-posta zorunlu), açıklama alanı **ADF** olarak gönderilir.
   * **3 Fazlı İdempotent Aktarım:** `Issue Oluştur → Maskelenmiş Ekleri Yükle (X-Atlassian-Token: no-check) → İlişkili Kayıtları Bağla`. Kısmi hata durumunda yeni bug açmadan yalnızca başarısız ek/link tekrar denenir; Jira'da zaten var olan ek ve linkler yeniden yüklenmez.
   * **Çift Kayıt Koruması:** Her bulgu `qacp-<bulgu-id>` etiketiyle damgalanır; oluşturmadan önce ve bağlantı koptuğunda JQL ile mevcut kayıt aranır. Sonuç doğrulanamazsa `unknown` durumu döner ve körlemesine tekrar denenmez.
   * **Sıfır PAT Sızıntısı:** Jira PAT / API token asla `team-config.json` dosyasına veya `localStorage` içine yazılmaz (Web: yalnızca RAM belleği; Chrome/Edge Eklenti: uçucu `chrome.storage.session`).

3. **3 Katmanlı Yerel PII & Sır Maskeleme (`packages/redaction`):**
   * **Katman 1 (Yapısal):** `Authorization`, `Cookie`, `X-Api-Key` ve ada göre hassas sayılan başlıklar, iç içe JSON/URL anahtarları, `password=...` biçimleri (kapanmamış tırnak dahil), cURL `-u/-b/-H` ve HAR `name/value` çiftleri.
   * **Katman 2 (Checksum Doğrulamalı):** Algoritmik doğrulamalı **TCKN**, **Mod-97 TR IBAN**, **Luhn Kredi Kartı**, **JWT**, **API/Private Key**, e-posta ve telefon numaraları (masum sipariş/takip numaralarına dokunmaz).
   * **Katman 3 (Görsel Gizle & Vurgula):** Dahili HTML5 `<canvas>` editörüyle ekran görüntüsündeki hassas bölgeleri geri alınamaz pikselleme ile kalıcı gizleme (**Gizle**), hata bölgelerini yüksek kontrastlı çerçeveyle işaretleme (**Vurgula**, gizlilik sayacını şişirmez) ve `Ctrl/⌘+Z` geri alma.

4. **Evrensel LLM Sağlayıcı Mimarisi (`packages/llm-adapters`) & Keşif Oturumu Özeti (`SessionReport`):**
   * **Çevrimdışı & Kişisel AI Üyelikleri:** `Mock / Offline`, **`BYO-Chat`** (ChatGPT Plus, Claude Pro, GitHub Copilot Chat için ToS-dostu maskelenmiş prompt kopyala → Zod doğrulamalı JSON yapıştır).
   * **Kurumsal Bulutlar:** Azure OpenAI, Azure Claude (AI Foundry ya da LiteLLM gibi kurumsal bir vekil). Azure Claude adresi eksik girilse de tamamlanır: Foundry'de (`*.services.ai.azure.com`) kaynak adresi `/anthropic/v1/messages` olur, diğer vekillerde `/v1/messages` (vekilin `/anthropic/...` "geçiş" yolu otomatik eklenmez). Google Vertex AI ve AWS Bedrock adaptörleri kodda bulunur ancak yalnızca Gateway üzerinden çalışacak şekilde tasarlandı; Gateway'de karşılık gelen rotalar henüz yok, bu yüzden **arayüzde gizlidir** (bkz. `docs/03` ADR-08).
   * **Geliştirici & Yerel Modeller:** GitHub Models, Anthropic Claude API, OpenAI API, Google Gemini API, **Ollama / LM Studio (`localhost` / `127.0.0.1`, %100 offline)**, OpenRouter / LiteLLM.
   * **Doğrudan UI Entegrasyonu & İptal:** `Ayarlar` üzerinden yalnızca oturum belleğinde tutulan API anahtarı (Web: RAM, Eklenti: `chrome.storage.session`) veya anahtarsız `Ollama` ile Adım 3'te **`AI ile Geliştir`** (gerçek `AbortController` iptali + otomatik Mock yedekleme bildirimi) ve **`Keşif oturumu özeti`** (`SessionReport` + Markdown kopyalama) çalışır.
   * **Ekran Görüntüsü Rızası & Uç Nokta Güvenliği:** Görseldeki piksel yazısı metin maskelemesinden geçmediği için ekran görüntüsü LLM'e **varsayılan olarak gönderilmez** (`includeScreenshots: false`). Kullanıcı yalnızca her istekte açıkça işaretlerse gider; görselde gizlenen alan yoksa uyarı çıkar ve yeni görsel yükleme, sağlayıcı/adres değişimi ya da tamamlanan istek sonrasında rıza otomatik sıfırlanır. Düz `http` yalnızca yerel loopback (`localhost`, `127.0.0.1`) için kabul edilir; URL içi kimlik bilgisi (`user:pass@`) ve HTTP yönlendirmeleri (`redirect: 'error'`) reddedilir.
   * Tüm LLM çağrıları `<UNTRUSTED_EVIDENCE>` prompt-injection izolasyonu, son savunma PII kontrolü ve otomatik Mock fallback korumasıyla çalışır. Sağlayıcı reddederse (401/403 dahil) kısaltılmış ve maskelenmiş gerekçesi ekranda görünür. Altı HTTP sağlayıcıda zaman aşımı (bulutta 30 sn, yerel modellerde 120 sn; `Ayarlar → Zaman aşımı` ile 5–600 sn arası değiştirilebilir), kullanıcı iptali, 429/5xx için yeniden deneme ve kesilmiş çıktı hatası vardır; model çıktısı şemadan geçer, `evidenceRefs` gerçek kimliklerle kesiştirilir ve metin alanları yeniden maskelenir. Oturum özeti de aynı maskeleme hattından geçer.

5. **İki Çalışma Kanalı — Tek Ortak "İz" / "Zero-Confusion" UI (`packages/ui`):**
   * **Chrome / Edge MV3 Side Panel (`apps/extension`):** Debugger uyarı bandı çıkarmadan sessiz `console.error`, `4xx/5xx` network, tıklama/gezinme/form gönderimi adımı kaydı (şifre ve hassas alan değerleri okunmaz; "div öğesine tıklandı" yerine yapısal bağlamlı etiketler: *"Şehir" alanının öneri listesinde 2. seçeneğe tıklandı*, *Tabloda 3. satır 2. sütundaki hücreye tıklandı* — sayfa metni/alan değeri yine okunmaz), platforma duyarlı yakalama kısayolu (`⌥⇧B` / `Alt+Shift+B`), native araç çubuğu rozeti (`●` / hata sayısı) ve kayıtlı sekme bağlamı (*"Sekmeye dön"* + kapalı sekmede başka sekmenin kanıtını karıştırmama koruması). Yakalanan son bulgu IndexedDB'de saklanır ve panel yeniden açılınca geri yüklenir. İsteğe bağlı izinler minimumda tutulur (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`).
   * **Standalone Web Paneli (`apps/web`):** Eklenti kurmadan mobil ekran görüntüsü, Android Logcat (threadtime/brief) ve iOS crash raporu, `.har` (base64 gövde, bozuk girdiye dayanıklı) ve Chrome "Copy as cURL" (`$'...'`) ve Windows cmd biçimli cURL (`^"` kaçışları) kanıtlarını işleme. Metin yüklemesi 100 MB ile sınırlıdır; ekran görüntüsü en fazla 8 kare.
   * **Kayıt anı ("İz" hareket dili):** Canlı kayıt kartında 24 px'lik sessiz bir **iz şeridi**: her yakalanan adım, hata ve süzülen gürültü sağdan bir tık olarak girer (sayaç farkından çıkar, ekran okuyucuya kapalıdır, olay başına anons yoktur); sayaç rakamı değişince bir kez oturur. Kontrol edilmiş kapsamla rapor ilk kez hazır olunca Bulgu Kaydı başlığının yanına bir **mühür** işareti yay hissiyle bir kez yerleşir; yeniden render, sekme değişimi ve kopyalama bunu tekrarlamaz, kontrol atlandıysa mühür yoktur. Hareket kuralı: anlık geri bildirim ≤ 200 ms, tek seferlik "an" ≤ 400 ms, yalnızca `transform`/`opacity`; `prefers-reduced-motion` altında hareketsiz.
   * **Kart ağırlıkları ve stepper çizgisi:** Her adımın tek ana görevi **odak kart** olur (vurgu kenarlığı + ince yıkama; ekranda en fazla 1), tamamlanmış kontrolün özeti **mühürlü** (sönük zemin + küçük onay işareti) görünür, geri kalanı sakin kalır. Atlanan ya da kapsamı değişen *Kontrol Et* adımı stepper'da yalnızca renkle değil, **kesikli çizgi ve `!` simgesiyle** işaretlenir.
   * **Alan durumları:** Bulgu Kaydı'ndaki Başlık, Beklenen ve Gerçekleşen alanlarının altında küçük bir durum satırı: **kaynak** (otomatik / AI önerisi / düzenlendi), düzenlendiyse **Otomatik metne dön** ya da **Öneriye dön**, yazdığın metinde **maskelenecek veri sayısı** (kilit simgesi; değerin kendisi gösterilmez) ve sınıra yaklaşınca **tabular karakter sayacı** (renk yanında metin + simge). Girdilerde 120 ms yumuşak kenarlık geçişi vardır; satır ekran okuyucuya canlı anons yapmaz.
   * **Yüksek kontrast:** İşletim sisteminde "kontrastı artır" (`prefers-contrast: more`) açıksa ikincil metinler ve kenarlıklar mürekkep rengine, vurgu koyu tona çekilir, anlam renkleri (hata/uyarı) tema başına ≥ 7:1 olur; tüm adımlar açık/koyu, 320–420 px'te axe AAA (7:1) denetiminden geçer. Normal görünüm değişmez.
   * **Erişilebilirlik & Ölçek:** Tek petrol yeşili vurgu, self-hosted `IBM Plex Sans` + `JetBrains Mono` değişken fontları, Light/Dark tema ve **`320–1280px`** WCAG 1.4.10 Reflow + WCAG 2.1 AA uyumu.

<p align="center">
  <img src="docs/assets/paylasilacaklar.png" alt="Paylaşılacaklar özeti: ekran görüntüsü, hatalar, adımlar, ek dosyalar, maskelenmiş sayfa adresi ve gizlilik kontrolü durumu" width="560">
  <br><sub>Paylaşmadan önce gerçekten gidecek olanın özeti; her satırdan Adım 1'e dönülür.</sub>
</p>

![Görselde kalıcı gizle ve vurgula düzenleyicisi ile koyu temada kanıt kartı ve olay zaman çizgisi](docs/assets/vitrin.png)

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

### Başka bilgisayarda hızlı kullanım (Node kurmadan)

| Yol | Ne yapılır? | Durum |
| :--- | :--- | :--- |
| **Hazır zip (yerel)** | `pnpm pack:ext` → `release/qa-copilot-extension-v<sürüm>.zip` üretir. Zip'i diğer bilgisayara kopyala, aç, `chrome://extensions` → Geliştirici modu → *Paketlenmemiş öğe yükle* → açılan klasörü seç. | Hazır |
| **GitHub Release** | `v*` etiketi atılınca (`git tag v<sürüm> && git push origin v<sürüm>`) `release.yml` kalite kapılarını koşup zip'i Release olarak yayınlar. Diğer bilgisayarda yalnızca Release'ten zip'i indir. | Yayında ([son sürüm](https://github.com/muhomerucar/qa-copilot/releases/latest)) |
| **Web paneli adresi** | `pages.yml` web panelini GitHub Pages'e yayınlar (tüm işlem tarayıcıda; veri sunucuya gitmez). Depo ayarlarında *Pages → Source: GitHub Actions* seçili olmalı. | İş akışı hazır, elle tetiklenir; önce depo ayarlarında Pages etkinleştirilmeli |

> Kurumsal bilgisayarlarda *Geliştirici modu* BT politikasıyla kapalı olabilir; bu durumda paketlenmemiş eklenti yüklenemez. Pilot katılımcılarına [Pilot Katılımcı Rehberi](docs/pilot-rehberi.md)'ni ver.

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
| `pnpm test` | **808** birim/bileşen testi (8 paket): çekirdek şemalar, pozitif+negatif PII testleri, çoklu ekran görüntüsü oturum tamponu + galeri + Jira ekleri, Jira proje/kayıt tipi listesi, alan çözümleme ve okunur 400 mesajı, prompt + ekran görüntüsü rızası, LLM adaptörleri (`redirect: 'error'`, loopback/IPv6/credential kuralları), UI bileşenleri (`GuideModal` ve `DESIGN.md` renk eşleşmesi dahil), eklenti ve Gateway |
| `pnpm eval` | **25 sentetik altın vaka** ve düşmanca "kötü LLM" fikstürleri üzerinde deterministik Hard-Gate testleri: PII=0 sızıntı (prompt, taslak, Wiki, `.zip`, Jira payload, oturum özeti), Prompt Injection izolasyonu, şema/Wiki geçerliliği, kanıt bağı (halüsinasyon). Gerçek LLM değil Mock ile koşar. |
| `pnpm build` | `apps/web`, `apps/extension` (MV3 `dist/`) ve `apps/gateway` (`dist/server.mjs`) üretim paketleri; Side Panel bundle bütçesi (`JS ≤ 560 KB`, `CSS ≤ 44 KB`, `font ≤ 240 KB`) ve enjekte edilen eklenti betikleri (`≤ 30 KB`) için otomatik bekçi |
| `pnpm test:e2e` | Playwright + `@axe-core/playwright`: **70** Web E2E testi (**320–1280px** tüm ekran taraması, çoklu ekran görüntüsü Adım 1–3 akışı ve galeri, sahte Jira sunucusuyla uçtan uca Jira aktarımı, stepper simetrisi, checkbox-başlık ve rozet hizalama ölçümleri, **320–480px** PAT bağlı Jira footer, **320/420px** canlı LLM ekran görüntüsü rızası + uygulama içi `GuideModal` Light & Dark, **0 WCAG 2.1 AA ihlali**, **0 yatay taşma**) + **6** gerçek Chromium MV3 testi (içerik betiği tıklama etiketleri: div öneri listesi, ARIA seçenek, tablo hücresi, test kimliği; kayıt, sekme bağlamı, canlı kayıtta çoklu kare biriktirme + IndexedDB yenileme kalıcılığı + Adım 1–3 galeri, araç çubuğu rozeti, simge ve sürüm gösterimi). **Not:** e2e derlenmiş paketi sunar; kaynağı değiştirdiysen önce `pnpm build` çalıştır. |
| `pnpm license:check` | Tüm bağımlılık ağacında yalnızca izin verici OSS lisansları (`MIT`, `Apache-2.0`, `ISC`, `BSD`, `0BSD`, `Unlicense`, `CC0-1.0`, fontlar için `OFL-1.1`; dev-only istisnalar: `axe-core`/`@axe-core/playwright` MPL-2.0, `caniuse-lite` CC-BY-4.0; 154 paket, 0 ihlal) |
| `pnpm --filter @qa-copilot/gateway smoke` | Derlenmiş Gateway ESM paketinin `/health` başlatma testi (loopback port) |
| `pnpm secrets:check` | `gitleaks` ile tüm çalışma dizininde sıfır PAT/API anahtarı sızıntısı |

---

## Canlı Test (Pilot) Ön Kontrol Listesi

Proje canlı pilot testine (önce **staging / test ortamında**) hazırdır. Pilot katılımcıları kurulumu **Release zip'inden** yapar; zip'in `main`'deki son değişiklikleri içerdiğinden emin olmak için pilot öncesi yeni bir sürüm etiketi atılmalıdır (aşağıdaki "Bilinen Sınırlar" ile birlikte oku). İlk canlı denemede şu kısa sırayı izlemeniz önerilir:

1. **MV3 Eklenti kurulumu:** `pnpm build:ext` → `chrome://extensions` → Geliştirici Modu → *"Paketlenmemiş öğe yükle"* → `apps/extension/dist`.
2. **Gerçek web sitesinde kayıt & sekme akışı:** Bir staging sayfasında *"Aktif Sekmede Kaydı Başlat"* → isteğe bağlı site iznini onayla → birkaç tıklama/hatalı istek üret → `⌥⇧B` / `Alt+Shift+B` ile birden fazla ekran görüntüsü biriktir → başka sekmeye geçip *"Sekmeye dön"* ve araç çubuğu rozetini doğrula → *"Bulguyu incele"* ile tüm kareleri pakete taşı.
3. **Gizlilik & görsel düzenleme:** Adım 1'de maskelenmiş ağ/konsol inceleyicisini ve Adım 2 kategori özetini kontrol et; `BlurModal` içinde *Gizle* ve *Vurgula* araçlarını dene.
4. **Canlı LLM (isteğe bağlı):** Önce yerel `Ollama` (sıfır veri çıkışı) ya da `Ayarlar`dan oturum API anahtarı girerek seçili bulut sağlayıcıyla Adım 3'te **`AI ile Geliştir`** ve **`Oturum Özeti`** akışlarını test et; ekran görüntüsünün varsayılan olarak gitmediğini ve rıza kutusunun istek sonrası sıfırlandığını doğrula.
5. **Jira aktarımı (isteğe bağlı):** Önce bir sandbox/test Jira projesinde `Ayarlar → Bulgu ekranında Jira aktarımını göster` anahtarını açıp oturum PAT'i ile *"Bağlantıyı Test Et"* → projeyi listeden seç → tek bir deneme kaydı aç.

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
├── evals/                  # 25 sentetik altın vaka, kötü-LLM fikstürleri, deterministik grader'lar & promptfoo üretim köprüsü
├── config/
│   └── team-config.example.json  # Çoklu proje (PAY/MOB) & bulgu türü (Fonksiyonel/Regresyon) örnek ekip şablonu
├── docs/                   # Faz 1–5 mimari/UX dokümanları, İyileştirme Planı (Dalga 1–10), Eklenti UX Benchmark & Öğrenme Günlüğü
└── prototype/index.html    # Kurulumsuz erken aşama etkileşimli UI prototipi
```

---

## Dokümantasyon ve Öğrenme Kaynakları

* **Kullanıcı Rehberi:** [Adım Adım Kullanım Kılavuzu (`docs/kullanim-kilavuzu.md`)](docs/kullanim-kilavuzu.md)
* **Pilot:** [Pilot Katılımcı Rehberi (`docs/pilot-rehberi.md`)](docs/pilot-rehberi.md) — kurulum, veri ve gizlilik özeti, geri bildirim şablonu
* **Faz 1:** [Fizibilite ve İhtiyaç Analizi](docs/01-fizibilite-ve-analiz.md)
* **Faz 2:** [UX, Esneklik ve Kullanılabilirlik Tasarımı](docs/02-ux-ve-esneklik-tasarimi.md)
* **Faz 3:** [Teknik Altyapı ve AI Araç Stratejisi](docs/03-teknik-mimari-ve-ai-stratejisi.md)
* **Faz 4:** [Görsel Tasarım Sistemi & İnteraktif UI Prototipi](docs/04-tasarim-sistemi-ve-ui-prototipi.md)
* **Faz 5:** [Geliştirme Süreci, Eval Stratejisi ve Pilot Planı](docs/05-gelistirme-sureci-ve-pilot-plani.md)
* **İyileştirme:** [Tasarım + İşlevsellik Denetimi ve Dalga 1–10 Planı](docs/06-iyilestirme-plani.md)
* **Benchmark:** [Eklenti UX Benchmark ve Dalga 8 Tasarımı](docs/07-eklenti-ux-benchmark-ve-tasarim.md)
* **Günlük:** [Öğrenme Günlüğü (`docs/learning-log.md`)](docs/learning-log.md)
* **Tasarım Sistemi:** [Tasarım Rehberi (`DESIGN.md`)](DESIGN.md) — "İz" dili, yüzey katmanları, özel kontroller ve geometri bekçileri
* **Tasarım çalışması:** [Keşif ve denetim (`docs/08`)](docs/08-tasarim-kesif-ve-denetim.md) · [Tasarım konsepti: iz şeridi, mühür, hareket dili (`docs/09`)](docs/09-tasarim-konsepti.md)
* **Anayasa:** [Geliştirme & Tasarım Kuralları (`AGENTS.md`)](AGENTS.md)

## Bilinen Sınırlar (Dürüst Durum)

Bunlar kod ve CI düzeyinde test edildi; aşağıdakiler **canlı ortamda henüz doğrulanmadı**:

* Gerçek bulut LLM'leri: yalnızca **Google Gemini API** gerçek anahtarla doğrulandı (bağlantı testi, taslak, oturum özeti). Diğer HTTP sağlayıcılar (OpenAI, Anthropic, Azure, GitHub Models, Ollama/LM Studio, OpenRouter) yalnızca sahte `fetch` ile test edildi. Gerçek **Jira Cloud / Data Center** örneği de doğrulanmadı.
* iz şeridi ve mühür, geometri ve hareket süreleri bakımından gerçek Chromium'da ölçüldü; gerçek bir kayıtta tık yoğunluğu ve renk hissi insan gözüyle henüz değerlendirilmedi.
* Eklentinin gerçek Chrome'da elle (insan gözüyle) turu; yalnızca otomatik Playwright `--load-extension` testleri koşuldu.
* Gerçek Chrome'da dış web sitelerinde sayfa yüklenirken enjeksiyon zamanlaması, isteğe bağlı izin penceresi, arka plan `tabs.get.active` davranışı ve `⌥⇧B` / `Alt+Shift+B` ile panel açma (headless e2e bunları eklenti sayfalarıyla doğrular).
* Görsel içi piksel metni için otomatik OCR yoktur; ekran görüntüsü varsayılan olarak gönderilmez, gönderilmek istendiğinde koruma kullanıcının rızasına ve `BlurModal` *Gizle* aracına dayanır.
* `pnpm eval` gerçek bir modelin davranışını (PII geri yazma, injection'a uyma) ölçmez.
* Gateway kimlik doğrulaması yoktur; DNS rebinding korunmaz.

Ayrıntılar ve diğer sınırlar için [docs/06-iyilestirme-plani.md](docs/06-iyilestirme-plani.md) dosyasına bakın.

## Lisans

Bu proje **MIT Lisansı** altında %100 açık kaynak ve öğretici amaçlı olarak yayımlanmıştır. Ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.
