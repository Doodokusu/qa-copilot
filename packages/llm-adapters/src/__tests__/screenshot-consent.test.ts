import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { MockLlmProvider, ResilientLlmClient, type GenerateBugDraftRequest } from '../index.js';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function rawBundle(): EvidenceBundle {
  return {
    id: 'b-shot-1',
    createdAt: '2026-12-04T10:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131' },
    userNote: 'Kupon denendi',
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [{ id: 'f1', name: 'ekran.png', mimeType: 'image/png', sizeBytes: 68, kind: 'screenshot', dataUrl: PNG }],
    noiseFilteredCount: 0,
  };
}

class CapturingProvider extends MockLlmProvider {
  captured: GenerateBugDraftRequest | undefined;
  override async generateBugDraft(req: GenerateBugDraftRequest) {
    this.captured = req;
    return super.generateBugDraft(req);
  }
}

describe('ResilientLlmClient — ekran görüntüsü yalnızca açık izinle sağlayıcıya gider', () => {
  it('varsayılan: sağlayıcıya görsel verilmez (görseldeki yazı maskelenemez)', async () => {
    const provider = new CapturingProvider();
    await new ResilientLlmClient(provider).generateFromRawBundle(rawBundle());
    expect(provider.captured?.prompt.screenshotDataUrls).toEqual([]);
  });

  it('includeScreenshots:true ile görsel sağlayıcıya verilir', async () => {
    const provider = new CapturingProvider();
    await new ResilientLlmClient(provider).generateFromRawBundle(rawBundle(), { includeScreenshots: true });
    expect(provider.captured?.prompt.screenshotDataUrls).toHaveLength(1);
  });

  it('izin verilmese de görsel verisi istek gövdesine metin olarak sızmaz', async () => {
    const provider = new CapturingProvider();
    await new ResilientLlmClient(provider).generateFromRawBundle(rawBundle());
    expect(provider.captured?.prompt.userPrompt).not.toContain('base64');
  });
});
