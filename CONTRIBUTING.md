# QA Co-Pilot’a katkı

Hata bildirimlerine, dokümantasyon düzeltmelerine ve kod katkılarına açığız.

## Hata bildir

Önce [açık kayıtlara](https://github.com/muhomerucar/qa-copilot/issues) bak. Yeni kayda kullandığın QA Co-Pilot sürümünü, tarayıcıyı ve işletim sistemini ekle. Hatayı yeniden üretme adımlarını, beklenen sonucu ve gözlemlediğin sonucu yaz.

Kanıt gerekiyorsa sentetik bir örnek kullan ya da dosyayı paylaşmadan önce maskele. Ekran görüntüsündeki hassas alanları ayrıca gizle.

## Değişiklik gönder

Node.js 22+ ve pnpm 10+ gerekir. Kendi GitHub hesabında bir fork oluştur ve değişikliği fork içinde yeni bir dalda hazırla.

```bash
pnpm install
pnpm dev:web
```

Değişikliği göndermeden önce `pnpm typecheck` ve `pnpm test` çalıştır. Arayüzü veya eklentiyi değiştirdiysen `pnpm build` ve `pnpm test:e2e` ile ilgili akışı doğrula. Bağımlılık eklediysen `pnpm license:check` çalıştır.

Pull request’te değişikliğin nedenini, nasıl doğruladığını ve varsa ilgili hata kaydını belirt. Mimari ve güvenlik kuralları için [AGENTS.md](AGENTS.md), ayrıntılı komutlar için [geliştirici rehberine](docs/gelistirici-rehberi.md) bak.
