# CLAUDE.md — Tek Gerçek Kaynak Köprüsü

@AGENTS.md

Codex, Antigravity ve Claude Code ortak repo kurallarını ve proje becerilerini kullanır.

1. **Göreve göre açılacak beceriler** (`.claude/skills`, `.agents/skills` klasörüne symlink'tir; beceriler tek yerde düzenlenir. Windows'ta symlink için `git config core.symlinks true` gerekir.)
   - UI, token, "İz" tasarım dili, 320px–1280px düzen ve bileşen testleri → [.agents/skills/qa-copilot-design/SKILL.md](.agents/skills/qa-copilot-design/SKILL.md)
   - PII maskeleme, Prompt Injection, LLM/Jira çıktı güvenliği → [.agents/skills/qa-copilot-security-redaction/SKILL.md](.agents/skills/qa-copilot-security-redaction/SKILL.md)
   - AI istemine giren kanıt, bütçe, evidenceRefs, token kullanımı ve AI taslak kalitesi → [.agents/skills/qa-copilot-ai-cost-quality/SKILL.md](.agents/skills/qa-copilot-ai-cost-quality/SKILL.md)
   - 8 kalite kapısı, bundle bütçesi, commit ve devir kuralları → [.agents/skills/qa-copilot-release-verify/SKILL.md](.agents/skills/qa-copilot-release-verify/SKILL.md)
   - README vitrini (keynote ritmi, `<picture>` açık/koyu, bento ızgara, `docs/assets/` görsel üretimi, README teslim kontrolü) → [.agents/skills/qa-copilot-readme-showcase/SKILL.md](.agents/skills/qa-copilot-readme-showcase/SKILL.md)
2. **Yol haritası ve tasarım başvuruları**
   - Güncel geliştirme durumu → [docs/06-iyilestirme-plani.md](docs/06-iyilestirme-plani.md)
   - Eklenti UX benchmark'ı (Al/Uyarla/Reddet) & Dalga 8 teknik tasarım sözleşmesi → [docs/07-eklenti-ux-benchmark-ve-tasarim.md](docs/07-eklenti-ux-benchmark-ve-tasarim.md)
   - Tasarım & UX yükseltme çalışması, Aşama 0 keşif/sadeleştirme bulguları → [docs/08-tasarim-kesif-ve-denetim.md](docs/08-tasarim-kesif-ve-denetim.md)
   - Tasarım konsepti (iz şeridi, mühür anı, hareket dili, OKLCH üretici; Dalga A–E planı) → [docs/09-tasarim-konsepti.md](docs/09-tasarim-konsepti.md)
3. **Çoklu ajan koordinasyonu**
   - Başlamadan önce varsa yerel `docs/ajan-koordinasyonu.md` dosyasını oku ve iş sonunda güncelle. Kullanıcı istediğinde `git push` yap.
