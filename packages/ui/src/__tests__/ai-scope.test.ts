import { describe, expect, it } from 'vitest';
import { createSampleEvidenceBundle } from '../sample-data.js';
import { aiScopeKey, type AiScopeContext } from '../ai-scope.js';

const ctx: AiScopeContext = { redactionOptions: { enableBuiltinTckn: true }, tone: 'standard' };

describe('aiScopeKey — AI taslağının kapsam anahtarı', () => {
  const bundle = createSampleEvidenceBundle('data:image/png;base64,AAAA');

  it('aynı içerik, farklı nesne kimliği → aynı anahtar (kanıtı çıkarıp geri koymak taslağı düşürmez)', () => {
    const copy = structuredClone(bundle);
    expect(copy).not.toBe(bundle);
    expect(aiScopeKey(copy, ctx)).toBe(aiScopeKey(bundle, ctx));
  });

  it('kanıt çıkarılınca anahtar değişir', () => {
    expect(aiScopeKey({ ...bundle, steps: [] }, ctx)).not.toBe(aiScopeKey(bundle, ctx));
    expect(aiScopeKey({ ...bundle, files: [] }, ctx)).not.toBe(aiScopeKey(bundle, ctx));
  });

  it('görselde alan gizlenince (aynı kimlik, yeni içerik) anahtar değişir', () => {
    const [shot, ...others] = bundle.files;
    const blurred = { ...bundle, files: [{ ...shot!, dataUrl: 'data:image/png;base64,BBBB', blurredAreasCount: 1 }, ...others] };
    expect(aiScopeKey(blurred, ctx)).not.toBe(aiScopeKey(bundle, ctx));
  });

  it('not, ana ağ hatası, maskeleme kuralı ve ton anahtara girer', () => {
    const base = aiScopeKey(bundle, ctx);
    expect(aiScopeKey({ ...bundle, userNote: 'yeni not' }, ctx)).not.toBe(base);
    expect(aiScopeKey(bundle, { ...ctx, primaryNetworkErrorId: 'err-1' })).not.toBe(base);
    expect(aiScopeKey(bundle, { ...ctx, redactionOptions: { enableBuiltinTckn: false } })).not.toBe(base);
    expect(aiScopeKey(bundle, { ...ctx, tone: 'concise' })).not.toBe(base);
  });

  it('paket yoksa boş anahtar', () => {
    expect(aiScopeKey(null, ctx)).toBe('');
  });
});
