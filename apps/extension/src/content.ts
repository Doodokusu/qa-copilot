import { isSensitiveInput } from './capture-guard.js';
import type { ExtensionRequestMessage, PageBridgeEvent } from './messages.js';

/**
 * Content Script (ISOLATED World)
 *
 * Görevleri:
 * 1. Sayfa tıklama ve form etkileşimlerini kronolojik kullanıcı adımı olarak kaydetmek.
 * 2. Hassas alanların (password, cvv, otp, pin, secret, tckn, iban) değerlerini ASLA okumamak.
 * 3. page-interceptor'dan gelen console/network hata olaylarını Background SW'ye iletmek.
 */

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__qaCopilotContentInstalled) return;
  win.__qaCopilotContentInstalled = true;

  function nowTime(): string {
    return new Date().toTimeString().slice(0, 8);
  }

  function sendToBackground(msg: ExtensionRequestMessage) {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      // Uzantı yeniden yüklendiyse sessizce yoksay
    }
  }

  function describeElement(el: HTMLElement): string {
    const aria = el.getAttribute('aria-label')?.trim();
    if (aria) return aria.slice(0, 60);
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 60);
    const placeholder = el.getAttribute('placeholder')?.trim();
    if (placeholder) return placeholder.slice(0, 60);
    const name = el.getAttribute('name') || el.id;
    return name ? `${el.tagName.toLowerCase()}#${name}` : el.tagName.toLowerCase();
  }

  function extractInputMeta(el: HTMLInputElement | HTMLTextAreaElement) {
    return {
      type: el instanceof HTMLInputElement ? el.type : 'textarea',
      autocomplete: el.getAttribute('autocomplete') ?? undefined,
      name: el.name || undefined,
      id: el.id || undefined,
      placeholder: el.placeholder || undefined,
      ariaLabel: el.getAttribute('aria-label') ?? undefined,
      dataSensitive: el.hasAttribute('data-sensitive') || el.getAttribute('data-private') === 'true',
    };
  }

  // 1. Tıklama takibi
  document.addEventListener(
    'click',
    (ev) => {
      const rawTarget = ev.target;
      if (!(rawTarget instanceof HTMLElement)) return;
      const interactive = rawTarget.closest('button, a, [role="button"], input[type="submit"], input[type="checkbox"]') as HTMLElement | null;
      const target = interactive ?? rawTarget;
      const label = describeElement(target);
      if (!label) return;

      sendToBackground({
        type: 'PUSH_USER_STEP',
        payload: {
          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          action: 'click',
          label: `"${label}" öğesine tıklandı`,
          target: target.tagName.toLowerCase(),
          url: window.location.href,
        },
      });
    },
    true,
  );

  // 2. Form girdi takibi — KAYIT ANI ŞİFRE / CVV / OTP BLOKAJI
  document.addEventListener(
    'change',
    (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      const meta = extractInputMeta(target);
      const fieldName = meta.ariaLabel || meta.placeholder || meta.name || meta.id || 'alan';

      if (isSensitiveInput(meta)) {
        // SIFIR TOLERANS: target.value kesinlikle OKUNMAZ!
        sendToBackground({
          type: 'PUSH_USER_STEP',
          payload: {
            id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowTime(),
            action: 'sensitive-input-blocked',
            label: `"${fieldName}" gizli alanı engellendi (değer okunmadı)`,
            masked: true,
            url: window.location.href,
          },
        });
        return;
      }

      sendToBackground({
        type: 'PUSH_USER_STEP',
        payload: {
          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          action: 'input',
          label: `"${fieldName}" alanına değer girildi`,
          target: target.tagName.toLowerCase(),
          url: window.location.href,
        },
      });
    },
    true,
  );

  // 3. page-interceptor (MAIN world) köprüsü
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'qa-copilot-page') return;
    const msg = ev.data as PageBridgeEvent;

    if (msg.kind === 'CONSOLE_ERROR' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_CONSOLE_ERROR',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_CONSOLE_ERROR' }>['payload'],
      });
    } else if (msg.kind === 'NETWORK_ERROR' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_NETWORK_ERROR',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_NETWORK_ERROR' }>['payload'],
      });
    } else if (msg.kind === 'NOISE_FILTERED') {
      sendToBackground({ type: 'INCREMENT_NOISE', count: Number(msg.payload) || 1 });
    }
  });
})();
