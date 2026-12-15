/**
 * Données de démonstration (TS-02), construites sans base pour être testées.
 * Le tracé de la route de démo est APPROXIMATIF : 25 km au nord-ouest de Médenine.
 * Remplacez-le par le vrai tracé avec « npm run import-trace » (voir README).
 */
import {
  CODES_ATTRIBUTS,
  PARAMETRES_DEFAUT,
  PAS_SEGMENT_KM,
  type LigneGeoJSON,
  type Role,
} from '@irap/shared';
import { destination, point } from '@turf/turf';
import { decouper, type Morceau } from '../geo/pk';

export const NOM_ROUTE_DEMO = 'RN1 (démo)';

/** 5 tronçons de 5 km partant de Médenine vers le nord-ouest : environ 25 km. */
export function traceDemo(): LigneGeoJSON {
  const depart: [number, number] = [10.5055, 33.3549];
  const caps = [325, 330, 335, 328, 322];
  const coordinates: [number, number][] = [depart];
  let courant = depart;
  for (const cap of caps) {
    const suivant = destination(point(courant), 5, cap, { units: 'kilometers' }).geometry.coordinates;
    courant = [Number(suivant[0]!.toFixed(6)), Number(suivant[1]!.toFixed(6))];
    coordinates.push(courant);
  }
  return { type: 'LineString', coordinates };
}

export interface DonneesDemo {
  utilisateurs: { nom: string; email: string; roles: Role[] }[];
  route: {
    nom: string;
    classe: 'RN';
    pkDebut: number;
    pkFin: number;
    trace: LigneGeoJSON;
    troncons: {
      pkDebut: number;
      pkFin: number;
      vitesseLimite: number;
      pietonsAttendus: boolean;
      cyclistesAttendus: boolean;
    }[];
    demo: true;
  };
  campagne: { sens: 'aller'; date: Date; vehicule: string; pasPhotoKm: number; statut: 'preparee' };
  segments: (Morceau & { attributs: { nom: string }[] })[];
  parametres: { cle: string; valeur: unknown }[];
}

export function construireDemo(emailAdmin: string): DonneesDemo {
  const trace = traceDemo();
  const route = {
    nom: NOM_ROUTE_DEMO,
    classe: 'RN' as const,
    pkDebut: 0,
    pkFin: 25,
    trace,
    // Traversée d'agglomération fictive entre les PK 10 et 12.
    troncons: [
      { pkDebut: 0, pkFin: 10, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false },
      { pkDebut: 10, pkFin: 12, vitesseLimite: 50, pietonsAttendus: true, cyclistesAttendus: true },
      { pkDebut: 12, pkFin: 25, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false },
    ],
    demo: true as const,
  };

  return {
    utilisateurs: [
      { nom: 'Administrateur', email: emailAdmin, roles: ['administrateur'] },
      { nom: 'Collecteur démo', email: 'collecteur@irap.local', roles: ['collecteur'] },
      { nom: 'Valideur démo', email: 'valideur@irap.local', roles: ['valideur'] },
      { nom: 'Consultant démo', email: 'consultant@irap.local', roles: ['consultant'] },
    ],
    route,
    campagne: { sens: 'aller', date: new Date('2026-11-21'), vehicule: 'Voiture de l’équipe (démo)', pasPhotoKm: 0.1, statut: 'preparee' },
    // Les segments naissent avec la campagne (décision de conception), attributs encore vides.
    segments: decouper(trace, route.pkDebut, route.pkFin, PAS_SEGMENT_KM).map((m) => ({
      ...m,
      attributs: CODES_ATTRIBUTS.map((nom) => ({ nom })),
    })),
    parametres: Object.entries(PARAMETRES_DEFAUT).map(([cle, valeur]) => ({ cle, valeur })),
  };
}
