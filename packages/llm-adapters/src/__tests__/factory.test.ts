import { describe, expect, it } from 'vitest';
import { testLlmConnection } from '../connection-test.js';
import { completeAnthropicEndpoint, createLlmProvider } from '../factory.js';
import { GeminiApiProvider } from '../providers/gemini-api.js';
import { DEFAULT_GEMINI_API_MODEL, PROVIDER_PRESETS, type FetchLike } from '../types.js';

const FAKE_KEY = ['unit', 'test', 'llm', 'key'].join('-');

describe('createLlmProvider — sağlayıcı fabrikası', () => {
  it('mock ve byo-chat için MockLlmProvider döner', () => {
    expect(createLlmProvider({ providerId: 'mock' }).id).toBe('mock');
    expect(createLlmProvider({ providerId: 'byo-chat' }).id).toBe('mock');
  });

  it('ollama API anahtarı olmadan varsayılan yerel adresle kurulur', async () => {
    const provider = createLlmProvider({ providerId: 'ollama' });
    expect(provider.id).toBe('ollama');
    const health = await provider.healthCheck();
    expect(health.ok).toBe(true);
  });

  it('API anahtarı zorunlu sağlayıcılarda anahtar boşsa anlaşılır Türkçe hata verir', () => {
    for (const providerId of ['openai', 'github-models', 'anthropic', 'gemini-api', 'openai-compatible'] as const) {
      expect(() => createLlmProvider({ providerId })).toThrow(/API anahtarı tanımlı değil/);
    }
  });

  it('Azure OpenAI ve Azure Claude yer tutuculu (<kaynak>) varsayılan adresi reddeder', () => {
    expect(() => createLlmProvider({ providerId: 'azure-openai', apiKey: FAKE_KEY })).toThrow(
      /geçerli bir sunucu adresi/i,
    );
    expect(() => createLlmProvider({ providerId: 'azure-claude', apiKey: FAKE_KEY })).toThrow(
      /geçerli bir sunucu adresi/i,
    );
  });

  it('geçerli adres ve oturum anahtarıyla tüm HTTP sağlayıcıları kurulur', async () => {
    const cases = [
      { providerId: 'openai' as const, apiKey: FAKE_KEY },
      { providerId: 'github-models' as const, apiKey: FAKE_KEY },
      { providerId: 'anthropic' as const, apiKey: FAKE_KEY },
      { providerId: 'gemini-api' as const, apiKey: FAKE_KEY },
      { providerId: 'openai-compatible' as const, endpoint: 'https://llm.example.test/v1', apiKey: FAKE_KEY },
      { providerId: 'azure-openai' as const, endpoint: 'https://qa.openai.azure.com', model: 'qa-gpt', apiKey: FAKE_KEY },
      {
        providerId: 'azure-claude' as const,
        endpoint: 'https://qa.services.ai.azure.com/anthropic/v1/messages',
        model: 'qa-claude',
        apiKey: FAKE_KEY,
      },
    ];
    for (const cfg of cases) {
      const provider = createLlmProvider(cfg);
      expect(provider.id).toBe(cfg.providerId);
      expect((await provider.healthCheck()).ok).toBe(true);
    }
  });

  it('Azure OpenAI: dağıtım adı kuruma özeldir; boşsa tahmin edilmez, açık hata verir (pozitif + negatif)', () => {
    const providerId = 'azure-openai' as const;
    expect(PROVIDER_PRESETS[providerId].defaultModel).toBeUndefined();
    expect(PROVIDER_PRESETS[providerId].modelIsDeploymentName).toBe(true);
    const endpoint = 'https://qa.openai.azure.com';
    expect(() => createLlmProvider({ providerId, endpoint, apiKey: FAKE_KEY })).toThrow(/dağıtım adı girilmelidir/);
    expect(() => createLlmProvider({ providerId, endpoint, model: '  ', apiKey: FAKE_KEY })).toThrow(/dağıtım adı/);
    expect(createLlmProvider({ providerId, endpoint, model: 'ekip-dagitim', apiKey: FAKE_KEY }).id).toBe(providerId);
  });

  it('Foundry Claude: dağıtım adı boşsa güncel Sonnet (5.5) gider; verilen ad olduğu gibi kullanılır', async () => {
    expect(PROVIDER_PRESETS['azure-claude'].defaultModel).toBe('claude-sonnet-5-5');
    expect(PROVIDER_PRESETS['azure-claude'].modelIsDeploymentName).toBe(true);
    const sent: string[] = [];
    const fetchImpl: FetchLike = async (_url, init) => {
      sent.push(String((JSON.parse(String(init?.body)) as { model: string }).model));
      return new Response('{}', { status: 200 });
    };
    const endpoint = 'https://qa.services.ai.azure.com/anthropic/v1/messages';
    for (const model of [undefined, '  ', 'ekip-dagitim']) {
      await createLlmProvider({ providerId: 'azure-claude', endpoint, model, apiKey: FAKE_KEY, fetchImpl }).ping?.();
    }
    expect(sent).toEqual(['claude-sonnet-5-5', 'claude-sonnet-5-5', 'ekip-dagitim']);
    expect(sent.join(' ')).not.toMatch(/4-5/);
  });

  it('Vertex AI ve AWS Bedrock doğrudan tarayıcıda açık hata ile engellenir', () => {
    expect(() => createLlmProvider({ providerId: 'vertex-ai' })).toThrow(/ara sunucu üzerinden/);
    expect(() => createLlmProvider({ providerId: 'aws-bedrock' })).toThrow(/ara sunucu üzerinden/);
  });

  it('http/https dışı protokolleri reddeder', () => {
    expect(() =>
      createLlmProvider({ providerId: 'ollama', endpoint: 'javascript:alert(1)' }),
    ).toThrow(/http veya https/);
  });

  describe('düz http yalnızca loopback için serbest (API anahtarı ve kanıt düz metin gitmesin)', () => {
    it('uzak sunucuya http reddedilir, https serbest', () => {
      expect(() =>
        createLlmProvider({ providerId: 'openai-compatible', endpoint: 'http://llm.example.test/v1', apiKey: FAKE_KEY }),
      ).toThrow(/https/i);
      expect(() =>
        createLlmProvider({ providerId: 'openai-compatible', endpoint: 'https://llm.example.test/v1', apiKey: FAKE_KEY }),
      ).not.toThrow();
    });

    it('localhost ve 127.0.0.1 için http serbesttir (Ollama / yerel LLM)', () => {
      for (const endpoint of ['http://localhost:11434', 'http://127.0.0.1:1234/v1']) {
        expect(() => createLlmProvider({ providerId: 'ollama', endpoint }), endpoint).not.toThrow();
      }
    });

    it('IPv6 literali (ör. [::1]) kabul edilmez: eklenti izin deseni üretemez, gateway de reddeder', () => {
      for (const endpoint of ['http://[::1]:8080', 'https://[::1]/v1']) {
        expect(() => createLlmProvider({ providerId: 'ollama', endpoint, apiKey: FAKE_KEY }), endpoint).toThrow(/IPv6/);
      }
    });

    it('localhost gibi görünen aldatıcı alan adları loopback sayılmaz', () => {
      for (const endpoint of ['http://localhost.evil.test', 'http://127.0.0.1.evil.test', 'http://evil.test@localhost.evil.test']) {
        expect(() => createLlmProvider({ providerId: 'ollama', endpoint }), endpoint).toThrow(/https/i);
      }
    });

    it('kimlik bilgisi içeren adresler (kullanıcı:parola@) reddedilir', () => {
      expect(() =>
        createLlmProvider({ providerId: 'openai-compatible', endpoint: 'https://user:pw@llm.example.test/v1', apiKey: FAKE_KEY }),
      ).toThrow(/kimlik bilgisi/i);
    });
  });
});

describe('Gemini API varsayılan modeli (canlı doğrulamada eski varsayılanın yeni anahtarlara kapalı olduğu görüldü)', () => {
  const capture = () => {
    const urls: string[] = [];
    const f = (async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    return { urls, f };
  };

  it('önayar, fabrika ve doğrudan sağlayıcı aynı güncel varsayılanı kullanır', async () => {
    expect(PROVIDER_PRESETS['gemini-api'].defaultModel).toBe(DEFAULT_GEMINI_API_MODEL);
    for (const make of [
      (f: typeof fetch) => createLlmProvider({ providerId: 'gemini-api', apiKey: FAKE_KEY, fetchImpl: f }),
      (f: typeof fetch) => new GeminiApiProvider({ apiKey: FAKE_KEY, fetchImpl: f }),
    ]) {
      const { urls, f } = capture();
      await testLlmConnection(make(f));
      expect(urls[0]).toContain(`/models/${DEFAULT_GEMINI_API_MODEL}:generateContent`);
    }
  });

  it('negatif: emekli edilen eski varsayılan (gemini-2.5-flash) Gemini API önayarında kalmamıştır; kullanıcı modeli yine geçerli', async () => {
    expect(PROVIDER_PRESETS['gemini-api'].defaultModel).not.toBe('gemini-2.5-flash');
    const { urls, f } = capture();
    await testLlmConnection(createLlmProvider({ providerId: 'gemini-api', apiKey: FAKE_KEY, model: 'gemini-benim-modelim', fetchImpl: f }));
    expect(urls[0]).toContain('/models/gemini-benim-modelim:generateContent');
  });
});


describe('Anthropic Messages uç noktası tamamlama (Foundry 405 hatası)', () => {
  const FOUNDRY = 'https://kurum.services.ai.azure.com';
  const FULL = `${FOUNDRY}/anthropic/v1/messages`;

  it('Azure Claude: kök, /anthropic ve /anthropic/v1 tam yola tamamlanır; sondaki eğik çizgi önemsizdir', () => {
    for (const given of [FOUNDRY, `${FOUNDRY}/`, `${FOUNDRY}/anthropic`, `${FOUNDRY}/anthropic/`, `${FOUNDRY}/anthropic/v1`]) {
      expect(completeAnthropicEndpoint('azure-claude', given)).toBe(FULL);
    }
  });

  it('zaten tam olan adres, özel geçit yolu ve sorgu dizesi korunur', () => {
    expect(completeAnthropicEndpoint('azure-claude', FULL)).toBe(FULL);
    expect(completeAnthropicEndpoint('azure-claude', `${FULL}/`)).toBe(`${FULL}/`);
    expect(completeAnthropicEndpoint('azure-claude', 'https://gw.example.test/proxy/claude')).toBe(
      'https://gw.example.test/proxy/claude',
    );
    expect(completeAnthropicEndpoint('azure-claude', `${FOUNDRY}/anthropic?x=1`)).toBe(`${FULL}?x=1`);
  });

  it('Anthropic: kök ve /v1 tamamlanır; Azure\'a özgü /anthropic yolu dokunulmaz', () => {
    expect(completeAnthropicEndpoint('anthropic', 'https://api.anthropic.com')).toBe('https://api.anthropic.com/v1/messages');
    expect(completeAnthropicEndpoint('anthropic', 'https://api.anthropic.com/v1')).toBe('https://api.anthropic.com/v1/messages');
    expect(completeAnthropicEndpoint('anthropic', 'https://gw.example.test/anthropic')).toBe('https://gw.example.test/anthropic');
  });

  it('Foundry dışı vekil (LiteLLM): /anthropic geçiş yolu ASLA eklenmez; kök ve /v1 yalnızca /v1/messages olur', () => {
    const gw = 'https://litellm.kurum.example.test';
    expect(completeAnthropicEndpoint('azure-claude', gw)).toBe(`${gw}/v1/messages`);
    expect(completeAnthropicEndpoint('azure-claude', `${gw}/v1`)).toBe(`${gw}/v1/messages`);
    expect(completeAnthropicEndpoint('azure-claude', `${gw}/v1/messages`)).toBe(`${gw}/v1/messages`);
    // Başka bir Azure/benzer alan adı Foundry sayılmaz (yalnızca *.services.ai.azure.com)
    expect(completeAnthropicEndpoint('azure-claude', 'https://kurum.azure.com')).toBe('https://kurum.azure.com/v1/messages');
    expect(completeAnthropicEndpoint('azure-claude', 'https://evilservices.ai.azure.com.example.test')).toBe(
      'https://evilservices.ai.azure.com.example.test/v1/messages',
    );
    // Kullanıcı bilerek geçiş yolunu yazdıysa dokunulmaz
    expect(completeAnthropicEndpoint('azure-claude', `${gw}/anthropic`)).toBe(`${gw}/anthropic`);
    expect(completeAnthropicEndpoint('azure-claude', `${gw}/anthropic/v1/messages`)).toBe(`${gw}/anthropic/v1/messages`);
  });

  it('fabrika üzerinden: yalnızca kaynak adresi girilse de istek tam yola gider', async () => {
    const urls: string[] = [];
    const f: FetchLike = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: 'OK' }] }), { status: 200 });
    };
    await testLlmConnection(createLlmProvider({ providerId: 'azure-claude', endpoint: FOUNDRY, model: 'qa-claude', apiKey: FAKE_KEY, fetchImpl: f }));
    expect(urls[0]).toBe(FULL);
  });
});
