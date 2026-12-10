---
name: qa-copilot-release-verify
description: QA Exploratory Co-Pilot için 8 kalite kapısı, bundle bütçesi, lisans/sır kontrolü, çoklu-ajan devir disiplini ve CI doğrulama skill'i. Bir görevi veya dalgayı kapatmadan, commit atmadan ya da push yapmadan önce mutlaka oku.
---

# QA Exploratory Co-Pilot — Doğrulama, Teslimat ve Ajan Devir Skill'i

Bu skill, her değişikliğin üretim kalitesinde, %100 açık kaynak uyumlu ve çoklu-ajan çalışma düzenini bozmadan teslim edilmesini sağlar.

---

## 1. Başlamadan Önce (Çoklu-Ajan Kontrolü)

1. `git status --short` ve `git log --oneline -5` çalıştır.
2. Yerel koordinasyon dosyası varsa (`docs/ajan-koordinasyonu.md`) oku; diğer ajanın son commit'ini ve devir notunu dikkate al.
3. Çalışma dalı her zaman `main`'dir; yeni dal veya worktree açılmaz.

---

## 2. Zorunlu Kalite Kapıları (Tam Sıra)

Değişikliğin kapsamına göre aşağıdaki kapıları sırayla çalıştır ve hepsinin yeşil olduğunu doğrula:

| # | Komut | Ne Doğrular? | Not |
| :---: | :--- | :--- | :--- |
| 1 | `pnpm typecheck` | 10 pakette strict TS (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) | Her zaman zorunlu. **`-s` ile ÇALIŞTIRMA**: `pnpm -s` hata çıktısını gizler ve çıkış kodu görülmeden "temiz" sanılır; çıkış kodunu (`echo $?`) ve `error TS` satırlarını kontrol et. Vitest tür denetlemez: arayüz değişince sahte köprü/mock'lar yalnızca bu kapıda yakalanır |
| 2 | `pnpm test` | Tüm birim, PII, tasarım lint (`design-tokens.test.ts`) ve bileşen testleri | Her zaman zorunlu |
| 3 | `pnpm eval` | Altın vakalar + kötü-LLM fikstürleri (`.zip`, Jira DC/Cloud, oturum özeti dahil) | Prompt/LLM/redaction/jira değişince zorunlu |
| 4 | `pnpm build` | Web, Gateway (`dist/server.mjs`), Extension MV3 + Side Panel bundle bütçesi | **E2E'den önce mutlaka çalıştır!** |
| 5 | `pnpm --filter @qa-copilot/gateway smoke` | Derlenmiş Gateway ESM paketinin `/health` başlatma testi | Gateway/jira-kit değişince zorunlu (loopback port) |
| 6 | `pnpm test:e2e` | Web (420px/1280px, Light/Dark, WCAG AA, layout ölçümü, font) + Extension MV3. Hata korumaları: web testleri `e2e/test.ts` ile uygulama konsol hatasında ve yakalanmamış hatada düşer; eklenti testleri `e2e/launch.ts` (`launchExtension`) ile chrome://extensions Hatalar listesi veya panel konsolu boş değilse düşer | UI/extension değişince zorunlu (loopback port) |
| 7 | `pnpm license:check` | 100% izin verici OSS lisans beyaz listesi (0 ihlal) | Yeni bağımlılıkta zorunlu (`AGENTS.md §1`) |
| 8 | `pnpm secrets:check` | `gitleaks` ile 0 sır/PAT sızıntısı | Her teslimatta zorunlu |

### Bundle Bütçesi Sınırları (`apps/extension/scripts/build-extension.mjs`)
* Side Panel: **JS ≤ 640 KB**, **CSS ≤ 50 KB**, **font ≤ 240 KB**.
* Enjekte edilen içerik betikleri (`content.js`, `page-interceptor.js`): **≤ 30 KB**.
* Bütçe aşılırsa eşiği artırmadan önce büyümeye neyin yol açtığını incele.

---

## 3. Commit, Devir ve Push Disiplini

* **Küçük, tek amaçlı commit:** Değişiklikleri mantıklı, atomik bir commit mesajıyla kaydet; yarım iş bırakma.
* **Push kuralı:** `docs/ajan-koordinasyonu.md` uyarınca kullanıcı açıkça istemedikçe `git push` yapma.
* **Devir notu:** İşi bitirince `docs/ajan-koordinasyonu.md` tablosunu (son çalışan, son commit, durum, açık iş, sıradaki) ve gerekiyorsa `docs/06-iyilestirme-plani.md` durumunu güncelle.
* **Kullanıcı push istediğinde:** `git push origin main` sonrası `gh run list --limit 1` + `gh run watch <id> --exit-status` ile canlı GitHub Actions CI koşusunun (Docker konteyner smoke dahil) `success` olduğunu doğrula.
* **Sürüm yayını:** Etiket atmadan önce `apps/extension/package.json` + `public/manifest.json` sürümünü yükselt (`release.yml` eşleşmeyi doğrular) ve indirme talimatlarındaki sabit sürümü güncelle: `docs/kullanim-kilavuzu.md` (`qa-copilot-extension-v<sürüm>.zip`). `README.md` ve `docs/pilot-rehberi.md` sürüm yazmaz (`v<sürüm>`). Kullanıcıya dönük sürüm notunu `docs/surum-notlari/v<sürüm>.md` olarak yaz: `release.yml` dosya varsa onu Release gövdesine koyar (otomatik değişiklik listesi altına eklenir). Önce son **yayınlanmış** etiketi doğrula (`gh release list --limit 3`); atlanan sürümün içeriği notta yer alır.
* **README kısa bir tanıtımdır:** yeni yetenek, kapı, ortam değişkeni ve sınır ayrıntısı `docs/gelistirici-rehberi.md`'ye yazılır; README yalnızca kullanıcının fark edeceği bir değişiklikte (akış, kurulum, gizlilik vaadi) ve ekran görüntüleri eskidiğinde güncellenir.

---

## 4. Gerçek Çıktı Doğrulama ("var mı?" değil, "görünüyor mu?")

Testler yeşil olsa da bir iş, **gerçek çıktısına bakılmadan** bitti sayılmaz. Birim testi bir durumun DOM'da *olduğunu* kanıtlar; kullanıcının onu *gördüğünü* kanıtlamaz (ör. iskelet çizgisi DOM'daydı ama yüzeye karşı ≈ 1,1:1 kontrastla görünmüyordu).

Değişikliğin dokunduğu çıktıya göre en az birini yap ve sonucunu devir notuna yaz:

| Değişiklik | Bakılacak gerçek çıktı |
| :--- | :--- |
| Arayüz | Derlenmiş uygulamada (`pnpm build` sonrası e2e ya da `web-dev` önizlemesi) 320, 420 ve 1280 px'te, açık ve koyu temada ekranın kendisi. Yeni durum (yükleniyor, hata, boş) gerçekten tetiklenip görülür. |
| Jira aktarımı | Üretilen Wiki Markup / Markdown gövdesinin tamamı okunur; mümkünse test projesinde açılan kayıt görüntülenir. |
| Yakalama / içe aktarma | Örnek vaka dışında **gerçek** bir HAR, cURL ya da canlı yakalama ile denenir; maskelenmiş paket açılıp okunur. |
| AI taslağı | Gerçek (ya da yerel) sağlayıcının döndürdüğü taslak okunur; `evidenceRefs` kanıta gerçekten bağlanıyor mu bakılır. |
| Kopyalama / indirme | Panodaki metin ya da indirilen `.zip` açılır; beklenen biçim (Markdown, düz metin, JSON) gerçekten odur. |

* Ölçüt: kullanıcı bu çıktıyı ilk kez görseydi durumu fark eder miydi? Fark etmiyorsa (kontrast, konum, metin) iş bitmemiştir.
* Bakılamayan çıktı (ör. kullanıcının Jira ortamı gerekir) **"doğrulanmadı"** diye açıkça yazılır; "çalışıyor olmalı" denmez.
