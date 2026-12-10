import { z } from 'zod';
import type { RedactionCustomRule } from '@qa-copilot/core';
import { REDACTION_CATEGORIES } from './categories.js';

export const RedactionCategorySchema = z.enum(REDACTION_CATEGORIES);
export type RedactionCategory = z.infer<typeof RedactionCategorySchema>;

export const RedactionFindingSchema = z.object({
  id: z.string().min(1),
  category: RedactionCategorySchema,
  placeholder: z.string().min(1),
  location: z.string().min(1),
  ruleName: z.string().min(1),
  previewMasked: z.string().min(1),
});
export type RedactionFinding = z.infer<typeof RedactionFindingSchema>;

export const RedactionReportSchema = z.object({
  totalRedactions: z.number().int().nonnegative(),
  byCategory: z.record(z.string(), z.number().int().nonnegative()),
  findings: z.array(RedactionFindingSchema),
});
export type RedactionReport = z.infer<typeof RedactionReportSchema>;

export interface RedactionOptions {
  // `undefined` = varsayılan (yerleşik kural AÇIK). Açık `undefined` kabul edilir: eklenti mesajı Zod'dan
  // geçtiğinde isteğe bağlı alanlar `T | undefined` olarak gelir; motor yalnız `=== false` ile kapatır.
  enableBuiltinTckn?: boolean | undefined;
  enableBuiltinIban?: boolean | undefined;
  enableBuiltinCreditCard?: boolean | undefined;
  enableBuiltinJwt?: boolean | undefined;
  enableBuiltinEmail?: boolean | undefined;
  enableBuiltinPhoneTr?: boolean | undefined;
  customRules?: RedactionCustomRule[] | undefined;
  /** Önceden maskelenmiş bir paketin inceleme raporunda mevcut etiketleri de say. */
  reportPreviouslyMasked?: boolean | undefined;
}

export interface RedactionResult<T> {
  sanitized: T;
  report: RedactionReport;
}
