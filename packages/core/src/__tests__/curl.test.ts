import { describe, expect, it } from 'vitest';
import { parseCurl } from '../parsers.js';

const b64 = (s: string) => Buffer.from(s).toString('base64');

describe('parseCurl — Chrome "Copy as cURL" ve yaygın bayraklar', () => {
  it("pozitif: POSIX tek tırnak kaçışı 'it'\\''s' (tırnak dışı ters eğik çizgi) tek karakter olur", () => {
    const p = parseCurl("curl 'https://a.test/x' -H 'X-Note: o'\\''brien' --data-raw 'it'\\''s ok'");
    expect(p.headers['X-Note']).toBe("o'brien");
    expect(p.body).toBe("it's ok");
  });

  it('negatif: tırnak içindeki ters eğik çizgi (JSON \\n, \\") değişmez; satır devamı hâlâ çalışır', () => {
    const p = parseCurl("curl 'https://a.test/x' \\\n  --data-raw '{\"a\":\"l1\\nl2\"}'");
    expect(p.url).toBe('https://a.test/x');
    expect(p.body).toBe('{"a":"l1\\nl2"}');
  });

  it('pozitif: $\'...\' (ANSI-C) tırnak: \\\', \\n ve \\u kaçışları çözülür', () => {
    const cmd = "curl $'https://a.test/x' -H $'X-Note: it\\'s fine' --data-raw $'{\"a\":\"it\\'s\",\"n\":\"l1\\\\nl2\",\"c\":\"\\u00e7\"}'";
    const p = parseCurl(cmd);
    expect(p.url).toBe('https://a.test/x');
    expect(p.headers['X-Note']).toBe("it's fine");
    expect(JSON.parse(p.body!)).toEqual({ a: "it's", n: 'l1\nl2', c: 'ç' });
    expect(p.method).toBe('POST');
  });

  it('pozitif: birleşik -XPOST, bitişik -H ve -d argümanları', () => {
    const p = parseCurl("curl -XPUT 'https://a.test/r' -H'Accept: application/json' -d'k=v'");
    expect(p.method).toBe('PUT');
    expect(p.headers['Accept']).toBe('application/json');
    expect(p.body).toBe('k=v');
  });

  it('pozitif: --json gövdeyi, POST yöntemini ve JSON başlıklarını ayarlar', () => {
    const p = parseCurl(`curl https://a.test/j --json '{"a":1}'`);
    expect(p.body).toBe('{"a":1}');
    expect(p.method).toBe('POST');
    expect(p.headers['Content-Type']).toBe('application/json');
    expect(p.headers['Accept']).toBe('application/json');
  });

  it('pozitif: -b/--cookie Cookie başlığı olur; -u Basic Authorization üretir', () => {
    const cred = ['demo', 'pw123'].join(':'); // sentetik değer parçalı (gitleaks)
    const p = parseCurl(['curl', 'https://a.test/c', '-b', "'sid=abc; theme=dark'", '-u', cred].join(' '));
    expect(p.headers['Cookie']).toBe('sid=abc; theme=dark');
    expect(p.headers['Authorization']).toBe(`Basic ${b64(cred)}`);
  });

  it('pozitif: -A ve -e ilgili başlıkları üretir', () => {
    const p = parseCurl("curl https://a.test -A 'MyAgent/1.0' -e 'https://ref.test'");
    expect(p.headers['User-Agent']).toBe('MyAgent/1.0');
    expect(p.headers['Referer']).toBe('https://ref.test');
  });

  it('pozitif: aynı isimli başlıklar ezilmez (virgülle), Cookie başlıkları ; ile birleşir', () => {
    const p = parseCurl("curl https://a.test -H 'Accept: a' -H 'accept: b' -H 'Cookie: s=1' -H 'Cookie: t=2'");
    expect(p.headers['Accept']).toBe('a, b');
    expect(p.headers['Cookie']).toBe('s=1; t=2');
  });

  it('pozitif: birden çok -d & ile birleşir; --data-urlencode değeri kodlar', () => {
    const p = parseCurl("curl https://a.test -d 'a=1' -d 'b=2' --data-urlencode 'q=çay & şeker'");
    expect(p.body).toBe(`a=1&b=2&q=${encodeURIComponent('çay & şeker')}`);
  });

  it('pozitif: -G veriyi sorguya ekler ve GET kalır; -I HEAD yapar', () => {
    const g = parseCurl("curl -G https://a.test/s?x=1 -d 'a=1' -d 'b=2'");
    expect(g.method).toBe('GET');
    expect(g.url).toBe('https://a.test/s?x=1&a=1&b=2');
    expect(g.body).toBeUndefined();
    expect(parseCurl('curl -I https://a.test').method).toBe('HEAD');
  });

  it('pozitif: -F multipart alanları gövde özetine ve POST’a dönüşür', () => {
    const p = parseCurl("curl https://a.test/u -F 'title=Rapor' -F 'note=merhaba'");
    expect(p.method).toBe('POST');
    expect(p.body).toContain('title=Rapor');
    expect(p.body).toContain('note=merhaba');
  });

  it('negatif: bilinmeyen/etkisiz bayraklar yok sayılır, bayrak argümanı URL sanılmaz', () => {
    const p = parseCurl("curl --compressed -sSLk -o out.txt --max-time 30 https://a.test/ok");
    expect(p.url).toBe('https://a.test/ok');
    expect(p.method).toBe('GET');
  });

  it('negatif: -d @dosya okunamaz; gövde uydurulmaz ve uyarı döner', () => {
    const p = parseCurl("curl https://a.test -d @payload.json");
    expect(p.body).toBeUndefined();
    expect(p.warnings?.join(' ')).toMatch(/payload\.json/);
  });

  it('negatif: URL yoksa veya komut curl değilse anlaşılır hata fırlatır', () => {
    expect(() => parseCurl('curl -X POST')).toThrow(/URL/);
    expect(() => parseCurl('wget https://a.test')).toThrow(/curl/i);
  });

  it('bash gövdesindeki Windows kaçışına benzeyen karakterleri korur', () => {
    const body = '{"pattern":"^","operator":" ^"}';
    expect(parseCurl(`curl 'https://a.test/x' --data-raw '${body}'`)).toMatchObject({
      url: 'https://a.test/x', method: 'POST', body,
    });
  });

  it.each(['localhost:8080/api', 'api.test/v1', '[::1]:8080/api'])('şemasız %s adresine http ekler', (address) => {
    expect(parseCurl(`curl ${address}`).url).toBe(`http://${address}`);
    expect(parseCurl(`curl --url '${address}'`).url).toBe(`http://${address}`);
  });

  it('desteklenmeyen şemayı reddeder ve açık adresi diğer argümanlara tercih eder', () => {
    expect(() => parseCurl(`curl --url 'ftp://example.test/file'`)).toThrow(/URL/);
    expect(parseCurl(`curl --unknown-option ignored https://example.test/api`).url).toBe('https://example.test/api');
  });
});

describe('parseCurl — Windows cmd ("Copy as cURL (cmd)") biçimi', () => {
  // Chrome/Edge çıktısının gerçek kalıbı: düz "..." (özel karaktersiz), ^"...^" (özel karakterli),
  // gövde içi tırnak ^\^", satır sonu devamı " ^"
  const CMD = [
    'curl "https://api.shop.test/v1/checkout?x=1&y=2" ^',
    '  -H "accept: application/json" ^',
    '  -H "authorization: Bearer abc.def" ^',
    '  -H ^"content-type: application/json^" ^',
    '  --data-raw ^"^{^\\^"coupon^\\^":^\\^"SAVE 10^\\^",^\\^"qty^\\^":2^}^" ^',
    '  --compressed',
  ].join('\r\n');

  it('pozitif: ^ kaçışları ve satır devamı çözülür; URL, başlıklar ve JSON gövde doğru çıkar', () => {
    const p = parseCurl(CMD);
    expect(p.url).toBe('https://api.shop.test/v1/checkout?x=1&y=2');
    expect(p.method).toBe('POST');
    expect(p.headers['accept']).toBe('application/json');
    expect(p.headers['authorization']).toBe('Bearer abc.def');
    expect(p.headers['content-type']).toBe('application/json');
    expect(JSON.parse(p.body!)).toEqual({ coupon: 'SAVE 10', qty: 2 });
  });

  it('pozitif: LF satır sonlarıyla aynı sonucu verir', () => {
    expect(parseCurl(CMD.replace(/\r\n/g, '\n'))).toEqual(parseCurl(CMD));
  });

  it('tek satırlı cmd komutunda tırnaklı başlığı çözer', () => {
    expect(parseCurl('curl "https://a.test/x" -H ^"X-A: value with spaces^"').headers['X-A']).toBe('value with spaces');
  });

  it('pozitif: gövde içi satır sonu (^ + boş satır) ve % işareti korunur', () => {
    const cmd = [
      'curl ^"https://a.test/n^" ^',
      '  --data-raw ^"satir1^',
      '',
      'satir2 %%25 ve ^&^"',
    ].join('\n');
    const p = parseCurl(cmd);
    expect(p.url).toBe('https://a.test/n');
    expect(p.body).toBe('satir1\nsatir2 %%25 ve &');
  });

  it('negatif: gerçek tırnak içindeki ^ cmd.exe\'de kaçış değildir ve korunur', () => {
    const p = parseCurl(['curl "https://a.test/x" ^', '  -H "X-A: b^c"'].join('\n'));
    expect(p.headers['X-A']).toBe('b^c');
  });

  it('negatif: cmd biçimi algılanınca bash ayrıştırıcısı bozulmaz (^ içermeyen komut aynı kalır)', () => {
    const p = parseCurl(`curl 'https://a.test/x' -H 'X-A: b^c'`);
    expect(p.url).toBe('https://a.test/x');
    expect(p.headers['X-A']).toBe('b^c');
  });

  it('negatif: cmd biçiminde bile curl ile başlamayan metin reddedilir', () => {
    expect(() => parseCurl('wget ^"https://a.test^"')).toThrow(/curl/);
  });
});
