import { z } from 'zod';

export const BugSeveritySchema = z.enum(['critical', 'high', 'medium', 'low']);
export type BugSeverity = z.infer<typeof BugSeveritySchema>;

export const SuspectedLayerSchema = z.enum(['frontend', 'backend', 'mobile', 'data', 'unknown']);
export type SuspectedLayer = z.infer<typeof SuspectedLayerSchema>;

export const DraftToneSchema = z.enum(['standard', 'short', 'technical']);
export type DraftTone = z.infer<typeof DraftToneSchema>;

export const BugDraftSchema = z.object({
  title: z.string().min(1),
  severity: BugSeveritySchema,
  suspectedLayer: SuspectedLayerSchema,
  triageReasoning: z.string().min(1),
  environmentSummary: z.string().min(1),
  preconditions: z.array(z.string()),
  stepsToReproduce: z.array(z.string()).min(1),
  expectedResult: z.string().min(1),
  actualResult: z.string().min(1),
  technicalEvidenceJson: z.string().optional(),
  missingInformation: z.array(z.string()),
  evidenceRefs: z.array(z.string()),
  redactionsApplied: z.number().int().nonnegative(),
});
export type BugDraft = z.infer<typeof BugDraftSchema>;
