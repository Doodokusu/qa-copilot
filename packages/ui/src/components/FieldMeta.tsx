import { AlertCircle, Lock, PencilLine, Sparkles, Wand2, type LucideIcon } from 'lucide-react';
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
  /**
   * Katlanan bölüm başlığında (tasarım §2.4): kaynak yalnız simgeyle görünür, metni ekran okuyucuya ve ipucuna
   * kalır; başlık dar panelde satırını korur. "AI güncelledi" gibi bir değişiklik yine yazıyla söylenir.
   */
  compact?: boolean;
  /** Boş alanın kaynağı yoktur: "kanıttan dolduruldu" demek özetle çelişir. Düzenlendiyse yine söylenir. */
  empty?: boolean;
}

const SOURCE: Record<FieldSource, { text: string; Icon: LucideIcon }> = {
  auto: { text: 'Kanıttan dolduruldu', Icon: Wand2 },
  ai: { text: 'AI önerisi', Icon: Sparkles },
  edited: { text: 'Düzenlendi', Icon: PencilLine },
};

/** Alan kanıttan ya da AI'dan dolduysa kutuda nötr iz çizgisi görünür; testçi düzenleyince kalkar. */
export function prefilledClass(source: FieldSource): string | undefined {
  return source === 'edited' ? undefined : 'is-prefilled';
}

/**
 * Alan durumları (Dalga D): kaynak göstergesi (kanıttan / AI önerisi / düzenlendi; rozet değil, tasarım §13),
 * maskelenecek veri rozeti ve
 * sınıra yaklaşan karakter sayacı. Renk tek başına taşımaz: her durumun metni var; simgeler süstür (`aria-hidden`).
 * Rozetler alanla `aria-describedby` ile bağlıdır; canlı bölge yoktur (yazarken anons yağmuru olmasın).
 */
export function FieldMeta({
  id,
  label,
  source,
  baselineIsAi,
  aiChanged = false,
  maskedCount,
  length,
  max,
  onReset,
  compact = false,
  empty = false,
}: FieldMetaProps) {
  const limit = limitState(length, max);
  const { text: baseText, Icon } = SOURCE[source];
  const text = source === 'ai' && aiChanged ? 'AI güncelledi' : baseText;
  const iconOnly = compact && !(source === 'ai' && aiChanged);
  return (
    <div id={id} className="qc-field-meta">
      {!(empty && source !== 'edited') && (
        <span className={`qc-source is-${source}`} title={iconOnly ? text : undefined}>
          <Icon size={13} strokeWidth={1.8} aria-hidden="true" />
          {iconOnly ? <span className="qc-sr-only">{text}</span> : text}
        </span>
      )}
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
