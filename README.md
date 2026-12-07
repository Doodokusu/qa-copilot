<p align="center">
  <img src="apps/extension/public/icons/icon-128.png" width="72" height="72" alt="QA Co-Pilot simgesi">
</p>

<h1 align="center">QA Co-Pilot</h1>

<p align="center">
  <b>Keşifsel testte hata adımlarını ve teknik kanıtları yakala.<br>
  Hassas metni tarayıcıda maskele, paylaşılabilir bir bulgu kaydı hazırla.</b>
</p>

<p align="center">
  <a href="https://github.com/muhomerucar/qa-copilot/actions/workflows/ci.yml"><img src="https://github.com/muhomerucar/qa-copilot/actions/workflows/ci.yml/badge.svg" alt="CI durumu"></a>
  <a href="https://github.com/muhomerucar/qa-copilot/releases/latest"><img src="https://img.shields.io/github/v/release/muhomerucar/qa-copilot?label=s%C3%BCr%C3%BCm&color=007c85" alt="Son sürüm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/lisans-MIT-007c85" alt="Lisans: MIT"></a>
</p>

<p align="center">
  <a href="https://muhomerucar.github.io/qa-copilot/"><b>Web demosunu aç</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://github.com/muhomerucar/qa-copilot/releases/latest">Eklentiyi indir</a>
  &nbsp;&nbsp;&nbsp;
  <a href="docs/kullanim-kilavuzu.md">Kullanım kılavuzu</a>
</p>

## Kurulum yapmadan dene

Web demosunda **Örnek vakayla dene** düğmesini seç. Tüm veriler kendi tarayıcında işlenir; dışarı çıkmaz. **Kontrol et** adımında maskelenen verileri gör, ardından **Bulgu kaydını hazırla** ve **Raporu kopyala** düğmelerini kullan.

## Chrome veya Edge eklentisini kur

1. [Son sürümden](https://github.com/muhomerucar/qa-copilot/releases/latest) `qa-copilot-extension-v<sürüm>.zip` dosyasını indir ve kalıcı bir klasöre aç.
2. Chrome'da `chrome://extensions` (Edge'de `edge://extensions`) adresini aç, **Geliştirici modu**'nu aç, **Paketlenmemiş öğe yükle** ile açtığın klasörü seç.
3. Araç çubuğundan QA Co-Pilot'u sabitle, aç ve **Örnek vakayla dene**.

Kurumsal bilgisayarlarda Geliştirici modu kapalı olabilir. Windows/macOS farkları ve geri bildirim için [pilot rehberine](docs/pilot-rehberi.md) bak.

## Ne işe yarar?

Bir hata bulduğunda onu anlatmak çoğu zaman bulmaktan uzun sürer: ekran görüntüsü alırsın, adımları hatırlamaya çalışırsın, konsolu ve ağ sekmesini karıştırırsın, sonra kişisel verileri elle silmeyi unutmamaya çalışırsın.

QA Co-Pilot bunları senin yerine toplar, hassas verileri bilgisayarında maskeler ve yapıştırmaya hazır bir bulgu kaydı çıkarır. Chrome ve Edge için bir yan panel eklentisi olarak, ya da kurulum gerektirmeyen bir web paneli olarak çalışır.

## Nasıl çalışır?

![Üç adım: kanıtları yakala, hassas verileri kontrol et, bulgu kaydını paylaş](docs/assets/akis.png)

1. **Yakala.** Eklenti, test ettiğin sekmede tıklama adımlarını, API isteklerini ve konsol hatalarını kaydeder. Eklentide `Alt+Shift+B` (macOS'ta `⌥⇧B`) ile ekran görüntüsü alabilirsin. Web paneline ekran görüntüsü, HAR, cURL, Android Logcat veya iOS crash dosyası bırakabilir ya da panodaki içeriği (`⌘V` / `Ctrl+V`) yapıştırabilirsin. Ağ hatası olmasa da **Ağ istekleri → İncele** bölümünden canlı kayıttaki veya HAR dosyasındaki başarılı istekleri tek tek bulguya ekleyebilirsin.
2. **Kontrol et.** TCKN, IBAN, kart numarası, e-posta ve erişim anahtarları otomatik maskelenir. Ekran görüntüsünün yanındaki **Gizle veya vurgula** düğmesiyle düzenleyiciyi aç. **Gizle** ile hassas alanları kalıcı olarak kapat, **Vurgula** ile dikkat çekmek istediğin alana çerçeve çiz ve **Kaydet**'e bas.
3. **Paylaş.** Başlık, adımlar, beklenen ve gerçekleşen sonuç hazır gelir. Düzenler, raporu kopyalar ya da maskelenmiş `.zip` paketini indirirsin. Göndermeden önce neyin gideceği tek kartta yazar.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/bulgu-kaydi-koyu.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/bulgu-kaydi.png">
    <img src="docs/assets/bulgu-kaydi.png" alt="Bulgu kaydı ekranı: başlık, bulgu türü, biçim ve yazım tonu satırı, yeniden üretme adımları, beklenen ve gerçekleşen sonuç, yanda paket özeti" width="860">
  </picture>
  <br><sub>Bulgu kaydı, masaüstü web panelinde. Açık ve koyu tema sistem ayarına uyar.</sub>
</p>

## Neden QA Co-Pilot?

* **Gizlilik varsayılan.** Maskeleme tarayıcında yapılır; AI ya da Jira'yı sen açmadıkça hiçbir veri dışarı gitmez. Şifre, kart ve tek kullanımlık kod alanlarının değeri hiç okunmaz. Kullanım istatistiği toplanmaz.
* **Araç bağımsız.** Rapor Markdown, düz metin ya da JSON olarak GitHub, GitLab, Linear, Azure Boards, Slack veya e-postaya yapıştırılır. Jira kullanıyorsan doğrudan kayıt da açabilirsin.
* **AI isteğe bağlı.** Taslağı yapay zekâyla iyileştirmek istersen yerel bir model (Ollama), kendi sohbet aboneliğin ya da kurumunun bulut sağlayıcısı kullanılabilir. Ekran görüntüsü yalnızca her istekte sen işaretlersen gider.
* **Açık kaynak ve ücretsiz.** MIT lisanslı; yalnızca izin verici lisanslı bağımlılıklar kullanılır.

## Jira kullanıyorsan

Bulgu kaydını Jira Data Center veya Jira Cloud'a gönderebilirsin. Aktarım varsayılan olarak kapalıdır. **Ayarlar**'dan açabilirsin.

* **Kayıt doğrudan açılır.** Proje ve kayıt tipi kendi Jira'ndan gelir. Maskelenmiş ekran görüntüleri ve dosyalar kayda eklenir, ilişkili kayıtlar bağlanır.
* **Boş kalan zorunlu alanları doldurursun.** Ek alanları **İsteğe bağlı alanlar** bölümünden açabilirsin.
* **Biçim Jira'ya uygun gelir.** Açıklama Data Center için Wiki Markup, Cloud için Jira'nın kendi biçiminde gönderilir. Erişim anahtarın yoksa raporu Jira biçiminde kopyalayıp yapıştırırsın.
* **Başarısız ekleri ve bağlantıları aynı kayıtta yeniden deneyebilirsin.** Kayıt oluşturma sonucu belirsizse yeniden göndermeden önce Jira projesini kontrol et.
* **Anahtarın saklanmaz.** Erişim anahtarı (PAT ya da API token) yalnızca o tarayıcı oturumunun belleğinde durur ve diske yazılmaz.

Eklenti Jira'ya doğrudan bağlanabilir. Tarayıcı web panelinin Jira'ya doğrudan erişimini engellerse bir ağ geçidi kullanabilirsin. Kurulum adımları için [kullanım kılavuzuna bak](docs/kullanim-kilavuzu.md#4-opsiyonel-jira-aktarımı-data-center--cloud).

![Düzenleyicide Gizle ve Vurgula araçları. Kanıt kartında Gizle veya vurgula düğmesi ve olay zaman çizgisi.](docs/assets/vitrin.png)

### Xray test koşumuna kanıt ekle

Eklentideki **Koşum kanıtı** sekmesinden Jira Data Center’daki mevcut bir Xray test koşumuna ekran görüntüsü ekleyebilir ve sonucunu güncelleyebilirsin.

Bağlantı, görsel düzenleme ve kayıt adımları için [kullanım kılavuzuna bak](docs/kullanim-kilavuzu.md#xray-test-koşumuna-kanıt-ekle).

## Durum

Pilot öncesi aşamada. Her değişiklik otomatik testlerden, erişilebilirlik ve gizlilik kapılarından geçer. Henüz canlı ortamda denenmeyenler: gerçek bir Jira sunucusu ve Google Gemini dışındaki bulut AI sağlayıcıları. Ekran görüntüsündeki yazı otomatik okunmaz. Tam liste: [Bilinen sınırlar](docs/gelistirici-rehberi.md#bilinen-sınırlar).

## Geliştirmek istersen

Node.js 22+ ve pnpm 10+ gerekir.

```bash
pnpm install
pnpm dev:web     # web paneli: http://localhost:4173
pnpm build:ext   # eklenti: apps/extension/dist
pnpm test        # birim, PII ve bileşen testleri
```

[Katkı rehberi](CONTRIBUTING.md) hata bildirme, değişiklik hazırlama ve test adımlarını anlatır; güvenlik açıklarını özel bildirmek için [güvenlik politikasına](SECURITY.md) bak. Kalite kapıları, Jira ağ geçidi, proje yapısı ve yetenekler [geliştirici rehberinde](docs/gelistirici-rehberi.md) yer alır. Tasarım sistemi [DESIGN.md](DESIGN.md) içinde, proje kararlarının geçmişi ise [öğrenme günlüğünde](docs/learning-log.md) bulunur.

## Lisans

[MIT](LICENSE). Kâr amacı gütmeyen, öğretici bir açık kaynak projesidir.
