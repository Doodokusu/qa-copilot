# Claude Code araştırma devri

**QA Co-Pilot · 5 Aralık 2026**

Bu not, tasarım araştırması ile AI maliyet ve çıktı kalitesi çalışmasını Claude Code’da aynı proje üzerinden devam ettirmek için giriş noktasıdır. İlk turun çıktısı kısa bir uygulama planı ve bir kabul testi örneğidir.

## Başlangıç

Önce [AGENTS.md](../AGENTS.md), [CLAUDE.md](../CLAUDE.md) ve yerelde varsa ajan koordinasyon notunu kontrol et. Ardından `git status --short --branch` ve son commit’leri gör. Bu devir hazırlanırken araştırma dosyaları çalışma ağacında, tasarım Dalga A değişiklikleri de yerel olarak devam ediyordu. Git ve görev durumunu oturum başında yeniden doğrula. İlk turu inceleme ve planla sınırla.

| Konu | Dosya | İlk turda gereken bölüm |
| --- | --- | --- |
| Mevcut görsel yön | [09 · Tasarım konsepti](09-tasarim-konsepti.md) | Canlı iz şeridi, sayaç, rapor hazırlama işareti ve mevcut tasarım kurallarıyla ilişki. |
| Rakip tasarımları ve UI/UX | [10 · Rakip araştırması ve öğrenme planı](10-rakip-ui-ux-arastirmasi-ve-ogrenme-plani.md) | Öneri, rakip karşılaştırması, §4 uygulama ilkeleri ve §6 ilk mini çalışma. |
| Token verimliliği ve çıktı kalitesi | [11 · AI çalışma planı](11-ai-token-verimliligi-ve-ajan-plani.md) | §1 ölçüm, §2 uygulama sırası, §3 kabul ölçütleri ve §4 ajan yapısı. |
| Geliştirme ajanı için çalışma biçimi | [AI maliyeti ve kalite skill taslağı](skill-taslaklari/qa-copilot-ai-cost-quality/SKILL.md) | İlgili dosyaları ve testleri seçmek için görev rehberi. |

## Karar bağlamı

- **Tasarım.** İz görsel dili yerel konseptte tanımlı. Kullanılabilirlik diliminin adayları, atlanan gizlilik adımının tamamlanmış görünmesi, pakete giren verilerin görünürlüğü, mevcut taslağın yanlışlıkla silinmesi ve klavye odağı. Konseptteki bir kayıt veya tamamlanma animasyonunu gerçek durumla eşleştir. **Taslak hazır**, **paket kontrol edildi** ve **rapor paylaşıldı** ayrı olaylar. Ölçüm ve geçerli repo kuralları, hareket süresi ve CSS bütçesi kararlarını yönlendirsin.
- **Maliyet.** 25 sentetik vakada sıkı JSON toplam giriş tahminini %3,5 düşürdü. Yoğun örnekte kanıt seçimi 1.980’den 1.608’e indi ve son ödeme hatasını korudu. Bunlar yerel metin tahminleri. Üretim için sağlayıcının bildirdiği kullanım, denemeler ve çıktı kalitesi birlikte ölçülecek.
- **AI çıktısı.** Yerel taslak ve formatlama temel akış. AI önerisi seçili bir alan için düzenlenebilir, kaynağa bağlı bir iyileştirme olabilir. Tam paket ile modele gönderilen bölüm farklı kimlik kümeleri taşıyabilir. Bütçe sonrası gönderilen küme doğrulamada esas alınmalı.
- **Öğrenme.** Her geliştirme dilimi bir davranış tahmini, yeniden üretme ve ölçülebilir kabul testiyle başlasın. İlk yanıtta bir kullanıcı egzersizi göster. UI için atlanan adım, AI için bütçede korunan son hata uygun iki örnek.

## Claude Code’a yapıştırılacak ilk mesaj

```text
QA Co-Pilot için docs/claude-arastirma-devri.md dosyasını oku ve oradaki
okuma sırasını takip et. Bu turu inceleme ve planla sınırla.
Güncel çalışma ağacında doğruladığın davranışları araştırmadaki
önerilerden ve sentetik ölçümlerden ayrı belirt.

Tasarım tarafında Dalga A/B ile UX güvenilirliği işlerinin sırasını ve
ortak dosya bağımlılıklarını çıkar. AI tarafında kullanım ölçümü ve
kanıt seçimi için küçük bir ilk dilim öner. Her dilim için bir kabul
testi ve benim yapabileceğim kısa bir öğrenme egzersizi ver.
Çıktıyı en fazla beş madde ve ilgili dosya/satırlarla özetle.
```

## Tekrar kullanılacaksa

Mevcut `CLAUDE.md` yapısına daha sonra tek satırlık bir okuma yönlendirmesi eklenebilir. Ayrıntılı raporları ihtiyaç olduğunda çağırmak, her oturumun başlangıç bağlamını küçük tutar. AI skill taslağı bu ilk devirde görev rehberi olarak okunabilir. Düzenli kullanım için Claude Code’un proje skill dizini ve mevcut kurulum ayrıca değerlendirilebilir. [Claude Code proje hafızası](https://code.claude.com/docs/en/memory) · [Claude Code skill rehberi](https://code.claude.com/docs/en/skills)
