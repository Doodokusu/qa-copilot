import { describe, expect, it } from 'vitest';
import {
  FINDING_REVIEW_CHARTER_MAX,
  FINDING_REVIEW_MISSING_INFO_MAX,
  FindingReviewSchema,
  type EvidenceBundle,
  type FindingReview,
} from '@qa-copilot/core';
import { createBundleStore, type KeyValueStore } from '../finding-store.js';

/** v0.4.1 G1/G2: depoya yazılan düzenlemenin tamamı maskelenir ve şemaya sığar; geçersizse yazılmaz. */
function memoryKv(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (k) => data.get(k),
    set: async (k, v) => {
      data.set(k, structuredClone(v));
    },
    delete: async (k) => {
      data.delete(k);
    },
  };
}

const bundle: EvidenceBundle = {
  id: 'b-store-1',
  createdAt: '2026-12-09T10:00:00.000Z',
  channel: 'web',
  environment: { platform: 'web', browser: 'Chrome' },
  steps: [{ id: 's1', timestamp: '10:00:01', action: 'click', label: 'Kuponu uygula' }],
  networkErrors: [],
  consoleErrors: [],
  files: [],
  noiseFilteredCount: 0,
};

const base: FindingReview = {
  bundleId: bundle.id,
  step: 3,
  selected: { screenshot: false, errors: true, steps: true, files: true },
  title: null,
  category: null,
  expected: null,
  actual: null,
};

const TCKN = '10000000146';
const EMAIL = 'ali.veli@example.com';
const IBAN = 'TR330006100519786457841326';
const ORDER = '12345678901';

async function storeWith(review: FindingReview) {
  const kv = memoryKv();
  const store = createBundleStore(kv);
  await store.save(bundle);
  const saved = await store.saveReview(review);
  return { kv, store, saved };
}

describe('createBundleStore.saveReview — maskeleme ve şema sınırı', () => {
  it('pozitif (G1): Ön değerlendirme ve Doğrulanacak noktalar maskelenerek yazılır', async () => {
    const { kv, saved } = await storeWith({
      ...base,
      triageReasoning: `TCKN ${TCKN} ve ${EMAIL} ile denendi.`,
      missingInformation: `IBAN ${IBAN} doğrulanmalı\n${EMAIL} hesabı kontrol edilmeli`,
    });
    expect(saved).toBe(true);
    const persisted = JSON.stringify([...kv.data.values()]);
    expect(persisted).not.toContain(TCKN);
    expect(persisted).not.toContain(EMAIL);
    expect(persisted).not.toContain(IBAN);
  });

  it('negatif (G1): sıradan sipariş numarası ve satır yapısı korunur', async () => {
    const { store } = await storeWith({
      ...base,
      triageReasoning: `Sipariş ${ORDER} için 500 döndü.`,
      missingInformation: `Sipariş ${ORDER} tekrar denenmeli\nKupon süresi kontrol edilmeli`,
    });
    const review = (await store.loadPending())?.review;
    expect(review?.triageReasoning).toBe(`Sipariş ${ORDER} için 500 döndü.`);
    expect(review?.missingInformation?.split('\n')).toHaveLength(2);
  });

  it('pozitif (G2): maskeleme başlığı uzatsa da düzenleme kaybolmaz', async () => {
    // TCKN (11) → [REDACTED:TCKN_1] (17): maskeleme metni uzatır
    const charter = `${'ö'.repeat(FINDING_REVIEW_CHARTER_MAX - 12)} ${TCKN}`;
    expect(charter).toHaveLength(FINDING_REVIEW_CHARTER_MAX);
    const { store, saved } = await storeWith({ ...base, title: 'Kupon hatası', sessionCharterTitle: charter });
    expect(saved).toBe(true);
    const review = (await store.loadPending())?.review;
    expect(review?.title).toBe('Kupon hatası');
    expect(review?.sessionCharterTitle?.length).toBeLessThanOrEqual(FINDING_REVIEW_CHARTER_MAX);
    expect(review?.sessionCharterTitle).not.toContain(TCKN);
  });

  it('pozitif (G2): sınırına dolu Doğrulanacak noktalar maskelenince de şemaya sığar', async () => {
    const line = `Kontrol ${TCKN} `.padEnd(500, 'x');
    const full = Array.from({ length: 30 }, () => line).join('\n');
    const { store, saved } = await storeWith({ ...base, missingInformation: full });
    expect(saved).toBe(true);
    const review = (await store.loadPending())?.review;
    expect(review?.missingInformation?.length).toBeLessThanOrEqual(FINDING_REVIEW_MISSING_INFO_MAX);
    expect(FindingReviewSchema.safeParse(review).success).toBe(true);
  });

  it('pozitif (G2): sınırı aşan Ön değerlendirme kırpılarak yazılır (düzenleme kaybolmaz)', async () => {
    const { store, saved } = await storeWith({ ...base, triageReasoning: `${TCKN} `.repeat(400) });
    expect(saved).toBe(true);
    const triage = (await store.loadPending())?.review?.triageReasoning;
    expect(triage?.length).toBe(4000);
    expect(triage).not.toContain(TCKN);
  });

  it('negatif (G2): temiz 200 karakterlik başlık değişmeden geri gelir', async () => {
    const charter = 'k'.repeat(FINDING_REVIEW_CHARTER_MAX);
    const { store } = await storeWith({ ...base, sessionCharterTitle: charter });
    expect((await store.loadPending())?.review?.sessionCharterTitle).toBe(charter);
  });

  it('şemaya uymayan düzenleme yazılmaz; false döner (kapatma uyarısı devreye girer)', async () => {
    const { kv, saved } = await storeWith({ ...base, step: 4 } as unknown as FindingReview);
    expect(saved).toBe(false);
    expect(kv.data.has('latest_finding_review_v1')).toBe(false);
  });
});

describe('createBundleStore.saveReview — saklanan AI taslağı', () => {
  const SCOPE = '0123456789abcdef';
  const aiDraft = (over: Record<string, unknown> = {}) => ({
    scopeKey: SCOPE,
    draft: {
      title: 'Kupon uygulanınca 500',
      findingCategory: 'functional',
      severity: 'high',
      suspectedLayer: 'backend',
      triageReasoning: 'Kupon isteği 500 döndü.',
      environmentSummary: 'Chrome 131',
      preconditions: [],
      stepsToReproduce: ['Kuponu uygula.'],
      expectedResult: 'İndirim uygulanır.',
      actualResult: 'Sunucu 500 döner.',
      missingInformation: [],
      evidenceRefs: ['net-1'],
      redactionsApplied: 0,
      ...over,
    },
  });

  it('pozitif: AI taslağının metin alanları maskelenerek yazılır ve kapsam anahtarıyla geri gelir', async () => {
    const { kv, store, saved } = await storeWith({
      ...base,
      aiDraft: aiDraft({
        actualResult: `Hata ${EMAIL} için oluştu.`,
        stepsToReproduce: [`TCKN ${TCKN} ile giriş yap.`],
        missingInformation: [`IBAN ${IBAN} doğrulanmalı`],
      }),
    });
    expect(saved).toBe(true);
    const persisted = JSON.stringify([...kv.data.values()]);
    expect(persisted).not.toContain(TCKN);
    expect(persisted).not.toContain(EMAIL);
    expect(persisted).not.toContain(IBAN);
    const restored = (await store.loadPending())?.review?.aiDraft;
    expect(restored?.scopeKey).toBe(SCOPE);
    expect(restored?.draft.actualResult).toBe('Hata [REDACTED:EMAIL_1] için oluştu.');
  });

  it('negatif: AI taslağındaki sipariş numarası maskelenmez', async () => {
    const { store } = await storeWith({ ...base, aiDraft: aiDraft({ actualResult: `Sipariş ${ORDER} için 500 döndü.` }) });
    expect((await store.loadPending())?.review?.aiDraft?.draft.actualResult).toBe(`Sipariş ${ORDER} için 500 döndü.`);
  });

  it('sözleşmeye uymayan AI taslağı saklanmaz, bulgunun diğer düzenlemeleri yine saklanır', async () => {
    const { store, saved } = await storeWith({ ...base, title: 'Elle yazılan başlık', aiDraft: aiDraft({ severity: 'bilinmiyor' }) });
    expect(saved).toBe(true);
    const review = (await store.loadPending())?.review;
    expect(review?.title).toBe('Elle yazılan başlık');
    expect(review?.aiDraft).toBeUndefined();
  });

  it('testçinin seçtiği ağ çağrıları AI taslağıyla saklanmaz (paketten gelir)', async () => {
    const { store } = await storeWith({ ...base, aiDraft: aiDraft({ networkRequests: [] }) });
    expect((await store.loadPending())?.review?.aiDraft?.draft).not.toHaveProperty('networkRequests');
  });

  it('şema: kapsam anahtarı 16 haneli onaltılık değilse kayıt reddedilir', () => {
    expect(FindingReviewSchema.safeParse({ ...base, aiDraft: { ...aiDraft(), scopeKey: '<img>' } }).success).toBe(false);
  });
});
