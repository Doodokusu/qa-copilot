import { buildDraftFromBundle, type BugDraft } from '@qa-copilot/jira-kit';
import { SessionReportSchema, type SessionReport } from '@qa-copilot/prompts';
import type {
  GenerateBugDraftRequest,
  LlmProvider,
  ProviderHealth,
  SummarizeSessionRequest,
} from '../types.js';

/**
 * Mock / Çevrimdışı Sağlayıcı.
 * Sıfır ağ çağrısıyla çalışır; geliştirme, demo, CI eval'leri ve bulut LLM kesintilerinde
 * Graceful Degradation yedeği olarak kullanılır.
 */
export class MockLlmProvider implements LlmProvider {
  readonly id = 'mock' as const;

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    return buildDraftFromBundle(req.sanitizedBundle, req.redactionReport, req.tone ?? 'standard');
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const urls = [...new Set(req.bundles.map((b) => b.environment.url).filter((u): u is string => Boolean(u)))];
    const coveredAreas = urls.length > 0 ? urls : [`${req.bundles.length} keşifsel test vakası`];

    return SessionReportSchema.parse({
      charterTitle: req.charterTitle || 'Keşifsel Test Oturumu',
      summary: `Oturum boyunca ${coveredAreas.length} alan incelendi ve ${req.bundles.length} kanıt paketi derlendi.`,
      coveredAreas,
      bugsCapturedCount: req.bundles.length,
      risksAndQuestions:
        req.notes.length > 0
          ? req.notes
          : ['Ek risk veya açık soru kaydedilmedi.'],
      suggestedEdgeCases: [
        'Oturum süresi dolduğunda (401) aynı akışın yeniden denenmesi',
        'Ağ gecikmesi / çift tıklama (idempotency) davranışı',
      ],
    });
  }

  async healthCheck(): Promise<ProviderHealth> {
    return { ok: true, providerId: this.id, message: 'Yerel deterministik Mock motoru hazır.' };
  }
}
