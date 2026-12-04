# CLAUDE.md — Tek Gerçek Kaynak Köprüsü

Bu proje hem **Antigravity** hem **Claude Code** ile geliştirilmektedir. Tekrarı önlemek için tüm bağlayıcı kurallar, tasarım kararları ve proje skill'leri tek kaynakta tutulur:

1. **Bağlayıcı Geliştirme & Tasarım Anayasası:** [AGENTS.md](AGENTS.md) dosyasını mutlaka oku ve uygula.
2. **Proje İçi Skill'ler (göreve göre ilgili olanı oku):**
   - UI, token, "İz" tasarım dili, 320px–1280px düzen ve bileşen testleri → [.agents/skills/qa-copilot-design/SKILL.md](.agents/skills/qa-copilot-design/SKILL.md)
   - PII maskeleme, Prompt Injection, LLM/Jira çıktı güvenliği → [.agents/skills/qa-copilot-security-redaction/SKILL.md](.agents/skills/qa-copilot-security-redaction/SKILL.md)
   - 8 kalite kapısı, bundle bütçesi, commit ve devir kuralları → [.agents/skills/qa-copilot-release-verify/SKILL.md](.agents/skills/qa-copilot-release-verify/SKILL.md)
3. **Aktif Yol Haritası & Benchmark Tasarımı:**
   - Dalga 1–7 (tamamlandı) ve sıradaki **Dalga 8** iş bölümü → [docs/06-iyilestirme-plani.md](docs/06-iyilestirme-plani.md)
   - Eklenti UX benchmark'ı (Al/Uyarla/Reddet) & Dalga 8 teknik tasarım sözleşmesi → [docs/07-eklenti-ux-benchmark-ve-tasarim.md](docs/07-eklenti-ux-benchmark-ve-tasarim.md)
   - Tasarım & UX yükseltme çalışması, Aşama 0 keşif/sadeleştirme bulguları → [docs/08-tasarim-kesif-ve-denetim.md](docs/08-tasarim-kesif-ve-denetim.md)
   - Tasarım konsepti (iz şeridi, mühür anı, hareket dili, OKLCH üretici; Dalga A–E planı) → [docs/09-tasarim-konsepti.md](docs/09-tasarim-konsepti.md)
4. **Çoklu-Ajan Koordinasyonu:** Başlamadan önce varsa yerel `docs/ajan-koordinasyonu.md` dosyasını oku ve iş sonunda güncelle (kullanıcı istemedikçe `git push` yapılmaz).
