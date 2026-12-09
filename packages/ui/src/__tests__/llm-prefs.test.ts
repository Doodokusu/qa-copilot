import { describe, expect, it } from 'vitest';
import { PROVIDER_PRESETS } from '@qa-copilot/llm-adapters';
import type { TeamConfig } from '@qa-copilot/core';
import { llmPrefsFromTeamConfig } from '../llm-prefs.js';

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
    expect(next).toEqual({
      llmProvider: 'anthropic',
      llmEndpoint: '',
      llmModel: PROVIDER_PRESETS.anthropic.defaultModel,
    });
  });

  it('varsayılan modeli olmayan sağlayıcıya geçişte model boş kalır', () => {
    const fromAnthropic = { llmProvider: 'anthropic' as const, llmEndpoint: 'https://vekil.kurum.test/v1/messages', llmModel: 'claude-x' };
    const next = llmPrefsFromTeamConfig(fromAnthropic, llm({ provider: 'azure-openai' }));
    expect(next).toEqual({ llmProvider: 'azure-openai', llmEndpoint: '', llmModel: '' });
  });

  it('aynı sağlayıcıyı adressiz seçen ekip ayarı kayıtlı adresi ve modeli korur', () => {
    expect(llmPrefsFromTeamConfig(AZURE, llm({}))).toEqual(AZURE);
  });

  it('ekip ayarındaki adres ve model her durumda kullanılır', () => {
    const next = llmPrefsFromTeamConfig(
      AZURE,
      llm({ provider: 'anthropic', endpoint: 'https://ekip.kurum.test/v1/messages', model: 'claude-ekip' }),
    );
    expect(next).toEqual({
      llmProvider: 'anthropic',
      llmEndpoint: 'https://ekip.kurum.test/v1/messages',
      llmModel: 'claude-ekip',
    });
    expect(llmPrefsFromTeamConfig(AZURE, llm({ model: 'qa-yeni' }))).toEqual({ ...AZURE, llmModel: 'qa-yeni' });
  });
});
