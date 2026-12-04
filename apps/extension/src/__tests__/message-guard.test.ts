import { describe, expect, it } from 'vitest';
import { validateIncomingMessage } from '../message-guard.js';

const RUNTIME = 'ext-id-123';
const fromPage = { id: RUNTIME, url: 'https://shop.test.internal/checkout' }; // content script (sayfa bağlamı)
const fromPanel = { id: RUNTIME, url: `chrome-extension://${RUNTIME}/sidepanel.html` }; // side panel / eklenti sayfası

const step = { id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' };
const netErr = { id: 'n1', timestamp: '14:20:07', method: 'POST', url: 'https://a.test/x', status: 500 };
const conErr = { id: 'c1', timestamp: '14:20:07', level: 'error', message: 'TypeError' };

describe('validateIncomingMessage — gönderici ve payload doğrulaması', () => {
  it('pozitif: content script geçerli PUSH_* olaylarını gönderebilir', () => {
    expect(validateIncomingMessage({ type: 'PUSH_USER_STEP', payload: step }, fromPage, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'PUSH_NETWORK_ERROR', payload: netErr }, fromPage, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'PUSH_CONSOLE_ERROR', payload: conErr }, fromPage, RUNTIME).ok).toBe(true);
  });

  it('pozitif: side panel tüm mesaj türlerini gönderebilir', () => {
    for (const m of [{ type: 'START_SESSION' }, { type: 'STOP_SESSION' }, { type: 'CAPTURE_BUG_NOW' }, { type: 'GET_PENDING_BUNDLE' }, { type: 'CLEAR_PENDING_BUNDLE' }, { type: 'FOCUS_RECORDED_TAB' }, { type: 'JIRA_HAS_PAT' }, { type: 'JIRA_SET_PAT', pat: 'x' }, { type: 'JIRA_LIST_PROJECTS' }, { type: 'JIRA_LIST_ISSUE_TYPES', projectKey: 'QA' }]) {
      expect(validateIncomingMessage(m, fromPanel, RUNTIME).ok, m.type).toBe(true);
    }
  });

  it('pozitif: eklenti sayfası sekmede açılsa bile (sender.tab dolu) panel mesajı kabul edilir', () => {
    const panelInTab = { ...fromPanel, tab: { id: 3 } } as typeof fromPanel;
    expect(validateIncomingMessage({ type: 'START_SESSION' }, panelInTab, RUNTIME).ok).toBe(true);
  });

  it('negatif: url’si olmayan veya başka eklentiye ait gönderici panel gibi davranamaz', () => {
    expect(validateIncomingMessage({ type: 'JIRA_SET_PAT', pat: 'x' }, { id: RUNTIME }, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'JIRA_SET_PAT', pat: 'x' }, { id: RUNTIME, url: 'chrome-extension://baska/x.html' }, RUNTIME).ok).toBe(false);
  });

  it('negatif: başka eklentiden/kimliksiz gönderici reddedilir', () => {
    expect(validateIncomingMessage({ type: 'START_SESSION' }, { id: 'baska-eklenti', url: 'chrome-extension://baska-eklenti/x.html' }, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'START_SESSION' }, {}, RUNTIME).ok).toBe(false);
  });

  it('negatif: sayfa bağlamı (sender.tab) PAT/Jira/oturum kontrol mesajı gönderemez', () => {
    for (const type of ['JIRA_SET_PAT', 'JIRA_HAS_PAT', 'JIRA_CLEAR_PAT', 'JIRA_SUBMIT_ISSUE', 'JIRA_LIST_PROJECTS', 'JIRA_LIST_ISSUE_TYPES', 'START_SESSION', 'STOP_SESSION', 'CAPTURE_BUG_NOW', 'GET_SESSION_STATE', 'GET_PENDING_BUNDLE', 'CLEAR_PENDING_BUNDLE']) {
      expect(validateIncomingMessage({ type, pat: 'x' }, fromPage, RUNTIME).ok, type).toBe(false);
    }
  });

  it('negatif: şemaya uymayan veya bozuk payload reddedilir (status 600, boş id, bilinmeyen eylem)', () => {
    expect(validateIncomingMessage({ type: 'PUSH_NETWORK_ERROR', payload: { ...netErr, status: 600 } }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'PUSH_USER_STEP', payload: { ...step, id: '' } }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'PUSH_USER_STEP', payload: { ...step, action: 'hack' } }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'PUSH_USER_STEP' }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage(null, fromPanel, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'BILINMEYEN' }, fromPanel, RUNTIME).ok).toBe(false);
  });

  it('negatif: aşırı büyük payload reddedilir', () => {
    const huge = { ...netErr, responseBody: 'x'.repeat(200_000) };
    expect(validateIncomingMessage({ type: 'PUSH_NETWORK_ERROR', payload: huge }, fromPage, RUNTIME).ok).toBe(false);
  });

  it('INCREMENT_NOISE sayısı tamsayıya ve 1..1000 aralığına sıkıştırılır; geçersiz değer 1 olur', () => {
    const count = (c: unknown) => {
      const r = validateIncomingMessage({ type: 'INCREMENT_NOISE', count: c }, fromPage, RUNTIME);
      return r.ok && r.msg.type === 'INCREMENT_NOISE' ? r.msg.count : null;
    };
    expect(count(5)).toBe(5);
    expect(count(-50)).toBe(1);
    expect(count(9_999_999)).toBe(1000);
    expect(count('abc')).toBe(1);
    expect(count(2.9)).toBe(2);
  });

  it('şema dışı fazladan alanlar ayıklanır (zod strip)', () => {
    const r = validateIncomingMessage({ type: 'PUSH_USER_STEP', payload: { ...step, evil: '<script>' } }, fromPage, RUNTIME);
    expect(r.ok && r.msg.type === 'PUSH_USER_STEP' && 'evil' in r.msg.payload).toBe(false);
  });

  it('negatif: sayfa bağlamı (content script) sekme odaklama mesajı gönderemez', () => {
    expect(validateIncomingMessage({ type: 'FOCUS_RECORDED_TAB' }, fromPage, RUNTIME).ok).toBe(false);
  });

  it('LLM oturum anahtarı ve üretim mesajları yalnızca side panelden kabul edilir; sayfa bağlamı reddedilir', () => {
    const llmTypes = [
      'LLM_HAS_KEY',
      'LLM_SET_KEY',
      'LLM_CLEAR_KEY',
      'LLM_GENERATE_DRAFT',
      'LLM_SUMMARIZE_SESSION',
      'LLM_ABORT',
    ];
    for (const type of llmTypes) {
      expect(validateIncomingMessage({ type }, fromPanel, RUNTIME).ok, `panel:${type}`).toBe(true);
      expect(validateIncomingMessage({ type }, fromPage, RUNTIME).ok, `page:${type}`).toBe(false);
    }
  });

  it('LLM_TEST_CONNECTION: yalnızca panelden ve şemaya uyan yükle kabul edilir', () => {
    const ok = { type: 'LLM_TEST_CONNECTION', payload: { provider: 'openai', endpoint: 'https://api.openai.com/v1', model: 'gpt-4o' } };
    expect(validateIncomingMessage(ok, fromPanel, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'LLM_TEST_CONNECTION', payload: { provider: 'ollama' } }, fromPanel, RUNTIME).ok).toBe(true);
    // sayfa bağlamı (content script) gönderemez
    expect(validateIncomingMessage(ok, fromPage, RUNTIME).ok).toBe(false);
    // negatif: yük yok, bilinmeyen sağlayıcı, fazladan alan (anahtar sızdırma denemesi), aşırı uzun adres, yanlış tür
    expect(validateIncomingMessage({ type: 'LLM_TEST_CONNECTION', payload: { provider: 'ollama', timeoutMs: 60_000 } }, fromPanel, RUNTIME).ok).toBe(true);
    for (const payload of [{ provider: 'openai', timeoutMs: -1 }, { provider: 'openai', timeoutMs: 1.5 }, { provider: 'openai', timeoutMs: 99_999_999 }, { provider: 'openai', timeoutMs: '5' }, undefined, {}, { provider: 'evil' }, { provider: 'openai', apiKey: 'x' }, { provider: 'openai', endpoint: 'h'.repeat(3000) }, { provider: 'openai', model: 5 }, 'openai']) {
      expect(validateIncomingMessage({ type: 'LLM_TEST_CONNECTION', payload }, fromPanel, RUNTIME).ok, JSON.stringify(payload)?.slice(0, 40)).toBe(false);
    }
  });

  it('çoklu ekran görüntüsü ve paket saklama mesajları yalnızca panelden ve geçerli şemayla kabul edilir', () => {
    const validBundle = {
      id: 'ext-1',
      createdAt: '2026-12-04T10:00:00.000Z',
      channel: 'web',
      environment: { platform: 'web' },
      steps: [],
      networkErrors: [],
      consoleErrors: [],
      files: [],
      noiseFilteredCount: 0,
    };

    expect(validateIncomingMessage({ type: 'CAPTURE_SCREENSHOT', addToSession: true }, fromPanel, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'GET_SESSION_SCREENSHOTS' }, fromPanel, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'REMOVE_SESSION_SCREENSHOT', id: 'shot-1' }, fromPanel, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage({ type: 'SAVE_PENDING_BUNDLE', payload: validBundle }, fromPanel, RUNTIME).ok).toBe(true);

    // Negatif: sayfa bağlamı hiçbirini gönderemez
    expect(validateIncomingMessage({ type: 'CAPTURE_SCREENSHOT' }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'GET_SESSION_SCREENSHOTS' }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'REMOVE_SESSION_SCREENSHOT', id: 'shot-1' }, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'SAVE_PENDING_BUNDLE', payload: validBundle }, fromPage, RUNTIME).ok).toBe(false);

    // Negatif: geçersiz kimlik veya bozuk bulgu paketi panelden gelse de reddedilir
    expect(validateIncomingMessage({ type: 'REMOVE_SESSION_SCREENSHOT', id: '   ' }, fromPanel, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ type: 'SAVE_PENDING_BUNDLE', payload: { id: '' } }, fromPanel, RUNTIME).ok).toBe(false);
  });

  it('taslak kaydı yalnızca doğrulanmış panel mesajını kabul eder', () => {
    const payload = {
      bundleId: 'ext-1', step: 3,
      selected: { screenshot: false, errors: true, steps: true, files: true },
      title: 'Başlık', category: 'functional', expected: '', actual: null,
    };
    const request = { type: 'SAVE_FINDING_REVIEW', payload };
    expect(validateIncomingMessage(request, fromPanel, RUNTIME).ok).toBe(true);
    expect(validateIncomingMessage(request, fromPage, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ ...request, payload: { ...payload, step: 4 } }, fromPanel, RUNTIME).ok).toBe(false);
    expect(validateIncomingMessage({ ...request, payload: { ...payload, actual: 'x'.repeat(100_000) } }, fromPanel, RUNTIME).ok).toBe(false);
  });
});
