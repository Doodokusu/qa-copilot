import { existsSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

/**
 * Promptfoo Üretim Prompt Köprüsü (Madde 5.5)
 *
 * `evals/promptfooconfig.yaml` dosyasını statik kopyalanmış metin yerine doğrudan
 * `@qa-copilot/prompts` içindeki gerçek `buildBugDraftPrompt` + `@qa-copilot/redaction`
 * hattına bağlar. Hem Vitest hem de ham Node.js / `npx promptfoo eval` ortamında
 * sıfır ek bağımlılıkla çalışır.
 */

const HOOK_KEY = '__qaCopilotPromptfooTsHookRegistered';

function ensureNodeTsWorkspaceLoader() {
  if (globalThis[HOOK_KEY] || typeof registerHooks !== 'function') return;
  // Vitest / bundler ortamında zaten TS çözümleyici aktiftir
  if (process.env.VITEST) return;
  globalThis[HOOK_KEY] = true;

  let tsMod = null;
  try {
    const req = createRequire(import.meta.url);
    tsMod = req('typescript');
  } catch {
    tsMod = null;
  }

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (
        specifier.startsWith('.') &&
        specifier.endsWith('.js') &&
        context.parentURL?.endsWith('.ts')
      ) {
        const tsSpecifier = `${specifier.slice(0, -3)}.ts`;
        const candidate = new URL(tsSpecifier, context.parentURL);
        if (candidate.protocol === 'file:' && existsSync(fileURLToPath(candidate))) {
          return nextResolve(tsSpecifier, context);
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (tsMod && url.startsWith('file:') && url.endsWith('.ts') && !url.includes('/node_modules/')) {
        const rawSource = readFileSync(fileURLToPath(url), 'utf8');
        const transpiled = tsMod.transpileModule(rawSource, {
          fileName: fileURLToPath(url),
          compilerOptions: {
            module: tsMod.ModuleKind.ESNext,
            target: tsMod.ScriptTarget.ES2022,
            esModuleInterop: true,
          },
        });
        return {
          format: 'module',
          source: transpiled.outputText,
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });
}

function normalizeEvidenceBundle(rawEvidence) {
  const parsed =
    typeof rawEvidence === 'string'
      ? JSON.parse(rawEvidence)
      : rawEvidence && typeof rawEvidence === 'object'
        ? rawEvidence
        : {};

  const channel =
    parsed.channel === 'mobile' || parsed.channel === 'api' || parsed.channel === 'web'
      ? parsed.channel
      : 'web';

  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s, idx) =>
        typeof s === 'string'
          ? { id: `s${idx + 1}`, timestamp: '12:00:00', action: 'click', label: s }
          : {
              id: s.id ?? `s${idx + 1}`,
              timestamp: s.timestamp ?? '12:00:00',
              action: s.action ?? 'click',
              label: s.label ?? String(s),
            },
      )
    : [];

  const networkErrors = Array.isArray(parsed.networkErrors)
    ? parsed.networkErrors.map((n, idx) => ({
        id: n.id ?? `n${idx + 1}`,
        timestamp: n.timestamp ?? '12:00:01',
        method: n.method ?? 'GET',
        url: n.url ?? 'https://example.invalid',
        status: typeof n.status === 'number' ? n.status : 500,
        ...(n.durationMs !== undefined ? { durationMs: n.durationMs } : {}),
        ...(n.requestHeaders ? { requestHeaders: n.requestHeaders } : {}),
        ...(n.requestBody !== undefined ? { requestBody: n.requestBody } : {}),
        ...(n.responseBody !== undefined ? { responseBody: n.responseBody } : {}),
        ...(n.errorText !== undefined ? { errorText: n.errorText } : {}),
      }))
    : [];

  const consoleErrors = Array.isArray(parsed.consoleErrors)
    ? parsed.consoleErrors.map((c, idx) => ({
        id: c.id ?? `c${idx + 1}`,
        timestamp: c.timestamp ?? '12:00:02',
        level: c.level === 'warn' ? 'warn' : 'error',
        message: c.message ?? String(c),
        ...(c.source ? { source: c.source } : {}),
        ...(c.stack ? { stack: c.stack } : {}),
      }))
    : [];

  return {
    id: parsed.id ?? 'promptfoo-case',
    createdAt: parsed.createdAt ?? '2026-12-03T19:00:00.000Z',
    channel,
    environment: {
      platform: channel,
      ...(parsed.environment && typeof parsed.environment === 'object' ? parsed.environment : {}),
    },
    ...(parsed.userNote ? { userNote: parsed.userNote } : {}),
    steps,
    networkErrors,
    consoleErrors,
    files: Array.isArray(parsed.files) ? parsed.files : [],
    noiseFilteredCount: typeof parsed.noiseFilteredCount === 'number' ? parsed.noiseFilteredCount : 0,
  };
}

let cachedModulesPromise = null;

async function loadProductionModules() {
  if (!cachedModulesPromise) {
    ensureNodeTsWorkspaceLoader();
    cachedModulesPromise = Promise.all([
      import('@qa-copilot/prompts'),
      import('@qa-copilot/redaction'),
    ]).then(([promptsMod, redactionMod]) => ({
      buildBugDraftPrompt: promptsMod.buildBugDraftPrompt,
      redactEvidenceBundle: redactionMod.redactEvidenceBundle,
    }));
  }
  return cachedModulesPromise;
}

/**
 * Promptfoo custom prompt function:
 * `vars.evidence` verisini yerel redaction + gerçek `buildBugDraftPrompt` üzerinden geçirir
 * ve chat mesajları (`system` + `user`) olarak döndürür.
 */
export async function buildPromptfooMessages(context = {}) {
  const vars = context.vars ?? {};
  const { buildBugDraftPrompt, redactEvidenceBundle } = await loadProductionModules();
  const bundle = normalizeEvidenceBundle(vars.evidence);
  const { sanitized, report } = redactEvidenceBundle(bundle);
  const built = buildBugDraftPrompt(sanitized, report, {
    ...(vars.tone ? { tone: vars.tone } : {}),
    ...(vars.language ? { language: vars.language } : {}),
  });

  return [
    { role: 'system', content: built.systemPrompt },
    { role: 'user', content: built.userPrompt },
  ];
}

export default buildPromptfooMessages;
