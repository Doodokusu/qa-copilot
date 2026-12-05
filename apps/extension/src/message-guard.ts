import { ConsoleErrorSchema, EvidenceBundleSchema, FindingReviewSchema, NetworkErrorSchema, UserStepSchema } from '@qa-copilot/core';
import {
  LlmGenerateDraftRequestSchema,
  LlmRequestIdSchema,
  LlmSummarizeSessionRequestSchema,
  LlmTestConnectionRequestSchema,
} from '@qa-copilot/ui/llm-runtime';
import type { ExtensionRequestMessage } from './messages.js';

/** AGENTS.md §2: gelen her mesaj Zod şemasından geçmeden işlenmez. */
export interface SenderLike {
  id?: string | undefined;
  /**
   * Gönderen bağlamın URL'i: eklenti sayfalarında `chrome-extension://<id>/...`, content script'lerde
   * sayfanın kendi adresi. (`sender.tab` ölçüt DEĞİLDİR: eklenti sayfaları sekmede açılınca da doludur.)
   */
  url?: string | undefined;
}

export type GuardResult = { ok: true; msg: ExtensionRequestMessage } | { ok: false; reason: string };

/** Bir olay payload'ı için üst boyut (karakter); sayfa kontrollü veri sınırsız büyüyemesin. */
const MAX_PAYLOAD_CHARS = 100_000;
const MAX_NOISE_INCREMENT = 1000;

/** Sayfa bağlamının (content script) gönderebileceği tek mesaj türleri. */
const CONTENT_SCRIPT_TYPES = new Set(['PUSH_USER_STEP', 'PUSH_CONSOLE_ERROR', 'PUSH_NETWORK_ERROR', 'INCREMENT_NOISE']);

/** Yalnızca eklentinin kendi sayfalarından (side panel) kabul edilen mesaj türleri. */
const PANEL_ONLY_TYPES = new Set([
  'GET_SESSION_STATE',
  'START_SESSION',
  'STOP_SESSION',
  'CAPTURE_SCREENSHOT',
  'GET_SESSION_SCREENSHOTS',
  'REMOVE_SESSION_SCREENSHOT',
  'CAPTURE_BUG_NOW',
  'GET_PENDING_BUNDLE',
  'SAVE_PENDING_BUNDLE',
  'SAVE_FINDING_REVIEW',
  'CLEAR_PENDING_BUNDLE',
  'FOCUS_RECORDED_TAB',
  'JIRA_HAS_PAT',
  'JIRA_SET_PAT',
  'JIRA_CLEAR_PAT',
  'JIRA_TEST_CONNECTION',
  'JIRA_LIST_PROJECTS',
  'JIRA_LIST_ISSUE_TYPES',
  'JIRA_FETCH_CREATEMETA',
  'JIRA_SUBMIT_ISSUE',
  'JIRA_RETRY_ARTIFACTS',
  'LLM_HAS_KEY',
  'LLM_SET_KEY',
  'LLM_CLEAR_KEY',
  'LLM_GENERATE_DRAFT',
  'LLM_SUMMARIZE_SESSION',
  'LLM_TEST_CONNECTION',
  'LLM_ABORT',
]);

/** Panelin `{ ok, error }` yanıtı beklediği LLM istekleri: reddedilince neden panele iletilir. */
const LLM_RPC_TYPES = new Set(['LLM_TEST_CONNECTION', 'LLM_GENERATE_DRAFT', 'LLM_SUMMARIZE_SESSION']);

/**
 * Reddedilen mesaja verilecek yanıt. Yalnızca eklentinin kendi sayfasından gelen LLM isteğine Türkçe neden
 * döner; yanıtsız kalırsa panel Chrome'un İngilizce "message port closed" hatasını gösterirdi.
 * Diğer her durumda `undefined`: sayfa bağlamına ve bilinmeyen göndericiye bilgi verilmez.
 */
export function rejectionResponse(
  raw: unknown,
  sender: SenderLike,
  runtimeId: string,
  reason: string,
): { ok: false; error: string } | undefined {
  if (sender.id !== runtimeId) return undefined;
  if (typeof sender.url !== 'string' || !sender.url.startsWith(`chrome-extension://${runtimeId}/`)) return undefined;
  const type = raw !== null && typeof raw === 'object' ? (raw as { type?: unknown }).type : undefined;
  return typeof type === 'string' && LLM_RPC_TYPES.has(type) ? { ok: false, error: reason } : undefined;
}

function tooLarge(value: unknown): boolean {
  try {
    return JSON.stringify(value).length > MAX_PAYLOAD_CHARS;
  } catch {
    return true;
  }
}

export function validateIncomingMessage(raw: unknown, sender: SenderLike, runtimeId: string): GuardResult {
  if (sender.id !== runtimeId) return { ok: false, reason: 'Bilinmeyen gönderici.' };
  if (raw === null || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') {
    return { ok: false, reason: 'Geçersiz mesaj biçimi.' };
  }

  const msg = raw as { type: string; payload?: unknown; count?: unknown };
  const fromExtensionPage = typeof sender.url === 'string' && sender.url.startsWith(`chrome-extension://${runtimeId}/`);
  const fromPage = !fromExtensionPage;

  if (fromPage && !CONTENT_SCRIPT_TYPES.has(msg.type)) {
    return { ok: false, reason: 'Sayfa bağlamı bu mesajı gönderemez.' };
  }

  switch (msg.type) {
    case 'PUSH_USER_STEP': {
      if (tooLarge(msg.payload)) return { ok: false, reason: 'Payload çok büyük.' };
      const parsed = UserStepSchema.safeParse(msg.payload);
      return parsed.success ? { ok: true, msg: { type: msg.type, payload: parsed.data } } : { ok: false, reason: 'Geçersiz adım.' };
    }
    case 'PUSH_CONSOLE_ERROR': {
      if (tooLarge(msg.payload)) return { ok: false, reason: 'Payload çok büyük.' };
      const parsed = ConsoleErrorSchema.safeParse(msg.payload);
      return parsed.success ? { ok: true, msg: { type: msg.type, payload: parsed.data } } : { ok: false, reason: 'Geçersiz konsol hatası.' };
    }
    case 'PUSH_NETWORK_ERROR': {
      if (tooLarge(msg.payload)) return { ok: false, reason: 'Payload çok büyük.' };
      const parsed = NetworkErrorSchema.safeParse(msg.payload);
      return parsed.success ? { ok: true, msg: { type: msg.type, payload: parsed.data } } : { ok: false, reason: 'Geçersiz ağ hatası.' };
    }
    case 'INCREMENT_NOISE': {
      const n = typeof msg.count === 'number' && Number.isFinite(msg.count) ? Math.trunc(msg.count) : 1;
      return { ok: true, msg: { type: 'INCREMENT_NOISE', count: Math.min(MAX_NOISE_INCREMENT, Math.max(1, n)) } };
    }
    case 'REMOVE_SESSION_SCREENSHOT': {
      const id = (raw as { id?: unknown }).id;
      if (typeof id !== 'string' || id.trim().length === 0) {
        return { ok: false, reason: 'Geçersiz ekran görüntüsü kimliği.' };
      }
      return { ok: true, msg: { type: 'REMOVE_SESSION_SCREENSHOT', id } };
    }
    case 'SAVE_PENDING_BUNDLE': {
      const parsed = EvidenceBundleSchema.safeParse(msg.payload);
      return parsed.success
        ? { ok: true, msg: { type: 'SAVE_PENDING_BUNDLE', payload: parsed.data } }
        : { ok: false, reason: 'Geçersiz bulgu paketi.' };
    }
    case 'SAVE_FINDING_REVIEW': {
      if (tooLarge(msg.payload)) return { ok: false, reason: 'Bulgu taslağı çok büyük.' };
      const parsed = FindingReviewSchema.safeParse(msg.payload);
      return parsed.success
        ? { ok: true, msg: { type: msg.type, payload: parsed.data } }
        : { ok: false, reason: 'Geçersiz bulgu taslağı.' };
    }
    case 'LLM_TEST_CONNECTION': {
      if (fromPage) return { ok: false, reason: 'Sayfa bağlamı bu mesajı gönderemez.' };
      const parsed = LlmTestConnectionRequestSchema.safeParse(msg.payload);
      return parsed.success
        ? { ok: true, msg: { type: 'LLM_TEST_CONNECTION', payload: parsed.data } }
        : { ok: false, reason: 'Geçersiz bağlantı testi isteği.' };
    }
    case 'LLM_GENERATE_DRAFT': {
      // Kanıt paketi ve maskeleme kuralları burada doğrulanır: işleyici yükü olduğu gibi LLM hattına verir
      const requestId = LlmRequestIdSchema.safeParse((raw as { requestId?: unknown }).requestId);
      const parsed = LlmGenerateDraftRequestSchema.safeParse(msg.payload);
      return requestId.success && parsed.success
        ? { ok: true, msg: { type: 'LLM_GENERATE_DRAFT', requestId: requestId.data, payload: parsed.data } }
        : { ok: false, reason: 'Geçersiz AI taslak isteği.' };
    }
    case 'LLM_SUMMARIZE_SESSION': {
      const requestId = LlmRequestIdSchema.safeParse((raw as { requestId?: unknown }).requestId);
      const parsed = LlmSummarizeSessionRequestSchema.safeParse(msg.payload);
      return requestId.success && parsed.success
        ? { ok: true, msg: { type: 'LLM_SUMMARIZE_SESSION', requestId: requestId.data, payload: parsed.data } }
        : { ok: false, reason: 'Geçersiz oturum özeti isteği.' };
    }
    default:
      // Panel mesajları: gövde şekli ilgili işleyicide kullanılır; tür beyaz listede olmalı
      return PANEL_ONLY_TYPES.has(msg.type) ? { ok: true, msg: raw as ExtensionRequestMessage } : { ok: false, reason: 'Bilinmeyen mesaj türü.' };
  }
}
