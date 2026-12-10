import { useState } from 'react';
import { toNetworkDetailOrigin } from '@qa-copilot/core';

export interface NetworkDetailOriginsControl {
  origins: string[];
  /** Kökeni ayrıntı servislerine ekler; başarısızsa false. */
  add: (origin: string) => Promise<boolean>;
}

/**
 * Başlık ve gövdesi kaydedilmemiş çağrıda nedeni söyler ve tek tıkla servisi ayrıntı kapsamına ekler.
 * `live`: ayrıntılı kayıt şu an sürüyor; ekleme yeni çağrılara hemen uygulanır.
 */
export function MissingNetworkDetails({ url, live, control }: { url: string; live: boolean; control?: NetworkDetailOriginsControl | undefined }) {
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const origin = toNetworkDetailOrigin(url);
  if (!control || !origin) return <span className="qc-row-meta">Bu çağrının ayrıntıları kaydedilmedi.</span>;
  if (control.origins.includes(origin)) {
    return (
      <span className="qc-row-meta" role="status">
        {live ? 'Bu servisin yeni çağrıları ayrıntılı kaydedilir.' : 'Sonraki kayıtta bu servisin ayrıntıları kaydedilir.'}
      </span>
    );
  }
  return (
    <span className="qc-row-meta">
      {live ? 'Bu servis kayıt kapsamı dışında. ' : 'Bu çağrının ayrıntıları kaydedilmedi. '}
      <button type="button" className="qc-text-link" disabled={state === 'saving'}
        onClick={async () => {
          setState('saving');
          setState((await control.add(origin)) ? 'idle' : 'failed');
        }}>
        Bu servisin ayrıntılarını kaydet
      </button>
      {state === 'failed' && <span role="alert"> Eklenemedi. Ayarlar'dan listeyi kontrol et.</span>}
    </span>
  );
}
