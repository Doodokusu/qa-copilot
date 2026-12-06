import { JiraTargetSchema } from '@qa-copilot/core';
import { JiraAttachmentInputSchema, JiraIssueLinkInputSchema, JiraSubmissionPayloadSchema } from '@qa-copilot/jira-kit';
import { LlmRequestIdSchema } from '@qa-copilot/ui/llm-runtime';
import { z } from 'zod';

/**
 * Side panelin gönderdiği (yükü ayrıca doğrulanmayan) mesajların tam şemaları. AGENTS.md §2: hiçbir mesaj
 * Zod'dan geçmeden işlenmez. Her şema `.strict()`: bilinmeyen alan (ör. PAT sızdırma denemesi) mesajı
 * reddettirir. Yalnız servis çalışanının mesaj sınırı kullanır; side panel paketine (JS bütçesi) girmez.
 * Panelin bütün mesajları `extension-bridge.ts`'ten çıkar; gidiş-dönüş testi gerçek köprüyle bunu sınar.
 */

/** `@qa-copilot/ui` `JiraConnectionSettings` ile iki yönde eşit (testte tip düzeyinde denetlenir). */
export const JiraConnectionSettingsSchema = z
  .object({
    target: JiraTargetSchema,
    // Boşluk denetimi işleyicide: ağ geçidi kullanılsa da alan taşınır, burada yalnız biçim ve boyut
    baseUrl: z.string().max(2048),
    gatewayUrl: z.string().max(2048).optional(),
    email: z.string().max(320).optional(),
  })
  .strict();

/**
 * Oturumluk sır (Jira PAT, LLM anahtarı): boş, yalnız boşluk veya aşırı uzun kabul edilmez (değer değiştirilmez;
 * kırpma panelin işi). Boşluk kabul edilseydi işleyici kayıtlı anahtarı silip başarı dönerdi. Değer loglanmaz.
 */
const SessionSecretSchema = z
  .string()
  .max(8192)
  .refine((value) => value.trim().length > 0);
const JiraProjectKeySchema = z.string().min(1).max(255);
const JiraIssueKeySchema = z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/);

const bare = <T extends string>(type: T) => z.object({ type: z.literal(type) }).strict();

export const PANEL_MESSAGE_SCHEMAS = {
  GET_SESSION_STATE: bare('GET_SESSION_STATE'),
  START_SESSION: bare('START_SESSION'),
  STOP_SESSION: bare('STOP_SESSION'),
  CAPTURE_SCREENSHOT: z
    .object({ type: z.literal('CAPTURE_SCREENSHOT'), addToSession: z.boolean().optional() })
    .strict(),
  GET_SESSION_SCREENSHOTS: bare('GET_SESSION_SCREENSHOTS'),
  CAPTURE_BUG_NOW: z
    .object({ type: z.literal('CAPTURE_BUG_NOW'), skipNewScreenshot: z.boolean().optional() })
    .strict(),
  GET_PENDING_BUNDLE: bare('GET_PENDING_BUNDLE'),
  CLEAR_PENDING_BUNDLE: bare('CLEAR_PENDING_BUNDLE'),
  FOCUS_RECORDED_TAB: bare('FOCUS_RECORDED_TAB'),
  RETRY_CAPTURE_INJECTION: bare('RETRY_CAPTURE_INJECTION'),
  JIRA_HAS_PAT: bare('JIRA_HAS_PAT'),
  JIRA_SET_PAT: z.object({ type: z.literal('JIRA_SET_PAT'), pat: SessionSecretSchema }).strict(),
  JIRA_CLEAR_PAT: bare('JIRA_CLEAR_PAT'),
  JIRA_TEST_CONNECTION: z
    .object({ type: z.literal('JIRA_TEST_CONNECTION'), conn: JiraConnectionSettingsSchema })
    .strict(),
  JIRA_LIST_PROJECTS: z
    .object({ type: z.literal('JIRA_LIST_PROJECTS'), conn: JiraConnectionSettingsSchema })
    .strict(),
  JIRA_LIST_ISSUE_TYPES: z
    .object({
      type: z.literal('JIRA_LIST_ISSUE_TYPES'),
      conn: JiraConnectionSettingsSchema,
      projectKey: JiraProjectKeySchema,
    })
    .strict(),
  JIRA_FETCH_CREATEMETA: z
    .object({
      type: z.literal('JIRA_FETCH_CREATEMETA'),
      conn: JiraConnectionSettingsSchema,
      projectKey: JiraProjectKeySchema,
      issueTypeName: z.string().min(1).max(255),
    })
    .strict(),
  JIRA_SUBMIT_ISSUE: z
    .object({
      type: z.literal('JIRA_SUBMIT_ISSUE'),
      conn: JiraConnectionSettingsSchema,
      payload: JiraSubmissionPayloadSchema,
    })
    .strict(),
  JIRA_RETRY_ARTIFACTS: z
    .object({
      type: z.literal('JIRA_RETRY_ARTIFACTS'),
      conn: JiraConnectionSettingsSchema,
      issueKey: JiraIssueKeySchema,
      attachments: z.array(JiraAttachmentInputSchema),
      issueLinks: z.array(JiraIssueLinkInputSchema),
    })
    .strict(),
  LLM_HAS_KEY: bare('LLM_HAS_KEY'),
  LLM_SET_KEY: z.object({ type: z.literal('LLM_SET_KEY'), apiKey: SessionSecretSchema }).strict(),
  LLM_CLEAR_KEY: bare('LLM_CLEAR_KEY'),
  LLM_ABORT: z.object({ type: z.literal('LLM_ABORT'), requestId: LlmRequestIdSchema }).strict(),
} as const;

export type PanelMessageType = keyof typeof PANEL_MESSAGE_SCHEMAS;

/** Reddedilince neden metni (panel `{ ok, error }` yanıtında gösterir). */
export const PANEL_MESSAGE_REJECTION: Partial<Record<PanelMessageType, string>> = {
  JIRA_SET_PAT: 'Geçersiz Jira erişim anahtarı.',
  LLM_SET_KEY: 'Geçersiz AI API anahtarı.',
  JIRA_TEST_CONNECTION: 'Geçersiz Jira bağlantı ayarı.',
  JIRA_LIST_PROJECTS: 'Geçersiz Jira bağlantı ayarı.',
  JIRA_LIST_ISSUE_TYPES: 'Geçersiz Jira proje isteği.',
  JIRA_FETCH_CREATEMETA: 'Geçersiz Jira alan isteği.',
  JIRA_SUBMIT_ISSUE: 'Geçersiz Jira kayıt isteği.',
  JIRA_RETRY_ARTIFACTS: 'Geçersiz Jira ek dosya isteği.',
};
