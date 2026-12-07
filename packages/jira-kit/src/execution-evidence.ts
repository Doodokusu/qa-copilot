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
    capturedOn: z.string().date().optional(),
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

const pendingWrites = new Map<string, Promise<void>>();
const assignedNames = new Map<string, Map<string, string>>();

/** Aynı süreçte bir koşumun kanıtları okunup yazılırken sıra numaraları paylaşılır. */
export async function writeExecutionEvidenceInOrder<T>(key: string, write: () => Promise<T>): Promise<T> {
  const result = (pendingWrites.get(key) ?? Promise.resolve()).then(write);
  const done = result.then(() => undefined, () => undefined);
  pendingWrites.set(key, done);
  try {
    return await result;
  } finally {
    if (pendingWrites.get(key) === done) pendingWrites.delete(key);
  }
}

/** Taslaktaki benzersiz kimlik, aynı görüntünün yeniden gönderiminde Jira adını bulur. */
export function assignExecutionEvidenceNames(
  key: string,
  screenshots: ExecutionEvidenceInput['screenshots'],
  existing: ReadonlySet<string>,
) {
  const assigned = assignedNames.get(key) ?? new Map<string, string>();
  assignedNames.delete(key);
  assignedNames.set(key, assigned);
  if (assignedNames.size > 128) assignedNames.delete(assignedNames.keys().next().value!);

  const used = new Set([...existing, ...assigned.values()]);
  return screenshots.map(({ filename, capturedOn, data }) => {
    if (!capturedOn) return { filename, data };
    const previous = assigned.get(filename);
    if (previous) return { filename: previous, data };

    let number = 1;
    let name = `qa-copilot-evidence ${capturedOn} (${number}).png`;
    while (used.has(name)) {
      number++;
      name = `qa-copilot-evidence ${capturedOn} (${number}).png`;
    }
    used.add(name);
    assigned.set(filename, name);
    if (assigned.size > 128) assigned.delete(assigned.keys().next().value!);
    return { filename: name, data };
  });
}
