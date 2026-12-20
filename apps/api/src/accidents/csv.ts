/** Lecture d'un fichier CSV d'accidents, sans base de données (US-401). */
import { COLONNES_ACCIDENTS, type ColonneAccident } from '@irap/shared';

/** Compare sans accents, sans majuscules et sans espaces en trop. */
export const normaliser = (texte: string) =>
  texte
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

interface LigneBrute {
  ligne: number;
  champs: string[];
}

/** Découpe le texte en lignes et en champs ; les guillemets protègent un séparateur ou un retour à la ligne. */
export function decouperCsv(texte: string, separateur: string): LigneBrute[] {
  const lignes: LigneBrute[] = [];
  let champs: string[] = [];
  let champ = '';
  let guillemets = false;
  let numero = 1;
  let debut = 1;
  const finirLigne = () => {
    champs.push(champ);
    if (champs.some((c) => c.trim() !== '')) lignes.push({ ligne: debut, champs: champs.map((c) => c.trim()) });
    champs = [];
    champ = '';
  };
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]!;
    if (c === '\n') numero += 1;
    if (guillemets) {
      if (c !== '"') champ += c;
      else if (texte[i + 1] === '"') {
        champ += '"';
        i += 1;
      } else guillemets = false;
    } else if (c === '"' && champ.trim() === '') {
      champ = '';
      guillemets = true;
    } else if (c === separateur) {
      champs.push(champ);
      champ = '';
    } else if (c === '\n') {
      finirLigne();
      debut = numero;
    } else if (c !== '\r') champ += c;
  }
  finirLigne();
  return lignes;
}

export type ValeursLigne = Record<ColonneAccident, string>;
/** Une ligne du fichier : ses valeurs par colonne, ou le motif qui empêche de la lire. */
export type LigneLue = { ligne: number } & ({ valeurs: ValeursLigne } | { motif: string });

/** Excel en français sépare par « ; », d'autres logiciels par « , » ou une tabulation : on prend le plus fréquent dans les titres. */
function trouverSeparateur(titres: string): string {
  const compter = (s: string) => titres.split(s).length;
  return [';', ',', '\t'].sort((a, b) => compter(b) - compter(a))[0]!;
}

export function lireCsvAccidents(brut: string): { lignes: LigneLue[] } | { erreur: string } {
  const texte = brut.replace(/^\uFEFF/, '');
  const premiere = texte.split('\n').find((l) => l.trim() !== '');
  if (premiere === undefined) return { erreur: 'Le fichier est vide' };
  const [titres, ...donnees] = decouperCsv(texte, trouverSeparateur(premiere));
  const colonnes = titres!.champs.map(normaliser);
  const absentes = COLONNES_ACCIDENTS.filter((c) => !colonnes.includes(c));
  if (absentes.length > 0) {
    return { erreur: `La première ligne doit donner les titres des colonnes : ${COLONNES_ACCIDENTS.join(', ')}. Il manque : ${absentes.join(', ')}` };
  }
  if (donnees.length === 0) return { erreur: 'Le fichier ne contient que les titres, aucun accident' };
  return {
    lignes: donnees.map(({ ligne, champs }) =>
      champs.length === colonnes.length
        ? { ligne, valeurs: Object.fromEntries(COLONNES_ACCIDENTS.map((c) => [c, champs[colonnes.indexOf(c)]!])) as ValeursLigne }
        : { ligne, motif: `${champs.length} colonne${champs.length > 1 ? 's' : ''} au lieu de ${colonnes.length}` },
    ),
  };
}
