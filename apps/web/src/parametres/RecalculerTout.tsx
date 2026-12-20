/** Relance le calcul des étoiles de toutes les campagnes commencées, après un changement de paramètre (US-306). */
import type { BilanCalcul, CampagneGestion } from '@irap/shared';
import { useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';

export function RecalculerTout() {
  const [etat, setEtat] = useState<{ type: 'calcul' | 'fini' | 'erreur'; texte: string } | null>(null);

  async function recalculer() {
    setEtat({ type: 'calcul', texte: 'Calcul…' });
    try {
      const campagnes = (await appelApi<CampagneGestion[]>('/campaigns?vue=gestion')).filter((c) => c.statut !== 'preparee');
      let segments = 0;
      for (const c of campagnes) segments += (await appelApi<BilanCalcul>(`/campaigns/${c.id}/compute`, { methode: 'POST' })).calcules;
      setEtat({ type: 'fini', texte: `Étoiles recalculées : ${segments} segment${segments > 1 ? 's' : ''}, ${campagnes.length} campagne${campagnes.length > 1 ? 's' : ''}.` });
    } catch (e) {
      setEtat({ type: 'erreur', texte: messageErreur(e) });
    }
  }

  return (
    <div className="recalculer">
      <button type="button" onClick={() => void recalculer()} disabled={etat?.type === 'calcul'}>
        Recalculer les étoiles
      </button>
      <span className="discret">À faire après avoir changé un facteur ou une bande : les étoiles déjà calculées ne changent pas seules.</span>
      {etat && (
        <p className={etat.type === 'erreur' ? 'alerte' : etat.type === 'fini' ? 'ecart-ok' : 'discret'} role={etat.type === 'erreur' ? 'alert' : 'status'}>
          {etat.texte}
        </p>
      )}
    </div>
  );
}
