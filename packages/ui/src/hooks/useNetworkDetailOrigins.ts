import { useEffect, useState } from 'react';
import type { HostBridge } from '../host-bridge.js';
import type { NetworkDetailOriginsControl } from '../components/MissingNetworkDetails.js';

/**
 * Ayrıntısı kaydedilecek ek servis kökenleri. Köprü desteklemiyorsa (web) undefined döner ve liste satırında
 * yalnızca neden yazılır. Ekleme "Ağ ayrıntılarını kaydet" tercihini de açar: testçi ayrıntıyı açıkça istemiştir.
 */
export function useNetworkDetailOrigins(bridge: HostBridge, onAdded: () => void) {
  const [origins, setOrigins] = useState<string[]>([]);
  const read = bridge.getNetworkDetailOrigins;
  const write = bridge.setNetworkDetailOrigins;
  useEffect(() => {
    let mounted = true;
    read?.().then((next) => mounted && setOrigins(next), () => undefined);
    return () => { mounted = false; };
  }, [read]);

  if (!read || !write) return undefined;
  async function save(next: string[]): Promise<boolean> {
    try {
      setOrigins(await write!(next));
      return true;
    } catch {
      return false;
    }
  }
  return {
    origins,
    add: async (origin) => {
      const saved = await save([...origins, origin]);
      if (saved) onAdded();
      return saved;
    },
    remove: (origin: string) => save(origins.filter((item) => item !== origin)),
  } satisfies NetworkDetailOriginsControl & { remove: (origin: string) => Promise<boolean> };
}
