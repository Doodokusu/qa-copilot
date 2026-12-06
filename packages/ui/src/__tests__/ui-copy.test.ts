import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Türkçe arayüz metni taraması (`.agents/skills/qa-copilot-tr-copy`, SKILL §1 Temel 1 ve 2).
 * Bileşenlerdeki görünür metin adayları (JSX metni + dize sabitleri) çıkarılır; kod parçaları (sınıf adı, yol,
 * tek tanımlayıcı) ayıklanır. Kural yalnızca ölçülebilir olanı denetler; üslup rehberi beceridedir.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const COMPONENTS = join(SRC, 'components');
const files = [
  ...readdirSync(COMPONENTS).filter((f) => f.endsWith('.tsx')).map((f) => join(COMPONENTS, f)),
  join(SRC, 'AppShell.tsx'),
];

/** Teknik yapılandırma ekranı: sağlayıcı/uç nokta gibi terimler burada meşrudur (AGENTS.md §4.5). */
const SETTINGS_ONLY = new Set(['SettingsView.tsx', 'TrackedServicesCard.tsx']);

/** Akışa sızmaması gereken İngilizce/teknik terimler (biçim adları HAR, cURL, JSON, Markdown, log serbesttir). */
const FLOW_BANNED = /\b(charter|mock|endpoint|payload|blur|preview|draft|offline)\b/i;

export function visibleTexts(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const out: string[] = [];
  const noClass = code.replace(/className=(\{`[^`]*`\}|"[^"]*"|\{'[^']*'\})/g, '');
  for (const m of noClass.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  for (const m of noClass.matchAll(/>([^<>{}]*[A-Za-zÇĞİÖŞÜçğıöşü][^<>{}]*)</g)) {
    const t = m[1]!.replace(/\s+/g, ' ').trim();
    // `>` ile `<` arasına düşen kod (tür parametresi, üçlü ifade) metin değildir
    if (!/[;=]|&&|\|\||\?\s*\(/.test(t)) out.push(t);
  }
  return out.filter((t) => /\s/.test(t) || /\.\.\.|…/.test(t)).filter((t) => !/^(qc-|\.{0,2}\/|@)/.test(t));
}

/** Üç nokta yerine tek karakter "…" (yer tutucu, yükleniyor metni). JS yayılımı (`...x`) metin değildir. */
export const asciiEllipsis = (t: string) => /\.\.\.(?![A-Za-z_$({[])/.test(t);

describe('kuralın kendisi', () => {
  it('üç nokta: metindeki "..." yakalanır, "…" ve kod yayılımı yakalanmaz', () => {
    expect(asciiEllipsis('Yakalanıyor...')).toBe(true);
    expect(asciiEllipsis("curl 'https://...' yapıştır")).toBe(true);
    expect(asciiEllipsis('Yakalanıyor…')).toBe(false);
    expect(asciiEllipsis('{...props}')).toBe(false);
  });

  it('yasak terim: tam kelime eşleşir; Türkçe içinde geçen benzer harfler eşleşmez', () => {
    expect(FLOW_BANNED.test('Oturum hedefi (charter)')).toBe(true);
    expect(FLOW_BANNED.test('Yerel %100 Offline')).toBe(true);
    expect(FLOW_BANNED.test('cURL veya log metni yapıştır')).toBe(false);
    expect(FLOW_BANNED.test('Görselde alan gizle')).toBe(false);
  });

  it('çıkarıcı: sınıf adı ve yorum metin sayılmaz; JSX metni ve yer tutucu sayılır', () => {
    const t = visibleTexts(`// Blur preview notu
      <input className="qc-input qc-mock" placeholder="Seçiniz..." /><span>Oturum hedefi (charter)</span>`);
    expect(t).toContain('Seçiniz...');
    expect(t).toContain('Oturum hedefi (charter)');
    expect(t.join(' ')).not.toMatch(/qc-mock|Blur preview/);
    const code = visibleTexts(`const [m, setM] = useState<'blur' | 'box'>('blur'); const x = a ? <A /> : b && draft ? (<B />) : null;`);
    expect(code.join(' ')).not.toMatch(/useState|draft \?/);
  });
});

describe('arayüz metni taraması (tüm bileşenler)', () => {
  it('"..." yerine "…" kullanılır', () => {
    const bad = files.flatMap((f) => visibleTexts(readFileSync(f, 'utf-8')).filter(asciiEllipsis).map((t) => `${f.split('/').pop()}: ${t}`));
    expect(bad).toEqual([]);
  });

  it('akış ekranlarında teknik/İngilizce terim yok (Ayarlar hariç)', () => {
    const bad = files
      .filter((f) => !SETTINGS_ONLY.has(f.split('/').pop()!))
      .flatMap((f) => visibleTexts(readFileSync(f, 'utf-8')).filter((t) => FLOW_BANNED.test(t)).map((t) => `${f.split('/').pop()}: ${t}`));
    expect(bad).toEqual([]);
  });
});
