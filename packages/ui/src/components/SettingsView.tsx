import { ArrowLeft, Download, Upload } from 'lucide-react';
import { TeamConfigSchema, type TeamConfig } from '@qa-copilot/core';
import type { UiPreferences } from '../host-bridge.js';

export interface SettingsViewProps {
  prefs: UiPreferences;
  onChangePrefs: (next: UiPreferences) => void;
  onBack: () => void;
  onNotify: (msg: string) => void;
  onDownloadConfig: () => void;
  onImportConfig: (cfg: TeamConfig) => void;
}

/**
 * Teknik yapılandırma görünümü — günlük test akışından %100 ayrıdır.
 * Switch bileşeni yalnızca burada (anında değişen tercihler için) kullanılır.
 */
export function SettingsView({
  prefs,
  onChangePrefs,
  onBack,
  onNotify,
  onDownloadConfig,
  onImportConfig,
}: SettingsViewProps) {
  function toggle(key: 'enableTckn' | 'enableIban' | 'enableCreditCard' | 'enableJwt') {
    onChangePrefs({ ...prefs, [key]: !prefs[key] });
  }

  function handleConfigFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = TeamConfigSchema.safeParse(JSON.parse(String(reader.result)));
        if (!parsed.success) {
          onNotify('Geçersiz team-config.json dosyası');
          return;
        }
        onImportConfig(parsed.data);
        onNotify(`${parsed.data.teamName} ayarları içe aktarıldı`);
      } catch {
        onNotify('JSON dosyası okunamadı');
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="qc-stack" style={{ maxWidth: 640, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 className="qc-page-title">Ayarlar</h1>
          <p className="qc-page-sub">Görünüm, gizlilik kuralları ve ekip yapılandırması.</p>
        </div>
        <button type="button" className="qc-btn qc-btn-sm" onClick={onBack}>
          <ArrowLeft size={14} /> Teste Dön
        </button>
      </div>

      {/* Görünüm */}
      <div className="qc-card">
        <div className="qc-list-row" style={{ alignItems: 'center' }}>
          <div className="qc-row-main">
            <div className="qc-row-title">Koyu Tema</div>
            <div className="qc-row-meta">Düşük ışıklı ortamlarda göz yorgunluğunu azaltır.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Koyu Tema"
            aria-checked={prefs.theme === 'dark'}
            className="qc-switch"
            onClick={() => onChangePrefs({ ...prefs, theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
          />
        </div>
      </div>

      {/* Yerel Maskeleme Kuralları */}
      <div className="qc-card">
        <div className="qc-list-row" style={{ background: 'var(--bg-subtle)' }}>
          <span className="qc-section-kicker" style={{ margin: 0 }}>
            Yerel PII Maskeleme Kuralları
          </span>
        </div>

        {(
          [
            ['enableTckn', 'TCKN Maskeleme', '11 haneli checksum doğrulamalı kimlik numaralarını temizler.'],
            ['enableIban', 'TR IBAN Maskeleme', 'Mod-97 doğrulamalı IBAN numaralarını temizler.'],
            ['enableCreditCard', 'Kredi Kartı Maskeleme', 'Luhn doğrulamalı kart numaralarını temizler.'],
            ['enableJwt', 'JWT & Token Maskeleme', 'Authorization başlıkları ve JWT dizgelerini temizler.'],
          ] as const
        ).map(([key, title, desc]) => (
          <div className="qc-list-row" style={{ alignItems: 'center' }} key={key}>
            <div className="qc-row-main">
              <div className="qc-row-title">{title}</div>
              <div className="qc-row-meta">{desc}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label={title}
              aria-checked={prefs[key]}
              className="qc-switch"
              onClick={() => toggle(key)}
            />
          </div>
        ))}
      </div>

      {/* Jira ve AI Yapılandırması */}
      <div className="qc-card qc-card-pad qc-stack" style={{ gap: 14 }}>
        <div>
          <label className="qc-label" htmlFor="pref-jira-format">
            Varsayılan Jira Çıktı Biçimi
          </label>
          <select
            id="pref-jira-format"
            className="qc-select"
            value={prefs.outputFormat}
            onChange={(e) =>
              onChangePrefs({
                ...prefs,
                outputFormat: e.target.value === 'markdown' ? 'markdown' : 'wiki-markup',
              })
            }
          >
            <option value="wiki-markup">Jira Data Center (Wiki Markup)</option>
            <option value="markdown">Jira Cloud (Markdown)</option>
          </select>
        </div>

        <div>
          <label className="qc-label" htmlFor="pref-llm-provider">
            AI Sağlayıcı Profili
          </label>
          <select
            id="pref-llm-provider"
            className="qc-select"
            value={prefs.llmProvider}
            onChange={(e) =>
              onChangePrefs({
                ...prefs,
                llmProvider: e.target.value as UiPreferences['llmProvider'],
              })
            }
          >
            <option value="mock">Yerel / Çevrimdışı Taslak (Mock Mod)</option>
            <option value="azure-openai">Azure OpenAI (Kurumsal)</option>
            <option value="vertex-ai">Google Cloud Vertex AI (Kurumsal)</option>
            <option value="aws-bedrock">AWS Bedrock (Kurumsal)</option>
          </select>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
          <label className="qc-btn qc-btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> team-config.json İçe Aktar
            <input type="file" accept=".json" style={{ display: 'none' }} onChange={handleConfigFile} />
          </label>
          <button type="button" className="qc-btn qc-btn-sm" onClick={onDownloadConfig}>
            <Download size={14} /> Örnek Config İndir
          </button>
        </div>
      </div>
    </div>
  );
}
