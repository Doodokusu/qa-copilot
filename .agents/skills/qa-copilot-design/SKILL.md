---
name: qa-copilot-design
description: QA Exploratory Co-Pilot için Zero-Confusion tasarım sistemi, bileşen disiplini ve 4 aşamalı UI/UX öz-denetim (clarify, distill, critique, polish) skill'i. UI, tasarım token'ı veya yeni ekran oluştururken mutlaka oku.
---

# QA Exploratory Co-Pilot — Tasarım ve UI/UX Öz-Denetim Skill'i

Bu skill, açık kaynak tasarım mühendisliği pratiklerinden (`impeccable` ve `frontend-design` ilkeleri) uyarlanarak **ilk kez kullanan bir testçinin sıfır kafa karışıklığı yaşaması** için hazırlanmıştır.

---

## 1. Tasarım Felsefesi: Sakin Çalışma Tezgâhı (Calm Workbench)

* **İlk 3 Saniye Kuralı:** Uygulamayı hayatında ilk kez açan bir QA uzmanı 3 saniye içinde şu 3 sorunun cevabını zahmetsizce görmelidir:
  1. *Şu an ne oluyor / hangi aşamadayım?*
  2. *Sistem hangi bilgileri ve dosyaları topladı?*
  3. *Sırada basmam gereken tek buton hangisi?*
* **Sadelik Testi:** *"Eğer bir ekranı anlatmak için koca bir bilgi kutusu yazmak zorunda kalıyorsan, ekran yeterince sade değildir — kutuyu sil ve akışı sadeleştir."*

---

## 2. Beş Bağlayıcı Görsel Kural

1. **Renk Kısıtı (%90 Monokrom Temel):**
   * Normal etiketler, sayaçlar ve meta bilgiler sakin nötr gri tonlarda kalır.
   * Aynı görünümde kırmızı + sarı + yeşil + mavi rozetleri yan yana dizmek **yasaktır**.
   * Canlı renk yalnızca (a) sayfadaki tek birincil CTA butonunda, (b) gerçek kritik hata veya güvenlik onayında kullanılır.
2. **Kontrol Öğesi Netliği (Buton / Switch / Checkbox):**
   * **Switch:** Yalnızca anında devreye giren ayarlar (*Koyu Tema*, *Otomatik Hata Yakalama*).
   * **Checkbox:** Listeden pakete dahil edilecek dosya/kanıt seçimi.
   * **Aksiyon Hiyerarşisi:** Her görünümde en fazla **1 birincil (solid)** + **1 ikincil (ghost/outline)** aksiyon. Aynı satırda hem akordeon oku hem switch hem ekstra buton yığılmaz.
3. **Akış ve Yapılandırmanın Keskin Ayrımı:**
   * Günlük test akışı ekranlarında `Azure OpenAI`, `REST API v2`, `JSON Schema`, `Mock Mode` gibi teknik yapılandırma rozetleri gösterilmez; bunların tamamı **Ayarlar** görünümünde yaşar.
4. **Progresif Açıklama (Progressive Disclosure):**
   * Görsel blur editörü, ham JSON/log gövdesi ve detaylı maskeleme farkı (diff) ana ekranı boğmaz; kullanıcı incelemek istediğinde odaklı çekmece/modal olarak açılır.
5. **5 Zorunlu Durum:**
   * Her ekran mutlaka **Boş (İlk Açılış), Aktif/Dolu, Yükleniyor, Hata/Yedek ve Maskelendi** durumlarıyla tasarlanır ve Storybook'ta doğrulanır.

---

## 3. Her UI Görevi Sonrası Zorunlu 4 Aşamalı Öz-Denetim (Self-Audit)

Bir ekran veya bileşen tamamlandı sayılmadan önce şu 4 denetimden geçirilmelidir:

1. **`CLARIFY` (Anlaşılırlık Denetimi):**
   * Teknik jargon (ör. *HAR 1.2, REST v2, Ring Buffer*) günlük testçi diline çevrildi mi?
   * Her alanın neyi temsil ettiği ve kullanıcının şu an ne yapması gerektiği tek bakışta belli mi?
2. **`DISTILL` (Yalınlaştırma Denetimi):**
   * Bu ekrandan silindiğinde hiçbir işlev kaybettirmeyen gereksiz kutu, çerçeve, rozet veya açıklama var mı? Varsa **sil**.
   * "Kutu içinde kutu" derinliği en fazla 2 katmanla sınırlı mı?
3. **`CRITIQUE` (İlk Kullanıcı Eleştirisi):**
   * Hiç doküman okumamış bir testçi bu ekrana baktığında hangi butona basacağında 1 saniye bile tereddüt eder mi?
   * 420px Side Panel genişliğinde yatay taşma veya sıkışan metin var mı?
4. **`POLISH & VERIFY` (Otomatik Test Doğrulaması):**
   * Sabit hex renk yok; yalnızca `tokens.css` değişkenleri kullanıldı (Light & Dark doğrulandı).
   * `Playwright` (`420px` ve `1280px` viewport) + `@axe-core/playwright` (WCAG 2.1 AA kontrast, `aria-label`, klavye navigasyonu) 0 kritik ihlalle geçti.
