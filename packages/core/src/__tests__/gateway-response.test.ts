import { describe, expect, it } from 'vitest';
import { interpretGatewayResponse } from '../gateway-response.js';

const res = (status: number) => ({ ok: status >= 200 && status < 300, status });
const FALLBACK = 'Gateway isteği başarısız';

describe('interpretGatewayResponse — gateway yanıtının yapısal sonuç / hata ayrımı', () => {
  it('pozitif: 2xx yanıt olduğu gibi döner', () => {
    const data = { status: 'created', issueKey: 'PAY-1' };
    expect(interpretGatewayResponse(res(200), data, [], FALLBACK)).toBe(data);
  });

  it('pozitif: izinli durumda (400 alan hatası, 502 belirsiz) yapısal sonuç FIRLATILMADAN döner', () => {
    const failed = { status: 'failed', fieldErrors: { customfield_1: 'zorunlu' } };
    const unknown = { status: 'unknown', errorMessage: 'Bağlantı koptu' };
    expect(interpretGatewayResponse(res(400), failed, [400, 502], FALLBACK)).toBe(failed);
    expect(interpretGatewayResponse(res(502), unknown, [400, 502], FALLBACK)).toBe(unknown);
  });

  it('regresyon: 502 "unknown" sonucu izin verilmemişse hata olarak fırlatılır (eski hata davranışı)', () => {
    expect(() => interpretGatewayResponse(res(502), { status: 'unknown', errorMessage: 'Bağlantı koptu' }, [400], FALLBACK)).toThrow('Bağlantı koptu');
  });

  it('negatif: izinli durum kodu olsa bile `status` metin değilse yapısal sonuç sayılmaz', () => {
    expect(() => interpretGatewayResponse(res(502), { status: 502, error: 'Bad gateway' }, [400, 502], FALLBACK)).toThrow('Bad gateway');
    expect(() => interpretGatewayResponse(res(400), { error: 'Geçersiz istek' }, [400, 502], FALLBACK)).toThrow('Geçersiz istek');
  });

  it('negatif: izin listesinde olmayan durum kodu yapısal gövdeye sahip olsa da hata verir', () => {
    expect(() => interpretGatewayResponse(res(500), { status: 'failed', errorMessage: 'sunucu' }, [400, 502], FALLBACK)).toThrow('sunucu');
    expect(() => interpretGatewayResponse(res(403), { status: 'failed' }, [400, 502], FALLBACK)).toThrow(`${FALLBACK} (HTTP 403)`);
  });

  it('hata mesajı önceliği: error > errorMessage > genel mesaj (HTTP kodlu)', () => {
    expect(() => interpretGatewayResponse(res(403), { error: 'izin yok', errorMessage: 'başka' }, [], FALLBACK)).toThrow('izin yok');
    expect(() => interpretGatewayResponse(res(500), { errorMessage: 'başka' }, [], FALLBACK)).toThrow('başka');
    expect(() => interpretGatewayResponse(res(500), {}, [], FALLBACK)).toThrow(`${FALLBACK} (HTTP 500)`);
  });

  it('negatif: boş metin error/errorMessage yok sayılır, genel mesaja düşer', () => {
    expect(() => interpretGatewayResponse(res(500), { error: '', errorMessage: '' }, [], FALLBACK)).toThrow(`${FALLBACK} (HTTP 500)`);
  });
});
