import { HelpTip } from './HelpTip.js';
import type { UsageLine } from '../usage-line.js';

/** AI yanıtının sağlayıcı token kullanımı: tek sakin satır; yerel tahmin yalnızca `?` ipucunda. */
export function UsageMeta({ usage }: { usage: UsageLine }) {
  return (
    <div className="qc-row-meta qc-mt-0 qc-usage-meta" data-testid="llm-usage">
      <span>{usage.text}</span>
      {usage.estimate && (
        <HelpTip
          label="Token sayısı hakkında"
          text={`Sayılar sağlayıcıdan gelir. ${usage.estimate}.`}
        />
      )}
    </div>
  );
}
