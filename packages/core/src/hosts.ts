/**
 * Oturumda hata veren servislerin (alan adı[:port]) sayımı. Saf ve JSON uyumludur
 * (chrome.storage.session'a yazılır); düz nesne yerine dizi kullanılır ki `__proto__` gibi
 * alan adları anahtar çakışması üretmesin.
 */
export interface HostCount {
  host: string;
  count: number;
}

/** Bir oturumda en fazla bu kadar farklı servis sayılır (bellek ve depolama sınırı). */
export const MAX_COUNTED_HOSTS = 30;

/** URL'nin `host[:port]` değeri (küçük harf); ayrıştırılamıyorsa veya alan adı yoksa null. */
export function hostFromUrl(url: string): string | null {
  try {
    const host = new URL(url).host.toLowerCase();
    return host.length > 0 ? host : null;
  } catch {
    return null;
  }
}

/** Yeni bir hata isteğini sayıma ekler; girdiyi değiştirmez. Liste doluysa yeni servis yok sayılır. */
export function bumpHostCount(hosts: readonly HostCount[], url: string, max: number = MAX_COUNTED_HOSTS): HostCount[] {
  const host = hostFromUrl(url);
  if (!host) return [...hosts];
  const idx = hosts.findIndex((h) => h.host === host);
  if (idx === -1) return hosts.length >= max ? [...hosts] : [...hosts, { host, count: 1 }];
  return hosts.map((h, i) => (i === idx ? { host: h.host, count: h.count + 1 } : h));
}

/** En çok hata veren servisler (eşitlikte alfabetik), panele gidecek kadarıyla sınırlı. */
export function topHosts(hosts: readonly HostCount[], limit = 8): HostCount[] {
  return [...hosts].sort((a, b) => b.count - a.count || a.host.localeCompare(b.host)).slice(0, limit);
}
