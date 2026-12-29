/** Effet de contre-mesures sur un segment (US-308) : lecture seule, rien n'est écrit en base. */
import {
  appliquerContreMesures,
  calculerEtoiles,
  completerAttributs,
  type AttributSegment,
  type CodeAttribut,
  type CodeContreMesure,
  type Simulation,
} from '@irap/shared';
import { Segment } from '../models';
import { lireValeurs } from '../parametres/parametres';
import { versCalcul } from './calcul';

/** null : segment inconnu. 'incomplet' : pas d'étoiles, donc rien à comparer. */
export async function simulerSegment(id: string, mesures: readonly CodeContreMesure[]): Promise<Simulation | 'incomplet' | null> {
  const s = await Segment.findById(id).lean();
  if (!s) return null;
  const calcul = versCalcul(s);
  if (!calcul || s.statut !== 'valide') return 'incomplet';
  const attributs = Object.fromEntries(completerAttributs(s.attributs as AttributSegment[]).map((a) => [a.nom, a.valeurFinale])) as Record<CodeAttribut, string>;
  const donnees = {
    vitesseKmh: calcul.vitesseKmh,
    // Une contre-mesure ne change pas qui circule : on garde ce que le calcul enregistré avait retenu.
    pietonsPresents: calcul.resultats.pietons.statut === 'calcule',
    cyclistesPresents: calcul.resultats.cyclistes.statut === 'calcule',
  };
  const parametres = await lireValeurs();
  return {
    avant: calculerEtoiles({ ...donnees, attributs }, parametres),
    apres: calculerEtoiles({ ...donnees, attributs: appliquerContreMesures(attributs, mesures) }, parametres),
  };
}
