import {
  MAX_PERFORMANCE_ITEMS,
  buildPerformanceEvidence,
  parseCurl,
  parseHar,
  parseLogcat,
  type ConsoleError,
  type EvidenceBundle,
  type HarLimits,
  type HarSourceEnvironment,
  type NetworkError,
  type NetworkRequest,
  type NoiseFilterOptions,
  type PerformanceEvidence,
  type PerformanceThresholds,
} from '@qa-copilot/core';

type EvidenceFile = EvidenceBundle['files'][number];

/**
 * Okunacak metin dosyasının (HAR/log/cURL) üst boyutu. Ölçüm: 77 MB HAR ≈ 75 ms'de ayrışıyor (CPU sorun değil);
 * asıl risk sınırsız okumada bellektir (düz dosya bir kez dizeye, sonra kırpılmış kopyalara çevrilir).
 */
export const MAX_TEXT_INGEST_BYTES = 100 * 1024 * 1024;

/** Pakete giren ham dosya metni üst sınırı; gerçek boyut `sizeBytes`'ta korunur. */
const MAX_FILE_TEXT_CHARS = 200_000;
const MAX_HAR_NETWORK_REQUESTS = 50;

export interface IngestOptions {
  /** team-config.capture: ignoredDomains / ignoredExtensions */
  noise?: NoiseFilterOptions;
  harLimits?: HarLimits;
  /** team-config.capture.performance: HAR'daki yavaş isteklerin eşiği. */
  performanceThresholds?: PerformanceThresholds | undefined;
}

export interface IngestResult {
  networkErrors: NetworkError[];
  networkRequests?: NetworkRequest[];
  consoleErrors: ConsoleError[];
  files: EvidenceFile[];
  noiseFilteredCount: number;
  /** İçe aktarılan kaydın kendi kaynak ortamı (yalnızca HAR); boş paket bu ortamla kurulur. */
  environment?: HarSourceEnvironment;
  /** HAR'daki eşiği aşan istekler (web panelinde canlı ölçüm yok; yalnızca yavaş istekler). */
  performance?: PerformanceEvidence;
  /** Kullanıcıya gösterilecek tek satırlık sonuç. */
  notice: string;
  level: 'ok' | 'warn';
}

let idCounter = 0;
/** Aynı milisaniyede bile çakışmayan kimlik (Date.now() tek başına çakışırdı). */
export function newEvidenceId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : `${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${rand}`;
}

function capFileText(text: string): string {
  return text.length <= MAX_FILE_TEXT_CHARS
    ? text
    : `${text.slice(0, MAX_FILE_TEXT_CHARS)}\n…[kırpıldı: ${text.length - MAX_FILE_TEXT_CHARS} karakter]`;
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Yüklenen dosya veya yapıştırılan metni (cURL, HAR, Logcat/iOS log, düz metin) sınıflandırıp ayrıştırır.
 * Saf fonksiyondur: state'e dokunmaz; sonuç bileşende pakete birleştirilir. Ayrıştırma hataları
 * sessizce yutulmaz; neden `notice` içinde bildirilir ve içerik düz metin kanıtı olarak eklenir.
 */
export function ingestEvidenceText(
  text: string,
  filename: string,
  sizeBytes: number,
  options: IngestOptions = {},
): IngestResult {
  const trimmed = text.trim();
  const empty: IngestResult = {
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
    notice: '',
    level: 'ok',
  };
  if (!trimmed) return { ...empty, notice: `${filename || 'İçerik'} boş; eklenmedi`, level: 'warn' };

  const asFile = (kind: EvidenceFile['kind'], name: string, mimeType: string): EvidenceFile => ({
    id: newEvidenceId('file'),
    name: filename || name,
    mimeType,
    sizeBytes,
    kind,
    contentText: capFileText(trimmed),
  });
  const failures: string[] = [];
  let harFailed = false;

  if (/^curl\s/i.test(trimmed)) {
    try {
      const parsed = parseCurl(trimmed);
      const warn = parsed.warnings?.join('; ');
      return {
        ...empty,
        networkErrors: [
          {
            id: newEvidenceId('curl'),
            timestamp: new Date().toTimeString().slice(0, 8),
            method: parsed.method,
            url: parsed.url,
            // Yanıt bilinmiyor: 500 uydurmak yerine 0 + açıklama (gerçek durumu kullanıcı düzeltir)
            status: 0,
            errorText: 'cURL isteği: yanıt bilinmiyor',
            requestHeaders: parsed.headers,
            ...(parsed.body ? { requestBody: parsed.body } : {}),
          },
        ],
        files: [asFile('curl', 'request.curl', 'text/plain')],
        notice: warn ? `cURL ayrıştırıldı; ${warn}` : 'cURL isteği ayrıştırıldı',
        level: warn ? 'warn' : 'ok',
      };
    } catch (err) {
      failures.push(`cURL ayrıştırılamadı: ${reason(err)}`);
    }
  }

  if (filename.toLowerCase().endsWith('.har') || trimmed.includes('"entries"')) {
    try {
      const har = parseHar(trimmed, options.noise ?? {}, {
        maxSuccessfulRequests: MAX_HAR_NETWORK_REQUESTS,
        ...options.harLimits,
      });
      const extras = [
        har.truncatedErrors > 0 ? `${har.truncatedErrors} hata sınır nedeniyle alınmadı` : '',
        har.skippedEntries > 0 ? `${har.skippedEntries} bozuk girdi atlandı` : '',
      ].filter(Boolean);
      const performance = buildPerformanceEvidence({
        pages: [],
        steps: [],
        requests: har.requestTimings,
        thresholds: options.performanceThresholds,
      });
      const counts = [`${har.errors.length} hata`, `${har.filteredCount} normal istek elendi`, ...extras];
      if (performance?.slowRequests.length) counts.push(`${performance.slowRequests.length} yavaş istek`);
      if (har.networkRequests.length) counts.splice(1, 0, `${har.networkRequests.length} istek`);
      return {
        ...empty,
        networkErrors: har.errors,
        ...(har.networkRequests.length ? { networkRequests: har.networkRequests } : {}),
        ...(performance ? { performance } : {}),
        environment: har.sourceEnvironment,
        noiseFilteredCount: har.filteredCount,
        files: [{
          ...asFile('har', 'trace.har', 'application/json'),
          ...(har.networkRequests.length ? { requiresExplicitSelection: true } : {}),
        }],
        notice: `HAR ayrıştırıldı (${counts.join(', ')})`,
        level: extras.length > 0 ? 'warn' : 'ok',
      };
    } catch (err) {
      harFailed = true;
      failures.push(reason(err));
    }
  }

  const { errors: logErrors, filteredLines } = parseLogcat(trimmed);
  if (logErrors.length > 0) {
    const warnCount = logErrors.filter((e) => e.level === 'warn').length;
    const errorCount = logErrors.length - warnCount;
    const counts = [
      errorCount > 0 ? `${errorCount} hata satırı` : '',
      warnCount > 0 ? `${warnCount} uyarı` : '',
    ].filter(Boolean);
    return {
      ...empty,
      consoleErrors: logErrors,
      noiseFilteredCount: filteredLines,
      files: [asFile('logcat', 'device-log.txt', 'text/plain')],
      notice: `Log ayrıştırıldı (${counts.join(', ')})`,
    };
  }

  return {
    ...empty,
    files: [asFile('text', 'pasted-evidence.txt', 'text/plain')],
    notice:
      failures.length > 0
        ? `${failures.join(' ')} Düz metin olarak eklendi${harFailed ? "; HAR'ı yeniden dışa aktarıp tekrar deneyebilirsin" : ''}.`
        : `${filename || 'Metin kanıtı'} eklendi`,
    level: failures.length > 0 ? 'warn' : 'ok',
  };
}

/** Kanıt kimliği üst uzunluğu (istem tarafındaki `SAFE_EVIDENCE_ID_RE` ile aynı sınır). */
const MAX_EVIDENCE_ID_CHARS = 64;

/** Verilen kimliği tek ad alanında benzersiz hâle getirir; ilk görülene dokunmaz, çakışana `-2`, `-3`… ekler. */
function claimUniqueItem<T extends { id: string }>(
  item: T,
  seen: Set<string>,
  reserved: Set<string>,
): T {
  let id = item.id;
  if (seen.has(id)) {
    for (let n = 2; ; n++) {
      const suffix = `-${n}`;
      id = `${item.id.slice(0, MAX_EVIDENCE_ID_CHARS - suffix.length)}${suffix}`;
      if (!seen.has(id) && !reserved.has(id)) break;
    }
  }
  seen.add(id);
  reserved.add(id);
  return id === item.id ? item : { ...item, id };
}

function allBundleIds(bundle: Pick<EvidenceBundle, 'steps' | 'networkErrors' | 'networkRequests' | 'consoleErrors' | 'files'>): string[] {
  return [bundle.steps, bundle.networkErrors, bundle.networkRequests ?? [], bundle.consoleErrors, bundle.files].flatMap((list) =>
    list.map((item) => item.id),
  );
}

/**
 * Eski oturumdan geri yüklenen bir paketteki yinelenen kanıt kimliklerini (`har-1`, `log-1`) tekilleştirir.
 * Tüm kimlikler zaten tekilse aynı paket referansını döndürür (gereksiz yeniden çizim/kapsam kaybı olmaz).
 */
export function dedupeBundleEvidenceIds(bundle: EvidenceBundle): EvidenceBundle {
  const ids = allBundleIds(bundle);
  const reserved = new Set(ids);
  if (reserved.size === ids.length) return bundle;

  const seen = new Set<string>();
  const claim = <T extends { id: string }>(item: T) => claimUniqueItem(item, seen, reserved);
  return {
    ...bundle,
    steps: bundle.steps.map(claim),
    networkErrors: bundle.networkErrors.map(claim),
    ...(bundle.networkRequests ? { networkRequests: bundle.networkRequests.map(claim) } : {}),
    consoleErrors: bundle.consoleErrors.map(claim),
    files: bundle.files.map(claim),
  };
}

/**
 * İçe aktarılan sonucu pakete ekler; gelen kaydın kimliği pakette (adım, ağ, konsol, dosya; tek ad alanı)
 * zaten varsa ona `-2`, `-3`… eki verilir.
 *
 * Neden? HAR ve cihaz logu kimliği dosya içindeki sıradan üretir (`har-1`, `log-1`); iki dosya art arda
 * eklenince aynı kimlik iki kayda düşer. Ana hata seçimi ve AI referansları kimliğe dayanır; belirsiz
 * kimlik istemde güvenli tarafta kalıp yok sayıldığından testçinin seçimi sessizce kayboluyordu.
 * Pakette zaten duran kayıtların kimliği hiç değişmez: daha önce verilmiş seçim ve referanslar geçerli kalır.
 */
export function mergeIngestResult(base: EvidenceBundle, result: IngestResult): EvidenceBundle {
  const seen = new Set(allBundleIds(base));
  const reserved = new Set([
    ...seen,
    ...[result.networkErrors, result.networkRequests ?? [], result.consoleErrors, result.files].flatMap((list) => list.map((item) => item.id)),
  ]);
  const claim = <T extends { id: string }>(item: T) => claimUniqueItem(item, seen, reserved);
  return {
    ...base,
    networkErrors: [...base.networkErrors, ...result.networkErrors.map(claim)],
    ...(result.networkRequests?.length
      ? { networkRequests: [...(base.networkRequests ?? []), ...result.networkRequests.map(claim)] }
      : {}),
    consoleErrors: [...base.consoleErrors, ...result.consoleErrors.map(claim)],
    files: [...base.files, ...result.files.map(claim)],
    noiseFilteredCount: base.noiseFilteredCount + result.noiseFilteredCount,
    ...(result.performance ? { performance: mergePerformance(base.performance, result.performance) } : {}),
  };
}

/** Canlı ölçüm (sayfa, adım beklemesi, eşik) korunur; HAR'ın yavaş istekleri en yavaştan sırayla eklenir. */
function mergePerformance(base: PerformanceEvidence | undefined, added: PerformanceEvidence): PerformanceEvidence {
  if (!base) return added;
  return {
    ...base,
    slowRequests: [...base.slowRequests, ...added.slowRequests]
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, MAX_PERFORMANCE_ITEMS),
  };
}
