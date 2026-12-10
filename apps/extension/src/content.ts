import { collectClickContext, collectDomContext, readInteractionLabel, type RecentField } from './click-context.js';
import {
  describeClickStep,
  describeFormTarget,
  describeNavigationStep,
  isSensitiveInput,
  isToggleInput,
  type ClickTargetInfo,
} from './capture-guard.js';
import { PAGE_BRIDGE_EVENT, type ExtensionRequestMessage, type PageBridgeEvent } from './messages.js';
import { createShadowInputTracker } from './shadow-input.js';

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
    return new Date().toISOString();
  }

  function sendToBackground(msg: ExtensionRequestMessage) {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      // Uzantı yeniden yüklendiyse sessizce yoksay
    }
  }

  const INTERACTIVE_SELECTOR =
    'button, a[href], summary, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], input[type="submit"], input[type="button"], input[type="checkbox"], input[type="radio"]';

  function isEditable(el: HTMLElement): boolean {
    return (
      el.isContentEditable ||
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    );
  }

  /** Kayıt anı okuma yasağı: düzenlenebilir ve etkileşimli olmayan öğelerin metni okunmaz (bkz. describeClickTarget). */
  function clickInfo(el: HTMLElement, interactive: boolean): ClickTargetInfo {
    const editable = isEditable(el);
    return {
      tag: el.tagName.toLowerCase(),
      interactive,
      editable,
      ariaLabel: el.getAttribute('aria-label') ?? undefined,
      title: el.getAttribute('title') ?? undefined,
      text: interactive && !editable ? readInteractionLabel(el) : undefined,
      placeholder: el.getAttribute('placeholder') ?? undefined,
      name: el.getAttribute('name') ?? undefined,
      id: el.id || undefined,
    };
  }

  // Son odaklanan düzenlenebilir alan: öneri/liste satırına tıklanınca "hangi alan açıkken" bilgisi (yalnızca ETİKET)
  let recentField: RecentField | null = null;
  document.addEventListener(
    'focusin',
    (ev) => {
      const el = realTarget(ev);
      if (el instanceof HTMLElement && isEditable(el)) recentField = { el, at: Date.now() };
    },
    true,
  );

  /** Shadow DOM içinde ev.target host'a retarget edilir; gerçek hedef composedPath()[0]'dır. */
  function realTarget(ev: Event): EventTarget | null {
    return ev.composedPath?.()[0] ?? ev.target;
  }

  function extractInputMeta(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
    const labelText = Array.from(el.labels ?? []).slice(0, 4)
      .map((label) => readInteractionLabel(label) ?? '')
      .join(' ')
      .slice(0, 120);
    return {
      type: el instanceof HTMLInputElement ? el.type : el instanceof HTMLSelectElement ? 'select' : 'textarea',
      autocomplete: el.getAttribute('autocomplete') ?? undefined,
      name: el.name || undefined,
      id: el.id || undefined,
      placeholder: 'placeholder' in el ? el.placeholder || undefined : undefined,
      ariaLabel: el.getAttribute('aria-label') ?? undefined,
      labelText: labelText || undefined,
      title: el.getAttribute('title') ?? undefined,
      dataSensitive: el.hasAttribute('data-sensitive') || el.getAttribute('data-private') === 'true',
    };
  }

  // 1. Tıklama takibi
  document.addEventListener(
    'click',
    (ev) => {
      const rawTarget = realTarget(ev);
      if (!(rawTarget instanceof HTMLElement)) return;
      const interactive = rawTarget.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      const { target, interactive: isInteractive, ctx } = collectClickContext(rawTarget, interactive, {
        recentField,
        editable: isEditable(rawTarget),
      });
      const label = describeClickStep(clickInfo(target, isInteractive), ctx);

      sendToBackground({
        type: 'PUSH_USER_STEP',
        payload: {
          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          action: 'click',
          label,
          target: target.tagName.toLowerCase(),
          url: window.location.href,
        },
      });
    },
    true,
  );

  type FormField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  function asFormField(target: EventTarget | null): FormField | null {
    return target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
      ? target
      : null;
  }

  /** Alan değişikliğini adım olarak kaydeder. Hassas alanlarda değer KESİNLİKLE okunmaz. */
  function recordFieldChange(target: FormField) {
    const meta = extractInputMeta(target);
    // checkbox/radio click olayıyla zaten kaydedildi: change çifte adım üretmesin
    if (isToggleInput(meta.type)) return;
    const fieldName = meta.ariaLabel || meta.labelText || meta.placeholder || meta.name || meta.id || 'alan';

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
  }

  // 2. Form girdi takibi — KAYIT ANI ŞİFRE / CVV / OTP BLOKAJI
  document.addEventListener(
    'change',
    (ev) => {
      const target = asFormField(realTarget(ev));
      if (target) recordFieldChange(target);
    },
    true,
  );

  // 2b. Shadow DOM: yerel `change` composed olmadığından shadow sınırını aşmaz. `input`/`focusout`
  // composed'dır: shadow içi alanı input ile işaretle, odak çıkınca tek adım kaydet.
  const shadowFields = createShadowInputTracker<FormField>();
  document.addEventListener(
    'input',
    (ev) => {
      const target = asFormField(realTarget(ev));
      if (target) shadowFields.markInput(target, ev.target);
    },
    true,
  );
  document.addEventListener(
    'focusout',
    (ev) => {
      const target = asFormField(realTarget(ev));
      if (target && shadowFields.consumeOnFocusOut(target)) recordFieldChange(target);
    },
    true,
  );

  // 3a. Form gönderimi: yalnızca form adı yazılır, alan değerleri okunmaz
  document.addEventListener(
    'submit',
    (ev) => {
      const form = realTarget(ev);
      if (!(form instanceof HTMLFormElement)) return;
      const name = describeFormTarget({
        ariaLabel: form.getAttribute('aria-label') ?? undefined,
        name: form.getAttribute('name') ?? undefined,
        id: form.id || undefined,
        action: form.getAttribute('action') ?? undefined,
      });
      sendToBackground({
        type: 'PUSH_USER_STEP',
        payload: {
          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          action: 'submit',
          label: `"${name}" formu gönderildi`,
          target: 'form',
          url: window.location.href,
        },
      });
    },
    true,
  );

  // 3b. Sayfa gezintisi (geri/ileri ve SPA pushState/replaceState); etikette sorgu/#parça yoktur
  let lastUrl = window.location.href;
  function recordNavigation(toUrl: string) {
    const label = describeNavigationStep(lastUrl, toUrl);
    lastUrl = toUrl;
    if (!label) return;
    sendToBackground({
      type: 'PUSH_USER_STEP',
      payload: {
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTime(),
        action: 'navigate',
        label,
        url: toUrl,
      },
    });
  }
  window.addEventListener('popstate', () => recordNavigation(window.location.href));
  window.addEventListener('hashchange', () => recordNavigation(window.location.href));

  // 4. page-interceptor (MAIN world) köprüsü
  document.addEventListener(PAGE_BRIDGE_EVENT, (ev) => {
    const detail = (ev as CustomEvent<unknown>).detail;
    if (typeof detail !== 'string') return;
    let msg: PageBridgeEvent;
    try {
      msg = JSON.parse(detail) as PageBridgeEvent;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.kind === 'CONSOLE_ERROR' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_CONSOLE_ERROR',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_CONSOLE_ERROR' }>['payload'],
      });
    } else if (msg.kind === 'NETWORK_ERROR' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_NETWORK_ERROR',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_NETWORK_ERROR' }>['payload'],
        ...(msg.captureId !== undefined ? { captureId: msg.captureId } : {}),
      });
    } else if (msg.kind === 'NETWORK_REQUEST' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_NETWORK_REQUEST',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_NETWORK_REQUEST' }>['payload'],
        ...(msg.captureId !== undefined ? { captureId: msg.captureId } : {}),
      });
    } else if (msg.kind === 'NAVIGATE' && typeof msg.payload === 'string') {
      recordNavigation(msg.payload);
    } else if (msg.kind === 'PAGE_VITALS' && msg.payload && typeof msg.payload === 'object') {
      sendToBackground({
        type: 'PUSH_PAGE_VITALS',
        payload: msg.payload as Extract<ExtensionRequestMessage, { type: 'PUSH_PAGE_VITALS' }>['payload'],
      });
    } else if (msg.kind === 'NOISE_FILTERED') {
      sendToBackground({ type: 'INCREMENT_NOISE', count: Number(msg.payload) || 1 });
    }
  });

  chrome.runtime?.onMessage?.addListener((msg: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    if (msg && typeof msg === 'object' && Object.keys(msg).length === 1 &&
        (msg as { type?: unknown }).type === 'GET_DOM_CONTEXT') {
      sendResponse(collectDomContext(document));
    }
  });
})();
