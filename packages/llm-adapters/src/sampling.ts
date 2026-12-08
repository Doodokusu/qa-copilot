import { rejectsSamplingParams } from './claude-models.js';

/** JSON taslak üretiminde tutarlılık için kullanılan düşük örnekleme sıcaklığı (destekleyen modellerde). */
export const DEFAULT_TEMPERATURE = 0.1;

const MAX_ERROR_BODY_CHARS = 4000;

/**
 * OpenAI akıl yürütme modeli mi (GPT-5 ve sonrası, o1/o3/o4…)? Bu modeller `temperature` için yalnızca
 * varsayılanı (1) kabul eder; 0.1 gönderilirse 400 döner. Kimlik `openai/gpt-5` (OpenRouter), `gpt-5.1`,
 * `o4-mini` ya da adında model geçen bir Azure dağıtımı (`qa-gpt-5-mini`) olabilir. Model adı başka bir
 * harf/rakamın parçası olduğunda (`gpt-4o`, `gpt-4o1`, `pro3`) sayılmaz.
 */
export function isOpenAiReasoningModel(model: string): boolean {
  const id = model.toLowerCase();
  // Tek haneli ana sürüm: Azure GPT-3.5'i `gpt-35-turbo` diye adlandırır (35. sürüm değil).
  if (/(?:^|[^a-z0-9])gpt-[5-9](?![0-9])/.test(id)) return true;
  return /(?:^|[^a-z0-9])o[1-9]\d*(?![a-z0-9])/.test(id);
}

/** `temperature` gönderilmemesi gereken model mi? Göndermemek her zaman güvenlidir (sağlayıcı varsayılanı). */
export function omitsTemperature(model: string): boolean {
  return rejectsSamplingParams(model) || isOpenAiReasoningModel(model);
}

/**
 * Yanıt, `temperature` değerinin bu modelde desteklenmediğini söyleyen bir 400 mü? Azure'da dağıtım adı kurumca
 * verilir (`qa-prod`) ve modeli ele vermez; bu durumda adaptör bir kez sıcaklıksız yeniden dener.
 * Gövde klondan okunur: yanıt dönerse çağıran gövdeyi yine okuyabilir.
 */
export async function isUnsupportedTemperatureResponse(res: Response): Promise<boolean> {
  if (res.status !== 400) return false;
  try {
    const text = (await res.clone().text()).slice(0, MAX_ERROR_BODY_CHARS);
    return /temperature/i.test(text) && /unsupported|not supported|does not support|only the default/i.test(text);
  } catch {
    return false;
  }
}

/**
 * Sıcaklıklı isteği gönderir; sunucu sıcaklığı bu model için reddederse aynı isteği bir kez sıcaklıksız yollar.
 * Başka her 400 ya da hata olduğu gibi döner (tekrar yok).
 */
export async function sendWithTemperatureFallback(
  send: (withTemperature: boolean) => Promise<Response>,
  withTemperature: boolean,
): Promise<Response> {
  const res = await send(withTemperature);
  if (!withTemperature || !(await isUnsupportedTemperatureResponse(res))) return res;
  return send(false);
}
