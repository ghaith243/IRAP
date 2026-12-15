/**
 * Tronçons d'une route (US-104) : vitesse limite et présence attendue de piétons et de cyclistes entre deux PK.
 * verifierTroncons sert à l'API (PUT /routes/:id/troncons) et à l'écran d'édition, avec les mêmes règles.
 */

export const VITESSE_LIMITE_MIN = 10;
export const VITESSE_LIMITE_MAX = 130;

export interface Troncon {
  pkDebut: number;
  pkFin: number;
  /** km/h, de 10 à 130. */
  vitesseLimite: number;
  pietonsAttendus: boolean;
  cyclistesAttendus: boolean;
}

/** Les PK se comparent au mètre près : on les arrondit à 0,001 km. */
export const arrondiPk = (pk: number): number => Math.round(pk * 1000) / 1000;

/** « 12,5 » : un PK dans un message en français. */
export const libellePk = (pk: number): string => String(arrondiPk(pk)).replace('.', ',');

const estNombre = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Problèmes d'une liste de tronçons pour une route allant de pkDebut à pkFin, en clair. Liste vide : tout va bien.
 * Les tronçons peuvent arriver dans le désordre : ils sont contrôlés dans l'ordre des PK.
 * Chaque problème est signalé une fois ; aucun n'est une exception.
 */
export function verifierTroncons(
  pkDebut: number,
  pkFin: number,
  troncons: readonly Pick<Troncon, 'pkDebut' | 'pkFin' | 'vitesseLimite'>[],
): string[] {
  const problemes: string[] = [];
  const debutRoute = arrondiPk(pkDebut);
  const finRoute = arrondiPk(pkFin);

  if (!estNombre(pkDebut) || !estNombre(pkFin) || finRoute <= debutRoute) {
    return ['Le PK de fin de la route doit être supérieur à son PK de début'];
  }
  if (troncons.length === 0) {
    return [`Aucun tronçon : la route doit être couverte du PK ${libellePk(debutRoute)} au PK ${libellePk(finRoute)}`];
  }

  // Tronçons dont les PK sont exploitables : les autres sont signalés et laissés de côté pour la couverture.
  const valides: { debut: number; fin: number }[] = [];
  for (const t of troncons) {
    if (!estNombre(t.pkDebut) || !estNombre(t.pkFin)) {
      problemes.push('Un tronçon n’a pas de PK de début ou de fin valide');
      continue;
    }
    const debut = arrondiPk(t.pkDebut);
    const fin = arrondiPk(t.pkFin);
    const nom = `Tronçon du PK ${libellePk(debut)} au PK ${libellePk(fin)}`;
    if (fin <= debut) {
      problemes.push(`${nom} : le PK de fin doit être supérieur au PK de début`);
      continue;
    }
    if (!estNombre(t.vitesseLimite) || t.vitesseLimite < VITESSE_LIMITE_MIN || t.vitesseLimite > VITESSE_LIMITE_MAX) {
      problemes.push(`${nom} : la vitesse limite doit être comprise entre ${VITESSE_LIMITE_MIN} et ${VITESSE_LIMITE_MAX} km/h`);
    }
    valides.push({ debut, fin });
  }
  if (valides.length === 0) return problemes;

  valides.sort((a, b) => a.debut - b.debut || a.fin - b.fin);
  if (valides[0]!.debut !== debutRoute) {
    problemes.push(
      `Le premier tronçon commence au PK ${libellePk(valides[0]!.debut)} au lieu du PK de début de la route (${libellePk(debutRoute)})`,
    );
  }

  let finCouverte = valides[0]!.fin;
  for (const t of valides.slice(1)) {
    if (t.debut > finCouverte) {
      problemes.push(`Trou entre le PK ${libellePk(finCouverte)} et le PK ${libellePk(t.debut)}`);
    } else if (t.debut < finCouverte) {
      problemes.push(`Chevauchement entre le PK ${libellePk(t.debut)} et le PK ${libellePk(Math.min(t.fin, finCouverte))}`);
    }
    finCouverte = Math.max(finCouverte, t.fin);
  }

  if (finCouverte !== finRoute) {
    problemes.push(`Le dernier tronçon finit au PK ${libellePk(finCouverte)} au lieu du PK de fin de la route (${libellePk(finRoute)})`);
  }
  return problemes;
}

/**
 * Divise en deux le tronçon qui contient `pk` strictement à l'intérieur : les deux moitiés gardent ses attributs
 * et se touchent au PK, donc les tronçons restent contigus sans saisie. Renvoie un message si c'est impossible.
 */
export function couperAuPk(troncons: readonly Troncon[], pk: number): { troncons: Troncon[] } | { erreur: string } {
  if (!estNombre(pk)) return { erreur: 'Indiquez un PK' };
  const coupe = arrondiPk(pk);
  const i = troncons.findIndex((t) => arrondiPk(t.pkDebut) < coupe && coupe < arrondiPk(t.pkFin));
  if (i < 0) {
    const bord = troncons.some((t) => arrondiPk(t.pkDebut) === coupe || arrondiPk(t.pkFin) === coupe);
    return {
      erreur: bord
        ? `Le PK ${libellePk(coupe)} est déjà une limite entre deux tronçons`
        : `Aucun tronçon ne contient le PK ${libellePk(coupe)} : coupez à l'intérieur d'un tronçon`,
    };
  }
  const t = troncons[i]!;
  const avant: Troncon = { ...t, pkFin: coupe };
  const apres: Troncon = { ...t, pkDebut: coupe };
  return { troncons: [...troncons.slice(0, i), avant, apres, ...troncons.slice(i + 1)] };
}
