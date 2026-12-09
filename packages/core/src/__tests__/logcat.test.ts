import { describe, expect, it } from 'vitest';
import { ConsoleErrorSchema } from '../schemas.js';
import { parseLogcat } from '../parsers.js';

const lines = (...l: string[]) => l.join('\n');

describe('parseLogcat — gerçek Android threadtime çıktısı', () => {
  const crash = lines(
    '12-03 14:18:01.100  1024  1024 I ActivityManager: Displayed com.app/.CheckoutActivity',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: FATAL EXCEPTION: main',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: Process: com.app, PID: 1024',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: java.lang.NullPointerException: finalTotal was null',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: \tat com.app.CheckoutViewModel.applyCoupon(CheckoutViewModel.kt:219)',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: \tat android.os.Handler.dispatchMessage(Handler.java:106)',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: Caused by: java.lang.IllegalStateException: coupon cache empty',
    '12-03 14:18:03.450  1024  1055 E AndroidRuntime: \t... 12 more',
    '12-03 14:18:04.000  1024  1024 D Net: Retry scheduled',
  );

  it('pozitif: FATAL EXCEPTION tek hata olur; mesajda istisna özeti, stack satırlarında ön ek yok', () => {
    const { errors, filteredLines } = parseLogcat(crash);
    expect(errors).toHaveLength(1);
    expect(filteredLines).toBe(2); // I ve D satırı
    const e = errors[0]!;
    expect(e.message).toContain('FATAL EXCEPTION: main');
    expect(e.message).toContain('NullPointerException: finalTotal was null');
    expect(e.stack).toContain('CheckoutViewModel.kt:219');
    expect(e.stack).toContain('Caused by: java.lang.IllegalStateException');
    expect(e.stack).not.toContain('AndroidRuntime:'); // ön ek soyulmuş
    expect(e.stack?.split('\n')).toHaveLength(4);
    expect(e.timestamp).toBe('12-03 14:18:03.450');
    expect(ConsoleErrorSchema.safeParse(e).success).toBe(true);
  });

  it('negatif: I/D/V satırı metninde "Error:" veya "Exception:" geçse de hata sayılmaz', () => {
    const { errors, filteredLines } = parseLogcat(
      lines(
        '12-03 14:00:00.000  1  1 I MyApp: Error: none',
        '12-03 14:00:01.000  1  1 D Net: Exception: handled retry',
        '12-03 14:00:02.000  1  1 V Net: Error: verbose trace',
      ),
    );
    expect(errors).toHaveLength(0);
    expect(filteredLines).toBe(3);
  });

  it('pozitif: W satırı hata belirtisi taşıyorsa "warn" olarak yakalanır (hatanın ön belirtisi)', () => {
    const { errors, filteredLines } = parseLogcat(
      lines(
        '12-03 14:00:00.000  1  1 W OkHttp: Request timed out after 30000 ms',
        '12-03 14:00:01.000  1  1 W Net: Error: slow response',
        '12-03 14:00:02.000  1  1 W System.err: java.net.UnknownHostException: api.example.com',
        '12-03 14:00:03.000  1  1 W Auth: permission denied for camera',
      ),
    );
    expect(errors).toHaveLength(4);
    expect(errors.every((e) => e.level === 'warn')).toBe(true);
    expect(filteredLines).toBe(0);
    expect(errors[0]?.message).toBe('OkHttp: Request timed out after 30000 ms');
    expect(ConsoleErrorSchema.safeParse(errors[0]).success).toBe(true);
  });

  it('negatif: sıradan W satırı (belirti yok) elenir; E satırı yine "error" kalır', () => {
    const { errors, filteredLines } = parseLogcat(
      lines(
        '12-03 14:00:00.000  1  1 W Choreographer: Skipped 31 frames!  The application may be doing too much work',
        '12-03 14:00:01.000  1  1 W ResourceType: No package identifier',
        '12-03 14:00:02.000  1  1 E Checkout: coupon rejected',
      ),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.level).toBe('error');
    expect(filteredLines).toBe(2);
  });

  it('pozitif: W uyarısı FATAL grubuna karışmaz; sonraki FATAL ayrı hata olarak kalır', () => {
    const { errors } = parseLogcat(
      lines(
        '12-03 14:00:00.000  1  1 W Net: connection failed, retrying',
        '12-03 14:00:01.000  1  1 E AndroidRuntime: FATAL EXCEPTION: main',
        '12-03 14:00:01.000  1  1 E AndroidRuntime: java.lang.IllegalStateException: boom',
        '12-03 14:00:01.000  1  1 E AndroidRuntime: \tat com.app.A.b(A.kt:1)',
      ),
    );
    expect(errors.map((e) => e.level)).toEqual(['warn', 'error']);
    expect(errors[1]?.message).toContain('IllegalStateException: boom');
    expect(errors[0]?.stack).toBeUndefined();
  });

  it('pozitif: E seviyesindeki satır hata kelimesi içermese de yakalanır', () => {
    const { errors } = parseLogcat('12-03 14:00:00.000  1  1 E Checkout: coupon rejected by server');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('coupon rejected by server');
  });

  it('pozitif: art arda gelen farklı E satırları ayrı hatalardır (FATAL grubu dışında)', () => {
    const { errors } = parseLogcat(
      lines('12-03 14:00:00.000  1  1 E Net: timeout one', '12-03 14:00:01.000  1  1 E Net: timeout two', '12-03 14:00:02.000  1  1 E Db: locked'),
    );
    expect(errors.map((e) => e.message)).toEqual(['Net: timeout one', 'Net: timeout two', 'Db: locked']);
  });
});

describe('parseLogcat — brief/tag biçimleri ve zaman damgası', () => {
  it('pozitif: E/Tag( pid): ve E/Tag: biçimleri tanınır', () => {
    const { errors } = parseLogcat(lines('E/Payment( 4321): charge failed', 'E/Cart: empty'));
    expect(errors.map((e) => e.message)).toEqual(['Payment: charge failed', 'Cart: empty']);
  });

  it('zaman damgası: .1 gibi kısa ms sağa sıfırla tamamlanır, ms yoksa saniyede kalır, hiç yoksa 00:00:00', () => {
    expect(parseLogcat('12-03 14:00:00.1  1  1 E A: x').errors[0]?.timestamp).toBe('12-03 14:00:00.100');
    expect(parseLogcat('12-03 14:00:00  1  1 E A: x').errors[0]?.timestamp).toBe('12-03 14:00:00');
    expect(parseLogcat('E/A: x').errors[0]?.timestamp).toBe('00:00:00');
  });

  it('negatif: ön eki olmayan sıradan cümle "I think: …" seviye sanılmaz', () => {
    const { errors, filteredLines } = parseLogcat('I think: this is fine\nA problem: nothing');
    expect(errors).toHaveLength(0);
    expect(filteredLines).toBe(2);
  });

  it.each([
    ['adb -v year', (level: string) => `2026-12-09 14:00:00.123456  1024  1055 ${level} AndroidRuntime : `],
    ['Android Studio', (level: string) => `2026-12-09 14:00:00.123456  1024-1055 AndroidRuntime  com.example.app  ${level} `],
    ['Android Studio kısa görünüm', (level: string) => `2026-12-09 14:00:00.123456  1024-1055/com.example.app ${level}/AndroidRuntime: `],
  ] as const)('%s yıl ve saat bilgisini korur, FATAL bloğunu birleştirir', (_format, prefix) => {
    const { errors, filteredLines } = parseLogcat(lines(
      `${prefix('I')}Error: handled`,
      `${prefix('E')}FATAL EXCEPTION: main`,
      `${prefix('E')}Process: com.example.app, PID: 1024`,
      `${prefix('E')}java.lang.IllegalStateException: invalid cart`,
      `${prefix('E')}\tat com.example.app.Checkout.open(Checkout.kt:42)`,
      `${prefix('E')}Caused by: java.lang.RuntimeException: empty`,
    ));
    expect(errors).toHaveLength(1);
    expect(filteredLines).toBe(1);
    expect(errors[0]).toMatchObject({
      timestamp: '2026-12-09T14:00:00.123',
      message: 'AndroidRuntime: FATAL EXCEPTION: main | java.lang.IllegalStateException: invalid cart',
      stack: 'at com.example.app.Checkout.open(Checkout.kt:42)\nCaused by: java.lang.RuntimeException: empty',
    });
  });
});

describe('parseLogcat — iOS crash raporu', () => {
  const ios = lines(
    'Exception Type:  EXC_BAD_ACCESS (SIGSEGV)',
    'Exception Codes: KERN_INVALID_ADDRESS at 0x0000000000000010',
    '',
    'Thread 0 name:  Dispatch queue: com.apple.main-thread',
    'Thread 0 Crashed:',
    '0   MyApp                         0x0000000104a3c1f4 CheckoutViewModel.applyCoupon() + 212',
    '1   UIKitCore                     0x00000001a0b2c3d4 -[UIApplication sendAction:] + 96',
    '',
    'Thread 1:',
    '0   libsystem_kernel.dylib        0x00000001d0a1b2c3 __psynch_cvwait + 8',
  );

  it('pozitif: crash başlığı ve çöken thread’in frame’leri stack olarak yakalanır, diğer thread alınmaz', () => {
    const { errors } = parseLogcat(ios);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('EXC_BAD_ACCESS');
    expect(errors[0]?.stack).toContain('CheckoutViewModel.applyCoupon');
    expect(errors[0]?.stack).toContain('UIApplication sendAction');
    expect(errors[0]?.stack).not.toContain('__psynch_cvwait');
  });

  it('pozitif: aynı dosyadaki iki crash raporu iki ayrı hata olur; stack’ler karışmaz', () => {
    const two = lines(
      ios,
      '',
      '----------------------------------------',
      'Exception Type:  EXC_CRASH (SIGABRT)',
      'Exception Codes: 0x0000000000000000, 0x0000000000000000',
      'Termination Reason: SIGNAL 6 Abort trap: 6',
      '',
      'Thread 3 Crashed:',
      '0   libsystem_kernel.dylib        0x00000001d0a1b2c3 __pthread_kill + 8',
      '1   MyApp                         0x0000000104b00001 PaymentService.charge() + 64',
      '',
      'Thread 4:',
      '0   libsystem_kernel.dylib        0x00000001d0a1b2c3 mach_msg_trap + 8',
    );
    const { errors } = parseLogcat(two);
    expect(errors).toHaveLength(2);
    expect(errors[0]?.message).toContain('EXC_BAD_ACCESS');
    expect(errors[0]?.stack).toContain('CheckoutViewModel.applyCoupon');
    expect(errors[0]?.stack).not.toContain('PaymentService');
    expect(errors[1]?.message).toContain('SIGABRT');
    expect(errors[1]?.stack).toContain('PaymentService.charge');
    expect(errors[1]?.stack).not.toContain('CheckoutViewModel');
    expect(errors[1]?.stack).not.toContain('mach_msg_trap');
    expect(new Set(errors.map((e) => e.id)).size).toBe(2);
  });

  it('negatif: çökmeyen thread’lerin frame’leri tek başına hata üretmez', () => {
    const { errors } = parseLogcat(
      lines('Thread 1:', '0   libsystem_kernel.dylib        0x00000001d0a1b2c3 __psynch_cvwait + 8', '1   Foundation  0x00000001a0000000 -[NSCondition wait] + 12'),
    );
    expect(errors).toHaveLength(0);
  });
});
