import type { EvidenceFile } from '@qa-copilot/core';
import { EyeOff } from 'lucide-react';
import { StateView } from './StateView.js';

export interface EvidenceFacts {
  network: number;
  console: number;
  steps: number;
}

export interface EvidenceCardProps {
  /** Maskelenmiş paketteki ekran görüntüsü (görsel blur zaten işlenmiş hâlde). */
  screenshot?: EvidenceFile | undefined;
  facts: EvidenceFacts;
  /** Verilirse görselin yanında "Alan gizle" eylemi sunulur (kalıcı görsel gizleme). */
  onHideAreas?: (() => void) | undefined;
}

/**
 * Bulgunun kanıtı: gerçek ekran görüntüsü, kaç alanın gizlendiği ve olay sayaçları.
 * Burada gösterilen görsel, Jira'ya ve .zip'e giden görselle aynıdır.
 */
export function EvidenceCard({ screenshot, facts, onHideAreas }: EvidenceCardProps) {
  const blurred = screenshot?.blurredAreasCount ?? 0;
  const hasImage = Boolean(screenshot?.dataUrl);

  return (
    <div className="qc-card qc-evidence">
      <div className="qc-evidence-head">
        <h2 className="qc-h2">Kanıt</h2>
        {hasImage && (
          <span className={`qc-evidence-note ${blurred > 0 ? 'is-hidden' : ''}`}>
            {blurred > 0 ? `${blurred} alan gizlendi` : 'Görselde gizlenen alan yok'}
          </span>
        )}
        {hasImage && onHideAreas && (
          <button
            type="button"
            className="qc-btn qc-btn-sm qc-evidence-action"
            aria-label={blurred > 0 ? 'Gizlenen alanları düzenle' : 'Görselde alan gizle'}
            onClick={onHideAreas}
          >
            <EyeOff size={14} aria-hidden="true" /> {blurred > 0 ? 'Alanı düzenle' : 'Alan gizle'}
          </button>
        )}
      </div>

      {hasImage ? (
        <figure className="qc-evidence-figure">
          <img
            className="qc-evidence-img"
            src={screenshot!.dataUrl}
            alt="Yakalanan ekran görüntüsü"
            decoding="async"
          />
        </figure>
      ) : (
        <StateView
          variant="empty"
          title="Ekran görüntüsü eklenmedi"
          description="Rapor yine de adımlar ve hata kayıtlarıyla hazır."
        />
      )}

      <ul className="qc-facts" aria-label="Kanıt özeti">
        <li className={facts.network > 0 ? 'has-error' : ''}>
          <b className="qc-tabular">{facts.network}</b>
          <span>ağ hatası</span>
        </li>
        <li className={facts.console > 0 ? 'has-error' : ''}>
          <b className="qc-tabular">{facts.console}</b>
          <span>konsol hatası</span>
        </li>
        <li>
          <b className="qc-tabular">{facts.steps}</b>
          <span>adım</span>
        </li>
      </ul>
    </div>
  );
}
