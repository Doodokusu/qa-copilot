/**
 * Claude model kimliği yorumlama: istek gövdesine hangi alanların girebileceğine karar verir. Kimlik, Anthropic
 * (`claude-sonnet-5-5`), Bedrock (`global.anthropic.claude-sonnet-5-5`) ya da OpenRouter (`anthropic/claude-sonnet-5.5`)
 * biçiminde olabilir. Kurumun özel dağıtım adı (ör. `qa-claude`) tanınmaz: o durumda eski, güvenli davranış sürer.
 */
interface ClaudeModelVersion {
  family: 'opus' | 'sonnet' | 'haiku' | 'fable' | 'mythos';
  major: number;
  minor: number;
}

function parseClaudeModel(model: string): ClaudeModelVersion | null {
  const m = /claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:[-.](\d{1,2}))?(?!\d)/i.exec(model);
  if (!m) return null;
  return {
    family: m[1]!.toLowerCase() as ClaudeModelVersion['family'],
    major: Number(m[2]),
    minor: Number(m[3] ?? 0),
  };
}

function atLeast(v: ClaudeModelVersion, major: number, minor: number): boolean {
  return v.major > major || (v.major === major && v.minor >= minor);
}

/**
 * Uyarlanabilir düşünmeli Claude mu (Sonnet/Opus 4.6+, Haiku 5+, Fable, Mythos)? Bu modellerde `max_tokens`
 * düşünme + yanıtı birlikte sınırlar ve `output_config.effort` desteklenir; Sonnet 4.5 / Haiku 4.5 `effort`
 * alanını reddeder.
 */
export function isAdaptiveThinkingClaude(model: string): boolean {
  const v = parseClaudeModel(model);
  if (!v) return false;
  if (v.family === 'fable' || v.family === 'mythos') return true;
  if (v.family === 'haiku') return v.major >= 5;
  return atLeast(v, 4, 6);
}

/**
 * Örnekleme ayarlarını (`temperature` / `top_p` / `top_k`) 400 ile reddeden Claude mu? Opus 4.7+ her değeri,
 * Sonnet 5+ ve Haiku 5+ varsayılan dışı değeri reddeder. Sonnet/Opus 4.6 ve öncesi kabul eder.
 */
export function rejectsSamplingParams(model: string): boolean {
  const v = parseClaudeModel(model);
  if (!v) return false;
  if (v.family === 'fable' || v.family === 'mythos') return true;
  if (v.family === 'opus') return atLeast(v, 4, 7);
  return v.major >= 5;
}
