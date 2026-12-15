import { useEffect, useState, useSyncExternalStore } from 'react';

const PORTRAIT = '(orientation: portrait)';

function abonnerOrientation(rappel: () => void): () => void {
  const m = window.matchMedia(PORTRAIT);
  m.addEventListener('change', rappel);
  return () => m.removeEventListener('change', rappel);
}

/** Vrai quand le téléphone est tenu en portrait. */
export function usePortrait(): boolean {
  return useSyncExternalStore(
    abonnerOrientation,
    () => window.matchMedia(PORTRAIT).matches,
    () => false,
  );
}

interface Batterie extends EventTarget {
  charging: boolean;
}

/** État de charge via l'API Battery. branche vaut null quand l'API n'existe pas (Safari, Firefox). */
export function useBatterie(): { disponible: boolean; branche: boolean | null } {
  const getBattery = (navigator as Navigator & { getBattery?: () => Promise<Batterie> }).getBattery;
  const [branche, setBranche] = useState<boolean | null>(null);

  useEffect(() => {
    if (!getBattery) return;
    let actif = true;
    let batterie: Batterie | null = null;
    const maj = () => actif && batterie && setBranche(batterie.charging);
    getBattery
      .call(navigator)
      .then((b) => {
        batterie = b;
        maj();
        b.addEventListener('chargingchange', maj);
      })
      .catch(() => undefined);
    return () => {
      actif = false;
      batterie?.removeEventListener('chargingchange', maj);
    };
  }, [getBattery]);

  return { disponible: Boolean(getBattery) && branche !== null, branche };
}
