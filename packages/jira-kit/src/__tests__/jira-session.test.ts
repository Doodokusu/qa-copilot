import { describe, expect, it, vi } from 'vitest';
import { createJiraSessionCredentials, type JiraSessionCredential } from '../index.js';

const connection = { target: 'data-center' as const, baseUrl: 'https://jira.example.test/jira' };
const identity = { username: 'fixture-user', displayName: 'Örnek kullanıcı' };

function makeSession() {
  let current: JiraSessionCredential | null = null;
  return createJiraSessionCredentials(async () => current, async (next) => { current = next; });
}

describe('Jira oturum anahtarı', () => {
  it('aday anahtar reddedilirse çalışan anahtar ve kimlik korunur', async () => {
    const session = makeSession();
    await session.test(connection, async () => identity, 'first-key');
    const reject = vi.fn(async () => { throw new Error('HTTP 401'); });
    await expect(session.test(connection, reject, 'next-key')).rejects.toThrow('HTTP 401');
    expect(reject).toHaveBeenCalledWith('next-key');
    expect(await session.requireFor(connection)).toBe('first-key');
    expect(await session.getUser(connection)).toEqual(identity);
  });

  it('context veya ara sunucu değiştiğinde önceki anahtarı kullanmaz', async () => {
    const session = makeSession();
    await session.replace('first-key', connection);
    const verify = vi.fn(async () => identity);
    const other = { ...connection, gatewayUrl: 'https://gateway.example.test' };
    await expect(session.test(other, verify)).rejects.toThrow();
    await expect(session.requireFor(other)).rejects.toThrow();
    expect(verify).not.toHaveBeenCalled();
    expect(await session.has({ ...connection, baseUrl: 'https://jira.example.test/pilot' })).toBe(false);
  });

  it('daha eski bağlantı testi silinen anahtarı geri getiremez', async () => {
    const session = makeSession();
    let finish!: (user: typeof identity) => void;
    const verifying = vi.fn(() => new Promise<typeof identity>((resolve) => { finish = resolve; }));
    const result = session.test(connection, verifying, 'first-key');
    await vi.waitFor(() => expect(verifying).toHaveBeenCalledOnce());
    await session.clear();
    finish(identity);
    await expect(result).rejects.toThrow();
    expect(await session.has(connection)).toBe(false);
    expect(await session.getUser(connection)).toBeNull();
  });
});
