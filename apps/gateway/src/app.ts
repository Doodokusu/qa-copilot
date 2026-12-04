import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import {
  JiraAttachmentInputSchema,
  JiraIssueLinkInputSchema,
  JiraIssueTypeNotFoundError,
  JiraRestClient,
  JiraSubmissionPayloadSchema,
  type JiraFetchLike,
  type JiraSubmissionResult,
} from '@qa-copilot/jira-kit';
import { JiraTargetSchema } from '@qa-copilot/core';
import { isAllowedJiraBaseUrl, type GatewayAuditEvent } from './security.js';

export interface GatewayAppOptions {
  allowedJiraOrigins?: string[];
  /** Verilmezse CORS kapalıdır (yalnızca aynı origin). */
  corsOrigin?: string;
  /** Yalnızca geliştirme: http:// Jira adreslerine izin verir. */
  allowInsecureHttp?: boolean;
  /** İstek gövdesi üst sınırı (varsayılan 25 MB). */
  bodyLimitBytes?: number;
  /** Jira'ya giden her isteğin zaman aşımı (varsayılan 30 sn). */
  requestTimeoutMs?: number;
  fetchImpl?: JiraFetchLike;
  onAudit?: (event: GatewayAuditEvent) => void;
}

const BaseJiraBodySchema = z.object({
  baseUrl: z.string().url(),
  target: JiraTargetSchema.default('data-center'),
  email: z.string().optional(),
});

const IssueTypesBodySchema = BaseJiraBodySchema.extend({
  projectKey: z.string().min(1).max(100),
});

const CreateMetaBodySchema = BaseJiraBodySchema.extend({
  projectKey: z.string().min(1),
  issueTypeName: z.string().min(1).default('Bug'),
});

const SubmitIssueBodySchema = BaseJiraBodySchema.extend({
  payload: JiraSubmissionPayloadSchema,
});

const RetryArtifactsBodySchema = BaseJiraBodySchema.extend({
  issueKey: z.string().min(1),
  attachments: z.array(JiraAttachmentInputSchema).default([]),
  issueLinks: z.array(JiraIssueLinkInputSchema).default([]),
});

function unknownResult(): JiraSubmissionResult {
  return {
    status: 'unknown',
    attachmentResults: [],
    linkResults: [],
    errorMessage: "Beklenmeyen hata; kaydın Jira'da oluşup oluşmadığı doğrulanamadı. Tekrar göndermeden önce Jira'da kontrol edin.",
  };
}

/**
 * Opsiyonel İnce Kurumsal BFF (Hono — MIT).
 * Standalone Web Paneli için Jira CORS köprüsü, SSRF koruması ve stateless PAT aktarımı sağlar.
 */
export function createGatewayApp(options: GatewayAppOptions = {}) {
  const app = new Hono();
  const allowedOrigins = options.allowedJiraOrigins ?? [];
  const audit = options.onAudit ?? (() => {});

  const timeoutMs = options.requestTimeoutMs ?? 30_000;
  const baseFetch: JiraFetchLike = options.fetchImpl ?? fetch;
  /** Redirect takip edilmez (SSRF atlatma) ve her istek zaman aşımına bağlıdır. */
  const guardedFetch: JiraFetchLike = (input, init) =>
    baseFetch(input, { ...init, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  const urlOptions = options.allowInsecureHttp ? { allowInsecureHttp: true } : {};

  if (options.corsOrigin) {
    app.use(
      '*',
      cors({
        origin: options.corsOrigin,
        allowHeaders: ['Content-Type', 'X-Jira-Pat'],
        allowMethods: ['GET', 'POST', 'OPTIONS'],
      }),
    );
  }

  app.use(
    '*',
    bodyLimit({
      maxSize: options.bodyLimitBytes ?? 25 * 1024 * 1024,
      onError: (c) => c.json({ error: 'İstek gövdesi çok büyük.' }, 413),
    }),
  );

  app.get('/health', (c) =>
    c.json({ ok: true, service: 'qa-copilot-gateway', mode: 'stateless-bff' }),
  );

  function extractPat(c: { req: { header: (name: string) => string | undefined } }): string | null {
    const pat = c.req.header('x-jira-pat')?.trim();
    return pat && pat.length > 0 ? pat : null;
  }

  function makeClient(baseUrl: string, target: 'data-center' | 'cloud', pat: string, email?: string) {
    return new JiraRestClient({
      baseUrl,
      target,
      pat,
      ...(email ? { email } : {}),
      fetchImpl: guardedFetch,
    });
  }

  function missingCloudEmailError(target: 'data-center' | 'cloud', email?: string): string | null {
    if (target === 'cloud' && !email?.trim()) {
      return 'Jira Cloud bağlantısı için e-posta adresi zorunludur (Basic Auth).';
    }
    return null;
  }

  app.post('/api/v1/jira/myself', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = BaseJiraBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz istek gövdesi.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    try {
      const user = await makeClient(check.normalizedBaseUrl, parsed.data.target, pat, parsed.data.email).verifyConnection();
      audit({
        timestamp: new Date().toISOString(),
        action: 'jira.myself',
        targetOrigin: check.normalizedOrigin,
        status: 'ok',
        durationMs: Date.now() - started,
      });
      return c.json(user);
    } catch (err) {
      audit({
        timestamp: new Date().toISOString(),
        action: 'jira.myself',
        targetOrigin: check.normalizedOrigin,
        status: 'error',
        durationMs: Date.now() - started,
      });
      return c.json({ error: err instanceof Error ? err.message : 'Jira bağlantı hatası' }, 502);
    }
  });

  app.post('/api/v1/jira/projects', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = BaseJiraBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz istek gövdesi.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    try {
      const projects = await makeClient(check.normalizedBaseUrl, parsed.data.target, pat, parsed.data.email).listProjects();
      audit({ timestamp: new Date().toISOString(), action: 'jira.projects', targetOrigin: check.normalizedOrigin, status: 'ok', durationMs: Date.now() - started });
      return c.json(projects);
    } catch (err) {
      audit({ timestamp: new Date().toISOString(), action: 'jira.projects', targetOrigin: check.normalizedOrigin, status: 'error', durationMs: Date.now() - started });
      return c.json({ error: err instanceof Error ? err.message : 'Jira proje listesi alınamadı' }, 502);
    }
  });

  app.post('/api/v1/jira/issuetypes', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = IssueTypesBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz istek gövdesi.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    try {
      const types = await makeClient(check.normalizedBaseUrl, parsed.data.target, pat, parsed.data.email).listIssueTypes(
        parsed.data.projectKey,
      );
      audit({ timestamp: new Date().toISOString(), action: 'jira.issuetypes', targetOrigin: check.normalizedOrigin, projectKey: parsed.data.projectKey, status: 'ok', durationMs: Date.now() - started });
      return c.json(types);
    } catch (err) {
      audit({ timestamp: new Date().toISOString(), action: 'jira.issuetypes', targetOrigin: check.normalizedOrigin, projectKey: parsed.data.projectKey, status: 'error', durationMs: Date.now() - started });
      return c.json({ error: err instanceof Error ? err.message : 'Kayıt tipleri alınamadı' }, 502);
    }
  });

  app.post('/api/v1/jira/createmeta', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = CreateMetaBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz createmeta isteği.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    try {
      const meta = await makeClient(check.normalizedBaseUrl,
        parsed.data.target,
        pat,
        parsed.data.email,
      ).fetchCreateMeta(parsed.data.projectKey, parsed.data.issueTypeName);
      audit({
        timestamp: new Date().toISOString(),
        action: 'jira.createmeta',
        targetOrigin: check.normalizedOrigin,
        projectKey: parsed.data.projectKey,
        status: 'ok',
        durationMs: Date.now() - started,
      });
      return c.json(meta);
    } catch (err) {
      audit({
        timestamp: new Date().toISOString(),
        action: 'jira.createmeta',
        targetOrigin: check.normalizedOrigin,
        projectKey: parsed.data.projectKey,
        status: 'error',
        durationMs: Date.now() - started,
      });
      if (err instanceof JiraIssueTypeNotFoundError) {
        return c.json({ error: err.message, availableIssueTypes: err.availableIssueTypes }, 422);
      }
      return c.json({ error: err instanceof Error ? err.message : 'createmeta hatası' }, 502);
    }
  });

  app.post('/api/v1/jira/issues', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = SubmitIssueBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz Jira aktarım paketi.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    let result: JiraSubmissionResult;
    try {
      result = await makeClient(
        check.normalizedBaseUrl,
        parsed.data.target,
        pat,
        parsed.data.email,
      ).submitIssue(parsed.data.payload);
    } catch {
      // Beklenmeyen hata: kaydın oluşup oluşmadığı bilinmiyor
      result = unknownResult();
    }

    audit({
      timestamp: new Date().toISOString(),
      action: 'jira.submit',
      targetOrigin: check.normalizedOrigin,
      projectKey: parsed.data.payload.projectKey,
      ...(result.issueKey ? { issueKey: result.issueKey } : {}),
      status: result.status === 'created' ? 'ok' : result.status === 'partial' ? 'partial' : 'error',
      durationMs: Date.now() - started,
    });

    return c.json(result, result.status === 'failed' ? 400 : result.status === 'unknown' ? 502 : 200);
  });

  app.post('/api/v1/jira/retry-artifacts', async (c) => {
    const started = Date.now();
    const pat = extractPat(c);
    if (!pat) return c.json({ error: 'X-Jira-Pat başlığı eksik.' }, 401);

    const parsed = RetryArtifactsBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Geçersiz tekrar deneme isteği.' }, 400);

    const emailErr = missingCloudEmailError(parsed.data.target, parsed.data.email);
    if (emailErr) return c.json({ error: emailErr }, 400);

    const check = isAllowedJiraBaseUrl(parsed.data.baseUrl, allowedOrigins, urlOptions);
    if (!check.ok) return c.json({ error: check.reason }, 403);

    let result: JiraSubmissionResult;
    try {
      result = await makeClient(
        check.normalizedBaseUrl,
        parsed.data.target,
        pat,
        parsed.data.email,
      ).retryArtifacts(parsed.data.issueKey, parsed.data.attachments, parsed.data.issueLinks);
    } catch {
      result = { ...unknownResult(), issueKey: parsed.data.issueKey };
    }

    audit({
      timestamp: new Date().toISOString(),
      action: 'jira.retry-artifacts',
      targetOrigin: check.normalizedOrigin,
      issueKey: parsed.data.issueKey,
      status: result.status === 'created' ? 'ok' : result.status === 'partial' ? 'partial' : 'error',
      durationMs: Date.now() - started,
    });

    return c.json(result, result.status === 'unknown' ? 502 : 200);
  });

  return app;
}
