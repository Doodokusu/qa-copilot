import { z } from 'zod';

/**
 * Faz 2 Akış C — Keşifsel Test Oturum Özeti (Session Charter Debrief) Zod Sözleşmesi.
 * Dalga 5.1: Tüm metin ve dizi alanlarında üst uzunluk sınırları uygulanır.
 */
export const SessionReportSchema = z.object({
  charterTitle: z.string().trim().min(1).max(300),
  summary: z.string().trim().min(1).max(4000),
  coveredAreas: z.array(z.string().max(500)).max(50),
  bugsCapturedCount: z.number().int().nonnegative().max(10_000),
  risksAndQuestions: z.array(z.string().max(500)).max(50),
  suggestedEdgeCases: z.array(z.string().max(500)).max(50),
});
export type SessionReport = z.infer<typeof SessionReportSchema>;
