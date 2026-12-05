import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { matchesTrackedEndpoint, type HostCount } from '@qa-copilot/core';

const MAX_PATTERN_CHARS = 200;
const MAX_PATTERNS = 50;

export interface TrackedServicesCardProps {
  /** Anahtar: kapalıyken liste saklanır ama uygulanmaz, tüm servisler izlenir. */
  enabled: boolean;
  onToggle: (next: boolean) => void;
  /** Takip edilen adres kalıpları. */
  tracked: string[];
  onChange: (next: string[]) => void;
  /** Kayıt sırasında hata veren servisler (eklentide dolar). */
  observedHosts?: HostCount[] | undefined;
  /** Eklentide boş durum ipucu "kayıt sırasında listelenir" der; web'de öneri alanı hiç görünmez. */
  isExtension: boolean;
}

/** Kullanıcı girdisini kalıba çevirir; geçersizse null. Şema ve boşluk atılır, küçük harfe çevrilir. */
export function normalizeTrackedPattern(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[?#].*$/, '');
  return cleaned.length > 0 && cleaned.length <= MAX_PATTERN_CHARS ? cleaned : null;
}

function statusLine(enabled: boolean, count: number): string {
  if (!enabled) {
    return count > 0
      ? `Kapalı: tüm servisler izleniyor (${count} adres kayıtlı).`
      : 'Kapalı: tüm servislerin hataları izleniyor.';
  }
  return count > 0
    ? 'Listede olmayan servislerin hataları bulguya girmez.'
    : 'Liste boş: tüm servisler izleniyor. Adres ekledikçe kısıtlanır.';
}

/**
 * "Hangi servisleri takip edeyim?" kartı. Özellik isteğe bağlıdır: anahtar kapalıyken hiçbir şey değişmez ve
 * kayıtlı liste korunur. Açıkken liste düzenlenir ve oturumda hata veren servisler tek tıkla eklenir.
 */
export function TrackedServicesCard({
  enabled,
  onToggle,
  tracked,
  onChange,
  observedHosts = [],
  isExtension,
}: TrackedServicesCardProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  function add(pattern: string) {
    const normalized = normalizeTrackedPattern(pattern);
    if (!normalized) {
      setError(`Geçerli bir adres yaz (en fazla ${MAX_PATTERN_CHARS} karakter).`);
      return false;
    }
    if (tracked.includes(normalized)) {
      setError('Bu adres zaten listede.');
      return false;
    }
    if (tracked.length >= MAX_PATTERNS) {
      setError(`En fazla ${MAX_PATTERNS} adres izlenebilir.`);
      return false;
    }
    setError(null);
    onChange([...tracked, normalized]);
    return true;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (add(draft)) setDraft('');
  }

  // Zaten izlenen servis tekrar önerilmez
  const suggestions = observedHosts.filter((h) => !matchesTrackedEndpoint(`https://${h.host}/`, tracked));
  const showSuggestions = isExtension || suggestions.length > 0;

  return (
    <div className="qc-card">
      <div className="qc-list-row qc-row-center">
        <div className="qc-row-main">
          <div className="qc-row-title">Yalnızca seçtiğim servisleri izle</div>
          <div className="qc-row-meta">{statusLine(enabled, tracked.length)}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="Yalnızca seçtiğim servisleri izle"
          aria-checked={enabled}
          className="qc-switch"
          onClick={() => onToggle(!enabled)}
        />
      </div>

      {enabled && (
        <div className="qc-card-pad qc-stack qc-gap-14">
          <form onSubmit={handleSubmit} noValidate>
            <label className="qc-label" htmlFor="pref-tracked-endpoint">
              Servis adresi
            </label>
            <div className="qc-add-row">
              <input
                id="pref-tracked-endpoint"
                className="qc-input qc-mono"
                placeholder="api.kurum.com veya /graphql"
                autoComplete="off"
                spellCheck={false}
                value={draft}
                aria-invalid={error ? true : undefined}
                aria-describedby="pref-tracked-hint"
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
              />
              <button type="submit" className="qc-btn qc-btn-sm" disabled={draft.trim() === ''}>
                <Plus size={14} aria-hidden="true" /> Ekle
              </button>
            </div>
            {error ? (
              <div className="qc-inline-alert is-danger" role="alert">
                {error}
              </div>
            ) : (
              <div className="qc-row-meta" id="pref-tracked-hint">
                Alan adı, alan adı/yol ya da yalnızca /yol yazabilirsin.
              </div>
            )}
          </form>

          {tracked.length > 0 && (
            <ul className="qc-tracked-list" aria-label="Takip edilen adresler">
              {tracked.map((pattern) => (
                <li key={pattern} className="qc-tracked-item">
                  <span className="qc-mono qc-tracked-name">{pattern}</span>
                  <button
                    type="button"
                    className="qc-icon-btn"
                    aria-label={`${pattern} adresini listeden kaldır`}
                    onClick={() => onChange(tracked.filter((p) => p !== pattern))}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {showSuggestions && (
            <div>
              <h3 className="qc-label">Kayıtta hata veren servisler</h3>
              {suggestions.length === 0 ? (
                <p className="qc-row-meta qc-m-0">
                  {observedHosts.length > 0
                    ? 'Hata veren tüm servisler zaten izleniyor.'
                    : 'Kayıt sırasında hata veren servisler burada listelenir.'}
                </p>
              ) : (
                <ul className="qc-tracked-list" aria-label="Hata veren servisler">
                  {suggestions.map((h) => (
                    <li key={h.host} className="qc-tracked-item">
                      <span className="qc-tracked-name">
                        <span className="qc-mono">{h.host}</span>
                        <span className="qc-row-meta">{h.count} hata</span>
                      </span>
                      <button
                        type="button"
                        className="qc-btn qc-btn-sm qc-btn-ghost"
                        aria-label={`${h.host} servisini izle`}
                        onClick={() => add(h.host)}
                      >
                        İzle
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
