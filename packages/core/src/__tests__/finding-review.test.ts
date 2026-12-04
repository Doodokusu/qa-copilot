import { describe, expect, it } from 'vitest';
import { FindingReviewSchema } from '../index.js';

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
});
