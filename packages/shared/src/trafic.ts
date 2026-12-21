/** TMJA (trafic moyen journalier annuel) d'une route ou d'une portion de route (F4.3, US-403). */

export const ANNEE_TMJA_MIN = 1990;
export const TMJA_MAX = 200_000;

/** Corps de POST /traffic. Portion : PK de début et de fin tous deux vides (toute la route) ou tous deux remplis. */
export interface CorpsTrafic {
  route: string;
  tmja: number | string;
  annee: number | string;
  pkDebut?: number | string | null;
  pkFin?: number | string | null;
}

/** Une mesure lue (GET /traffic). pkDebut et pkFin null : la mesure vaut pour toute la route. */
export interface MesureTrafic {
  id: string;
  route: { id: string; nom: string };
  tmja: number;
  annee: number;
  pkDebut: number | null;
  pkFin: number | null;
  source: 'saisie' | 'fictif';
}

export interface TraficValide {
  tmja: number;
  annee: number;
  pkDebut: number | null;
  pkFin: number | null;
}

const lireNombre = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const vide = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Contrôle une mesure ; `route` donne les PK de la route pour vérifier la portion. */
export function verifierTrafic(
  corps: Omit<CorpsTrafic, 'route'>,
  route: { pkDebut: number; pkFin: number },
  anneeCourante = new Date().getFullYear(),
): { trafic: TraficValide } | { champs: Record<string, string> } {
  const champs: Record<string, string> = {};
  const tmja = lireNombre(corps.tmja);
  if (tmja === null || !Number.isInteger(tmja) || tmja <= 0 || tmja > TMJA_MAX) {
    champs.tmja = `Un nombre entier de véhicules par jour, plus grand que 0 (au plus ${TMJA_MAX.toLocaleString('fr-FR')})`;
  }
  const annee = lireNombre(corps.annee);
  if (annee === null || !Number.isInteger(annee) || annee < ANNEE_TMJA_MIN || annee > anneeCourante) {
    champs.annee = `L'année de mesure est obligatoire, de ${ANNEE_TMJA_MIN} à ${anneeCourante}`;
  }
  let pkDebut: number | null = null;
  let pkFin: number | null = null;
  if (!(vide(corps.pkDebut) && vide(corps.pkFin))) {
    pkDebut = lireNombre(corps.pkDebut);
    pkFin = lireNombre(corps.pkFin);
    if (pkDebut === null) champs.pkDebut = 'PK de début attendu (ou laissez les deux PK vides pour toute la route)';
    else if (pkDebut < route.pkDebut || pkDebut >= route.pkFin) champs.pkDebut = `Le PK doit être compris entre ${route.pkDebut} et ${route.pkFin}`;
    if (pkFin === null) champs.pkFin = 'PK de fin attendu (ou laissez les deux PK vides pour toute la route)';
    else if (pkFin > route.pkFin || pkFin <= route.pkDebut) champs.pkFin = `Le PK doit être compris entre ${route.pkDebut} et ${route.pkFin}`;
    else if (pkDebut !== null && pkFin <= pkDebut) champs.pkFin = 'Le PK de fin doit être supérieur au PK de début';
    if (pkDebut !== null && pkFin !== null && pkDebut <= route.pkDebut && pkFin >= route.pkFin) {
      // Une portion qui couvre toute la route est une mesure de toute la route.
      pkDebut = null;
      pkFin = null;
    }
  }
  if (Object.keys(champs).length > 0) return { champs };
  const arrondi = (pk: number | null) => (pk === null ? null : Math.round(pk * 1000) / 1000);
  return { trafic: { tmja: tmja!, annee: annee!, pkDebut: arrondi(pkDebut), pkFin: arrondi(pkFin) } };
}

/**
 * TMJA retenu pour une section et une période (règle fixée en conception) :
 * 1. on garde les mesures qui couvrent le milieu de la section ; une mesure de portion passe avant une mesure de toute la route ;
 * 2. parmi elles, la plus récente dans la période ; sinon la plus proche de la période (à égalité, la plus récente).
 * null : aucun TMJA, la section n'aura que la densité (F4.6).
 */
export function tmjaRetenu<M extends Pick<TraficValide, 'tmja' | 'annee' | 'pkDebut' | 'pkFin'>>(
  mesures: readonly M[],
  section: { pkDebut: number; pkFin: number },
  periode: { debut: number; fin: number },
): M | null {
  const milieu = (section.pkDebut + section.pkFin) / 2;
  const portions = mesures.filter((m) => m.pkDebut !== null && m.pkFin !== null && m.pkDebut <= milieu && milieu < m.pkFin);
  const candidates = portions.length > 0 ? portions : mesures.filter((m) => m.pkDebut === null);
  if (candidates.length === 0) return null;
  const ecart = (a: number) => (a < periode.debut ? periode.debut - a : a > periode.fin ? a - periode.fin : 0);
  return [...candidates].sort((a, b) => ecart(a.annee) - ecart(b.annee) || b.annee - a.annee)[0]!;
}
