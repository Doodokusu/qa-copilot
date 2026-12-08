import type { EvidenceBundle } from '@qa-copilot/core';

/**
 * İlk kez kullanan bir testçinin gerçek dosya aramadan tüm 3 adımlı akışı
 * 10 saniyede deneyimleyebilmesi için %100 sentetik örnek vaka.
 * (Gerçek müşteri verisi içermez: kimlik ve kart numaraları sıfırlardan oluşur, gerçek olamaz.
 * TCKN istek gövdesinde `tckn` alan adıyla maskelenir.)
 */
export function createSampleEvidenceBundle(sampleScreenshotDataUrl?: string): EvidenceBundle {
  const syntheticJwt = [
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    'eyJzdWIiOiJ0ZXN0LXVzZXIifQ',
    'syntheticSignatureForLocalDemo12345',
  ].join('.');

  return {
    id: 'sample-checkout-500',
    createdAt: new Date().toISOString(),
    channel: 'web',
    environment: {
      platform: 'web',
      browser: 'Chrome 131',
      os: 'macOS 15',
      viewport: '1440×900',
      url: 'https://shop.test.internal/checkout',
    },
    userNote: 'KAMPANYA50 kuponunu uygulayınca POST /api/cart/coupon 500 döndü; jane.doe@test.internal ile denendi.',
    steps: [
      { id: 's1', timestamp: '14:20:03', action: 'input', label: 'Kupon alanına "KAMPANYA50" girildi' },
      {
        id: 's2',
        timestamp: '14:20:05',
        action: 'sensitive-input-blocked',
        label: 'CVV alanı otomatik engellendi (değer okunmadı)',
        masked: true,
      },
      { id: 's3', timestamp: '14:20:06', action: 'click', label: '"Kuponu Uygula" butonuna tıklandı' },
    ],
    networkErrors: [
      {
        id: 'n1',
        timestamp: '14:20:07',
        method: 'POST',
        url: 'https://shop.test.internal/api/cart/coupon',
        status: 500,
        durationMs: 412,
        requestHeaders: {
          Authorization: `Bearer ${syntheticJwt}`,
          'Content-Type': 'application/json',
        },
        requestBody: JSON.stringify({
          code: 'KAMPANYA50',
          email: 'jane.doe@test.internal',
          tckn: '00000000000',
        }),
        responseBody: JSON.stringify({
          error: 'NullPointerException: discountPolicy',
          traceId: 'tr-991a',
        }),
      },
    ],
    consoleErrors: [
      {
        id: 'c1',
        timestamp: '14:20:07',
        level: 'error',
        message: 'TypeError: Cannot read properties of undefined (reading "finalTotal")',
        source: 'checkout.bundle.js',
        line: 1842,
      },
    ],
    files: sampleScreenshotDataUrl
      ? [
          {
            id: 'f-shot-1',
            name: 'checkout-error-500.png',
            mimeType: 'image/png',
            sizeBytes: 42000,
            kind: 'screenshot',
            dataUrl: sampleScreenshotDataUrl,
            blurredAreasCount: 0,
          },
        ]
      : [],
    noiseFilteredCount: 38,
  };
}

/**
 * Örnek ekran görüntüsünü tamamen tarayıcı içi HTML5 Canvas ile üretir (harici resim bağımlılığı yok).
 */
export function generateSampleScreenshotDataUrl(): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 380;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 760, 380);

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 760, 36);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, 7, 420, 22);
  ctx.fillStyle = '#4b5563';
  ctx.font = '12px monospace';
  ctx.fillText('https://shop.test.internal/checkout', 34, 22);

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#d1d5db';
  ctx.fillRect(24, 56, 420, 168);
  ctx.strokeRect(24, 56, 420, 168);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('Müşteri Özeti (Örnek Ekran)', 40, 86);

  ctx.fillStyle = '#374151';
  ctx.font = '13px sans-serif';
  ctx.fillText('Müşteri: Jane Doe  ·  TCKN: 00000000000', 40, 118);
  ctx.fillText('E-posta: jane.doe@test.internal', 40, 146);
  ctx.fillText('Kart: 0000 0000 0000 0000  ·  Bakiye: 42.850 TL', 40, 174);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(464, 56, 272, 168);
  ctx.strokeRect(464, 56, 272, 168);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('Sepet Toplamı', 482, 86);
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('1.290,00 TL', 482, 128);

  ctx.fillStyle = '#fef2f2';
  ctx.strokeStyle = '#dc2626';
  ctx.fillRect(24, 246, 712, 102);
  ctx.strokeRect(24, 246, 712, 102);
  ctx.fillStyle = '#991b1b';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('Sunucu Hatası (500): Kupon uygulanırken hata oluştu.', 42, 284);
  ctx.font = '12px monospace';
  ctx.fillText('POST /api/cart/coupon -> NullPointerException (traceId: tr-991a)', 42, 314);

  return canvas.toDataURL('image/png');
}
