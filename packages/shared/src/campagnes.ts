/** Formes échangées entre l'API et l'application du collecteur (US-106). */
import type { ClasseRoute, LigneGeoJSON, Sens, StatutCampagne } from './domaine';

/** Une campagne dans la liste « mes campagnes » (GET /campaigns). */
export interface CampagneResume {
  id: string;
  routeNom: string;
  sens: Sens;
  /** Date ISO 8601. */
  date: string;
  /** Distance entre deux photos, en km. */
  pasPhotoKm: number;
  statut: StatutCampagne;
  vehicule: string;
}

/** Une campagne avec sa route et le réglage de précision GPS (GET /campaigns/:id). */
export interface CampagneDetail {
  campagne: {
    id: string;
    sens: Sens;
    date: string;
    vehicule: string;
    pasPhotoKm: number;
    statut: StatutCampagne;
  };
  route: {
    id: string;
    nom: string;
    classe: ClasseRoute;
    pkDebut: number;
    pkFin: number;
    trace: LigneGeoJSON;
  };
  /** Précision GPS maximale acceptée, en mètres (paramètre collecte.precision_gps_max_m). */
  precisionMaxM: number;
}
