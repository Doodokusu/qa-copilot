# QA Exploratory Co-Pilot

Manuel ve keşifsel test süreçlerinde (Web, Mobil, API) kanıt toplama, hata analizi ve standart bug raporu oluşturma yükünü azaltan; kurumsal güvenlik ve onaylı bulut LLM politikalarına uyumlu yapay zekâ destekli test asistanı.

## Proje Hedefleri
1. **Operasyonel Verimlilik:** Manuel testçilerin ekran görüntüsü, network/console/cihaz logu derleme ve Jira bug kaydı yazma süresini dakikalardan saniyelere indirmek.
2. **Yüksek Kaliteli Bug Kayıtları:** Geliştiricilere eksiksiz, tekrarlanabilir ve hassas verilerden arındırılmış kanıt paketleri sunarak "bilgi eksik / tekrar üretilemedi" döngüsünü azaltmak.
3. **AI Adaptasyonu & Öğrenme:** Geliştirme ve test süreçlerinde modern yapay zekâ araçlarını, değerlendirme (eval) pratiklerini ve kurumsal entegrasyon desenlerini uygulamalı olarak keşfetmek.
4. **%100 Açık Kaynak & Sıfır Lisans Riski:** Kâr amacı gütmeyen, öğretici ve fayda odaklı bir iç proje olarak yalnızca izin verici (permissive: MIT / Apache-2.0 / ISC / BSD) açık kaynak bileşenlerle geliştirilmek; herhangi bir ticari lisans veya telif sürecine takılmamak.

## Proje Dokümantasyonu (Sıralı Plan)
- [x] **Faz 1:** [Fizibilite ve İhtiyaç Analizi](docs/01-fizibilite-ve-analiz.md)
- [x] **Faz 2:** [UX, Esneklik ve Kullanılabilirlik Tasarımı](docs/02-ux-ve-esneklik-tasarimi.md)
- [x] **Faz 3:** [Teknik Altyapı ve AI Araç Stratejisi](docs/03-teknik-mimari-ve-ai-stratejisi.md)
- [x] **Faz 4:** [Görsel Tasarım Sistemi & İnteraktif UI Prototipi](docs/04-tasarim-sistemi-ve-ui-prototipi.md) · [Canlı Prototip (`prototype/index.html`)](prototype/index.html)
- [x] **Faz 5:** [Geliştirme Süreci, Eval Stratejisi ve Pilot Planı](docs/05-gelistirme-sureci-ve-pilot-plani.md)

## İnteraktif UI Prototipini Hızlı Önizleme
Kurulum gerektirmeden tarayıcıda açmak için:
```bash
open prototype/index.html
```
*(Panoya kopyalama API'sini `localhost` üzerinde test etmek için: `python3 -m http.server 4173 --directory prototype` → `http://localhost:4173`)*
