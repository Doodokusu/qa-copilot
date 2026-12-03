import { describe, expect, it } from 'vitest';
import { planInjection } from '../capture-guard.js';

describe('planInjection — gezinme sırasında betik enjeksiyonu zamanlaması', () => {
  it('status=loading: gezinme başlar başlamaz anında (injectImmediately) enjekte edilir', () => {
    expect(planInjection({ status: 'loading' })).toEqual({ inject: true, immediate: true });
  });

  it('status=complete: güvence olarak bir kez daha, normal zamanlamayla enjekte edilir', () => {
    expect(planInjection({ status: 'complete' })).toEqual({ inject: true, immediate: false });
  });

  it('negatif: yalnızca başlık/URL/favicon güncellemesinde enjeksiyon yapılmaz', () => {
    expect(planInjection({ title: 'Yeni başlık' })).toEqual({ inject: false, immediate: false });
    expect(planInjection({ url: 'https://a.test/x' })).toEqual({ inject: false, immediate: false });
    expect(planInjection({})).toEqual({ inject: false, immediate: false });
  });

  it('loading ile birlikte url gelse de anında enjeksiyon planlanır (SPA olmayan gezinme)', () => {
    expect(planInjection({ status: 'loading', url: 'https://a.test/y' })).toEqual({ inject: true, immediate: true });
  });
});
