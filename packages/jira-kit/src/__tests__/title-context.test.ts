import { describe, expect, it } from 'vitest';
import { EvidenceBundleSchema } from '@qa-copilot/core';
import { buildDraftFromBundle, normalizeSummary, truncateAtWordBoundary } from '../index.js';

describe('Kelime sınırında başlık kısaltma ve bağlamsal başlık sentezi', () => {
  it('truncateAtWordBoundary ve normalizeSummary kelimeyi ortadan bölmez', () => {
    const longText =
      'Ödeme ekranında kupon indirimi hesaplanırken sepetteki tüm kalemlerin toplam tutarı beklenmedik biçimde sıfırlanıyor ve onay adımı kilitleniyor';
    const clipped72 = truncateAtWordBoundary(longText, 72);
    expect(clipped72.length).toBeLessThanOrEqual(72);
    expect(clipped72.endsWith('…')).toBe(true);
    // Son kelime kesik parçaya dönüşmemeli (tam kelime + …)
    expect(clipped72).not.toMatch(/beklenmed$/);

    const summaryText = `${longText} ${longText} ek detay kelimesi`;
    const normalized = normalizeSummary(summaryText);
    expect(normalized.length).toBeLessThanOrEqual(255);
    expect(normalized.endsWith('…')).toBe(true);
    // Kelime sınırından sonrasını tam korur, boşluk olmayan tek kelimeyse doğrudan keser
    const noSpaces = 'a'.repeat(300);
    expect(normalizeSummary(noSpaces)).toBe(`${'a'.repeat(254)}…`);
  });

  it('başlık emoji ve ayrışık Türkçe grafemleri ortadan bölmez', () => {
    const emoji = normalizeSummary('a'.repeat(253) + '🙂z');
    const turkish = normalizeSummary('a'.repeat(253) + 'I\u0307z');
    expect(emoji).toBe('a'.repeat(253) + '…');
    expect(turkish).toBe('a'.repeat(253) + '…');
  });

  it('dialogTitle > moduleName > pageTitle önceliğiyle anlamlı başlık üretir', () => {
    const base = {
      id: 'b-title-1',
      channel: 'web' as const,
      createdAt: '2026-12-07T12:00:00Z',
      steps: [],
      consoleErrors: [],
      networkErrors: [
        {
          id: 'ne-1',
          method: 'POST',
          url: 'https://api.example.com/v1/returns',
          status: 500,
          timestamp: '2026-12-07T12:00:00Z',
        },
      ],
      files: [],
      redactionsApplied: 0,
    };

    const withDialog = buildDraftFromBundle(
      EvidenceBundleSchema.parse({
        ...base,
        environment: {
          platform: 'web',
          pageTitle: 'Sipariş Paneli',
          moduleName: 'İadeler',
          dialogTitle: 'İade Sebebi',
        },
      }),
      { totalRedactions: 0, byCategory: {}, findings: [] },
    );
    expect(withDialog.title).toBe('[WEB] İade Sebebi — POST /v1/returns HTTP 500 hatası');

    const withModuleOnly = buildDraftFromBundle(
      EvidenceBundleSchema.parse({
        ...base,
        networkErrors: [],
        userNote: 'Gönder düğmesi tepkisiz kalıyor',
        environment: {
          platform: 'web',
          pageTitle: 'Portal',
          moduleName: 'İade Onayları',
        },
      }),
      { totalRedactions: 0, byCategory: {}, findings: [] },
    );
    expect(withModuleOnly.title).toBe('[WEB] İade Onayları — Gönder düğmesi tepkisiz kalıyor');

    const fallbackWithPage = buildDraftFromBundle(
      EvidenceBundleSchema.parse({
        ...base,
        networkErrors: [],
        environment: {
          platform: 'web',
          pageTitle: 'Kullanıcı Yetkileri',
        },
      }),
      { totalRedactions: 0, byCategory: {}, findings: [] },
    );
    expect(fallbackWithPage.title).toBe('[WEB] Kullanıcı Yetkileri ekranında gözlemlenen bulgu');
  });
});
