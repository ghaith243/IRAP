/**
 * Calcul du Star Rating Score (SRS) et des étoiles d'un segment (cahier des charges §3.3, US-301 et US-302).
 * Module pur : il reçoit les attributs, la vitesse et les paramètres, et ne lit pas la base.
 */
import type { CodeAttribut } from './attributs';
import type { CategorieUsagers, LigneGeoJSON } from './domaine';
import { etoilesDepuisSrs, valeurTranche, type CleParametre, type Tranche, type ValeurParametre } from './parametres';
import type { Troncon } from './troncons';

/** Types de collision : sortie de route, frontale, intersection, piéton, cycliste le long de la route et en intersection. */
export const TYPES_COLLISION = ['sr', 'cf', 'ci', 'pl', 'cl', 'cc'] as const;
export type TypeCollision = (typeof TYPES_COLLISION)[number];

export const LIBELLES_COLLISION: Record<TypeCollision, string> = {
  sr: 'Sortie de route',
  cf: 'Collision frontale',
  ci: 'Collision en intersection',
  pl: 'Piéton le long de la route',
  cl: 'Cycliste le long de la route',
  cc: 'Cycliste en intersection',
};

export const LIBELLES_CATEGORIE: Record<CategorieUsagers, string> = {
  occupants: 'Occupants',
  motocyclistes: 'Motocyclistes',
  pietons: 'Piétons',
  cyclistes: 'Cyclistes',
};

/** Un terme du SRS : score = probabilité × gravité × facteur de vitesse. */
export interface Terme {
  type: TypeCollision;
  probabilite: number;
  gravite: number;
  /** null pour les piétons et les cyclistes : leur gravité dépend déjà de la vitesse. */
  facteurVitesse: number | null;
  score: number;
}

export type ResultatCategorie = { statut: 'calcule'; srs: number; etoiles: number; termes: Terme[] } | { statut: 'non_applicable' };
export type Resultats = Record<CategorieUsagers, ResultatCategorie>;

/** Toutes les valeurs des paramètres, par clé. */
export type ValeursParametres = Record<CleParametre, ValeurParametre>;

export interface DonneesCalcul {
  /** Les 8 valeurs finales, validées par un humain. */
  attributs: Record<CodeAttribut, string>;
  vitesseKmh: number;
  /** Faux : catégorie « non applicable » sur ce segment (voir presenceUsagers). */
  pietonsPresents: boolean;
  cyclistesPresents: boolean;
}

/** Efface les erreurs de virgule flottante : 1,4 × 6 vaut 8,399999999999999, et 4,9999999 donnerait une étoile de trop. */
const arrondi = (x: number) => Math.round(x * 1e6) / 1e6;

export function calculerEtoiles({ attributs: a, vitesseKmh, pietonsPresents, cyclistesPresents }: DonneesCalcul, p: ValeursParametres): Resultats {
  const nombre = (cle: CleParametre) => p[cle] as number;
  const selon = (cle: CleParametre, valeur: string) => {
    const f = (p[cle] as Record<string, number>)[valeur];
    if (f === undefined) throw new Error(`Le paramètre ${cle} n'a pas de facteur pour « ${valeur} »`);
    return f;
  };
  // Le cahier des charges donne des tranches en km/h entiers (« 50 ou moins », « 51 à 70 »).
  const v = Math.round(vitesseKmh);
  const selonVitesse = (cle: CleParametre) => valeurTranche(p[cle] as readonly Tranche[], v);

  const terme = (type: TypeCollision, probabilite: number, gravite: number, facteurVitesse: number | null): Terme => ({
    type,
    probabilite: arrondi(probabilite),
    gravite,
    facteurVitesse,
    score: arrondi(probabilite * gravite * (facteurVitesse ?? 1)),
  });
  const resultat = (categorie: CategorieUsagers, termes: Terme[]): ResultatCategorie => {
    const srs = arrondi(termes.reduce((somme, t) => somme + t.score, 0));
    return { statut: 'calcule', srs, etoiles: etoilesDepuisSrs(p[`bandes.${categorie}`] as readonly number[], srs), termes };
  };

  // Une glissière présente décide de la gravité, quel que soit l'obstacle derrière (décision de conception, exemples 2 et 7).
  const heurte = a.glissiere === 'presente' ? 'glissiere' : a.obstacle;
  const vehicule = (categorie: 'occupants' | 'motocyclistes') =>
    resultat(categorie, [
      terme('sr', selon('sr.probabilite', a.accotement), selon(`sr.gravite.${categorie}`, heurte), selonVitesse('vitesse.facteur')),
      terme('cf', selon('cf.probabilite', a.separation), nombre(`cf.gravite.${categorie}`), selonVitesse('vitesse.facteur')),
      terme('ci', selon('ci.probabilite', a.intersection), nombre(`ci.gravite.${categorie}`), selonVitesse('vitesse.facteur')),
    ]);

  const visibles = a.pietons_cyclistes === 'oui';
  const fois = (cle: CleParametre) => (visibles ? nombre(cle) : 1);
  return {
    occupants: vehicule('occupants'),
    motocyclistes: vehicule('motocyclistes'),
    pietons: pietonsPresents
      ? resultat('pietons', [terme('pl', selon('pl.probabilite', a.trottoir) * fois('pl.multiplicateur_visibles'), selonVitesse('pl.gravite'), null)])
      : { statut: 'non_applicable' },
    cyclistes: cyclistesPresents
      ? resultat('cyclistes', [
          terme('cl', selon('cl.probabilite', a.accotement) * fois('cl.multiplicateur_visibles'), selonVitesse('cycliste.gravite'), null),
          terme('cc', selon('cc.probabilite', a.intersection), selonVitesse('cycliste.gravite'), null),
        ])
      : { statut: 'non_applicable' },
  };
}

/**
 * Ce que les tronçons disent d'un segment ; null si aucun ne le couvre. À cheval sur deux tronçons, on garde le cas le
 * plus défavorable : la vitesse la plus élevée, et les usagers attendus sur l'un ou l'autre.
 */
export function tronconDuSegment(
  troncons: readonly Troncon[],
  segment: { pkDebut: number; pkFin: number },
): Pick<Troncon, 'vitesseLimite' | 'pietonsAttendus' | 'cyclistesAttendus'> | null {
  // Au mètre près : deux PK qui se touchent ne se chevauchent pas.
  const touches = troncons.filter((t) => Math.min(t.pkFin, segment.pkFin) - Math.max(t.pkDebut, segment.pkDebut) > 0.0005);
  if (touches.length === 0) return null;
  return {
    vitesseLimite: Math.max(...touches.map((t) => t.vitesseLimite)),
    pietonsAttendus: touches.some((t) => t.pietonsAttendus),
    cyclistesAttendus: touches.some((t) => t.cyclistesAttendus),
  };
}

/** Comme dans le rapport de l'ONSR : la plus élevée entre la vitesse limite et la vitesse pratiquée (moyenne GPS). */
export const vitesseDeCalcul = (vitesseLimite: number, vitesseMoyenne: number | null) => Math.max(vitesseLimite, vitesseMoyenne ?? 0);

/** Le calcul d'un segment, tel que l'API le renvoie (US-301). */
export interface CalculSegment {
  /** Vitesse utilisée : la plus élevée entre la limite et la moyenne GPS. */
  vitesseKmh: number;
  vitesseLimite: number;
  resultats: Resultats;
  le: string;
}

/** Réponse de POST /campaigns/:id/compute. */
export interface BilanCalcul {
  calcules: number;
  /** Segments non validés, ou sans tronçon : jamais d'étoiles (F3.2). */
  incomplets: number;
}

export interface EtatEtoiles extends BilanCalcul {
  /** Un paramètre ou la route a changé depuis le calcul, ou des segments validés n'ont pas encore d'étoiles. */
  aRecalculer: boolean;
}

/** Un segment sur la carte des étoiles (US-303). */
export interface ProprietesEtoiles {
  id: string;
  numero: number;
  pkDebut: number;
  pkFin: number;
  /** Étoiles par catégorie (null : non applicable), ou null si le segment est incomplet. */
  etoiles: Record<CategorieUsagers, number | null> | null;
}

/** Réponse de GET /campaigns/:id/stars, en GeoJSON : les quatre catégories à la fois, pour en changer sans attendre. */
export interface CarteEtoiles {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: LigneGeoJSON; properties: ProprietesEtoiles }[];
}

const CAUSES: Record<'obstacle' | 'accotement' | 'separation' | 'intersection' | 'trottoir', Record<string, string>> = {
  obstacle: { lt_5m: 'obstacle à moins de 5 m sans glissière', ge_5m: 'obstacle à 5 m ou plus sans glissière' },
  accotement: { large: 'accotement large', etroit: 'accotement étroit', absent: 'accotement absent' },
  separation: {
    terre_plein: 'terre-plein central',
    marquage_visible: 'sens séparés par un simple marquage',
    marquage_efface: 'marquage central effacé ou absent',
  },
  intersection: { aucune: 'aucune intersection', giratoire: 'giratoire', t_ou_x: 'intersection en T ou en X' },
  trottoir: { present: 'piétons sur le trottoir', absent: 'pas de trottoir' },
};

/** Ce qui pèse le plus dans le SRS : le terme le plus élevé, dit avec l'attribut de la route qui l'explique (F3.5). */
export function facteurDominant(termes: readonly Terme[], a: Record<CodeAttribut, string>): { type: TypeCollision; cause: string } {
  const { type } = termes.reduce((max, t) => (t.score > max.score ? t : max));
  const cause = {
    sr: (a.glissiere === 'absente' && CAUSES.obstacle[a.obstacle]) || CAUSES.accotement[a.accotement],
    cf: CAUSES.separation[a.separation],
    ci: CAUSES.intersection[a.intersection],
    pl: CAUSES.trottoir[a.trottoir],
    cl: CAUSES.accotement[a.accotement],
    cc: CAUSES.intersection[a.intersection],
  }[type];
  return { type, cause: cause ?? LIBELLES_COLLISION[type].toLowerCase() };
}

/** Un segment à 1 ou 2 étoiles dans GET /campaigns/:id/worst?category= (US-305) : le SRS le plus élevé d'abord. */
export interface SegmentDangereux {
  id: string;
  pkDebut: number;
  pkFin: number;
  srs: number;
  etoiles: number;
  /** Le terme le plus élevé du SRS, et l'attribut qui l'explique. */
  facteur: { type: TypeCollision; cause: string };
}

/** Kilomètres d'une catégorie d'usagers, par niveau (US-304). */
export interface StatistiquesCategorie {
  /** Index 0 à 4 : 1 à 5 étoiles. */
  kmParEtoiles: [number, number, number, number, number];
  kmNonApplicable: number;
  kmIncomplet: number;
  kmTotal: number;
  /** Part du linéaire noté (hors « non applicable » et « incomplet ») à 3 étoiles ou plus ; null si rien n'est noté. */
  part3Plus: number | null;
}

/** Réponse de GET /campaigns/:id/stats. */
export interface StatistiquesCampagne {
  /** Paramètre stats.cible_3_etoiles : 0,75 pour 75 %. */
  cible: number;
  categories: Record<CategorieUsagers, StatistiquesCategorie>;
}

const km = (x: number) => Math.round(x * 1000) / 1000;

/** Pourcentages calculés sur la longueur des segments, pas sur leur nombre (F3.4). */
export function statistiquesEtoiles(
  segments: readonly Pick<ProprietesEtoiles, 'pkDebut' | 'pkFin' | 'etoiles'>[],
): Record<CategorieUsagers, StatistiquesCategorie> {
  const pour = (categorie: CategorieUsagers): StatistiquesCategorie => {
    const parEtoiles = [0, 0, 0, 0, 0];
    let na = 0;
    let incomplet = 0;
    for (const s of segments) {
      const longueur = Math.max(0, s.pkFin - s.pkDebut);
      const e = s.etoiles === null ? undefined : s.etoiles[categorie];
      if (e === undefined) incomplet += longueur;
      else if (e === null) na += longueur;
      else parEtoiles[e - 1]! += longueur;
    }
    const note = parEtoiles.reduce((a, b) => a + b, 0);
    return {
      kmParEtoiles: parEtoiles.map(km) as StatistiquesCategorie['kmParEtoiles'],
      kmNonApplicable: km(na),
      kmIncomplet: km(incomplet),
      kmTotal: km(note + na + incomplet),
      part3Plus: note > 0 ? Math.round(((parEtoiles[2]! + parEtoiles[3]! + parEtoiles[4]!) / note) * 10000) / 10000 : null,
    };
  };
  return { occupants: pour('occupants'), motocyclistes: pour('motocyclistes'), pietons: pour('pietons'), cyclistes: pour('cyclistes') };
}
