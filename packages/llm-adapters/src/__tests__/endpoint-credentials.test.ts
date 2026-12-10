import { describe, expect, it } from 'vitest';
import { endpointCarriesCredential, resolveLlmEndpoint } from '../index.js';

/** v0.4.1 G5: anahtar adresin sorgusunda taşınmaz; Ayarlar'daki anahtar alanından girilir (diske yazılmaz). */
describe('AI sunucu adresinde kimlik bilgisi', () => {
  const withKey = [
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaSyA-unit-test-0000000000000000000',
    'https://r.openai.azure.com/openai/deployments/qa?api-version=2024-10-21&api-key=abc123secret',
    'https://gw.kurum.test/v1?API_KEY=abc',
    'https://gw.kurum.test/v1?access_token=abc',
    'https://u:p@gw.kurum.test/v1',
  ];
  for (const url of withKey) {
    it(`pozitif: reddedilir — ${url.slice(0, 60)}`, () => {
      expect(endpointCarriesCredential(url)).toBe(true);
    });
  }

  it('pozitif: çözümleyici anahtarlı adresi Ayarlar yönlendirmesiyle reddeder', () => {
    expect(() => resolveLlmEndpoint('gemini-api', withKey[0])).toThrow(/anahtar/i);
    expect(() => resolveLlmEndpoint('azure-openai', withKey[1])).toThrow(/anahtar/i);
  });

  const clean = [
    'https://r.openai.azure.com/openai/deployments/qa/chat/completions?api-version=2024-10-21',
    'https://api.openai.com/v1',
    'http://localhost:11434/v1',
    'https://gw.kurum.test/v1?keyboard=tr',
    '',
  ];
  for (const url of clean) {
    it(`negatif: kabul edilir — ${url || '(boş)'}`, () => {
      expect(endpointCarriesCredential(url)).toBe(false);
    });
  }

  it('negatif: Azure api-version adresi çözülür', () => {
    expect(resolveLlmEndpoint('azure-openai', clean[0]).effectiveUrl).toContain('api-version=2024-10-21');
  });
});
