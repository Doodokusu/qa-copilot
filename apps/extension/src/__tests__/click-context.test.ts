// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { describeClickStep, type ClickTargetInfo } from '../capture-guard.js';
import { collectClickContext } from '../click-context.js';

afterEach(() => {
  document.body.innerHTML = '';
});

function mount(html: string): void {
  document.body.innerHTML = html;
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const T = '[data-t]';

function info(el: HTMLElement, interactive: boolean): ClickTargetInfo {
  return {
    tag: el.tagName.toLowerCase(),
    interactive,
    editable: false,
    ariaLabel: el.getAttribute('aria-label') ?? undefined,
    title: el.getAttribute('title') ?? undefined,
    text: interactive ? el.textContent ?? undefined : undefined,
    id: el.id || undefined,
  };
}
function stepFor(sel: string, opts: Parameters<typeof collectClickContext>[2] = {}): string {
  const raw = $(sel);
  const interactive = raw.closest('button, a[href], [role="button"]') as HTMLElement | null;
  const r = collectClickContext(raw, interactive, opts);
  return describeClickStep(info(r.target, r.interactive), r.ctx);
}

describe('collectClickContext — DOM bağlamı (metin ve değer OKUNMAZ)', () => {
  it('ARIA öneri listesi: aria-controls ile alan etiketi, kardeş sırası', () => {
    mount(`
      <label for="em">E-posta</label>
      <input id="em" aria-controls="sug" />
      <div id="sug" role="listbox">
        <div role="option">eski.kullanici@kurum.test</div>
        <div role="option" id="o2">ikinci.kullanici@kurum.test</div>
        <div role="option">ucuncu@kurum.test</div>
      </div>`);
    const step = stepFor('#o2');
    expect(step).toBe('"E-posta" alanının öneri listesinde 2. seçeneğe tıklandı');
    expect(step).not.toContain('kurum.test');
  });

  it('ARIA olmayan özel liste: yakın zamanda odaklanan alanın etiketi kullanılır; eski odak kullanılmaz', () => {
    mount(`
      <input id="u" placeholder="Kullanıcı adı" />
      <ul class="dropdown"><li style="cursor:pointer"><span data-t>kayitli_kullanici</span></li></ul>`);
    const field = $('#u');
    const now = 1_000_000;
    expect(stepFor(T, { recentField: { el: field, at: now - 2_000 }, now })).toBe(
      '"Kullanıcı adı" alanının listesinde öğeye tıklandı',
    );
    // 10 sn'den eski odak: alan bilgisi eklenmez
    expect(stepFor(T, { recentField: { el: field, at: now - 20_000 }, now })).toBe('Listede öğeye tıklandı');
  });

  it('data-testid sarmalayıcıdan okunur ve çıplak "div" yerine geçer', () => {
    mount(`<div data-testid="saved-login-row" style="cursor:pointer"><div data-t>x</div></div>`);
    expect(stepFor(T)).toBe('"saved-login-row" öğesine tıklandı');
  });

  it('tıklanabilir rolsüz div (cursor:pointer): bölüm adı bağlam olur', () => {
    mount(`<section aria-label="Giriş"><div data-t style="cursor:pointer">metin</div></section>`);
    expect(stepFor(T)).toBe('"Giriş" bölümünde bir div öğesine tıklandı');
  });

  it('tablo hücresi: satır ve sütun sırası, hücre metni okunmaz', () => {
    mount(`<table aria-label="Siparişler"><tbody>
      <tr><td>1</td><td>4111111111111111</td></tr>
      <tr><td>2</td><td id="c">5500000000000004</td></tr></tbody></table>`);
    const step = stepFor('#c');
    expect(step).toBe('"Siparişler" tablosunda 2. satır 2. sütundaki hücreye tıklandı');
    expect(step).not.toContain('5500');
  });

  it('buton/bağlantı davranışı değişmez: etkileşimli atası hedef olur ve metni okunur', () => {
    mount(`<button id="b"><span id="s">Kuponu Uygula</span></button>`);
    expect(stepFor('#s')).toBe('"Kuponu Uygula" öğesine tıklandı');
  });

  it('düzenlenebilir hedefte yapısal tırmanma yapılmaz (alanın kendisi hedef kalır)', () => {
    mount(`<ul><li><input id="i" placeholder="Not" /></li></ul>`);
    const raw = $('#i');
    const r = collectClickContext(raw, null, { editable: true });
    expect(r.target).toBe(raw);
    expect(r.ctx.role).toBeUndefined();
    expect(r.ctx.fieldLabel).toBeUndefined();
  });

  it('hiçbir ipucu yoksa eski çıplak etiket davranışı korunur', () => {
    mount(`<div><p data-t>düz metin</p></div>`);
    expect(stepFor(T)).toBe('"p" öğesine tıklandı');
  });
});
