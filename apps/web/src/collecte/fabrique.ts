/** Choix des sources de la collecte : vraies en production, simulées en développement avec ?simulation=1. */
import type { LigneGeoJSON, Sens } from '@irap/shared';
import { cameraSimulee, gpsSimule, modeSimulation, vitesseSimulee } from './simulation';
import { cameraReelle, gpsReel, type SourceCamera, type SourceGps } from './sources';

export { modeSimulation };

export function creerGps(trace: LigneGeoJSON, sens: Sens): SourceGps {
  return modeSimulation() ? gpsSimule(trace.coordinates, sens, { vitesseKmh: vitesseSimulee() }) : gpsReel();
}

export function creerCamera(): SourceCamera {
  return modeSimulation() ? cameraSimulee() : cameraReelle();
}
