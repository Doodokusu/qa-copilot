import { AlertCircle, Lock } from 'lucide-react';
import { formatCount, limitState, type FieldSource } from '../field-state.js';

export interface FieldMetaProps {
  /** Alanın `aria-describedby` hedefi: ekran okuyucu durumları alanla birlikte okur. */
  id: string;
  /** Sıfırlama düğmesinin erişilebilir adı için alan adı. */
  label: string;
  source: FieldSource;
  /** Düzenlenmemişken taslak AI/BYO önerisi mi (sıfırlama metnini ve dönülecek kaynağı belirler). */
  baselineIsAi: boolean;
  /** AI son yanıtında bu alanı değiştirdi (rozet "AI güncelledi" olur; düzenlenince "düzenlendi"ye döner). */
  aiChanged?: boolean | undefined;
  /** Yazılan değerden rapora maskeli girecek veri sayısı (yalnızca kullanıcı yazdığında anlamlı). */
  maskedCount: number;
  length: number;
  max: number;
  onReset: () => void;
}

const SOURCE_TEXT: Record<FieldSource, string> = { auto: 'otomatik', ai: 'AI önerisi', edited: 'düzenlendi' };

/**
 * Alan durumları (Dalga D): kaynak rozeti (otomatik / AI önerisi / düzenlendi), maskelenecek veri rozeti ve
 * sınıra yaklaşan karakter sayacı. Renk tek başına taşımaz: her durumun metni var; simgeler süstür (`aria-hidden`).
 * Rozetler alanla `aria-describedby` ile bağlıdır; canlı bölge yoktur (yazarken anons yağmuru olmasın).
 */
export function FieldMeta({ id, label, source, baselineIsAi, aiChanged = false, maskedCount, length, max, onReset }: FieldMetaProps) {
  const limit = limitState(length, max);
  return (
    <div id={id} className="qc-field-meta">
      <span className="qc-pill">{source === 'ai' && aiChanged ? 'AI güncelledi' : SOURCE_TEXT[source]}</span>
      {source === 'edited' && (
        <button type="button" className="qc-link-btn" aria-label={`${label}: ${baselineIsAi ? 'öneriye dön' : 'otomatik metne dön'}`} onClick={onReset}>
          {baselineIsAi ? 'Öneriye dön' : 'Otomatik metne dön'}
        </button>
      )}
      {source === 'edited' && maskedCount > 0 && (
        <span className="qc-pill is-safe is-masked">
          <Lock size={11} aria-hidden="true" />
          {maskedCount} veri maskeli girer
        </span>
      )}
      {limit !== 'ok' && (
        <span className={`qc-pill is-limit ${limit === 'full' ? 'is-danger' : 'is-warn'}`}>
          <AlertCircle size={11} aria-hidden="true" />
          <span className="qc-tabular">
            {formatCount(length)}/{formatCount(max)}
          </span>
          {limit === 'full' ? 'sınıra ulaştı' : 'sınıra yaklaştın'}
        </span>
      )}
    </div>
  );
}
