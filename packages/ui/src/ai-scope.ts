import type { EvidenceBundle, EvidenceFile } from '@qa-copilot/core';
import type { RedactionOptions } from '@qa-copilot/redaction';
import { fingerprint } from './review-scope.js';

/** AI isteğine giren ve paketin dışında kalan girdiler. */
export interface AiScopeContext {
  primaryNetworkErrorId?: string | undefined;
  redactionOptions: RedactionOptions;
  tone: string;
}

/** Görsel/dosya içeriği (data URL) büyük olabilir: dosya nesnesi değişmedikçe parmak izi bir kez hesaplanır. */
const fileKeys = new WeakMap<EvidenceFile, string>();

function fileKey(file: EvidenceFile): string {
  let key = fileKeys.get(file);
  if (key === undefined) {
    key = fingerprint(JSON.stringify(file));
    fileKeys.set(file, key);
  }
  return key;
}

/**
 * AI taslağının hangi girdi için üretildiğini içerikten tanımlar: seçili kanıt (adım, ağ/konsol, dosyalar,
 * görselin gizlenmiş hâli, not, ortam), ana ağ hatası, maskeleme kuralları ve yazım tonu.
 *
 * Nesne kimliğine değil içeriğe bakar: Yakala adımında bir kanıtı çıkarıp geri koymak aynı anahtarı verir, böylece
 * aynı kanıt için alınmış AI taslağı yeniden istek gerekmeden geri gelir. İçerik değişirse anahtar da değişir ve
 * eski kapsamın taslağı gösterilmez.
 */
export function aiScopeKey(bundle: EvidenceBundle | null, ctx: AiScopeContext): string {
  if (!bundle) return '';
  const { files, ...rest } = bundle;
  return fingerprint(
    JSON.stringify([rest, files.map(fileKey), ctx.primaryNetworkErrorId ?? null, ctx.redactionOptions, ctx.tone]),
  );
}
