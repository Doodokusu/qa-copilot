---
name: qa-copilot-ai-cost-quality
description: QA Co-Pilot'ta AI istemine giren kanıtı, kanıt bütçesini (maxEvidenceChars, liste kırpma), testçi seçiminin modele taşınmasını, evidenceRefs doğruluğunu, sağlayıcı token kullanımını veya AI taslak kalitesini değiştirirken ya da doğrularken kullan. "AI ile geliştir", BYO-Chat istemi, buildBugDraftPrompt, budget.ts, json-guard ve eval fikstürü işlerini kapsar.
---

# QA Co-Pilot — AI kanıtı, maliyeti ve çıktı kalitesi

İşe bir sentetik vaka, ilgili istem oluşturucu veya adaptör ve ölçülebilir bir kabul koşuluyla başla. Gizlilik kuralları için `qa-copilot-security-redaction` §2, teslimat için `qa-copilot-release-verify`.

| Görev | Başlangıç |
| --- | --- |
| Kanıt seçimi ve istem boyutu | `packages/prompts/src/builders.ts`, `packages/prompts/src/budget.ts` |
| Çıktı sözleşmesi ve referanslar | `packages/prompts/src/contract.ts`, `packages/llm-adapters/src/json-guard.ts`, `client.ts` |
| UI'dan isteme veri taşıma | API: `packages/ui/src/hooks/useAiDraft.ts` → `host-bridge.ts` → `llm-runtime.ts` → `ResilientLlmClient`. BYO-Chat: `useByoChat.ts` → `byo-chat.ts` |
| Sağlayıcı kullanımı ve yeniden deneme | İlgili `packages/llm-adapters/src/providers/` dosyası, `http-utils.ts` |
| Kalite karşılaştırması | `evals/datasets/`, `evals/graders/`, `evals/eval-suite.test.ts` |

## Değişmezler

1. **Model yalnızca gördüğünü kaynak gösterir.** Modele giden küme `BuiltPrompt.sentEvidenceIds` ile son maskeleme sonrası `sentEvidenceIdsFromPrompt` kesişimidir. Kimliği istemde **alt dizi olarak arama**: başka bir metindeki kaçışlı tırnak (`\"net-42"`) yanlış kabul üretir. Son maskeleme ve kimlik çıkarımı tek yerdedir (`final-prompt.ts`); API ve BYO-Chat yolu onu kullanır, yeni bir yol da kullanmalı. BYO-Chat'te küme kopyalama anında saklanır. Mock taslak model çıktısı değildir, tüm paketle doğrulanır.
2. **Testçi seçimi dizinle değil kimlikle taşınır** (`primaryNetworkErrorId`). Dizin filtreleme ve kırpmayla kayar. Kimlik pakette **tam bir kez** geçmiyorsa seçim yok sayılır. HAR ve log kimliği dosyadaki sıradan gelir (`har-1`, `log-1`); pakete ekleyen her yol `mergeIngestResult` gibi çakışanı yeniden adlamalı, var olan kimliğe dokunmamalı.
3. **Kırpma kronolojiyi korur.** Sabitlenen öğe öne taşınmaz; liste `pinnedIds` + baştan (adımlarda sondan) doldurulur. Modele bir kayda odaklanmasını söyleyen yönerge kanıt bloğu **dışında** ve yalnızca kayıt gerçekten gönderildiyse yazılır; kimlik `SAFE_EVIDENCE_ID_RE` biçiminde değilse yazılmaz.
4. **Davranışı değiştiren istem değişikliğinde** `PROMPT_VERSION` artar. Seçim yokken istem metni birebir aynı kalmalı (testle kanıtla).
5. **Ölçüm ile tahmin ayrı.** Metin tahmini (`estimatedTokens`) ile sağlayıcının bildirdiği kullanım farklı alanlardır; sayaç yoksa **bilinmiyor** yaz. Görselleri ve uzak denemeleri ayrı ele al. Canlı API denemesi kullanıcı yetkisi ve belirli bir ölçüm amacıyla yapılır.

## Çalışma ritmi

1. **Yolu kanıtla.** Verinin UI'dan isteme ve çıktıdan rapora geçtiği her dosyayı satırla göster. Kod yazmadan önce yanlış varsayımı burada yakala.
2. **Yoğun vakayla başarısız test.** Tipik vaka: 29 özdeş katalog 404'ü + sonda ödeme 503'ü, 4.500 karakter bütçe. Seçimsiz davranışı koruyan bir test de yaz.
3. **Mutasyon kontrolü.** Düzeltmeyi geçici olarak kapat, testin kırıldığını gör, geri aç.
4. **Katman başına bir test.** İstem oluşturucu (saf), ağa çıkan istek gövdesi (`llm-runtime.test.ts`, `fetch` yakalama), UI isteği (`AppShell.*.test.tsx`, sahte köprü), eval (altın vaka veya `bad-llm-fixtures.ts` + grader).
5. **Bağımsız inceleme.** Girdi: kabul ölçütleri, kapsam dışı, aranacak risk sınıfları ve diff. Örnek: `codex exec -s read-only -o <rapor> "<istem>" < /dev/null` (stdin kapatılmazsa bekler). İnceleyicinin bulgusunu kaynakta doğrula; bu değişiklikten doğanı düzelt ve testle, önceden var olanı devir notuna yaz.
6. **Kapılar.** Paket testleri → `pnpm typecheck`, `pnpm test`, `pnpm eval` (istem/LLM değiştiyse zorunlu), `pnpm build`, UI değiştiyse `pnpm test:e2e`, `pnpm secrets:check`.

Teslimde **değişiklik, önce/sonra (gönderilen kimlikler, tahmini token), kalite kanıtı ve kalan belirsizlik** yaz. Deney ve öğrenme örneği: `docs/11-ai-token-verimliligi-ve-ajan-plani.md`.
