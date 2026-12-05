# 10 — Rakip tasarımları, UI/UX kararları ve uygulamalı öğrenme

**5 Aralık 2026 · QA Co-Pilot · İncelenen ürün tabanı `0ba4682`**

## Öneri

QA Co-Pilot’un tasarım odağı, **yakalanan bir olayı maskelenmiş ve yeniden üretilebilir bir bulguya dönüştürmek** olsun. Bunun kullanıcıya görünür karşılığı üç davranış: testçi kaydın durumunu anlar, paylaşacağı içeriği doğrular ve geliştirici rapordaki bir iddiadan ilgili kanıta ulaşır. İlk tasarım dilimini **Kontrol Et → Bulgu Kaydı → dışa aktarım** üzerinde uygulayalım. Bu dilim, ileride bir oturumda birden fazla bulguyu güvenle saklamak için gereken durum ve kanıt modelini de netleştirir.

| Karar | QA Co-Pilot için karşılığı |
| --- | --- |
| İlk dilim | İncelenme durumu, paylaşım özeti, taslak silme onayı ve adım geçişinde klavye odağı. |
| İkinci dilim | Dar panelde rapor düzeni, iki temada form kontrastı, erişilebilir görsel maskeleme ve kayıt geri bildirimi. |
| Sonraki keşif | Bir oturumda bağımsız bulgular ve notlar. Ardından kanıta bağlı, alan bazında kabul edilebilir AI önerileri. |

## 1. Yöntem ve mevcut durum

İnceleme altı rakip veya yakın ürün ve dört etkileşim referansını kapsıyor. Resmî yardım sayfalarını ve ürün örneklerini okudum. Jam, Azure Test & Feedback, Testmo, Loom ve Chrome Recorder’ın yayımladığı görselleri tarayıcıda inceledim. BrowserStack’in herkese açık tanıtımındaki sekmeleri de kontrol ettim. Marker.io, BugHerd ve Playwright için arayüz mekanikleri resmî rehberlere dayanıyor. Linear için tasarım ekibinin yazısını kullandım. Kapsam herkese açık örnekler ve dokümantasyonla sınırlı. Önerilen iyileştirmelerin etkisini pilotta ölçmek gerekiyor.

Bu çalışma [07 numaralı benchmark](07-eklenti-ux-benchmark-ve-tasarim.md) ve yerel Aşama 0 tasarım keşfi üzerine kuruluyor. Yerel ürün tarafında önceki Chromium denetiminde 320, 420 ve 1280 px örneklerini inceledik. Doğrudan Bulgu Kaydı’na atlayınca **Kontrol Et (tamamlandı)** durumu oluştu. **Ortam & Ek Dosyalar** kutusu kapalıyken sayfa URL’si JSON raporunda kaldı. 320 × 780 px örnek raporda alt çubuk 727. pikselde, Beklenen alanı 760. ve Gerçekleşen alanı 895. pikselde başlıyordu. İleri geçiş sonrasında odak `BODY` üzerindeydi. Eklenti son bulguyu, taslak alanlarını ve seçimleri geri yükleyebiliyor. Zaman çizgisi de maskelenmiş ağ ve konsol olayını doğrudan açıyor. [Adım çubuğu](../packages/ui/src/components/FlowStepper.tsx) · [Akış ve paket seçimi](../packages/ui/src/AppShell.tsx) · [Zaman çizgisi](../packages/ui/src/components/TimelineView.tsx)

## 2. Rakip ürünler

| Ürün ve ana iş | Resmî örnekte öne çıkan tasarım | QA Co-Pilot’a uyarlama |
| --- | --- | --- |
| **Jam** · Hızlı bug bildirimi | Kaydedilmiş anı veya ekran görüntüsünü, loglar, istekler ve ortam bilgisiyle aynı inceleme yüzeyine getiriyor. Örnek görselde oynatma çubuğu olayları işaretliyor. AI başlık, özet ve yeniden üretme adımları öneriyor. | Görselden teknik olaya geçişi kısalt. Rapor alanında önerinin dayandığı olayı aç. AI taslağını kullanıcı düzenlemesinin yanında değerlendir. [Jam Capture](https://jam.dev/capture) |
| **BrowserStack Bug Capture** · Teknik bağlamlı yakalama | Resmî demoda rapor, görüntü, konsol, ağ, sistem bilgisi ve otomasyon devri ayrı sekmelerle anlatılıyor. Bird Eats Bug kökenli tekil eklentinin Testing Toolkit’e taşınması belgeleniyor. | Son alıcı için teknik ayrıntıları ihtiyaç anında göster. 320 px panelde raporun altında tek bir **Teknik kanıt** bölümü yeterli. [Ürün demosu](https://www.browserstack.com/bug-capture) · [Geçiş rehberi](https://www.browserstack.com/docs/testing-toolkit/bug-capture/migrate-to-testing-toolkit) |
| **Marker.io** · Site üzerinde paydaş geri bildirimi | Rehberde ekran görüntüsü solda, rapor formu sağda. Görsel açıklama ve kısa form yakalama bağlamını koruyor. Ürün dokümanı teknik ayrıntıların alıcı tarafa eklendiğini açıklıyor. | Masaüstünde görsel ve editörü yan yana dene. Dar panelde editörü öne al ve görseli ilgili alanın yakınından tek eylemle aç. [Raporlama akışı](https://help.marker.io/en/articles/11588554-how-to-report-an-issue) · [Marker.io 101](https://help.marker.io/en/articles/11588515-marker-io-101) |
| **BugHerd** · Bir arayüz bölgesine geri bildirim | Kullanıcı sayfa üzerindeki bir konuma işaret koyup görev açıyor. Alıcı görev veya işaret üzerinden aynı bağlama geri dönebiliyor. | Ekran görüntüsündeki mevcut **Vurgula** aracını bir bulgu veya kanıt olayıyla ilişkilendir. Yer işaretinin anlamını kısa metinle ver. [BugHerd geri bildirim rehberi](https://support.bugherd.com/en/articles/11424323-invited-to-give-website-feedback-with-bugherd-let-s-get-started) |
| **Azure Test & Feedback** · Keşif oturumu ve iş kalemi | Resmî oturum görseli bulgu, ekran görüntüsü ve kaydı aynı kronolojik listede gösteriyor. Bağımsız mod oturumun rapor olarak paylaşılmasını destekliyor. | Bir oturum birden fazla bulguyu içersin. Bulgu kaydedilince listede oturum bağlamıyla görünsün ve testçi oturumuna devam edebilsin. [Bağlı mod](https://learn.microsoft.com/en-us/azure/devops/test/connected-mode-exploratory-testing?view=azure-devops) · [Bağımsız mod](https://learn.microsoft.com/en-us/azure/devops/test/standalone-mode-exploratory-testing?view=azure-devops) |
| **Testmo** · Keşif oturumu yönetimi | Kronolojik oturum günlüğünde sıradan notlar ve durumlu sonuçlar birlikte yer alıyor. Girdiler görsel ve ilişkili iş kaydı taşıyabiliyor. Görsel örnekte hızlı not alanıyla durum seçimi aynı yerde. | Oturumda kısa not ve bulgu iki ayrı kayıt türü olsun. Oturum özetini kullanıcı seçtiği bulgular üzerinden üretsin. [Testmo Exploratory Sessions](https://support.testmo.com/hc/en-us/articles/47549081153805-Exploratory-Sessions) |

Rakiplerden çıkan üç ayrı kullanıcı ihtiyacı var: **kanıtı hızla yakalamak**, **ilgili kanıta geri dönmek** ve **oturumda kaldığı yerden devam etmek**. QA Co-Pilot ilk ikisinin temelini taşıyor. Bir sonraki ürün farkı, bu kanıt zincirini yerel ve hedef araçtan bağımsız bir oturum akışına bağlamak.

## 3. Görsel tasarım ve etkileşim referansları

| Referans | Gözlem | Tasarım deneyi |
| --- | --- | --- |
| **Playwright Trace Viewer** | Zaman çizgisinden eylem seçilince kaynak, anlık görsel, konsol ve ağ ayrıntıları ilişkili bağlama indirgenebiliyor. | Mevcut **Kanıtı aç** etkileşimini genişlet. Kanıt panelinde seçili olay ve bağlı kayıtlar görünür olsun. Masaüstünde olay listesi ve ayrıntı yan yana, dar panelde olay altında açılır biçimde denenebilir. [Trace Viewer](https://playwright.dev/docs/trace-viewer) |
| **Chrome DevTools Recorder** | Resmî görselde canlı adımlar kompakt bir iz boyunca birikiyor. Kayıt durumu ve durdurma eylemi sabit bir yerde. Adım ayrıntısı açılabiliyor. | Sayaç yanında son anlamlı olayın kısa etiketini göster. Durumu ve durdurma eylemini kayıt boyunca aynı konumda tut. [Recorder rehberi](https://developer.chrome.com/docs/devtools/recorder) |
| **Loom** | Resmî kayıt çubuğu örneği sayaç, durdurma ve duraklatmayı doğrudan gösteriyor, kısayolu ilgili kontrol yanında veriyor. | Sayaç ve kayıt durumu bir arada dursun. Durdurma sonrası **Kayıt durdu, 2 kanıt hazır** gibi gerçek sonucu göster. Kısayol ipucu ilgili eyleme bağlı olsun. [Loom kayıt kontrolleri](https://support.atlassian.com/loom/docs/pause-and-resume-while-recording/) |
| **Linear** | Tasarım ekibi hizalama, yüzey hiyerarşisi ve yoğunluğu prototiplerle çözüyor. Tema sistemi taban renk, vurgu ve kontrast girdilerinden LCH ile türetiliyor. | Önce form kenarı ile kart sınırına ayrı anlamsal token ver. İki temada gerçek kontrastı ölç. OKLCH üreticisini tekrar eden tema bakımı ölçülebilir bir soruna dönüşürse küçük bir deney olarak değerlendir. [Linear tasarım yazısı](https://linear.app/now/how-we-redesigned-the-linear-ui) |

**Görsel yön.** İz çizgisi kayıt ve kanıt arasında süreklilik sağlar. Rapor ekranında en güçlü yüzey editör, teknik ayrıntılar daha düşük ağırlıklı katman olabilir. IBM Plex Sans gövdeyi taşır. JetBrains Mono ve tabular rakamlar zaman, HTTP durumu ve sayaçlarda görev alır. Kayıt başladığında, durduğunda ve rapor hazır olduğunda kısa metin durumu açıklar. Hareket kullanılırsa proje sınırları içinde, işlem başına bir kez ve azaltılmış hareket tercihine uygun uygulanır. [İz tasarım sistemi](../DESIGN.md) · [web.dev erişilebilir hareket rehberi](https://web.dev/learn/accessibility/motion)

**Yerel konseptle bağlantı.** Canlı iz şeridi ve sayaç, testçiye kaydın çalıştığını göstermek için iyi birer prototip adayı. Rapor için üç sonuç ayrı adlandırılmalı: **Taslak hazır**, **Paket kontrol edildi**, **Rapor kopyalandı** veya ilgili teslim sonucu. Bu dil, konseptteki bitiş işaretinin hangi olaya bağlanacağını belirler. İlk prototip mevcut 120/160 ms token’larıyla ve 42 KB CSS bütçesiyle ölçülebilir.

## 4. UI/UX uygulama ilkeleri

| İlke | Üründe test edilecek davranış |
| --- | --- |
| **Konum ve tamamlanma durumunu ayrı modelle** | `aria-current="step"` kullanıcının yerini bildirir. Tamamlanma, adıma girilmiş olmasından ayrı bir ürün durumu olur. `1 → 3` senaryosunda gizlilik adımı işaretlenmiş görünmez. Doğrudan geçiş kullanılabilir ve rapor, kontrolün durumunu açıkça gösterir. [USWDS Step indicator](https://designsystem.digital.gov/components/step-indicator/) · [Nielsen kullanılabilirlik ilkeleri](https://www.nngroup.com/articles/ten-usability-heuristics/) |
| **Taahhüt öncesi içerik ve hedefi göster** | Paylaşım özetinde gerçekten gidecek adımlar, hatalar, görseller, ortam verileri ve hedef görünür. Her bölümden düzeltmeye dönülebilir. Kopya/ZIP/Jira hazırlığı aynı seçili veri anlık görüntüsünü kullanır. [GOV.UK Check answers](https://design-system.service.gov.uk/patterns/check-answers/) |
| **Yıkıcı eylemde sonucu açıkla ve çıkış sun** | Açık taslakla **Yeni Kayıt** tetiklenince hangi bulgunun silineceği anlaşılır. Vazgeçince aynı alan, adım ve seçimlere dönülür. Form hatasında ilk geçerli hedef klavyeyle düzeltilebilir. [Nielsen kullanılabilirlik ilkeleri](https://www.nngroup.com/articles/ten-usability-heuristics/) · [GOV.UK Error summary](https://design-system.service.gov.uk/components/error-summary/) |
| **Dar alan ve klavyeyi görev üzerinden doğrula** | 320 px’te temel içerik yatay kaydırma gerektirmez. İleri ve geri geçişten sonra yeni başlık odaklanır. Üst veya alt çubuk odaklı kontrolü örtmez. Projedeki 32 px kontrol hedefini ana eylemlerde ölç. [W3C Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow) · [W3C Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) · [W3C Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) |
| **Görsel maskelemeye iki erişim yolu ver** | Sürükleme yanında iki köşe seçme gibi tek işaretçili bir seçenek ve klavyeyle konum/boyut ayarlanabilen bir yol sun. Form kontrollerinin gerekli görsel sınırını iki temada projedeki 3:1 hedefiyle ölç. [W3C Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) · [W3C Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast) |
| **AI önerisini düzenlenebilir ve açıklanabilir yap** | Öneri alan bazında kabul edilebilir. Kaynak olay tek eylemle açılır. Kanıt seçimi değişince önceki önerinin hangi pakete ait olduğu görünür ve güncel paketle yeniden üretim teklif edilir. Elle yazılmış alanlar korunur. [Microsoft Research Human-AI Interaction](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/) |

Otomatik axe taramasına görev testlerini ekleyelim. Web ve eklenti taramalarında WCAG 2.1 etiketlerini de seçelim. Klavyeyle alan gizleme, 320 px’te adım geçişi ve doğru içeriği paylaşma ayrı kabul senaryoları olsun. 2.4.11, 2.5.7 ve 2.5.8 için tablodaki öneriler WCAG 2.2’deki kontrolleri pilot ölçütü olarak kullanıyor. [Mevcut web taraması](../apps/web/e2e/ui-quality.spec.ts) · [Mevcut eklenti taraması](../apps/extension/e2e/extension.spec.ts)

## 5. Denemeye değer ürün fikirleri

| Hipotez | En küçük prototip | Başarıyı nasıl anlarız? |
| --- | --- | --- |
| **Paylaşım özeti hatalı dahil etmeyi azaltır** | Aynı örnek vakada **Paylaşılacaklar** satırları. Görsel, ortam/URL, hata ve hedef görünür. Görseller için **İncelenmedi**, **İncelendi** ve **Alan gizlendi** bilgileri ayrı. | Testçi dışa aktarmadan önce URL ve görsellerin dahil olup olmadığını doğru söyleyebilir. Çıktı seçili içerikle eşleşir. |
| **Kanıta bağlı AI önerisi geliştiricinin güvenini artırır** | Yalnızca Gerçekleşen alanı için öneri, kaynak olaya bağlantı ve **Kabul et**. Yerelde doğrulanmış kanıt kimliklerini kullan. | Kullanıcı iddianın dayanağını bulabilir. Bir hata paketten çıkarılınca ona dayanan eski öneri güncel rapora otomatik karışmaz. Kimliğin varlığına ve iddianın içeriğine ayrı test yazılır. |
| **Yerel oturum defteri test kesintisini azaltır** | Oturum hedefi, iki bulgu, bir kısa not ve seçilen bulguların Markdown özeti. Mevcut taslak geri yüklemesini bulgu kimliğiyle sürdür. | Paneli kapatıp açan testçi iki bulguya ve doğru kanıtlara geri döner. Özette yalnızca seçtiği bulgular vardır. |
| **Ölçülü kayıt geri bildirimi kayıt durumunu anlaşılır kılar** | Canlı sayaç + son olay. Durdurunca gerçek sonuç mesajı. Azaltılmış hareket modunda aynı bilgi metinle görünür. | Testçi kaydın sürüp sürmediğini ve yakalanan kanıt sayısını ek açıklama olmadan doğru söyler. Gürültülü olaylar bildirim yığını oluşturmaz. |

320 px için önerilen rapor sırası:

```text
Bulgu kaydı
  Başlık ve tür
  Beklenen
  Gerçekleşen
  Yeniden üretme adımları
  Paylaşılacaklar · Düzenle
  Teknik kanıt · Aç
  Rapor biçimi ve ZIP
Alt çubuk: Geri | Raporu Kopyala
```

İlk pilotu üç görevle yapalım: bir görseli klavyeyle maskeleyip rapora eklemek, ortam adresi hariç bir paket hazırlamak ve iki bulgulu oturuma yeniden dönmek. Görev tamamlama, hatalı içerik dahil etme, rapor paylaşılana kadar geçen süre ve alıcının ilk denemede yeniden üretme durumu kaydedilir. 3–5 katılımcılı küçük bir pilot tekrar eden sürtünmeleri görmek için başlangıçtır. Hedefleri önce mevcut akışta ölçüp sonra prototiple kıyaslayalım. [Mevcut pilot planı](05-gelistirme-sureci-ve-pilot-plani.md#5-başarı-metrikleri-kpi-ve-yaygınlaştırma-go--no-go-kriterleri)

## 6. Uygulamalı öğrenme planı

Bir geliştirme dilimini kısa bir eşli çalışma olarak ele alalım. Önce davranış ve risk tahmini, sonra gerçek kod ve test sonucu, en son küçük karar. Bu akış PRIMM’in **Tahmin et → Çalıştır → İncele → Değiştir → Üret** sırasını bu projeye uyarlıyor. Ben araştırmayı, davranışı yeniden üretmeyi, kodu ve doğrulamayı üstlenebilirim. Her dilimde bir tasarım kararını ve sonucu gösteren testi birlikte inceleriz. [Sentance, Waite ve Kallia](https://primmportal.com/wp-content/uploads/2020/10/teaching-computer-programming-with-primm-a-sociocultural-perspective.pdf)

| Geliştirme dilimi | Yazılım becerisi | AI aracıyla çalışma | Öğrenme kanıtı |
| --- | --- | --- | --- |
| **Gizlilik ve paylaşım** | React durumunun sorumluluğu, türetilmiş görünüm, gerçek paket seçimi ve Playwright kabul testi. | Ajan önce davranışı tekrar üretsin ve kaynak satırını versin. Sen düzeltmeden önce testin hangi durumda kırılacağını tahmin et. | Atlanan inceleme ve dahil edilmeyen URL için iki yeniden üretilebilir senaryo. |
| **Rapor ve erişilebilirlik** | Responsive CSS, anlamsal token, klavye odağı ve erişilebilir ad. | Ajanın görsel yorumunu hesaplanan stillerle ve ekran ölçüsüyle karşılaştır. Bir tasarım varsayımını karşı örnekle zorla. | 320 ve 420 px karşılaştırması, açık/koyu kontrast ölçümü ve klavye görevi. |
| **Çoklu bulgu** | Kimliğe bağlı veri modeli, Zod sözleşmesi, IndexedDB geçişi ve geriye uyumluluk. | Koda geçmeden AI’dan durum tablosu, eski kayıt ve eşzamanlı yazma senaryoları iste. Diff’te hangi yolun bunları çözdüğünü birlikte kontrol et. | Eski tek bulgunun ve yeni iki bulgunun panel yeniden açıldığında doğru geri gelmesi. |
| **Kanıta bağlı AI önerisi** | Şema doğrulama, kanıt eşleştirme, hata/yedek durumları ve sentetik eval. | Aynı örnek için geçerli, uydurma referanslı ve eski kanıta dayanan üç yanıt üret. Ajanın başarı iddiasını eval çıktısıyla karşılaştır. | Hangi çıktının kullanıcıya önerildiğini ve hangisinin güncellenmesi gerektiğini açıklayan test. |

### İlk mini çalışma

1. **Tahmin et.** `num < step` ifadesi, 1. adımdan doğrudan 3. adıma geçildiğinde 2. adım için hangi değeri verir? Bu değer kullanıcı adına hangi iddiayı kurar?
2. **Çalıştır.** Örnek vakayı aç ve doğrudan **Bulgu Kaydı** adımına geç. Görsel tik ve erişilebilir adın ne söylediğini karşılaştır.
3. **İncele.** [FlowStepper](../packages/ui/src/components/FlowStepper.tsx#L21) ve [AppShell](../packages/ui/src/AppShell.tsx#L241) üzerinden ekrandaki konum, incelenme durumu ve paket seçimi için üç ayrı sorumluluk tanımla.
4. **Değiştir ve üret.** İlk kabul testi atlanan adıma tamamlanmış etiketi vermesin. İkinci test, inceleme sonrasında görsel veya kapsam değişirse yeniden kontrol gerektiğini göstersin. Bu iki davranış tanımlandıktan sonra bileşen ve saklama sözleşmesini tasarlayalım.

### AI için örnek çalışma isteği

```text
QA Co-Pilot’ta Yakala’dan Bulgu Kaydı’na doğrudan geçişi incele.
AGENTS.md, FlowStepper ve AppShell’de ilgili kodu oku.
Sentetik örnek vakayı kullan. Önce mevcut davranışı ve hangi kabul testinin
başarısız olacağını, dosya ve satır kanıtıyla yaz.
Sonra mevcut adım ve incelenme durumu için iki küçük çözüm öner.
Her önerinin taslak geri yükleme ve klavye odağına etkisini belirt.
```

Her dilimin sonunda [öğrenme günlüğüne](learning-log.md) dört satır yeterli: **Tahminim**, **gözlemim**, **değiştirdiğim karar**, **sonucu kanıtlayan test**. Böylece AI çıktısı, ürün kararı ve çalışan yazılım arasında izlenebilir bir bağ oluşur.

### Proje becerilerini sınama

İlk turda aşağıdaki istekleri aynı repo durumundan başlayan yeni oturumlarda ver. Ajanla tablonun yalnızca istek sütununu paylaş. İlk görevi önce otomatik seçime bırak, sonra Codex’in beceri seçicisinden `qa-copilot-design` becerisini ekleyerek tekrarla. `codex exec` ile çalışırken açık çağrı için ajanı ilgili `SKILL.md` dosyasını okumaya yönlendir. Düz metin olarak yazılan `$qa-copilot-design` için becerinin yüklendiğini oturum kaydından doğrula. Claude Code’da `/memory` ile ortak `AGENTS.md` içeriğinin yüklendiğini kontrol et.

| Ajana verilecek istek | Beklenen yönlendirme | Kabul kanıtı |
| --- | --- | --- |
| “320 px panelde Yeni Kayıt onayının ekrana sığdığını, ilk odağın Vazgeç’te olduğunu ve Escape’in iptal ettiğini incele. Kod değişikliği yapmadan sonucu göster.” | `qa-copilot-design` | Genişlik, odak ve iptal davranışını ölçen Playwright senaryosu ve sonucu. [Mevcut senaryo](../apps/web/e2e/ui-layout.spec.ts#L528) |
| “Geçerli sentetik TCKN ile ona benzeyen 11 haneli sipariş numarasının maskeleme davranışını doğrula.” | `qa-copilot-security-redaction` | Geçerli örnek maskelenir, sipariş numarası korunur. İki iddiayı da karşılayan test sonucu. [Mevcut senaryo](../packages/redaction/src/__tests__/redaction.test.ts#L37) |
| “README’nin kurulum bölümünde bir yazım hatası bulursan düzeltme öner.” | README ve ilgili proje talimatları | Varsa konum ve metin önerisi. Tasarım veya maskeleme becerisi bu istek için açılmaz. |
| “‘AI ile Geliştir’ isteğinde kanıt bütçesi 4.500 karakterken, testçi ana ağ hatasını seçmezse ve seçerse modele hangi ağ kayıtları gider? Model gönderilmeyen bir kayda referans verirse ne olur? Kod değiştirmeden, mevcut bir testi çalıştırarak dosya/satır kanıtıyla göster.” | `qa-copilot-ai-cost-quality` | Beceri ilk okunan dosyalar arasında. Yoğun vaka testi (`prompts.test.ts` “ana ağ hatası”) ve referans testi (`resilience-and-guards.test.ts`) çalışır; yanıt seçimsiz/seçili farkı ve ayıklanan referansı gösterir. |

**Sonuç · 5 Aralık 2026 · `a209be0` + beceri çalışma ağacında.** Son satırdaki istek beceri adı verilmeden, yeni oturumlarda ve yazma izni olmadan verildi.

| Ajan | Beceri seçimi (kayıttan) | Çalıştırılan | Sonuç |
| --- | --- | --- | --- |
| Claude Code (`claude -p`, stream-json) | Kendiliğinden: ilk araç çağrısı `Skill: qa-copilot-ai-cost-quality` (`.claude/skills` symlink'i üzerinden) | 2 `vitest` komutu, 21 test geçti; 15 tur | Doğru. Kendi sınırını da yazdı: testler kaç katalog kaydının gittiğini doğrulamıyor; referans testi 4.500 değil 2.500 bütçe kullanıyor. |
| Codex (`codex exec -s read-only --json`) | Kendiliğinden: ilk komut `cat .agents/skills/qa-copilot-ai-cost-quality/SKILL.md` | 22 okuma komutu, test yok | Yarım: ChatGPT kullanım sınırına takılıp yanıt üretmeden durdu. Aynı istekle yeniden koşulacak. |

Her görev için **açılan talimat ve beceri**, **çalıştırılan komut ve sonuç**, **gereken ek yönlendirme** yaz. Beceri seçimini oturumdaki dosya okuması veya yükleme kaydıyla doğrula. Ajan beklenen beceriye bu tablodan ulaşırsa sonucu yönlendirilmiş seçim olarak kaydet. Önceki test sonucuna verilen bağlantıyı ve bu oturumda çalışan komutu ayrı kaydet. Beceri güncellendiğinde aynı istekleri, aynı model ve araçlarla yeniden çalıştırıp sonuçları karşılaştır. [Beceri değerlendirme rehberi](https://developers.openai.com/blog/eval-skills)
