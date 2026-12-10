import type { NetworkBodyCaptureState, NetworkRequest } from '@qa-copilot/core';

type NetworkDetails = Pick<NetworkRequest, 'requestHeaders' | 'responseHeaders' | 'requestBody' | 'responseBody' | 'bodyCapture'>;

const BODY_STATUS: Record<NetworkBodyCaptureState, string> = {
  captured: 'Gövde görüntülenemedi.',
  empty: 'Gövde boş.',
  unavailable: 'Gövdeye erişilemedi.',
  'too-large': 'Gövde boyut sınırını aştı.',
};

export function formatMaskedBody(raw: string, limit = 1500): string {
  const trimmed = raw.trim();
  let formatted = trimmed;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      formatted = JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      formatted = trimmed;
    }
  }
  return formatted.length > limit ? `${formatted.slice(0, limit)}\n… (kısaltıldı)` : formatted;
}

export function NetworkRequestDetails({ entry }: { entry: NetworkDetails }) {
  return (
    <div className="qc-stack qc-gap-3">
      {([
        ['İstek başlıkları', entry.requestHeaders], ['Yanıt başlıkları', entry.responseHeaders],
      ] as const).map(([label, headers]) => (
        <div className="qc-inspector-block" key={label}>
          <span className="qc-inspector-k">{label}</span>
          {headers && Object.keys(headers).length > 0 ? (
            <pre className="qc-code qc-code-compact" tabIndex={0} aria-label={label}>
              {Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join('\n')}
            </pre>
          ) : <span className="qc-row-meta">Başlık kaydedilmedi.</span>}
        </div>
      ))}
      {([
        ['İstek gövdesi', entry.requestBody, entry.bodyCapture?.request],
        ['Yanıt gövdesi', entry.responseBody, entry.bodyCapture?.response],
      ] as const).map(([label, body, state]) => (
        <div className="qc-inspector-block" key={label}>
          <span className="qc-inspector-k">{label}</span>
          {body !== undefined ? (
            <pre className="qc-code qc-code-compact" tabIndex={0} aria-label={label}>{formatMaskedBody(body, 24_000)}</pre>
          ) : <span className="qc-row-meta">{state ? BODY_STATUS[state] : 'Gövde kaydedilmedi.'}</span>}
        </div>
      ))}
    </div>
  );
}
