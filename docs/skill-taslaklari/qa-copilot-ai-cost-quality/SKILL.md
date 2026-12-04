---
name: qa-copilot-ai-cost-quality
description: QA Co-Pilot’ta istem bütçesi, kanıt seçimi, sağlayıcı token kullanımı veya AI çıktı kalitesi değişikliklerini sentetik eval ile tasarla ve doğrula.
---

# QA Co-Pilot AI maliyeti ve çıktı kalitesi

İşe bir sentetik vaka, ilgili istem oluşturucu veya adaptör ve ölçülebilir bir kabul koşuluyla başla. Repo köküne göre yalnız görevle ilgili kaynakları aç:

| Görev | Başlangıç |
| --- | --- |
| Kanıt seçimi ve istem boyutu | `packages/prompts/src/builders.ts`, `packages/prompts/src/budget.ts` |
| Çıktı sözleşmesi ve kaynaklar | `packages/prompts/src/contract.ts`, `packages/llm-adapters/src/json-guard.ts` |
| Sağlayıcı kullanımı ve yeniden deneme | İlgili `packages/llm-adapters/src/providers/` dosyası, `http-utils.ts` |
| Kalite karşılaştırması | `evals/datasets/`, `evals/eval-suite.test.ts` |

- Önce mevcut davranışı ölç. Aynı vakada gönderilen olayları, metin tahminini ve varsa ölçülen giriş/çıkış kullanımını kaydet. Sayaç eksikse **bilinmiyor** olarak belirt. Görselleri ve uzak denemeleri ayrı ele al.
- Bütçeyi kısaltırken son ayırt edici olayın ve kullanıcı seçiminin korunmasını test et. Doğrulamada Zod, mevcut maskeleme ve kanıt izolasyonunu kullan. Model referansları için bütçe sonrası gönderilen kimlikleri esas al.
- Mevcut yerel taslağı ve deterministik formatlamayı yeniden kullan. AI önerisini düzenlenebilir bir iyileştirme olarak tut. Kullanıcı düzenlemelerini ve gözlem ile hipotez ayrımını doğrula.
- Önce ilgili paketin testlerini, sonra `pnpm eval` ve kapsamın gerektirdiği repo kapılarını çalıştır. Kanıt yolu değişiyorsa repo güvenlik becerisine başvur. Canlı API denemesi kullanıcı yetkisi ve belirli bir ölçüm amacıyla yürütülür.

Teslimde **değişiklik, önce/sonra ölçümü, kalite kanıtı ve kalan belirsizliği** yaz. Deney ve öğrenme örneği için `docs/11-ai-token-verimliligi-ve-ajan-plani.md` dosyasına bak.
