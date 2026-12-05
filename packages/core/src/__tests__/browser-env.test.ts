import { describe, expect, it } from 'vitest';
import { collectBrowserEnvironment, describeBrowserEnvironment } from '../browser-env.js';

const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromeLinux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  chromeOs: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  operaWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
};

describe('describeBrowserEnvironment: tarayıcı adı + ana sürüm ve işletim sistemi', () => {
  it('yalnızca kullanıcı aracısı (UA) ile: tarayıcı ve ana sürüm doğru; Edge Chrome sanılmaz', () => {
    expect(describeBrowserEnvironment({ userAgent: UA.chromeWin })).toEqual({ browser: 'Chrome 131', os: 'Windows 10/11' });
    expect(describeBrowserEnvironment({ userAgent: UA.edgeWin })).toEqual({ browser: 'Edge 131', os: 'Windows 10/11' });
    expect(describeBrowserEnvironment({ userAgent: UA.operaWin }).browser).toBe('Opera 115');
    expect(describeBrowserEnvironment({ userAgent: UA.firefoxMac })).toEqual({ browser: 'Firefox 133', os: 'macOS' });
    expect(describeBrowserEnvironment({ userAgent: UA.safariMac })).toEqual({ browser: 'Safari 18', os: 'macOS' });
  });

  it('UA\'daki dondurulmuş macOS sürümü (10_15_7) gerçek sürüm diye yazılmaz', () => {
    expect(describeBrowserEnvironment({ userAgent: UA.chromeMac })).toEqual({ browser: 'Chrome 131', os: 'macOS' });
  });

  it('Linux ve ChromeOS ayırt edilir', () => {
    expect(describeBrowserEnvironment({ userAgent: UA.chromeLinux }).os).toBe('Linux');
    expect(describeBrowserEnvironment({ userAgent: UA.chromeOs }).os).toBe('ChromeOS');
  });

  it('istemci ipuçları (userAgentData) varsa kesin sürüm: Windows 11 / 10 ve macOS ana sürümü', () => {
    expect(
      describeBrowserEnvironment({ userAgent: UA.chromeWin, platform: 'Windows', platformVersion: '15.0.0' }).os,
    ).toBe('Windows 11');
    expect(
      describeBrowserEnvironment({ userAgent: UA.chromeWin, platform: 'Windows', platformVersion: '10.0.0' }).os,
    ).toBe('Windows 10');
    expect(describeBrowserEnvironment({ userAgent: UA.chromeMac, platform: 'macOS', platformVersion: '15.1.0' }).os).toBe(
      'macOS 15',
    );
  });

  it('marka listesi Edge\'i UA olmadan da tanır; "Not A Brand" ve Chromium yerine asıl marka seçilir', () => {
    expect(
      describeBrowserEnvironment({
        userAgent: '',
        brands: [
          { brand: 'Not_A Brand', version: '8' },
          { brand: 'Chromium', version: '131' },
          { brand: 'Microsoft Edge', version: '131' },
        ],
      }).browser,
    ).toBe('Edge 131');
    expect(
      describeBrowserEnvironment({
        userAgent: '',
        brands: [
          { brand: 'Google Chrome', version: '131' },
          { brand: 'Chromium', version: '131' },
        ],
      }).browser,
    ).toBe('Chrome 131');
  });

  it('tanınmayan girdi uydurulmaz', () => {
    expect(describeBrowserEnvironment({ userAgent: '' })).toEqual({});
    expect(describeBrowserEnvironment({ userAgent: 'curl/8.4.0' })).toEqual({});
  });
});

describe('collectBrowserEnvironment: navigator benzeri nesneden toplar', () => {
  it('yüksek doğruluklu ipuçları okunur', async () => {
    const nav = {
      userAgent: UA.chromeWin,
      userAgentData: {
        brands: [{ brand: 'Google Chrome', version: '131' }],
        platform: 'Windows',
        getHighEntropyValues: async () => ({ platform: 'Windows', platformVersion: '15.0.0' }),
      },
    };
    expect(await collectBrowserEnvironment(nav)).toEqual({ browser: 'Chrome 131', os: 'Windows 11' });
  });

  it('ipuçları yoksa ya da hata verirse UA\'ya düşer, yakalamayı bozmaz', async () => {
    expect(await collectBrowserEnvironment({ userAgent: UA.edgeWin })).toEqual({ browser: 'Edge 131', os: 'Windows 10/11' });
    const failing = {
      userAgent: UA.chromeMac,
      userAgentData: { brands: [], platform: 'macOS', getHighEntropyValues: async () => Promise.reject(new Error('x')) },
    };
    expect(await collectBrowserEnvironment(failing)).toEqual({ browser: 'Chrome 131', os: 'macOS' });
    expect(await collectBrowserEnvironment(undefined)).toEqual({});
  });
});
