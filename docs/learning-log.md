# Öğrenme Günlüğü (Learning Log)

Bu dosya, **QA Exploratory Co-Pilot** projesini geliştirirken edindiğimiz teknik, UX, güvenlik ve AI mühendisliği derslerini kayıt altına alır.

---

## Giriş 1 — Planlama ve İnteraktif UI Prototipi (Faz 1–5)

* **Ne Denedik?** Tek satır uygulama kodu yazmadan önce Faz 1–5 dokümantasyonu ve sıfır bağımlılıklı tıklanabilir HTML prototipi (v1 → v2) ürettik.
* **Ne Öğrendik?**
  1. **Kodlamadan önce prototip hayat kurtarır:** Kâğıt üzerinde çok mantıklı görünen 4 kategorili kanıt ekranı gerçek 420px genişlikte açıldığında *ilk kez kullanan bir kişi için* görsel kargaşa ve yönlendirme belirsizliği yarattı. Bunu React/MV3 kodunu yazmadan yakaladık.
  2. **Renk ve bilgi kısıtı şart:** Aynı ekranda çok sayıda renkli rozet ve bilgilendirme kutusu kullanmak yardımcı olmak yerine dikkat dağıtıyor. Günlük test akışı ile teknik yapılandırmanın (`Azure/Mock`, `REST v2`) %100 ayrılması gerekiyor.
  3. **Tasarım kalitesi otomatik testle garanti edilir:** Öznel beğeni yerine repo içi tasarım skill'i (`.agents/skills/qa-copilot-design/SKILL.md`) + `Playwright` + `axe-core` + `Storybook` ile objektif kalite kapısı kurmak gerekiyor.
* **Sprint 0 Kararı:** Kodlamaya başlamadan önce `MIT LICENSE`, `pnpm license:check` otomatik lisans kapısı, `gitleaks` sır taraması ve `AGENTS.md` anayasasını temele yerleştirdik.

---

## Giriş 2 — Dilim 1: Çekirdek Veri Modeli (`packages/core`) & Yerel PII Motoru (`packages/redaction`)

* **Ne Kurduk?** Yalnızca 3 izin verici açık kaynak paketi (`typescript`, `zod`, `vitest`) ile sıfır ağ ve sıfır `chrome.*` bağımlılıklı isomorphic çekirdeği tamamladık (**20/20 birim testi yeşil, 53 paket lisans denetimi temiz**).
* **Canlı Yaşadığımız 3 Mühendislik Dersi:**
  1. **`pnpm` Phantom Dependency Koruması:** `packages/redaction` içinde `zod` kullandığımızda `pnpm` hemen *"bunu kendi `package.json`'ına açıkça ekle"* diyerek uyardı. Klasik `npm`'de gözden kaçabilecek gizli bağımlılık hatasını daha ilk dakikada engelledik.
  2. **Çevrimdışı Deterministik Lisans Denetimi:** `pnpm licenses list` dış store erişimine bağımlıydı; `scripts/check-licenses.mjs` doğrudan `node_modules/.pnpm` taraması yapacak şekilde geliştirilince hem internetsiz hem 20ms'de çalışır hale geldi.
  3. **`gitleaks` İlk Günden İşini Yaptı:** Test dosyasına yazdığımız örnek `curl -H 'Authorization: Bearer ...'` satırını (`curl-auth-header`) anında yakaladı. İstisna (allowlist) açmak yerine sentetik test değerini runtime'da birleştirerek sıfır istisnalı güvenlik standardını koruduk.
