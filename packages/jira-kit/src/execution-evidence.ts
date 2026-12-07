import { MAX_BUNDLE_SCREENSHOTS } from '@qa-copilot/core';
import { z } from 'zod';
import { JiraIssueKeySchema } from './schemas.js';

export const ExecutionIssueIdSchema = z.string().trim().max(255).toUpperCase().pipe(
  z.union([JiraIssueKeySchema, z.string().regex(/^[1-9]\d{0,31}$/)]),
);

const MAX_BASE64_CHARS = 20 * 1024 * 1024;
const ExecutionEvidenceFilenameSchema = z.string().regex(/^qa-evidence-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/);
export const ExecutionOutcomeSchema = z.enum(['keep', 'PASS', 'FAIL']);
export type ExecutionOutcome = z.infer<typeof ExecutionOutcomeSchema>;

export const ExecutionEvidenceInputSchema = z.object({
  executionId: ExecutionIssueIdSchema,
  scenarioId: ExecutionIssueIdSchema,
  outcome: ExecutionOutcomeSchema,
  screenshots: z.array(z.object({
    filename: ExecutionEvidenceFilenameSchema,
    data: z.string().min(12).max(MAX_BASE64_CHARS).refine((data) =>
      data.length % 4 === 0 && /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(data),
    ),
  }).strict()).min(1).max(MAX_BUNDLE_SCREENSHOTS),
}).strict().refine(({ screenshots }) =>
  screenshots.reduce((total, shot) => total + shot.data.length, 0) <= MAX_BASE64_CHARS &&
  new Set(screenshots.map((shot) => shot.filename)).size === screenshots.length,
);
export type ExecutionEvidenceInput = z.infer<typeof ExecutionEvidenceInputSchema>;

export const ExecutionEvidenceResultSchema = z.object({
  executionKey: JiraIssueKeySchema,
  scenarioKey: JiraIssueKeySchema,
  outcome: ExecutionOutcomeSchema,
});
export type ExecutionEvidenceResult = z.infer<typeof ExecutionEvidenceResultSchema>;

export class ExecutionEvidenceError extends Error {}
