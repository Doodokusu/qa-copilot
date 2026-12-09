import { describe, expect, it } from 'vitest';
import { FINDING_REVIEW_MISSING_INFO_MAX, FindingReviewSchema } from '../index.js';

const base = {
  bundleId: 'b1',
  step: 3 as const,
  selected: { screenshot: true, errors: true, steps: true, files: true },
  title: null,
  category: null,
  expected: null,
  actual: null,
};

describe('FindingReviewSchema.reviewedKey (gizlilik kontrolü kapsam izi)', () => {
  it('eski kayıtlar (alan yok) geçerlidir: kontrol yapılmadı anlamına gelir', () => {
    expect(FindingReviewSchema.safeParse(base).success).toBe(true);
  });

  it('kısa bir parmak izini kabul eder ve korur', () => {
    const parsed = FindingReviewSchema.parse({ ...base, reviewedKey: 'de77c8290dfc6105' });
    expect(parsed.reviewedKey).toBe('de77c8290dfc6105');
  });

  it('64 karakterden uzun değeri reddeder (içerik sızdıran uzun metin saklanmaz)', () => {
    expect(FindingReviewSchema.safeParse({ ...base, reviewedKey: 'a'.repeat(65) }).success).toBe(false);
    expect(FindingReviewSchema.safeParse({ ...base, reviewedKey: 'a'.repeat(64) }).success).toBe(true);
  });

  it('P6: triageReasoning ve missingInformation düzenleme alanlarını kabul eder, sınır aşımını reddeder', () => {
    const parsed = FindingReviewSchema.parse({
      ...base,
      triageReasoning: 'Özel ön değerlendirme',
      missingInformation: 'Madde 1\nMadde 2',
    });
    expect(parsed.triageReasoning).toBe('Özel ön değerlendirme');
    expect(parsed.missingInformation).toBe('Madde 1\nMadde 2');
    expect(FindingReviewSchema.safeParse({ ...base, triageReasoning: 'x'.repeat(4001) }).success).toBe(false);
    expect(
      FindingReviewSchema.safeParse({ ...base, missingInformation: 'x'.repeat(FINDING_REVIEW_MISSING_INFO_MAX + 1) }).success,
    ).toBe(false);
  });

  it('P6: tam dolu otomatik liste (30 × 500 karakter, satır sonlarıyla) düzenlenince de kaydedilebilir', () => {
    const fullList = Array.from({ length: 30 }, () => 'x'.repeat(500)).join('\n');
    expect(fullList.length).toBe(FINDING_REVIEW_MISSING_INFO_MAX);
    expect(FindingReviewSchema.safeParse({ ...base, missingInformation: fullList }).success).toBe(true);
  });
});

it('düzenlenen ön koşullar ve adımlar ayrı ayrı saklanır ve rapor sınırlarına uyar', () => {
  const stepsToReproduce = ['Sepete geç', 'Ödemeyi onayla'];
  expect(FindingReviewSchema.parse({ ...base, stepsToReproduce }).stepsToReproduce).toEqual(stepsToReproduce);
  expect(FindingReviewSchema.parse({ ...base, preconditions: [] }).preconditions).toEqual([]);
  expect(FindingReviewSchema.parse(base)).not.toHaveProperty('preconditions');
  expect(FindingReviewSchema.safeParse({ ...base, stepsToReproduce: [] }).success).toBe(false);
  expect(FindingReviewSchema.safeParse({ ...base, stepsToReproduce: Array(51).fill('Adım') }).success).toBe(false);
  expect(FindingReviewSchema.safeParse({ ...base, preconditions: ['a'.repeat(501)] }).success).toBe(false);
});

describe('FindingReviewSchema.sessionCharterTitle (oturum özeti başlığı)', () => {
  it('pozitif: başlık kabul edilir; alan olmayan eski kayıt geçerli kalır', () => {
    expect(FindingReviewSchema.parse({ ...base, sessionCharterTitle: 'Kupon ve ödeme keşfi' }).sessionCharterTitle).toBe(
      'Kupon ve ödeme keşfi',
    );
    expect(FindingReviewSchema.safeParse(base).success).toBe(true);
    expect(FindingReviewSchema.safeParse({ ...base, sessionCharterTitle: null }).success).toBe(true);
  });

  it('negatif: 200 karakteri aşan başlık reddedilir', () => {
    expect(FindingReviewSchema.safeParse({ ...base, sessionCharterTitle: 'a'.repeat(201) }).success).toBe(false);
  });
});
