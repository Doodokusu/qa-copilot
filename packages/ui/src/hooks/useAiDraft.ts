import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { EvidenceBundle } from '@qa-copilot/core';
import type { RedactionOptions } from '@qa-copilot/redaction';
import type { BugDraft, DraftTone } from '@qa-copilot/jira-kit';
import { LLM_KEY_REQUIRED_CODE } from '@qa-copilot/llm-adapters';
import type { HostBridge, UiPreferences } from '../host-bridge.js';
import { aiChangeNotice, changedDraftFields, type DraftFieldKey } from '../draft-changes.js';
import { describeLlmUsage, type UsageLine } from '../usage-line.js';

const NO_CHANGES: ReadonlySet<DraftFieldKey> = new Set();

export interface UseAiDraftArgs {
  bridge: HostBridge;
  prefs: UiPreferences;
  filteredBundle: EvidenceBundle | null;
  /** Testçinin Adım 1'de seçtiği ana ağ hatasının kimliği (yoksa otomatik seçim). */
  primaryNetworkErrorId?: string | undefined;
  redactionOptions: RedactionOptions;
  tone: DraftTone;
  /** Gönderilebilir (maskelenmiş) görsel var, sağlayıcı yerel değil ve anahtar hazır. */
  aiCanSendScreenshot: boolean;
  /** Görsel kümesi değişince verilen rıza taşınmasın diye efekt anahtarı. */
  sanitizedImageIdsKey: string;
  setExternalDraft: Dispatch<SetStateAction<BugDraft | null>>;
  setInlineAlert: Dispatch<SetStateAction<{ text: string; tone: 'warn' | 'danger' } | null>>;
  notify: (message: string) => void;
  /** Hedef anahtarı köprüde geçersizse/eksikse UI hazır durumunu senkronlar. */
  onKeyRequired?: (() => void) | undefined;
  /** Ekranda görünen taslak: yanıt gelince neyin değiştiğini bulmak için yanıt anındaki değeri okunur. */
  visibleDraft?: BugDraft | null | undefined;
  /** Testçinin düzenlediği alanlar: AI onları değiştirmez, değişiklik sayılmaz. */
  editedFields?: ReadonlySet<DraftFieldKey> | undefined;
}

/**
 * "AI ile geliştir" akışı: istek yaşam döngüsü (iptal edilebilir), ekran görüntüsü rızası ve kullanıcıya gösterilen not.
 *
 * Davranış AppShell'den birebir taşındı (DOM eşitliği kanıtlı). Güvenlik değişmezleri (AGENTS.md §3):
 * - Ekran görüntüsü AI'ya YALNIZCA kullanıcı işaretlerse gider (`sendScreenshotToAi` varsayılan false).
 * - Rıza tek istek içindir: istek bitince sıfırlanır; görsel kümesi, sağlayıcı veya adres değişince de sıfırlanır.
 * - Yeni istek öncekini iptal eder; bileşen kalkınca bekleyen istek iptal edilir.
 */
export function useAiDraft({
  bridge,
  prefs,
  filteredBundle,
  primaryNetworkErrorId,
  redactionOptions,
  tone,
  aiCanSendScreenshot,
  sanitizedImageIdsKey,
  setExternalDraft,
  setInlineAlert,
  notify,
  onKeyRequired,
  visibleDraft = null,
  editedFields = NO_CHANGES,
}: UseAiDraftArgs) {
  const [generatingAi, setGeneratingAi] = useState(false);
  // Ekran görüntüsü AI'ya YALNIZCA kullanıcı işaretlerse gider (görseldeki yazı metin maskelemesinden geçmez)
  const [sendScreenshotToAi, setSendScreenshotToAi] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  /** Son yanıtın sağlayıcı token kullanımı (bildirimle birlikte gösterilir). */
  const [aiUsage, setAiUsage] = useState<UsageLine | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  // AI'nın son yanıtta değiştirdiği alanlar (kısa vurgu + "AI güncelledi" rozeti), hangi taslağa ait olduklarıyla.
  // Taslak başka bir yoldan değişince (yerel taslağa dönüş, ton, kanıt seçimi, sohbet yanıtı) kendiliğinden geçersizdir.
  const [aiChanges, setAiChanges] = useState<{ draft: BugDraft | null; fields: ReadonlySet<DraftFieldKey> }>({
    draft: null,
    fields: NO_CHANGES,
  });
  // Yanıt beklerken testçi alan düzenleyebilir: karşılaştırma yanıt anındaki ekrana göre yapılır
  const latestRef = useRef({ visibleDraft, editedFields });
  latestRef.current = { visibleDraft, editedFields };
  const aiSendsScreenshot = aiCanSendScreenshot && sendScreenshotToAi;

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  // Görsel veya hedef sağlayıcı/adres değiştiğinde önceki görsele/sağlayıcıya verilen rıza taşınmaz
  useEffect(() => {
    setSendScreenshotToAi(false);
  }, [sanitizedImageIdsKey, prefs.llmProvider, prefs.llmEndpoint]);

  function cancelAiDraft() {
    aiAbortRef.current?.abort();
  }

  /** Yeni kayıt/yakalama: bekleyen istek iptal edilir, rıza ve not temizlenir. */
  function resetAiState() {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setGeneratingAi(false);
    setSendScreenshotToAi(false);
    setAiNotice(null);
    setAiUsage(null);
    setAiChanges({ draft: null, fields: NO_CHANGES });
  }

  async function handleGenerateAiDraft() {
    if (!bridge.llm || !filteredBundle) return;
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    setGeneratingAi(true);
    setAiNotice(null);
    setAiUsage(null);
    // Önceki vurgu kalkar: yanıt gelince yeniden (bir kez) oynayabilsin
    setAiChanges({ draft: null, fields: NO_CHANGES });
    setInlineAlert(null);
    try {
      const res = await bridge.llm.generateDraft({
        provider: prefs.llmProvider,
        endpoint: prefs.llmEndpoint || undefined,
        model: prefs.llmModel || undefined,
        ...(prefs.llmTimeoutSec > 0 ? { timeoutMs: prefs.llmTimeoutSec * 1000 } : {}),
        bundle: filteredBundle,
        redactionOptions,
        tone,
        includeScreenshots: aiSendsScreenshot,
        ...(primaryNetworkErrorId !== undefined ? { primaryNetworkErrorId } : {}),
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      // AGENTS.md §3: ekran görüntüsü rızası tek istek içindir; sonraki istekte yeniden açık onay gerekir
      setSendScreenshotToAi(false);
      // Testçinin elle yazdığı başlık ve seçtiği tür korunur (diğer alanlar gibi); "Öneriye dön" AI'ninkini getirir
      setExternalDraft(res.draft);
      const { visibleDraft: before, editedFields: edited } = latestRef.current;
      const changed = !res.usedFallback && before ? changedDraftFields(before, res.draft, edited) : [];
      setAiChanges({ draft: res.draft, fields: new Set(changed) });
      setAiUsage(describeLlmUsage(res.usage, { usedFallback: res.usedFallback, estimatedTokens: res.estimatedTokens }));
      if (res.usedFallback) {
        // Neden açıkça gösterilir (yanlış model/kota/kesinti ayırt edilebilsin); neden yoksa eski genel metin
        const text = res.fallbackMessage
          ? `${res.fallbackMessage} Yerel taslak kullanıldı.`
          : 'AI yanıt vermedi; yerel taslak kullanıldı.';
        setAiNotice(text);
        notify(text.replace(/\.$/, ''));
      } else {
        const text = aiChangeNotice(changed);
        setAiNotice(text);
        notify(text.replace(/\.$/, ''));
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        setAiNotice('AI isteği iptal edildi.');
        notify('AI isteği iptal edildi');
      } else {
        if (err && typeof err === 'object' && 'code' in err && err.code === LLM_KEY_REQUIRED_CODE) {
          onKeyRequired?.();
        }
        const msg = err instanceof Error ? err.message : 'AI taslağı oluşturulamadı.';
        setInlineAlert({ text: msg, tone: 'warn' });
        notify(msg);
      }
    } finally {
      if (aiAbortRef.current === ctrl) aiAbortRef.current = null;
      setGeneratingAi(false);
    }
  }

  return {
    generatingAi,
    sendScreenshotToAi,
    setSendScreenshotToAi,
    aiNotice,
    aiUsage,
    setAiNotice,
    aiSendsScreenshot,
    aiChanges,
    handleGenerateAiDraft,
    cancelAiDraft,
    resetAiState,
  };
}
