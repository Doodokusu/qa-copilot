/**
 * Gateway (BFF) yanıtını yorumlar: web paneli ve eklenti arka planı aynı kuralı kullanır.
 *
 * Gateway bazı başarısızlıkları HTTP hata koduyla BİRLİKTE yapılandırılmış sonuç olarak döndürür
 * (400: Jira alan hataları = status "failed", 502: belirsiz sonuç = status "unknown"). Bunlar fırlatılmaz,
 * çağırana sonuç olarak verilir; aksi halde kullanıcı alan hatasını/belirsizlik uyarısını göremezdi.
 * Beklenen yapıda olmayan her hata `Error` olarak fırlatılır.
 */
export function interpretGatewayResponse<T>(
  res: { ok: boolean; status: number },
  data: Record<string, unknown>,
  allowStructuredStatuses: readonly number[],
  fallbackMessage: string,
): T {
  const isStructuredResult = allowStructuredStatuses.includes(res.status) && typeof data.status === 'string';
  if (!res.ok && !isStructuredResult) {
    const msg =
      typeof data.error === 'string' && data.error.length > 0
        ? data.error
        : typeof data.errorMessage === 'string' && data.errorMessage.length > 0
          ? data.errorMessage
          : `${fallbackMessage} (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}
