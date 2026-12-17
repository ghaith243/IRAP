/** Compteurs d'envoi d'une campagne, avec le bouton « Réessayer » (US-109). */
import { fileEnvoi } from './envoi';
import type { CompteursEnvoi } from './stockage';

const pluriel = (n: number) => (n > 1 ? 's' : '');

/** « 126 envoyées · 2 en échec · 1 à envoyer » */
export function TexteEnvoi({ compteurs }: { compteurs: CompteursEnvoi }) {
  const { envoyees, echec, aEnvoyer } = compteurs;
  return (
    <span data-testid="compteurs-envoi">
      {envoyees} envoyée{pluriel(envoyees)} · <span className={echec > 0 ? 'envoi-echec' : undefined}>{echec} en échec</span>
      {aEnvoyer > 0 && ` · ${aEnvoyer} à envoyer`}
    </span>
  );
}

export function BoutonReessayer({ campagne, compteurs, grand = false }: { campagne: string; compteurs: CompteursEnvoi | null; grand?: boolean }) {
  if (!compteurs || compteurs.echec === 0) return null;
  return (
    <button type="button" className={grand ? 'grand' : undefined} onClick={() => void fileEnvoi.reessayer(campagne)}>
      Réessayer
    </button>
  );
}

export function AlerteSession({ expiree }: { expiree: boolean }) {
  if (!expiree) return null;
  return (
    <p className="alerte" role="alert">
      Votre session a expiré : les photos restent sur le téléphone. Reconnectez-vous pour reprendre l’envoi.
    </p>
  );
}
