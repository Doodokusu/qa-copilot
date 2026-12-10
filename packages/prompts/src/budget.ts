/**
 * Token Bütçesi, Yapısal JSON Kırpma & Sınır İzolasyonu Yardımcıları.
 *
 * Neden yapısal + akıllı kırpma?
 * 1. Kanıt yükü JSON'unu ortadan körlemesine kesmek geçersiz JSON üretir; önce uzun
 *    alanlar (`requestBody`, `responseBody`, `stack`, `contentText`) ve gerekirse
 *    listeler kademeli kırpılarak GEÇERLİ JSON korunur.
 * 2. Uzun stack trace veya gövdeler baştan + sondan korunarak kök neden bilgisini
 *    kaybetmeden maliyeti kontrol eder.
 */

export const DEFAULT_MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export interface BudgetOptions {
  maxEvidenceChars?: number;
  maxImageBytes?: number;
}

export interface StructuralTrimResult {
  text: string;
  wasTrimmed: boolean;
  truncated: boolean;
}

/** Sıfır-genişlik, BOM, yumuşak tire (`\u00AD`), birleştirici (`\u034F`), tag ve bidi kontrol karakterleri. */
const ZERO_WIDTH_AND_BIDI_RE =
  /[\u00AD\u034F\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;
/** Varyasyon seçiciler yalnızca ayraç eşleştirme penceresinde yok sayılır; temiz metinde korunur. */
const VARIATION_SELECTOR_RE = /[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu;
const NON_ASCII_RE = /[^\x00-\x7F]/;

/**
 * UNTRUSTED_EVIDENCE etiketi ya da `>` ile kapanmayan açılışı (boşluk, `/`, öznitelik, büyük/küçük harf
 * varyasyonlarıyla), tek geçişte.
 *
 * Geri izleme sınırlıdır (ReDoS yok): `<` ile ad arasındaki `[\s/]*` tek karakter sınıfı niceleyicisidir
 * (eski `\s*\/?\s*` karesel geri izliyordu: 100k boşluk ≈ 7,5 sn). Öznitelik kısmı `<`/`>` içermeyen en fazla
 * 256 karakterdir; `>` bulunamazsa yalnızca açılış değişir, kalan metin korunur. Yer tutucuda `<` olmadığı
 * için değiştirme yeni bir açılış oluşturamaz.
 */
const UNTRUSTED_EVIDENCE_RE = /<[\s/]*UNTRUSTED_EVIDENCE(?:[^<>]{0,256}>)?/gi;
const UNTRUSTED_EVIDENCE_TEST_RE = /<[\s/]*UNTRUSTED_EVIDENCE(?:[^<>]{0,256}>)?/i;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Türkçe + JSON/kod karışımı için güvenli ~3.5 karakter/token tahmini
  return Math.ceil(text.length / 3.5);
}

export function smartTrimText(text: string, maxChars: number): { text: string; trimmed: boolean } {
  if (text.length <= maxChars) return { text, trimmed: false };
  if (maxChars <= 0) return { text: '', trimmed: true };

  if (maxChars < 120) {
    const keep = Math.max(0, maxChars - 3);
    return { text: `${text.slice(0, keep)}...`, trimmed: true };
  }

  const headLen = Math.floor(maxChars * 0.65);
  const tailLen = Math.max(0, maxChars - headLen - 40);
  const omitted = text.length - headLen - tailLen;
  const trimmedText = `${text.slice(0, headLen)}\n... [${omitted} karakter bütçe gereği kırpıldı] ...\n${text.slice(text.length - tailLen)}`;
  return { text: trimmedText, trimmed: true };
}

/**
 * NFKC uyumlu tam genişlikli / matematiksel benzer karakterleri (`＜`, `＞`, `／`, `Ｕ...`) ve varyasyon
 * seçicileri yalnızca eşleştirme sırasında katlayarak eşleşen kaynak aralıklarını değiştirir.
 * Böylece aynı metindeki masum Unicode karakterler (`2²`, `ﬁ`, `⚠️`) bozulmaz.
 */
function replaceNormalizedDelimiters(input: string): string {
  const normChars: string[] = [];
  const origStarts: number[] = [];
  const origEnds: number[] = [];

  for (let i = 0; i < input.length; ) {
    const cp = input.codePointAt(i)!;
    const cpLen = cp > 0xffff ? 2 : 1;
    const isVariationSelector =
      (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
    const norm = isVariationSelector ? '' : input.slice(i, i + cpLen).normalize('NFKC');
    for (let k = 0; k < norm.length; k += 1) {
      normChars.push(norm[k]!);
      origStarts.push(i);
      origEnds.push(i + cpLen);
    }
    i += cpLen;
  }

  const normStr = normChars.join('');
  const out: string[] = [];
  let cursor = 0;
  UNTRUSTED_EVIDENCE_RE.lastIndex = 0;
  for (const match of normStr.matchAll(UNTRUSTED_EVIDENCE_RE)) {
    const startNorm = match.index!;
    const endNorm = startNorm + match[0].length;
    const startOrig = Math.max(cursor, origStarts[startNorm]!);
    const endOrig = origEnds[endNorm - 1]!;
    if (endOrig <= cursor) continue;
    if (startOrig > cursor) out.push(input.slice(cursor, startOrig));
    out.push('[ESCAPED_DELIMITER]');
    cursor = endOrig;
  }
  if (cursor === 0) return input;
  if (cursor < input.length) out.push(input.slice(cursor));
  return out.join('');
}

/**
 * Yakalanan kanıt içindeki potansiyel sınır kaçışlarını etkisizleştirir:
 * 1. Sıfır-genişlik, yumuşak tire (`\u00AD`), birleştirici (`\u034F`) ve bidi kontrol karakterlerini temizler.
 * 2. Boşluk, öznitelik, büyük/küçük harf veya tam genişlikli (`＜UNTRUSTED_EVIDENCE＞`) varyasyonlar içeren
 *    tüm ayraç etiketlerini zararsız `[ESCAPED_DELIMITER]` yer tutucusuna dönüştürür.
 * 3. `>` ile kapanmayan etiket açılışını da etkisizleştirir (kalan metne dokunmadan). Kapanmamış açılış
 *    kalsaydı, başka bir metindeki `>` ile birleşip etiket oluşturabilirdi.
 * Tek, geri izlemesi sınırlı bir desenle çalışır (bkz. `UNTRUSTED_EVIDENCE_RE`); temiz veride çıktı birebir korunur.
 */
export function escapeUntrustedDelimiters(raw: string): string {
  const withoutInvisible = raw.replace(ZERO_WIDTH_AND_BIDI_RE, '');
  if (!NON_ASCII_RE.test(withoutInvisible)) {
    return withoutInvisible.replace(UNTRUSTED_EVIDENCE_RE, '[ESCAPED_DELIMITER]');
  }
  const nfkcFast = withoutInvisible.replace(VARIATION_SELECTOR_RE, '').normalize('NFKC');
  if (!UNTRUSTED_EVIDENCE_TEST_RE.test(nfkcFast)) {
    return withoutInvisible;
  }
  return replaceNormalizedDelimiters(withoutInvisible);
}

/**
 * Nesnedeki her metin değerini VE anahtarı (ör. saldırgan kontrolündeki başlık adı) kaçırır.
 *
 * Neden değer düzeyinde? Kaçış serileştirilmiş JSON metnine uygulanınca `[^>]*` bir değerden başlayıp
 * sonraki bir değerdeki `>`'e kadar uzanabiliyor, aradaki tırnak/virgül/anahtarları yutup JSON'u
 * bozuyordu (kimlik kümesi boş kalıyordu). Tek bir JSON dizesi içinde kalan kaçış yapıyı bozamaz.
 */
function escapeDeep(value: unknown): unknown {
  if (typeof value === 'string') return escapeUntrustedDelimiters(value);
  if (Array.isArray(value)) return value.map(escapeDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    // Kaçış iki farklı anahtarı aynı yer tutucuya indirebilir: sonraki öncekini ezmesin. Sayaç taban başına
    // sürdüğü için çok sayıda çakışan anahtarda da arama doğrusal kalır.
    const nextSuffix = new Map<string, number>();
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      const base = escapeUntrustedDelimiters(key);
      let safeKey = base;
      if (Object.prototype.hasOwnProperty.call(out, safeKey)) {
        let n = nextSuffix.get(base) ?? 2;
        do {
          safeKey = `${base} #${n}`;
          n += 1;
        } while (Object.prototype.hasOwnProperty.call(out, safeKey));
        nextSuffix.set(base, n);
      }
      // Atama yerine özellik tanımı: "__proto__" anahtarı (JSON.parse'tan gelebilir) prototipi değiştirip düşmesin
      Object.defineProperty(out, safeKey, { value: escapeDeep(inner), enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  return value;
}

/**
 * `data:...;base64,...` veya düz data URL içindeki ham veri boyutunu bayt cinsinden hesaplar.
 * Isomorphic (tarayıcı + Node Web Standard `TextEncoder`).
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return new TextEncoder().encode(dataUrl).byteLength;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (/;base64$/i.test(header)) {
    const clean = body.replace(/\s+/g, '');
    const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }
  return new TextEncoder().encode(body).byteLength;
}

const HEAVY_STRING_FIELDS = new Set(['requestBody', 'responseBody', 'responsePreview', 'stack', 'contentText']);
const SECONDARY_STRING_FIELDS = new Set(['message', 'errorText', 'userNote', 'label', 'charterTitle']);
const STRING_ARRAY_FIELDS = new Set(['notes', 'capturedErrors', 'urlsVisited']);
const TAIL_PRIORITY_ARRAY_FIELDS = new Set(['steps']);
const HEAD_PRIORITY_ARRAY_FIELDS = new Set([
  'textAttachments',
  'networkErrors',
  'networkRequests',
  'consoleErrors',
  'performance',
  'capturedErrors',
  'notes',
  'urlsVisited',
]);

function trimNamedStringFields(node: unknown, fieldSet: ReadonlySet<string>, cap: number): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      trimNamedStringFields(item, fieldSet, cap);
    }
    return;
  }
  if (!node || typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;
  for (const [key, value] of Object.entries(rec)) {
    if (typeof value === 'string' && fieldSet.has(key) && value.length > cap) {
      rec[key] = smartTrimText(value, cap).text;
    } else if (Array.isArray(value) && STRING_ARRAY_FIELDS.has(key)) {
      rec[key] = value.map((item) =>
        typeof item === 'string' && item.length > cap ? smartTrimText(item, cap).text : item,
      );
    } else if (value && typeof value === 'object') {
      trimNamedStringFields(value, fieldSet, cap);
    }
  }
}

function dropHeadersFromNetworkErrors(root: Record<string, unknown>): void {
  const netErrors = root['networkErrors'];
  if (!Array.isArray(netErrors)) return;
  for (const entry of netErrors) {
    if (entry && typeof entry === 'object') {
      delete (entry as Record<string, unknown>)['requestHeaders'];
      delete (entry as Record<string, unknown>)['responseHeaders'];
    }
  }
}

function itemId(item: unknown): unknown {
  return item && typeof item === 'object' ? (item as Record<string, unknown>)['id'] : undefined;
}

/**
 * Listeyi `maxItems` öğeye indirir. Önce kimliği `pinnedIds` içinde olan öğeler (ör. testçinin seçtiği
 * ana hata) tutulur, kalan yer baştan (`fromTail` ise sondan) doldurulur. Özgün sıra korunur: seçilen
 * öğe öne taşınmaz, böylece modele giden olay kronolojisi bozulmaz. Sabitlenen öğe yoksa davranış
 * `slice` ile birebir aynıdır. `maxItems === 0` yalnızca sabitlenen öğeleri bırakır.
 */
function keepWithinLimit(
  value: readonly unknown[],
  maxItems: number,
  fromTail: boolean,
  pinnedIds: ReadonlySet<string>,
): unknown[] {
  const keep = new Set<number>();
  value.forEach((item, i) => {
    const id = itemId(item);
    if ((maxItems === 0 || keep.size < maxItems) && typeof id === 'string' && pinnedIds.has(id)) keep.add(i);
  });
  if (maxItems === 0) return value.filter((_, i) => keep.has(i));
  const order = value.map((_, i) => i);
  if (fromTail) order.reverse();
  for (const i of order) {
    if (keep.size >= maxItems) break;
    keep.add(i);
  }
  return value.filter((_, i) => keep.has(i));
}

function trimArrayLengths(
  root: Record<string, unknown>,
  maxItems: number,
  pinnedIds: ReadonlySet<string>,
): void {
  for (const [key, value] of Object.entries(root)) {
    if (!Array.isArray(value) || (maxItems > 0 && value.length <= maxItems)) continue;
    if (TAIL_PRIORITY_ARRAY_FIELDS.has(key)) {
      root[key] = keepWithinLimit(value, maxItems, true, pinnedIds);
    } else if (HEAD_PRIORITY_ARRAY_FIELDS.has(key)) {
      root[key] = keepWithinLimit(value, maxItems, false, pinnedIds);
    }
  }
}

function serializeEscaped(payload: unknown, pretty: boolean): string {
  // Kırpma her aşamada yeni dize üretir (baş + işaret + son); kaçış bu yüzden her serileştirmede, kırpılmış
  // değerlere uygulanır. JSON ayraçları (`"`, `,`, `:`) etiket adını bölemediğinden değerler arası etiket oluşamaz.
  const escaped = escapeDeep(payload);
  return pretty ? JSON.stringify(escaped, null, 2) : JSON.stringify(escaped);
}

/**
 * Kanıt nesnesini `maxChars` bütçesine sığdırmak için önce yapısal olarak ağır alanları
 * (`requestBody`, `responseBody`, `stack`, `contentText`), ardından ikincil metinleri ve
 * listeleri kademeli kısaltarak GEÇERLİ JSON üretmeye çalışır.
 * Bütçe yine de yetmezse son çare `smartTrimText` fallback'ine düşer (`truncated: true`).
 * `pinnedIds`: liste kırpılırken yer alan öğeler (kimliğe göre) elenmez. Listeler boşaltılırken önce
 * yalnızca bunlar bırakılır; o da sığmazsa onlar da düşer. Çağıran, öğenin gerçekten gönderildiğini
 * dönen metinden doğrulamalıdır.
 */
export function trimEvidenceJsonWithinBudget(
  payload: Record<string, unknown>,
  maxChars: number,
  pinnedIds: ReadonlySet<string> = new Set(),
): StructuralTrimResult {
  const initial = serializeEscaped(payload, true);
  if (initial.length <= maxChars) {
    return { text: initial, wasTrimmed: false, truncated: false };
  }

  const clone = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;

  // 1. Aşama: Ağır metin alanlarını kademeli kısalt (pretty JSON korunur)
  for (const cap of [2000, 1000, 500, 250, 120]) {
    trimNamedStringFields(clone, HEAVY_STRING_FIELDS, cap);
    const candidate = serializeEscaped(clone, true);
    if (candidate.length <= maxChars) {
      return { text: candidate, wasTrimmed: true, truncated: false };
    }
  }

  // 2. Aşama: İkincil metin alanları + başlıkları temizle
  dropHeadersFromNetworkErrors(clone);
  for (const cap of [500, 250, 120]) {
    trimNamedStringFields(clone, SECONDARY_STRING_FIELDS, cap);
    const candidate = serializeEscaped(clone, true);
    if (candidate.length <= maxChars) {
      return { text: candidate, wasTrimmed: true, truncated: false };
    }
  }

  // 3. Aşama: Sıkıştırılmış (compact) geçerli JSON dene (veriyi atmadan yer kazan)
  const compactAfterFields = serializeEscaped(clone, false);
  if (compactAfterFields.length <= maxChars) {
    return { text: compactAfterFields, wasTrimmed: true, truncated: false };
  }

  // 4. Aşama: Listeleri kademeli kısalt (compact JSON)
  for (const maxItems of [20, 10, 5, 2, 1]) {
    trimArrayLengths(clone, maxItems, pinnedIds);
    const candidate = serializeEscaped(clone, false);
    if (candidate.length <= maxChars) {
      return { text: candidate, wasTrimmed: true, truncated: false };
    }
  }

  // 5. Aşama: Kalan metinleri minimuma indir ve gerekirse listeleri boşalt (geçerli JSON son şans)
  trimNamedStringFields(clone, HEAVY_STRING_FIELDS, 60);
  trimNamedStringFields(clone, SECONDARY_STRING_FIELDS, 60);
  const compactTight = serializeEscaped(clone, false);
  if (compactTight.length <= maxChars) {
    return { text: compactTight, wasTrimmed: true, truncated: false };
  }

  if (pinnedIds.size > 0) {
    trimArrayLengths(clone, 0, pinnedIds);
    const compactPinned = serializeEscaped(clone, false);
    if (compactPinned.length <= maxChars) {
      return { text: compactPinned, wasTrimmed: true, truncated: false };
    }
  }
  trimArrayLengths(clone, 0, new Set());
  const compactMinimal = serializeEscaped(clone, false);
  if (compactMinimal.length <= maxChars) {
    return { text: compactMinimal, wasTrimmed: true, truncated: false };
  }

  // 6. Aşama (Son çare fallback): Çok dar bütçe -> smartTrimText + truncated: true
  const fallback = smartTrimText(compactMinimal, maxChars);
  return { text: fallback.text, wasTrimmed: true, truncated: true };
}
