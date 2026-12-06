import { useState, type Dispatch, type SetStateAction } from 'react';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle, type RedactionOptions } from '@qa-copilot/redaction';
import { formatEnvironmentSummary, type BugDraft, type DraftTone } from '@qa-copilot/jira-kit';
import { buildCopyableByoChatPrompt, parseByoChatResponse, type ByoChatGrounding } from '@qa-copilot/llm-adapters';
import type { HostBridge } from '../host-bridge.js';

export interface UseByoChatArgs {
  bridge: HostBridge;
  filteredBundle: EvidenceBundle | null;
  /** Testçinin seçtiği ana ağ hatası (kimlik); kopyalanan isteme API yolundaki gibi taşınır. */
  primaryNetworkErrorId?: string | undefined;
  tone: DraftTone;
  redactionOptions: RedactionOptions;
  setInlineAlert: Dispatch<SetStateAction<{ text: string; tone: 'warn' | 'danger' } | null>>;
  setExternalDraft: Dispatch<SetStateAction<BugDraft | null>>;
  notify: (message: string) => void;
}

/**
 * "Kendi sohbetini getir" akışı: maskelenmiş istemi panoya kopyala, sohbetten dönen JSON'u doğrulayıp taslağa uygula.
 *
 * Davranış AppShell'den birebir taşındı. Güvenlik: panoya YALNIZCA maskelenmiş (`filteredBundle` + `redactionOptions`)
 * istem gider; dönen yanıt `parseByoChatResponse` ile şema ve maskeleme doğrulamasından geçmeden taslağa girmez.
 * Yanıttaki `evidenceRefs` kopyalama anında istemde duran kimliklerle (ve paketin hâlâ taşıdıklarıyla)
 * kesiştirilir; bu panelde kopyalama yapılmadıysa hiçbir referans kabul edilmez.
 */
export function useByoChat({
  bridge,
  filteredBundle,
  primaryNetworkErrorId,
  tone,
  redactionOptions,
  setInlineAlert,
  setExternalDraft,
  notify,
}: UseByoChatArgs) {
  const [copiedByo, setCopiedByo] = useState(false);
  const [showByoImport, setShowByoImport] = useState(false);
  const [byoJsonInput, setByoJsonInput] = useState('');
  // Kopyalama kaydı hangi pakete ait olduğunu da taşır: başka paket yüklenince eski kimlikler geçersizdir
  const [copiedGrounding, setCopiedGrounding] = useState<(ByoChatGrounding & { bundleId: string }) | null>(null);

  async function handleCopyByoPrompt() {
    if (!filteredBundle) return;
    setInlineAlert(null);
    const { fullPrompt, redactionsCount, sentEvidenceIds, environmentSummary } = buildCopyableByoChatPrompt(filteredBundle, {
      tone,
      redactionOptions,
      ...(primaryNetworkErrorId === undefined ? {} : { primaryNetworkErrorId }),
    });
    const ok = await bridge.copyText(fullPrompt);
    if (ok) {
      setCopiedGrounding({ sentEvidenceIds, redactionsCount, environmentSummary, bundleId: filteredBundle.id });
      setCopiedByo(true);
      window.setTimeout(() => setCopiedByo(false), 2000);
      notify(`Maskelenmiş istem kopyalandı (${redactionsCount} hassas veri temiz)`);
    } else {
      const msg = 'Panoya kopyalanamadı; tarayıcı pano iznini kontrol et.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  /**
   * Sohbet kopyalanan istemi gördü: referanslar o anki kimliklerle sınırlanır. Kopyalamadan sonra kayıt
   * çıkarıldıysa o kimlik de düşer. Kopyalama yoksa ya da başka bir pakete aitse küme boştur (fail-closed).
   */
  function currentGrounding(): ByoChatGrounding {
    if (!filteredBundle) return { sentEvidenceIds: [], redactionsCount: 0, environmentSummary: '' };
    const present = new Set(
      [filteredBundle.steps, filteredBundle.networkErrors, filteredBundle.networkRequests ?? [], filteredBundle.consoleErrors, filteredBundle.files].flatMap(
        (list) => list.map((item) => item.id),
      ),
    );
    if (copiedGrounding && copiedGrounding.bundleId === filteredBundle.id) {
      return {
        sentEvidenceIds: copiedGrounding.sentEvidenceIds.filter((id) => present.has(id)),
        redactionsCount: copiedGrounding.redactionsCount,
        environmentSummary: copiedGrounding.environmentSummary,
      };
    }
    // Kopyalama yoksa ortam yine yakalanan (maskelenmiş) paketten gelir; sohbetin yazdığına güvenilmez
    const { sanitized, report } = redactEvidenceBundle(filteredBundle, redactionOptions);
    return {
      sentEvidenceIds: [],
      redactionsCount: report.totalRedactions,
      environmentSummary: formatEnvironmentSummary(sanitized),
    };
  }

  function handleApplyByoResponse() {
    setInlineAlert(null);
    try {
      const parsed = parseByoChatResponse(byoJsonInput, currentGrounding(), redactionOptions);
      setExternalDraft(parsed);
      setByoJsonInput('');
      setShowByoImport(false);
      notify('Sohbetten gelen bulgu taslağı doğrulandı');
    } catch {
      const msg = 'Geçerli taslak JSON biçimi bulunamadı; tam yanıtı yapıştırdığından emin ol.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  return {
    copiedByo,
    showByoImport,
    setShowByoImport,
    byoJsonInput,
    setByoJsonInput,
    handleCopyByoPrompt,
    handleApplyByoResponse,
  };
}
