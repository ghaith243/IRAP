import { useEffect, useState, useSyncExternalStore } from 'react';
import { fileEnvoi } from './envoi';
import { lireEspace, stockagePhotos, type CompteursEnvoi, type EspaceStockage } from './stockage';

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

/** Place utilisée et restante sur le téléphone, relue toutes les `periodeMs` (et quand `declencheur` change). */
export function useEspace(declencheur: unknown = null, periodeMs = 15000): EspaceStockage | null {
  const [espace, setEspace] = useState<EspaceStockage | null>(null);
  useEffect(() => {
    let actif = true;
    const relire = () => void lireEspace().then((e) => actif && setEspace(e));
    relire();
    const minuteur = window.setInterval(relire, periodeMs);
    return () => {
      actif = false;
      window.clearInterval(minuteur);
    };
  }, [declencheur, periodeMs]);
  return espace;
}

/** Réveille la file d'envoi à l'ouverture de l'écran, et suit son état (US-109). */
export function useEnvoi(): { version: number; sessionExpiree: boolean } {
  useEffect(() => fileEnvoi.reveiller(), []);
  return useSyncExternalStore(fileEnvoi.abonner, fileEnvoi.lireEtat);
}

/** Photos à envoyer, en échec et envoyées d'une campagne, relues quand `version` change. */
export function useCompteurs(campagne: string | undefined, version: number): CompteursEnvoi | null {
  const [compteurs, setCompteurs] = useState<CompteursEnvoi | null>(null);
  useEffect(() => {
    if (!campagne) return;
    let actif = true;
    stockagePhotos
      .compteurs(campagne)
      .then((c) => actif && setCompteurs(c))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [campagne, version]);
  return compteurs;
}
