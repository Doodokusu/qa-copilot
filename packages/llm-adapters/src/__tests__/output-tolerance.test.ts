import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { buildCopyableByoChatPrompt } from '../byo-chat.js';
import { ResilientLlmClient } from '../client.js';
import { parseJsonBugDraft, parseJsonSessionReport } from '../json-guard.js';
import { OpenAiCompatibleProvider } from '../providers/openai-compatible.js';

const baseDraft = {
  title: 'Ödeme 500 hatası veriyor',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'POST /api/pay 500 döndü.',
  environmentSummary: 'Chrome 131 / macOS',
  preconditions: ['Sepette ürün var'],
  stepsToReproduce: ['Ödeme sayfasını aç', 'Öde düğmesine bas'],
  expectedResult: 'Sipariş oluşur',
  actualResult: '500 hatası',
  missingInformation: [],
  evidenceRefs: ['n1'],
  redactionsApplied: 0,
};
const parse = (patch: Record<string, unknown>, drop: string[] = []) => {
  const obj: Record<string, unknown> = { ...baseDraft, ...patch };
  for (const k of drop) delete obj[k];
  return parseJsonBugDraft(JSON.stringify(obj));
};

describe('LLM çıktı toleransı: yerelde ezilen/bilinemeyen alanlar ve küçük biçim sapmaları', () => {
  it('pozitif: redactionsApplied, evidenceRefs, preconditions, missingInformation yoksa varsayılanla kabul edilir', () => {
    const d = parse({}, ['redactionsApplied', 'evidenceRefs', 'preconditions', 'missingInformation']);
    expect(d.redactionsApplied).toBe(0);
    expect(d.evidenceRefs).toEqual([]);
    expect(d.preconditions).toEqual([]);
    expect(d.missingInformation).toEqual([]);
  });

  it('pozitif: severity büyük harf ve eş anlamlıları normalize edilir', () => {
    expect(parse({ severity: 'High' }).severity).toBe('high');
    expect(parse({ severity: ' CRITICAL ' }).severity).toBe('critical');
    expect(parse({ severity: 'Blocker' }).severity).toBe('critical');
    expect(parse({ severity: 'Major' }).severity).toBe('high');
    expect(parse({ severity: 'Normal' }).severity).toBe('medium');
    expect(parse({ severity: 'Minor' }).severity).toBe('low');
  });

  it('pozitif: findingCategory biçimi normalize edilir; bilinmeyen kategori "other" olur', () => {
    expect(parse({ findingCategory: 'UI/UX' }).findingCategory).toBe('ui-ux');
    expect(parse({ findingCategory: 'API Integration' }).findingCategory).toBe('api-integration');
    expect(parse({ findingCategory: 'api_integration' }).findingCategory).toBe('api-integration');
    expect(parse({ findingCategory: 'tamamen alakasız' }).findingCategory).toBe('other');
  });

  it('pozitif: suspectedLayer küçük harfe çevrilir; bilinmeyen katman "unknown" olur', () => {
    expect(parse({ suspectedLayer: 'Backend' }).suspectedLayer).toBe('backend');
    expect(parse({ suspectedLayer: 'database' }).suspectedLayer).toBe('unknown');
  });

  it('pozitif: dizi yerine satırlı metin gelirse numaralandırma soyulup diziye çevrilir', () => {
    const d = parse({ stepsToReproduce: '1. Ödeme sayfasını aç\n2) Öde düğmesine bas\n- Hatayı gör' });
    expect(d.stepsToReproduce).toEqual(['Ödeme sayfasını aç', 'Öde düğmesine bas', 'Hatayı gör']);
  });

  it('pozitif: technicalEvidenceJson nesne olarak gelirse metne çevrilir', () => {
    const d = parse({ technicalEvidenceJson: { status: 500 } });
    expect(d.technicalEvidenceJson).toBe('{"status":500}');
  });

  it('pozitif: geçersiz redactionsApplied (negatif/ondalık/metin) 0 olur; sonra yerel rapor zaten ezer', () => {
    expect(parse({ redactionsApplied: -5 }).redactionsApplied).toBe(0);
    expect(parse({ redactionsApplied: 2.5 }).redactionsApplied).toBe(0);
    expect(parse({ redactionsApplied: 'çok' }).redactionsApplied).toBe(0);
    expect(parse({ redactionsApplied: 7 }).redactionsApplied).toBe(7);
  });

  it('negatif: geçerli bir taslak normalizasyonla değişmez', () => {
    expect(parse({})).toMatchObject({ ...baseDraft, findingCategory: 'functional' });
  });

  it('negatif: bilinmeyen önem derecesi UYDURULMAZ, taslak reddedilir', () => {
    expect(() => parse({ severity: 'galiba önemli' })).toThrow();
  });

  it('negatif: gerçek içerik eksikse (başlık, adım, sonuç) taslak yine reddedilir', () => {
    expect(() => parse({}, ['title'])).toThrow();
    expect(() => parse({ stepsToReproduce: [] })).toThrow();
    expect(() => parse({ stepsToReproduce: '' })).toThrow();
    expect(() => parse({}, ['actualResult'])).toThrow();
    expect(() => parseJsonBugDraft('{"foo":"bar"}')).toThrow();
  });
});

describe('Oturum özeti toleransı', () => {
  const base = {
    charterTitle: 'Sepet',
    summary: 'Özet',
    coveredAreas: ['/cart'],
    bugsCapturedCount: 1,
    risksAndQuestions: [],
    suggestedEdgeCases: [],
  };
  const parseS = (patch: Record<string, unknown>, drop: string[] = [], fb?: { charterTitle?: string; bugsCapturedCount?: number }) => {
    const obj: Record<string, unknown> = { ...base, ...patch };
    for (const k of drop) delete obj[k];
    return parseJsonSessionReport(JSON.stringify(obj), fb);
  };

  it('pozitif: bugsCapturedCount ve charterTitle yoksa yerel değerlerle tamamlanır', () => {
    const r = parseS({}, ['bugsCapturedCount', 'charterTitle'], { charterTitle: 'Yerel başlık', bugsCapturedCount: 3 });
    expect(r.bugsCapturedCount).toBe(3);
    expect(r.charterTitle).toBe('Yerel başlık');
  });

  it('pozitif: dizi alanları yoksa boş dizi olur; geçersiz sayı varsayılana düşer', () => {
    const r = parseS({ bugsCapturedCount: 'üç' }, ['coveredAreas', 'risksAndQuestions', 'suggestedEdgeCases'], { bugsCapturedCount: 2 });
    expect(r.coveredAreas).toEqual([]);
    expect(r.risksAndQuestions).toEqual([]);
    expect(r.bugsCapturedCount).toBe(2);
  });

  it('negatif: özet metni yoksa reddedilir; yerel varsayılan yoksa eksik sayaç 0 kabul edilir', () => {
    expect(() => parseS({}, ['summary'])).toThrow();
    expect(parseS({}, ['bugsCapturedCount']).bugsCapturedCount).toBe(0);
  });
});

function bundle(): EvidenceBundle {
  return {
    id: 'b-1',
    createdAt: '2026-12-03T19:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15', url: 'https://shop.test/cart' },
    userNote: 'Kupon sonrası toplam NaN',
    steps: [{ id: 's1', timestamp: '10:00:00', action: 'click', label: 'Öde' }],
    networkErrors: [
      { id: 'n1', timestamp: '10:00:01', method: 'POST', url: 'https://shop.test/api/pay', status: 500 },
    ],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

function okFetch(content: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] }), {
      status: 200,
    })) as unknown as typeof fetch;
}

describe('Uçtan uca: gevşek ama anlamlı model yanıtı Mock’a düşmeden kabul edilir', () => {
  it('pozitif: redactionsApplied yok + "High" + "UI/UX" → usedFallback=false, rapordan ezilir, teknik kanıt yerelden gelir', async () => {
    const loose = {
      ...baseDraft,
      severity: 'High',
      findingCategory: 'UI/UX',
      evidenceRefs: ['n1', 'uydurma-id'],
    } as Record<string, unknown>;
    delete loose['redactionsApplied'];
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'm',
      apiKey: 'k',
      fetchImpl: okFetch(loose),
      maxRetries: 0,
    });
    const res = await new ResilientLlmClient(provider).generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(false);
    expect(res.draft.severity).toBe('high');
    expect(res.draft.findingCategory).toBe('ui-ux');
    expect(res.draft.evidenceRefs).toEqual(['n1']); // uydurma ID hâlâ atılır
    expect(res.draft.technicalEvidenceJson, 'model yazmadıysa yerel deterministik kanıt eklenir').toBeTruthy();
  });

  it('pozitif: oturum özetinde bugsCapturedCount modelden değil paket sayısından gelir', async () => {
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'm',
      apiKey: 'k',
      fetchImpl: okFetch({ charterTitle: 'x', summary: 'Özet', coveredAreas: [], bugsCapturedCount: 99, risksAndQuestions: [], suggestedEdgeCases: [] }),
      maxRetries: 0,
    });
    const res = await new ResilientLlmClient(provider).summarizeSessionFromRaw('Sepet', [bundle(), bundle()], []);
    expect(res.usedFallback).toBe(false);
    expect(res.report.bugsCapturedCount).toBe(2);
  });

  it('negatif: içerik uydurma/eksik ise yine Mock yedeğine düşer ve nedeni taşır', async () => {
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'm',
      apiKey: 'k',
      fetchImpl: okFetch({ foo: 'bar' }),
      maxRetries: 0,
    });
    const res = await new ResilientLlmClient(provider).generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(true);
    expect(res.fallbackReason).toBeTruthy();
  });
});

describe('BYO-Chat: sözleşme tek kaynaktan gelir', () => {
  it('pozitif: tam istemde yanıt biçimi bölümü tam bir kez geçer (çift sözleşme yok)', () => {
    const { fullPrompt } = buildCopyableByoChatPrompt(bundle());
    expect(fullPrompt.split('YANIT BİÇİMİ (BAĞLAYICI)')).toHaveLength(2);
    expect(fullPrompt).toContain('stepsToReproduce');
  });
});
