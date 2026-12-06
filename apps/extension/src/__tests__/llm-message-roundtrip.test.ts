import type { RedactionOptions } from '@qa-copilot/redaction';
import { createSampleEvidenceBundle, type LlmGenerateDraftRequest, type LlmSummarizeSessionRequest } from '@qa-copilot/ui';
import type {
  LlmGenerateDraftRequestInput,
  LlmSummarizeSessionRequestInput,
  RedactionOptionsInput,
} from '@qa-copilot/ui/llm-runtime';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createExtensionHostBridge } from '../extension-bridge.js';
import { validateIncomingMessage } from '../message-guard.js';

/**
 * Panelin GERÇEK köprüsünün ürettiği LLM mesajı, servis çalışanındaki Zod sınırından geçmelidir.
 * Şema fazla sıkı olursa canlı kullanıcının geçerli isteği reddedilir; bu test o regresyonu yakalar.
 * Chrome mesajlaşması JSON'a benzer serileştirir (`undefined` alan düşer); burada da öyle taklit edilir.
 */
const RUNTIME = 'ext-roundtrip';
const PANEL = { id: RUNTIME, url: `chrome-extension://${RUNTIME}/sidepanel.html` };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function stubChrome() {
  const sent: unknown[] = [];
  vi.stubGlobal('chrome', {
    runtime: {
      id: RUNTIME,
      lastError: undefined,
      getManifest: () => ({ version: '0.0.0-test' }),
      sendMessage: (msg: unknown, cb: (res: unknown) => void) => {
        sent.push(JSON.parse(JSON.stringify(msg)));
        cb({ ok: false, error: 'test: yanıt gerekmiyor' });
      },
    },
    permissions: { contains: async () => true, request: async () => true },
  });
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

// Panelin `redactionOptions` türetmesiyle aynı biçim (yerel tercihler + ekip kuralları)
const redactionOptions = {
  enableBuiltinTckn: true,
  enableBuiltinIban: true,
  enableBuiltinCreditCard: false,
  enableBuiltinJwt: true,
  enableBuiltinEmail: true,
  enableBuiltinPhoneTr: true,
  customRules: [{ name: 'Sipariş', pattern: 'SIP-\\d{6}', placeholderPrefix: 'SIPARIS' }],
};

describe('Panel köprüsü → mesaj sınırı: gerçek LLM istekleri şemadan geçer', () => {
  it('AI ile geliştir isteği (ekran görüntüsü, seçili hata, boş adres) kabul edilir', async () => {
    const sent = stubChrome();
    const bridge = createExtensionHostBridge();
    await bridge.llm!.generateDraft({
      provider: 'ollama',
      endpoint: undefined,
      model: undefined,
      timeoutMs: 90_000,
      bundle: createSampleEvidenceBundle(PNG),
      redactionOptions,
      tone: 'technical',
      includeScreenshots: true,
      primaryNetworkErrorId: 'n1',
      signal: new AbortController().signal,
    }).catch(() => undefined);

    const msg = sent.find((m) => (m as { type: string }).type === 'LLM_GENERATE_DRAFT');
    expect(msg).toBeDefined();
    const verdict = validateIncomingMessage(msg, PANEL, RUNTIME);
    expect(verdict.ok, verdict.ok ? '' : verdict.reason).toBe(true);
  });

  it('oturum özeti isteği kabul edilir', async () => {
    const sent = stubChrome();
    const bridge = createExtensionHostBridge();
    const bundle = createSampleEvidenceBundle(PNG);
    await bridge.llm!.summarizeSession({
      provider: 'openai-compatible',
      endpoint: 'https://llm.example.test/v1',
      model: 'm',
      charterTitle: 'Ödeme akışı',
      bundles: [bundle],
      notes: bundle.userNote ? [bundle.userNote] : [],
      redactionOptions,
      signal: new AbortController().signal,
    }).catch(() => undefined);

    const msg = sent.find((m) => (m as { type: string }).type === 'LLM_SUMMARIZE_SESSION');
    expect(msg).toBeDefined();
    const verdict = validateIncomingMessage(msg, PANEL, RUNTIME);
    expect(verdict.ok, verdict.ok ? '' : verdict.reason).toBe(true);
  });
});

describe('Şema ile istek tipleri iki yönde eşittir (typecheck bekçisi)', () => {
  // Tipe alan eklenip şemaya eklenmezse `.strict()` panelin isteğini çalışma anında reddederdi; bu, derlemede yakalar
  it('RedactionOptions, taslak ve özet istekleri', () => {
    expectTypeOf<RedactionOptionsInput>().toEqualTypeOf<RedactionOptions>();
    expectTypeOf<LlmGenerateDraftRequestInput>().toEqualTypeOf<Omit<LlmGenerateDraftRequest, 'signal'>>();
    expectTypeOf<LlmSummarizeSessionRequestInput>().toEqualTypeOf<Omit<LlmSummarizeSessionRequest, 'signal'>>();
  });
});
