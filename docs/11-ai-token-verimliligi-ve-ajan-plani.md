# 11 — AI token verimliliği, çıktı kalitesi ve ajan çalışma planı

**5 Aralık 2026 · QA Co-Pilot · Ölçüm tabanı `0ba4682`**

## Öneri

İlk geliştirme diliminde **sağlayıcının bildirdiği kullanımı ölçelim ve isteme giren kanıtı daha iyi seçelim**. Yerel taslak, formatlama ve doğrulama mevcut kodla ilerlesin. AI, testçinin istediği anlatım değişikliğine veya oturum özetine odaklansın. Geliştirme için bir ana ajan, küçük bir görev tanımı ve ilgili testleri kullanalım. [Proje becerisi](../.agents/skills/qa-copilot-ai-cost-quality/SKILL.md) bu işlerde açılacak kaynakları ve doğrulanacak davranışları tanımlar.

## 1. Mevcut davranış ve yerel deney

- **Bütçe.** Bulgu isteminde 12.000, oturum özetinde 10.000 karakterlik varsayılan sınır kanıt bölümüne uygulanıyor. Mevcut tahmin JavaScript karakter uzunluğunu 3,5’e bölüyor. Bulgu tahmini sistem ve kullanıcı metnini içeriyor. Sağlayıcı mesaj yapısı ve görsel tokenları ayrıca ölçülmeli. [İstem oluşturucu](../packages/prompts/src/builders.ts) · [Bütçe yardımcıları](../packages/prompts/src/budget.ts)
- **Kullanım.** Bulgu sonucu `estimatedTokens` taşıyor. İncelenen sağlayıcı yollarında yanıtın gerçek kullanımı ortak bir sonuç alanına normalleştirilmiyor. HTTP yardımcısı varsayılan olarak iki ek denemeye izin veriyor. Yerel yedeğe dönülmesi, önceki uzak denemenin kullanımını ortadan kaldırmaz. [LLM istemcisi](../packages/llm-adapters/src/client.ts) · [HTTP denemeleri](../packages/llm-adapters/src/http-utils.ts)
- **Çıktı.** Zod, maskeleme ve yerel teknik özet var. `evidenceRefs` kontrolü tüm maskelenmiş paketin kimliklerini görüyor. Bütçe sonrasında modele ulaşan kayıtlarla ayrıca kesiştirmek gerekiyor (uygulandı: `BuiltPrompt.sentEvidenceIds`, eval `bad-llm-08`). Kimlik kontrolü referansın varlığını sınar. İddianın içeriği ayrı bir kalite testi ister. [Çıktı denetimi](../packages/llm-adapters/src/json-guard.ts) · [Eval ölçütleri](../evals/graders/deterministic-graders.ts)

Mevcut maskeleme ve istem oluşturucularıyla 25 altın vakanın bulgu istemlerini ürettim. Karşılaştırmada yalnız kanıt bloğundaki JSON girintilerini kaldırdım ve ayrıştırılmış içeriğin aynı kaldığını doğruladım. Ayrı yoğun vakada `web-01` ağ listesinin yerine farklı kimlikli 29 özdeş GET hatası ve sonda ayırt edici bir ödeme hatası koydum. Rakamlar **yerel metin tahmini**. Model kalitesi ve faturalandırma için sağlayıcı yanıtıyla ayrı ölçüm gerekir. [Sentetik vakalar](../evals/datasets/golden-cases.ts)

| Deney | Mevcut | Alternatif | Sonuç |
| --- | ---: | ---: | --- |
| 25 kısa bulgu istemi, toplam tahmin | 23.331 | 22.513 | Sıkı JSON’la yaklaşık **%3,5** azalma. Ayrıştırılan kanıt içeriği aynı. |
| 25 bulgu istemi, medyan | 937 | 905 | Sistem istemi tek başına yaklaşık **714** tahmini token. |
| Yoğun vaka, 4.500 karakter kanıt bütçesi | 1.980 | 1.608 | Mevcut seçim ilk 10 ağ kaydını tuttu ve ödeme hatasını eledi. Örnek seçim iki kayıt gönderdi, ödeme hatasını korudu ve 30 orijinal olayı yerelde bıraktı. |
| Yoğun vaka, mevcut 12.000 karakter varsayılanı | 4.058 | — | Bu örnekte son hata dahil 30 ağ kaydı sığdı. |

Yoğun vakadaki azaltma, gerçekten özdeş 29 kayıt için tek temsilci seçen yerel bir deney. Uygulamada tekrar sayısı ve zaman aralığı tutulmalı. Aynı URL ve durum kodu tek başına eşdeğerlik kanıtı sayılmamalı. `pnpm eval` mevcut haliyle **36/36** geçti.

## 2. Uygulamaya eklenecekler

| Sıra | Tasarım | İlk kabul ölçütü |
| --- | --- | --- |
| **1. Kullanım ölçümü** | Sağlayıcı yanıtından giriş, çıkış, önbellek okuma/yazma, deneme sayısı ve bitiş nedenini al. Sayaçları model ve istem sürümüyle eşleştir. Ölçüm kaydında sayısal kullanım ve durum bilgisi tut. | Başarı, kesilmiş yanıt, sağlayıcı hatası ve uzak deneme sonrası yerel yedek ayrı durumlar. Sağlayıcı sayı bildirmediyse arayüz **ölçülemedi** der. |
| **2. Kanıt seçici** | Önce kullanıcı seçimi ve yerel maskeleme. Ardından seçilen olaya yakın adımlar, son ayırt edici hatalar ve tekrarlanan kayıtların sayılı özeti. Uzun gövdeler sadece ilgili parçayı taşısın. | Son hatanın kimliği ve anlamlı ayrıntısı yoğun vakada korunur. Orijinal yerel paket ve ZIP mevcut içeriği korur. Gönderilen kimlik kümesi bütçe uygulandıktan sonra oluşur. |
| **3. Alan bazında AI önerisi** | Mevcut yerel taslak üzerinde seçili alanlara küçük bir Zod doğrulamalı JSON yaması. Kullanıcı öneriyi alan bazında kabul edebilir. Formatlama, sayımlar ve teknik özet yerelde kalır. | Öneri elle yazılan alanı kendi başına değiştirmez. Bilinmeyen beklenen davranış eksik bilgi olarak yüzeye çıkar. Gözlemde kanıt bağlantısı vardır ve hipotez ayrıca belirtilir. |
| **4. Güvenli tekrar kullanımı** | Kanıt seçimi ve sürümü, işlem, model, istem sürümü, dil ve görsel seçimi aynıysa oturumdaki önceki kabul edilmiş sonucu yeniden göster. Sağlayıcı önbelleğinin etkisini ayrı ölç. | Kanıt çıkarılınca veya görsel seçimi değişince eski öneri güncel rapora otomatik uygulanmaz. Ölçülen kullanım ve tahmin ayrı gösterilir. |

**Kanıta dayalı çıktı.** Örnek vakada POST isteğinin 503 dönmesi, logda görünen hata adı ve zamanı birer gözlem. Bunların birbiriyle neden ilişkili olabileceği hipotezdir. Ürünün beklenen iş kuralını testçi veya açık bir gereksinim sağlamadığında eksik bilgi olarak göster. İlgili iddiaları yalnız istemde bulunan kimliklere bağla. [Mevcut sözleşme](../packages/prompts/src/contract.ts) · [Yerel taslak](../packages/jira-kit/src/draft-builder.ts)

**Çağrı akışı.** Normal taslak yerel. Açık AI eyleminde bir üretim yolu, ardından yerel doğrulama. Zaman ve maliyet sınırı bütün uzak denemeler için değerlendirilir. Sağlayıcı hatası durumunda yerel taslak kullanıcıya açıkça gösterilir. Görsel seçimi ve onayı ayrı tutulur. Daha fazla kanıt gerektiren durumda ayrıntıyı kullanıcı seçer.

### Sağlayıcı sayımlarını karşılaştırma

| Aile | Adaptörde izlenecek kullanım |
| --- | --- |
| **OpenAI ve uyumlu Chat uçları** | Varsa `prompt_tokens`, `completion_tokens` ve `prompt_tokens_details.cached_tokens`. Azure ve üçüncü taraf uyumlu uçlarda sayaçların varlığını doğrula. [Chat API](https://developers.openai.com/api/reference/resources/chat) · [Prompt Caching](https://developers.openai.com/api/docs/guides/prompt-caching) |
| **Claude Messages** | `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`. Önbellekli okumalar ve yazmalar giriş hesabında ayrık alanlardır. [Claude Prompt Caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) |
| **Gemini GenerateContent** | `usageMetadata` içindeki istem ve aday çıktı sayaçları. Önbellek ve düşünme sayaçları varsa ayrı izlenir. `cachedContentTokenCount` toplam istemin parçasıdır. [GenerateContent kullanım alanları](https://aistudio.google.com/api-reference/generate-content) |

İlk arayüzde **sağlayıcının bildirdiği kullanım**, **yerel tahmin** ve **bilinmeyen denemeler** yeterli. Para karşılığı eklenecekse sağlayıcı, model, uç nokta ve tarife sürümü doğrulandıktan sonra hesaplanmalı. Kararlı bir sistem istemi, uygun koşullarda önbellek kullanımını kolaylaştırır. Önbellek yatırımını gerçekleşen kullanım ve ücret etkisine göre sırala.

## 3. Kalite ve maliyet için kabul ölçütleri

| Kapı | Ölçüm |
| --- | --- |
| **Kanıta sadakat** | Gönderilmeyen kayıtlar referans olarak kullanılamaz. Yakın zamanda oluşan ayırt edici hata, aynı adreste farklı hata gövdesi ve eksik iş kuralı ayrı vakalarla sınanır. |
| **Yararlılık** | Aynı vaka için yerel taslak ve AI önerisi kıyaslanır. Testçi öneriyi kabul etti mi, kaç alanı yeniden yazdı, geliştirici hangi kanıttan başlayabildi? |
| **Maliyet** | Kabul edilen yararlı taslak başına toplam uzak giriş/çıkış tokenı ve deneme sayısı. Medyan ve p95 gecikme. Kesilme, yedeğe düşme ve PII/şema regresyonları birlikte izlenir. |
| **Kontrollü karşılaştırma** | Aynı sentetik vakalar, model ve değerlendirme ile önce kanıt seçimi, sonra istem uzunluğu değiştirilir. Metin tahmini, uzak kullanım ve çıktı kalitesi ayrı raporlanır. |

İlk uygulama işi, ortak kullanım tipini ve bir sağlayıcının sahte yanıt testini eklemek. İkinci iş, 4.500 karakterlik yoğun vakada kanıt seçiciyi doğrulamak. Türkçe kısa ve teknik tonların örnek çıktıları korunarak sabit istem sözleşmesinin tekrar eden kısmı üçüncü adımda küçültülebilir.

## 4. Geliştirme ajanı ve skill

| Rol | Görev |
| --- | --- |
| **Ana geliştirme ajanı** | Amaç ve kabul testini netleştirir. İlgili şema, istem oluşturucu, adaptör ve bir eval örneğiyle başlar. Küçük değişiklik yapar ve hedefli testi koşar. |
| **Bağımsız inceleyici** | Gerektiğinde kanıt kaybı, kullanım hesabı veya PII gibi tek risk sınıfını inceler. Girdi olarak görev, ilgili diff ve test özeti alır. |
| **Doğrulama** | Kimlikler, ölçüm farkı, şema ve format için deterministik testler kullanılır. Anlam değerlendirmesinde küçük sentetik örnek seti ve insan incelemesi uygulanır. |

Bir geliştirme görevinin kısa girdisi **amaç, ilgili dosyalar, kabul koşulu ve risk** olsun. Ajan önce `rg` ile doğru dosyayı bulur. Büyük test çıktısından ilgili hata bağlamı, sonuç ve çıkış kodu alınır. Hedefli test hızlı geri bildirim sağlar. Teslimden önce repo kalite kapıları uygulanır.

[Proje becerisi](../.agents/skills/qa-copilot-ai-cost-quality/SKILL.md) (5 Aralık 2026'da taslaktan kalıcı beceriye taşındı), istem bütçesi, kanıt seçimi, sağlayıcı kullanımı ve AI sonuç kalitesi işlerine yönelik kısa bir giriş. Gizlilik ve teslimat ayrıntılarına mevcut repo talimatlarından erişir. Çalışan ürünün model sözleşmesi `packages/prompts` ve Zod’da, geliştirme ajanının açacağı bağlam ve testler skill’de yaşar.

### Öğrenme çalışması

1. **Tahmin et.** 29 eski tekrar ve sonda bir ödeme hatası varken 4.500 karakterlik bütçede hangi kayıtlar kalır?
2. **Ölç.** Aynı vakada metin tahmini, gönderilen kimlikler ve son hatanın durumunu karşılaştır. Sağlayıcı kullanımını bu tahminden ayır.
3. **Şartı yaz.** “Son ayırt edici hata görünür, tekrar sayısı doğru, orijinal paket yerelde tam” koşullarıyla bir sentetik test tarif et. Gönderilmeyen kimlik için ikinci test ekle.
4. **Ajanı yönlendir.** Örnek görev: “`budget.ts` ve `builders.ts` üzerinden son hatanın neden elendiğini göster. Önce başarısız vakayı tarif et. Sonra mevcut maskeleme ve JSON sözleşmesini koruyan en küçük düzeltmeyi öner.” Yanıtta dosya/satır, test çıktısı ve kalan belirsizliği iste.

Bu çalışma, [UI/UX öğrenme planındaki](10-rakip-ui-ux-arastirmasi-ve-ogrenme-plani.md) kısa uygulama döngüsünü veri hacmi, şema ve AI kullanımına uygular.
