# CLAUDE.md — Tek Gerçek Kaynak Köprüsü

Bu proje hem **Antigravity** hem **Claude Code** ile geliştirilmektedir. Tekrarı önlemek için tüm bağlayıcı kurallar ve proje skill'leri tek kaynakta tutulur:

1. **Bağlayıcı Geliştirme & Tasarım Anayasası:** [AGENTS.md](AGENTS.md) dosyasını mutlaka oku ve uygula.
2. **Proje İçi Skill'ler (göreve göre ilgili olanı oku):**
   - UI, token, 420px/1280px düzen ve bileşen testleri → [.agents/skills/qa-copilot-design/SKILL.md](.agents/skills/qa-copilot-design/SKILL.md)
   - PII maskeleme, Prompt Injection, LLM/Jira çıktı güvenliği → [.agents/skills/qa-copilot-security-redaction/SKILL.md](.agents/skills/qa-copilot-security-redaction/SKILL.md)
   - 8 kalite kapısı, bundle bütçesi, commit ve devir kuralları → [.agents/skills/qa-copilot-release-verify/SKILL.md](.agents/skills/qa-copilot-release-verify/SKILL.md)
3. **Çoklu-Ajan Koordinasyonu:** Başlamadan önce varsa yerel `docs/ajan-koordinasyonu.md` dosyasını oku ve iş sonunda güncelle (kullanıcı istemedikçe `git push` yapılmaz).
