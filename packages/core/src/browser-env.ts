/**
 * Tarayıcı adı + ana sürüm ("Chrome 131", "Edge 131") ve işletim sistemi ("Windows 11", "macOS 15").
 *
 * İzomorfik: global `navigator`a dokunmaz; çağıran navigator benzeri nesneyi verir (eklenti servis çalışanı,
 * web paneli). Kişisel veri değildir; yalnızca hatanın hangi ortamda görüldüğünü söyler.
 *
 * UA dizesi bugün dondurulmuştur: macOS hep `10_15_7`, Windows 10 ile 11 aynı (`Windows NT 10.0`). Kesin sürüm
 * yalnızca istemci ipuçlarından (`userAgentData.getHighEntropyValues`) gelir; yoksa uydurulmaz.
 */
export interface BrowserEnvironmentInput {
  userAgent: string;
  brands?: ReadonlyArray<{ brand: string; version: string }> | undefined;
  platform?: string | undefined;
  platformVersion?: string | undefined;
}

export interface BrowserEnvironment {
  browser?: string;
  os?: string;
}

/** Marka listesinde aranan sıra: daha özgül marka önce (Edge/Opera, Chromium tabanlıdır). */
const BRANDS: ReadonlyArray<[string, string]> = [
  ['Microsoft Edge', 'Edge'],
  ['Opera', 'Opera'],
  ['Google Chrome', 'Chrome'],
];

/** UA'da aranan sıra: Edge ve Opera dizesi "Chrome/" da içerir, Chrome dizesi "Safari/" da içerir. */
const UA_BROWSERS: ReadonlyArray<[RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/\bOPR\/(\d+)/, 'Opera'],
  [/\bFirefox\/(\d+)/, 'Firefox'],
  [/\bChrome\/(\d+)/, 'Chrome'],
  [/\bVersion\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari\//, 'Safari'],
];

function major(version: string | undefined): string | undefined {
  const m = /^(\d+)/.exec(version ?? '');
  return m?.[1];
}

function browserOf(input: BrowserEnvironmentInput): string | undefined {
  for (const [brand, name] of BRANDS) {
    const hit = input.brands?.find((b) => b.brand === brand);
    const v = major(hit?.version);
    if (hit && v) return `${name} ${v}`;
  }
  for (const [re, name] of UA_BROWSERS) {
    const m = re.exec(input.userAgent);
    if (m?.[1]) return `${name} ${m[1]}`;
  }
  return undefined;
}

function osOf(input: BrowserEnvironmentInput): string | undefined {
  const platform = input.platform?.trim();
  const v = Number(major(input.platformVersion));
  const hasVersion = input.platformVersion !== undefined && Number.isFinite(v);
  if (platform === 'Windows') {
    // Microsoft'un kuralı: platformVersion ana sürümü ≥ 13 ise Windows 11, 1–10 arası Windows 10
    if (hasVersion && v >= 13) return 'Windows 11';
    if (hasVersion && v > 0) return 'Windows 10';
    return 'Windows 10/11';
  }
  if (platform === 'macOS') return hasVersion && v > 0 ? `macOS ${v}` : 'macOS';
  if (platform === 'Chrome OS' || platform === 'ChromeOS') return 'ChromeOS';
  if (platform === 'Linux') return 'Linux';
  if (platform === 'Android') return hasVersion && v > 0 ? `Android ${v}` : 'Android';

  const ua = input.userAgent;
  if (/Windows NT 10\.0/.test(ua)) return 'Windows 10/11';
  if (/Windows NT/.test(ua)) return 'Windows';
  if (/\bCrOS\b/.test(ua)) return 'ChromeOS';
  const android = /Android (\d+)/.exec(ua);
  if (android) return `Android ${android[1]}`;
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  // macOS sürümü UA'da dondurulmuştur (10_15_7): gerçek sürüm diye yazılmaz
  if (/Macintosh|Mac OS X/.test(ua)) return 'macOS';
  if (/Linux|X11/.test(ua)) return 'Linux';
  return undefined;
}

export function describeBrowserEnvironment(input: BrowserEnvironmentInput): BrowserEnvironment {
  const browser = browserOf(input);
  const os = osOf(input);
  return { ...(browser ? { browser } : {}), ...(os ? { os } : {}) };
}

/** `navigator`ın bu modülün okuduğu kısmı (servis çalışanında `WorkerNavigator`). */
export interface NavigatorLike {
  userAgent: string;
  userAgentData?: {
    brands?: ReadonlyArray<{ brand: string; version: string }>;
    platform?: string;
    getHighEntropyValues?: (hints: string[]) => Promise<{ platform?: string; platformVersion?: string }>;
  } | undefined;
}

/** İstemci ipuçlarını dener; desteklenmez ya da hata verirse UA'ya düşer. Asla fırlatmaz. */
export async function collectBrowserEnvironment(nav: NavigatorLike | undefined): Promise<BrowserEnvironment> {
  if (!nav) return {};
  const data = nav.userAgentData;
  let platform = data?.platform;
  let platformVersion: string | undefined;
  try {
    const high = await data?.getHighEntropyValues?.(['platformVersion']);
    platform = high?.platform ?? platform;
    platformVersion = high?.platformVersion;
  } catch {
    // ipucu alınamadı: UA ve düşük doğruluklu platform yeter
  }
  return describeBrowserEnvironment({
    userAgent: nav.userAgent ?? '',
    brands: data?.brands,
    platform,
    platformVersion,
  });
}
