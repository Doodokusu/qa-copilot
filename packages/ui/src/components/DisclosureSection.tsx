import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export interface DisclosureSectionProps {
  id: string;
  title: string;
  /** Kapalıyken başlığın altında görünen tek satır: bölümde ne olduğunu söyler. */
  summary?: string | undefined;
  open: boolean;
  onToggle: () => void;
  /** Kaynak göstergesi, sınır uyarısı gibi durumlar; kapalıyken de başlık satırında kalır. */
  meta?: ReactNode;
  children: ReactNode;
}

/**
 * Başlığa katlanan ayrıntı bölümü (tasarım becerisi §2.4). Temel alanlar bunu kullanmaz, her zaman açıktır.
 * İçerik `hidden` ile DOM'da kalır: kapatmak yazılan değeri silmez.
 */
export function DisclosureSection({ id, title, summary, open, onToggle, meta, children }: DisclosureSectionProps) {
  const bodyId = `${id}-section-body`;
  return (
    // Bölüme ad verilmez: başlık metni alanın etiketidir (aria-labelledby) ve iki öğe aynı adı taşımasın
    <section className={open ? 'qc-disclosure is-open' : 'qc-disclosure'}>
      <div className="qc-disclosure-head">
        <h2 className="qc-disclosure-title">
          <button type="button" className="qc-disclosure-toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
            <ChevronRight size={16} strokeWidth={1.8} className="qc-disclosure-chevron" aria-hidden="true" />
            <span className="qc-disclosure-text">
              <span id={`${id}-section-title`} className="qc-disclosure-label">{title}</span>
              {!open && summary && <span className="qc-disclosure-summary">{summary}</span>}
            </span>
          </button>
        </h2>
        {meta}
      </div>
      <div id={bodyId} className="qc-disclosure-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
