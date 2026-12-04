import { expect, test, type Page } from '@playwright/test';

/**
 * Yardımcı sınıflar (qc-m-0, qc-mt-0, qc-text-*, …) satır içi stilin yerini aldı. Satır içi stil her bileşen
 * kuralını ezerdi; sınıf ise yalnızca ui.css'te SONDA durduğu ve özgüllüğü yettiği sürece ezer. Bu test, ekranlarda
 * kullanılan her yardımcı sınıfın gerçekten uygulandığını (hesaplanmış stil) ölçer.
 */

async function audit(page: Page): Promise<{ problems: string[]; seen: Record<string, number> }> {
  return page.evaluate((classes) => {
    const problems: string[] = [];
    const seen: Record<string, number> = {};
    const color = (varName: string) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${varName})`;
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    const text1 = color('--text-primary');
    const text2 = color('--text-secondary');
    for (const cls of classes) {
      for (const el of document.querySelectorAll(`.${cls}`)) {
        seen[cls] = (seen[cls] ?? 0) + 1;
        const cs = getComputedStyle(el);
        const bad =
          cls === 'qc-m-0' ? (['Top', 'Right', 'Bottom', 'Left'].every((s) => (cs as never)[`margin${s}`] === '0px') ? null : `margin ${cs.margin}`)
          : cls === 'qc-mt-0' ? (cs.marginTop === '0px' ? null : `margin-top ${cs.marginTop}`)
          : cls === 'qc-minw-0' ? (cs.minWidth === '0px' ? null : `min-width ${cs.minWidth}`)
          : cls === 'qc-fw-600' ? (cs.fontWeight === '600' ? null : `font-weight ${cs.fontWeight}`)
          : cls === 'qc-gap-14' ? (cs.columnGap === '14px' ? null : `gap ${cs.columnGap}`)
          : cls === 'qc-wrap-row' ? (cs.display === 'flex' && cs.flexWrap === 'wrap' && cs.columnGap === '8px' ? null : `flex ${cs.display} ${cs.flexWrap} ${cs.columnGap}`)
          : cls === 'qc-text-1' ? (cs.color === text1 ? null : `color ${cs.color}`)
          : cls === 'qc-text-2' ? (cs.color === text2 ? null : `color ${cs.color}`)
          : null;
        if (bad) problems.push(`${cls} uygulanmadı (${bad}): <${el.tagName.toLowerCase()} class="${el.className}">`);
      }
    }
    return { problems, seen };
  }, ['qc-m-0', 'qc-mt-0', 'qc-minw-0', 'qc-fw-600', 'qc-gap-14', 'qc-wrap-row', 'qc-text-1', 'qc-text-2']);
}

test('yardımcı sınıflar ekranlarda gerçekten uygulanır (bileşen kuralı ezmez)', async ({ page }) => {
  const total: Record<string, number> = {};
  const problems: string[] = [];
  const collect = async () => {
    const r = await audit(page);
    problems.push(...r.problems);
    for (const [k, v] of Object.entries(r.seen)) total[k] = (total[k] ?? 0) + v;
  };

  await page.goto('/');
  await collect();
  await page.getByRole('button', { name: 'Kılavuz' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await collect();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await collect();
  await page.getByRole('button', { name: /Teste Dön|Geri|Yeni Kayıt/ }).first().click().catch(() => undefined);
  await page.goto('/');
  await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
  await collect();
  await page.getByRole('button', { name: /Kontrol Et/ }).first().click();
  await collect();
  await page.getByRole('button', { name: /Bulgu Kaydını Hazırla/ }).click();
  await collect();

  expect(problems).toEqual([]);
  // Boş geçmesin: ekranlarda en az birkaç farklı yardımcı sınıf gerçekten görüldü
  expect(Object.keys(total).length, JSON.stringify(total)).toBeGreaterThanOrEqual(4);
});
