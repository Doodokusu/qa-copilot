import { describe, expect, it } from 'vitest';
import { redactText } from '../index.js';

describe('Kapanmamış tırnaklı key=value (kesik log satırı)', () => {
  it('pozitif: password="abc def (kapanış tırnağı yok) satır sonuna kadar maskelenir', () => {
    const { sanitized } = redactText('login failed password="abc def');
    expect(sanitized).not.toContain('abc');
    expect(sanitized).not.toContain('def');
    expect(sanitized).toContain('login failed password="[REDACTED:JSON_SECRET_1]');
  });

  it("pozitif: api_key='abc 123 (tek tırnak, kapanmamış) maskelenir", () => {
    const { sanitized } = redactText("curl api_key='abc 123");
    expect(sanitized).not.toMatch(/abc|123/);
  });

  it('pozitif: kapanmamış tırnak yalnızca KENDİ satırını etkiler; sonraki satır korunur', () => {
    const { sanitized } = redactText('token="eyfoo bar\nsonraki satır masum');
    expect(sanitized).not.toContain('eyfoo');
    expect(sanitized).toContain('sonraki satır masum');
  });

  it('negatif: kapanmış tırnak davranışı değişmez; sonrasındaki metin korunur', () => {
    const { sanitized } = redactText('password="a b" next=1 user=ali');
    expect(sanitized).toBe('password="[REDACTED:JSON_SECRET_1]" next=1 user=ali');
  });

  it('negatif: hassas olmayan anahtar (tokenizer, passwordPolicy) ve boş değer korunur', () => {
    for (const input of ['tokenizer="fast mode', 'passwordPolicy="strict rules', 'secret="', "secret='"]) {
      expect(redactText(input).sanitized, input).toBe(input);
    }
  });

  it('idempotent: zaten maskelenmiş kapanmamış değer tekrar maskelenmez', () => {
    const once = redactText('password="abc def').sanitized;
    const twice = redactText(once);
    expect(twice.sanitized).toBe(once);
    expect(twice.report.totalRedactions).toBe(0);
  });

  it('performans: 100 bin karakterlik kapanmamış tırnak hızlı işlenir (backtracking yok)', () => {
    const t = Date.now();
    redactText(`password="${'a'.repeat(100_000)}`);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
