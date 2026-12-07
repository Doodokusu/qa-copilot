import type { JiraTarget } from '@qa-copilot/core';
import { z } from 'zod';
import { JiraUserIdentitySchema, type JiraUserIdentity } from './schemas.js';
import { normalizeJiraBaseUrl } from './jira-url.js';

interface JiraConnection {
  target: JiraTarget;
  baseUrl: string;
  gatewayUrl?: string | undefined;
  email?: string | undefined;
}

const JiraSessionPatSchema = z.string().trim().min(1).max(8192).refine((value) => !/[\x00-\x1f\x7f]/.test(value));
export const JiraSessionCredentialSchema = z.object({
  pat: JiraSessionPatSchema,
  connection: z.string().nullable(),
  user: JiraUserIdentitySchema.nullable(),
});
export type JiraSessionCredential = z.infer<typeof JiraSessionCredentialSchema>;

export function jiraConnectionKey(conn: JiraConnection): string {
  const gateway = conn.gatewayUrl && conn.gatewayUrl.trim() ? normalizeJiraBaseUrl(conn.gatewayUrl) : '';
  return JSON.stringify([conn.target, normalizeJiraBaseUrl(conn.baseUrl), gateway, conn.email?.trim() ?? '']);
}

export function tryJiraConnectionKey(conn: JiraConnection): string | null {
  try {
    return jiraConnectionKey(conn);
  } catch {
    return null;
  }
}

/** Bir taşıma oturumundaki kimlik bilgisi ve doğrulanmış kullanıcı birlikte güncellenir. */
export function createJiraSessionCredentials(
  read: () => Promise<JiraSessionCredential | null>,
  write: (credential: JiraSessionCredential | null) => Promise<void>,
) {
  let generation = 0;
  let tail = Promise.resolve();

  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation);
    tail = result.then(() => undefined, () => undefined);
    return result;
  }

  async function forConnection(conn: JiraConnection): Promise<JiraSessionCredential | null> {
    const key = tryJiraConnectionKey(conn);
    const stored = await serial(read);
    return key && stored?.connection === key ? stored : null;
  }

  return {
    async has(conn?: JiraConnection): Promise<boolean> {
      return Boolean(conn ? await forConnection(conn) : await serial(read));
    },
    async requireFor(conn: JiraConnection): Promise<string> {
      const stored = await forConnection(conn);
      if (!stored) throw new Error('Ayarlar’da bu Jira bağlantısı için erişim anahtarını gir.');
      return stored.pat;
    },
    async getUser(conn?: JiraConnection): Promise<JiraUserIdentity | null> {
      return conn ? (await forConnection(conn))?.user ?? null : null;
    },
    async replace(pat: string, conn?: JiraConnection): Promise<void> {
      const parsed = JiraSessionPatSchema.safeParse(pat);
      if (!parsed.success) throw new Error('Jira erişim anahtarı geçersiz.');
      const connection = conn?.baseUrl.trim() ? jiraConnectionKey(conn) : null;
      generation++;
      await serial(() => write({ pat: parsed.data, connection, user: null }));
    },
    async clear(): Promise<void> {
      generation++;
      await serial(() => write(null));
    },
    async test(conn: JiraConnection, verify: (pat: string) => Promise<JiraUserIdentity>, candidatePat?: string) {
      const connection = jiraConnectionKey(conn);
      const run = ++generation;
      const old = await serial(read);
      const candidate = candidatePat?.trim();
      const input = JiraSessionPatSchema.safeParse(candidate || (old?.connection === connection || old?.connection === null ? old?.pat : null));
      if (!input.success) throw new Error('Ayarlar’da bu Jira bağlantısı için erişim anahtarını gir.');
      let user: JiraUserIdentity;
      try {
        user = JiraUserIdentitySchema.parse(await verify(input.data));
      } catch (err) {
        await serial(async () => {
          if (run === generation && !candidate && old?.connection === connection) await write({ ...old, user: null });
        });
        throw err;
      }
      return serial(async () => {
        if (run !== generation) throw new Error('Jira bağlantı testi yenilendi.');
        await write({ pat: input.data, connection, user });
        return user;
      });
    },
  };
}
