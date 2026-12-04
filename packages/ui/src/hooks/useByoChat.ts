import { useState, type Dispatch, type SetStateAction } from 'react';
import type { EvidenceBundle } from '@qa-copilot/core';
import type { RedactionOptions } from '@qa-copilot/redaction';
import type { BugDraft, DraftTone } from '@qa-copilot/jira-kit';
import { buildCopyableByoChatPrompt, parseByoChatResponse } from '@qa-copilot/llm-adapters';
import type { HostBridge } from '../host-bridge.js';

export interface UseByoChatArgs {
  bridge: HostBridge;
  filteredBundle: EvidenceBundle | null;
  tone: DraftTone;
  redactionOptions: RedactionOptions;
  setInlineAlert: Dispatch<SetStateAction<{ text: string; tone: 'warn' | 'danger' } | null>>;
  setExternalDraft: Dispatch<SetStateAction<BugDraft | null>>;
  setCustomTitle: Dispatch<SetStateAction<string | null>>;
  notify: (message: string) => void;
}

/**
 * "Kendi sohbetini getir" akışı: maskelenmiş istemi panoya kopyala, sohbetten dönen JSON'u doğrulayıp taslağa uygula.
 *
 * Davranış AppShell'den birebir taşındı. Güvenlik: panoya YALNIZCA maskelenmiş (`filteredBundle` + `redactionOptions`)
 * istem gider; dönen yanıt `parseByoChatResponse` ile şema ve maskeleme doğrulamasından geçmeden taslağa girmez.
 */
export function useByoChat({
  bridge,
  filteredBundle,
  tone,
  redactionOptions,
  setInlineAlert,
  setExternalDraft,
  setCustomTitle,
  notify,
}: UseByoChatArgs) {
  const [copiedByo, setCopiedByo] = useState(false);
  const [showByoImport, setShowByoImport] = useState(false);
  const [byoJsonInput, setByoJsonInput] = useState('');

  async function handleCopyByoPrompt() {
    if (!filteredBundle) return;
    setInlineAlert(null);
    const { fullPrompt, redactionsCount } = buildCopyableByoChatPrompt(filteredBundle, {
      tone,
      redactionOptions,
    });
    const ok = await bridge.copyText(fullPrompt);
    if (ok) {
      setCopiedByo(true);
      window.setTimeout(() => setCopiedByo(false), 2000);
      notify(`Maskelenmiş istem kopyalandı (${redactionsCount} hassas veri temiz)`);
    } else {
      const msg = 'Panoya kopyalanamadı; tarayıcı pano iznini kontrol et.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  function handleApplyByoResponse() {
    setInlineAlert(null);
    try {
      const parsed = parseByoChatResponse(byoJsonInput);
      setExternalDraft(parsed);
      setCustomTitle(null);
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
