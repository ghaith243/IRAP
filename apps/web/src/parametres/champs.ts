/** Passe d'un paramètre à des champs de texte, et inversement (US-306). */
import { LIBELLES_VALEURS, type Tranche, type ValeurParametre } from '@irap/shared';
import { nombreOuNull } from '../erreurs';

export interface Champ {
  /** Texte avant le champ. */
  avant: string;
  /** Texte après le champ. */
  apres?: string;
  /** Position dans la valeur : nom d'attribut, rang d'une borne, ou « rang.max » et « rang.valeur » d'une tranche. */
  id: string;
}

const LIBELLES: Record<string, string> = { ...LIBELLES_VALEURS, glissiere: 'Glissière', lt_5m: 'À moins de 5 m, sans glissière' };
const texte = (n: number) => String(n).replace('.', ',');

const estTranches = (v: ValeurParametre): v is readonly Tranche[] => Array.isArray(v) && typeof v[0] === 'object';
const estBornes = (v: ValeurParametre): v is readonly number[] => Array.isArray(v) && typeof v[0] === 'number';

const NIVEAUX = ['Vert', 'Jaune', 'Orange', 'Rouge'];

/** Les champs d'un paramètre ; `cle` choisit le libellé des bornes (étoiles ou niveaux de risque). */
export function lignesDe(valeur: ValeurParametre, cle = ''): Champ[][] {
  if (typeof valeur === 'number') return [[{ id: '', avant: '' }]];
  if (estBornes(valeur) && cle.startsWith('niveaux.')) {
    // Au-delà de la dernière borne : noir (le libellé le dit, pour ne pas décaler le dernier champ).
    return valeur.map((_, i) => [{ id: String(i), avant: i === valeur.length - 1 ? `${NIVEAUX[i]} si < (noir au-delà)` : `${NIVEAUX[i]} si <` }]);
  }
  if (estBornes(valeur)) return valeur.map((_, i) => [{ id: String(i), avant: `${5 - i} étoiles si SRS <` }]);
  if (estTranches(valeur)) {
    return valeur.map((t, i) =>
      t.max === null
        ? [{ id: `${i}.valeur`, avant: 'Au-delà :' }]
        : [
            { id: `${i}.max`, avant: 'Jusqu’à', apres: 'km/h' },
            { id: `${i}.valeur`, avant: ':' },
          ],
    );
  }
  return Object.keys(valeur).map((nom) => [{ id: nom, avant: LIBELLES[nom] ?? nom }]);
}

export type Textes = Record<string, string>;

export function enTextes(valeur: ValeurParametre): Textes {
  if (typeof valeur === 'number') return { '': texte(valeur) };
  if (estTranches(valeur)) {
    return Object.fromEntries(
      valeur.flatMap((t, i) => [...(t.max === null ? [] : [[`${i}.max`, texte(t.max)]]), [`${i}.valeur`, texte(t.valeur)]]),
    ) as Textes;
  }
  return Object.fromEntries(Object.entries(valeur).map(([id, n]) => [id, texte(n as number)]));
}

/** Relit les champs ; `modele` donne la forme attendue. null si un champ n'est pas un nombre. */
export function depuisTextes(modele: ValeurParametre, textes: Textes): ValeurParametre | null {
  const lire = (id: string) => nombreOuNull(textes[id] ?? '');
  if (Object.keys(textes).some((id) => lire(id) === null)) return null;
  if (typeof modele === 'number') return lire('')!;
  if (estTranches(modele)) return modele.map((t, i) => ({ max: t.max === null ? null : lire(`${i}.max`)!, valeur: lire(`${i}.valeur`)! }));
  if (estBornes(modele)) return modele.map((_, i) => lire(String(i))!);
  return Object.fromEntries(Object.keys(modele).map((nom) => [nom, lire(nom)!]));
}

/** Résumé d'une valeur dans l'historique : « Large 1 · Étroit 1,4 · Absent 1,8 ». */
export function resumer(valeur: ValeurParametre): string {
  if (typeof valeur === 'number') return texte(valeur);
  if (estTranches(valeur)) return valeur.map((t) => `${t.max === null ? 'au-delà' : `≤ ${t.max} km/h`} ${texte(t.valeur)}`).join(' · ');
  if (estBornes(valeur)) return valeur.map(texte).join(' · ');
  return Object.entries(valeur)
    .map(([nom, n]) => `${LIBELLES[nom] ?? nom} ${texte(n)}`)
    .join(' · ');
}
