import { describe, expect, it } from 'vitest';
import { PROVIDER_PRESETS } from '@qa-copilot/llm-adapters';
import type { TeamConfig } from '@qa-copilot/core';
import { DEFAULT_UI_PREFERENCES } from '../host-bridge.js';
import { llmPrefsFromTeamConfig, switchLlmProvider } from '../llm-prefs.js';

const AZURE = {
  llmProvider: 'azure-openai' as const,
  llmEndpoint: 'https://kurum.openai.azure.com/openai/deployments/qa-prod/chat/completions?api-version=2024-10-21',
  llmModel: 'qa-prod',
};

function llm(over: Partial<TeamConfig['llm']>): TeamConfig['llm'] {
  return {
    provider: 'azure-openai',
    mode: 'serverless',
    maxImageWidthPx: 1600,
    maxLogChars: 12000,
    ...over,
  };
}

describe('llmPrefsFromTeamConfig', () => {
  it('başka sağlayıcıya geçen ekip ayarı önceki sağlayıcının adresini ve modelini taşımaz', () => {
    const next = llmPrefsFromTeamConfig(AZURE, llm({ provider: 'anthropic' }));
    expect(next).toMatchObject({
      llmProvider: 'anthropic',
      llmEndpoint: '',
      llmModel: PROVIDER_PRESETS.anthropic.defaultModel,
    });
  });

  it('varsayılan modeli olmayan sağlayıcıya geçişte model boş kalır', () => {
    const fromAnthropic = { llmProvider: 'anthropic' as const, llmEndpoint: 'https://vekil.kurum.test/v1/messages', llmModel: 'claude-x' };
    const next = llmPrefsFromTeamConfig(fromAnthropic, llm({ provider: 'azure-openai' }));
    expect(next).toMatchObject({ llmProvider: 'azure-openai', llmEndpoint: '', llmModel: '' });
  });

  it('aynı sağlayıcıyı adressiz seçen ekip ayarı kayıtlı adresi ve modeli korur', () => {
    expect(llmPrefsFromTeamConfig(AZURE, llm({}))).toMatchObject(AZURE);
  });

  it('ekip ayarındaki adres ve model her durumda kullanılır', () => {
    const next = llmPrefsFromTeamConfig(
      AZURE,
      llm({ provider: 'anthropic', endpoint: 'https://ekip.kurum.test/v1/messages', model: 'claude-ekip' }),
    );
    expect(next).toMatchObject({
      llmProvider: 'anthropic',
      llmEndpoint: 'https://ekip.kurum.test/v1/messages',
      llmModel: 'claude-ekip',
    });
    expect(llmPrefsFromTeamConfig(AZURE, llm({ model: 'qa-yeni' }))).toMatchObject({ ...AZURE, llmModel: 'qa-yeni' });
  });
});

describe('switchLlmProvider — sağlayıcı başına adres ve model hatırlanır', () => {
  const base = { ...DEFAULT_UI_PREFERENCES, ...AZURE };

  it('A → B → A geçişinde A’nın adresi ve dağıtım adı geri gelir', () => {
    const onB = switchLlmProvider(base, 'anthropic');
    expect(onB).toMatchObject({ llmProvider: 'anthropic', llmEndpoint: '', llmModel: PROVIDER_PRESETS.anthropic.defaultModel });
    const backOnA = switchLlmProvider({ ...onB, llmEndpoint: 'https://vekil.kurum.test/v1/messages' }, 'azure-openai');
    expect(backOnA).toMatchObject(AZURE);
    expect(switchLlmProvider(backOnA, 'anthropic')).toMatchObject({
      llmProvider: 'anthropic',
      llmEndpoint: 'https://vekil.kurum.test/v1/messages',
    });
  });

  it('kaydı olmayan sağlayıcı boş adresle ve varsayılan modelle açılır', () => {
    expect(switchLlmProvider(base, 'ollama')).toMatchObject({
      llmProvider: 'ollama',
      llmEndpoint: '',
      llmModel: PROVIDER_PRESETS.ollama.defaultModel,
    });
  });

  it('aynı sağlayıcı seçilince hiçbir şey değişmez', () => {
    expect(switchLlmProvider(base, 'azure-openai')).toBe(base);
  });

  it('negatif: adres gerektirmeyen yerel taslak ve kendi sohbetim profile yazılmaz', () => {
    const fromMock = switchLlmProvider({ ...DEFAULT_UI_PREFERENCES }, 'openai');
    expect(fromMock.llmProfiles).toEqual({});
  });

  it('ekip ayarı başka sağlayıcıya geçerken o sağlayıcının kayıtlı profilini kullanır, mevcut olanı saklar', () => {
    const prefs = {
      ...base,
      llmProfiles: { anthropic: { endpoint: 'https://vekil.kurum.test/v1/messages', model: 'claude-ekip' } },
    };
    const next = llmPrefsFromTeamConfig(prefs, llm({ provider: 'anthropic' }));
    expect(next).toMatchObject({ llmProvider: 'anthropic', llmEndpoint: 'https://vekil.kurum.test/v1/messages', llmModel: 'claude-ekip' });
    expect(next.llmProfiles['azure-openai']).toEqual({ endpoint: AZURE.llmEndpoint, model: AZURE.llmModel });
  });
});
