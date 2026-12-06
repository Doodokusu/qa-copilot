import type { Dispatch, SetStateAction } from 'react';
import type { EvidenceBundle, FindingReview } from '@qa-copilot/core';

/** 3 adımlı akışın adım numarası (AppShell ve akış bileşenleri paylaşır). */
export type FlowStep = FindingReview['step'];

/** Adım 3 rapor görünümü sekmeleri. */
/** Raporun panoya hangi biçimde kopyalanacağı. Ekrandaki rapor her zaman düzenlenebilir önizlemedir. */
export type CopyFormat = 'markdown' | 'plain' | 'json';

export const CHANNEL_LABEL_TR: Record<'web' | 'mobile' | 'api', string> = {
  web: 'Web',
  mobile: 'Mobil',
  api: 'API',
};

/**
 * AppShell'in şema denetimli paket ayarlayıcısı (geçersiz paket state'e girmez).
 * Bileşenler bunu doğrudan kullanır; kendi `setBundle`ini yazmaz.
 */
export type BundleSetter = Dispatch<SetStateAction<EvidenceBundle | null>>;

/** Adım 1'de pakete dahil edilen kanıt kategorileri. */
export type EvidenceSelection = FindingReview['selected'];
