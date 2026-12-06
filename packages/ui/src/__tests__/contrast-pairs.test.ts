import { describe, expect, it } from 'vitest';
import { color, over, ratio, resolveTheme, type RGBA, type Tokens } from './contrast-tokens.js';

/**
 * Normal temada (açık + koyu) beyan edilmiş ön plan / zemin çiftleri (SKILL §1, Temel 2).
 * axe yalnızca METİN kontrastını ölçer; METİN DIŞI göstergeler (WCAG 1.4.11) burada ölçülür.
 * Bu boşluk yüzünden iskelet çizgisi (≈ 1,1:1) "yükleniyor" durumunu tek başına taşıyordu.
 *
 * Yeni bir renk eşleşmesi (metin ya da durum göstergesi) eklenince buraya yazılır.
 * Zemin `~--token` ise yarı saydam token `--bg-surface` üzerine birleştirilir.
 */
type Pair = readonly [fg: string, bg: string, where: string];

const TEXT: Pair[] = [
  ...['--bg-canvas', '--bg-surface', '--bg-subtle', '--bg-hover'].flatMap((bg) => [
    ['--text-primary', bg, 'ana metin'] as const,
    ['--text-secondary', bg, 'açıklama, satır meta'] as const,
  ]),
  ['--text-muted', '--bg-canvas', 'en sönük meta (zemin)'],
  ['--text-muted', '--bg-surface', 'karşılama adım etiketi, bırakma alanı izi'],
  ['--text-muted', '--bg-subtle', 'alt kutuda meta'],
  ['--action-primary-fg', '--action-primary-bg', 'birincil düğme'],
  ['--action-primary-fg', '--action-primary-hover', 'birincil düğme (üzerine gelince)'],
  ['--accent-fg', '--accent', 'vurgu dolgulu etiket'],
  ['--accent-fg', '--accent-hover', 'vurgu dolgulu etiket (üzerine gelince)'],
  ['--accent', '--bg-surface', 'metin bağlantısı'],
  ['--accent', '--bg-canvas', 'metin bağlantısı (zemin)'],
  ['--accent-strong', '~--accent-soft', 'seçili segment, güvenli rozet'],
  ['--status-danger', '--bg-surface', 'hata metni'],
  ['--status-danger', '~--status-danger-soft', 'hata kutusu metni'],
  ['--status-warn', '--bg-surface', 'uyarı metni'],
  ['--status-warn', '~--status-warn-soft', 'uyarı kutusu metni'],
  ['--status-safe', '~--status-safe-soft', 'gizlendi rozeti'],
];

const INDICATOR: Pair[] = [
  ['--accent', '--bg-surface', 'canlı kayıt noktası, geçerli adım'],
  ['--accent', '--border-strong', 'dönen gösterge: yay ile iz halkası'],
  ['--accent', '--bg-surface', 'dönen gösterge: yay ile yüzey'],
  ['--status-danger', '--bg-surface', 'hata düğümü, hata tıkı'],
  ['--switch-off-border', '--bg-surface', 'checkbox ve kapalı switch kenarı'],
  ['--switch-off-border', '--bg-subtle', 'alt kutuda checkbox kenarı'],
  ['--action-primary-bg', '--bg-surface', 'işaretli checkbox, açık switch'],
  ['--switch-off-thumb', '--switch-off-bg', 'kapalı switch topuzu'],
  ['--focus-ring', '--bg-surface', 'klavye odak halkası'],
];

/**
 * Bilgi taşımayan çiftler: eşiğin altında kalmaları bilinçli. Her biri bilgiyi başka neyin taşıdığını söyler.
 * Test, muafiyetin hâlâ gerekli olduğunu da doğrular (eşiği geçen çift buradan çıkarılıp yukarı taşınmalı).
 */
const EXEMPT: (readonly [fg: string, bg: string, why: string])[] = [
  ['--bg-subtle', '--bg-surface', 'İskelet çizgisi: yükleniyor durumunu başlık metni ve .qc-spin taşır (StateView.test.tsx)'],
  ['--border-strong', '--bg-surface', 'Form çerçevesi: alanı etiket ve yer tutucu tanıtır; ≥ 3:1 yüksek kontrast temasında (high-contrast.test.ts)'],
  ['--accent-border', '--bg-surface', 'Süzülen gürültü tıkı: iz şeridi aria-hidden, bilgi sayaçlarda'],
  ['--border-subtle', '--bg-surface', 'Kart ve ayraç çizgisi: bölümleri boşluk ve başlık ayırır'],
];

function measure(t: Tokens, fg: string, bg: string): number {
  const back: RGBA = bg.startsWith('~') ? over(color(t, bg.slice(1)), color(t, '--bg-surface')) : color(t, bg);
  const front = color(t, fg);
  return ratio(front.a < 1 ? over(front, back) : front, back);
}

describe('beyan edilmiş kontrast çiftleri (normal tema)', () => {
  for (const theme of ['light', 'dark'] as const) {
    describe(theme, () => {
      const t = resolveTheme(theme, false);

      it.each(TEXT)('metin %s / %s (%s) ≥ 4,5:1', (fg, bg) => {
        expect(measure(t, fg, bg), `${theme}: ${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
      });

      it.each(INDICATOR)('gösterge %s / %s (%s) ≥ 3:1', (fg, bg) => {
        expect(measure(t, fg, bg), `${theme}: ${fg} / ${bg}`).toBeGreaterThanOrEqual(3);
      });

      it.each(EXEMPT)('muaf %s / %s eşiğin altında ve gerekçeli', (fg, bg, why) => {
        expect(why.length).toBeGreaterThan(20);
        expect(measure(t, fg, bg), `${theme}: ${fg} / ${bg} artık 3:1'i geçiyor; muaf listesinden çıkar`).toBeLessThan(3);
      });
    });
  }
});
