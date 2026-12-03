import { z } from 'zod';

/**
 * Faz 2 Akış C — Keşifsel Test Oturum Özeti (Session Charter Debrief) Zod Sözleşmesi.
 */
export const SessionReportSchema = z.object({
  charterTitle: z.string().min(1),
  summary: z.string().min(1),
  coveredAreas: z.array(z.string()),
  bugsCapturedCount: z.number().int().nonnegative(),
  risksAndQuestions: z.array(z.string()),
  suggestedEdgeCases: z.array(z.string()),
});
export type SessionReport = z.infer<typeof SessionReportSchema>;
