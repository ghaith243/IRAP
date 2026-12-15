import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { PositionGps } from './declencheur';
import { StockagePhotos, construireMetadonnees, resumeEspace } from './stockage';

const position: PositionGps = {
  lat: 33.35,
  lon: 10.5,
  precisionM: 4.2,
  vitesseMs: 13.8889,
  capDeg: 92,
  horodatage: Date.UTC(2026, 11, 15, 9, 30, 0),
};
const contexte = { campagne: 'c1', route: 'r1' };
const images = () => ({
  image: new Blob(['grande'], { type: 'image/jpeg' }),
  miniature: new Blob(['petite'], { type: 'image/jpeg' }),
  largeur: 1280,
  hauteur: 720,
});

let compteur = 0;
const ouverts: StockagePhotos[] = [];
function nouveauStockage() {
  compteur += 1;
  const s = new StockagePhotos(`test-${compteur}`);
  ouverts.push(s);
  return s;
}
afterEach(async () => {
  await Promise.all(ouverts.splice(0).map((s) => s.fermer()));
});

describe('construireMetadonnees', () => {
  it('reprend la position GPS avec les noms du modèle Photo de l’API', () => {
    const m = construireMetadonnees(contexte, position);
    expect(m).toMatchObject({
      campagne: 'c1',
      route: 'r1',
      lat: 33.35,
      lon: 10.5,
      precisionM: 4.2,
      capDeg: 92,
      prisLe: '2026-12-15T09:30:00.000Z',
    });
    expect(m.vitesseKmh).toBeCloseTo(50, 2);
    expect(m.clientId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('met null pour le cap et la vitesse absents ou invalides', () => {
    const m = construireMetadonnees(contexte, { ...position, vitesseMs: null, capDeg: Number.NaN });
    expect(m.capDeg).toBeNull();
    expect(m.vitesseKmh).toBeNull();
  });

  it('crée un identifiant différent à chaque photo', () => {
    const a = construireMetadonnees(contexte, position);
    const b = construireMetadonnees(contexte, position);
    expect(a.clientId).not.toBe(b.clientId);
  });
});

describe('StockagePhotos', () => {
  it('enregistre l’image, la miniature et les métadonnées avec le statut « à envoyer »', async () => {
    const s = nouveauStockage();
    const m = construireMetadonnees(contexte, position);
    await s.ajouter(m, images());

    const relue = await s.lire(m.clientId);
    expect(relue?.statut).toBe('a_envoyer');
    expect(relue?.metadonnees).toEqual(m);
    expect(relue?.largeur).toBe(1280);
    expect(await relue?.image.text()).toBe('grande');
    expect(await relue?.miniature.text()).toBe('petite');
  });

  it('range les photos par campagne et les rend dans l’ordre de prise', async () => {
    const s = nouveauStockage();
    const t = (secondes: number) => ({ ...position, horodatage: position.horodatage + secondes * 1000 });
    const tardive = construireMetadonnees(contexte, t(20));
    const precoce = construireMetadonnees(contexte, t(0));
    const autre = construireMetadonnees({ campagne: 'c2', route: 'r1' }, t(10));
    await s.ajouter(tardive, images());
    await s.ajouter(precoce, images());
    await s.ajouter(autre, images());

    expect((await s.lister('c1')).map((p) => p.clientId)).toEqual([precoce.clientId, tardive.clientId]);
    expect(await s.compter('c1')).toBe(2);
    expect(await s.compter('c2')).toBe(1);
    expect(await s.compter('inconnue')).toBe(0);
  });

  it('garde les photos quand on rouvre la base', async () => {
    const s = nouveauStockage();
    const m = construireMetadonnees(contexte, position);
    await s.ajouter(m, images());
    await s.fermer();
    expect(await s.compter('c1')).toBe(1);
  });

  it('refuse deux photos de même identifiant (l’envoi restera idempotent)', async () => {
    const s = nouveauStockage();
    const m = construireMetadonnees(contexte, position);
    await s.ajouter(m, images());
    await expect(s.ajouter(m, images())).rejects.toThrow();
  });
});

describe('resumeEspace', () => {
  const formater = (o: number) => `${o} o`;
  it('donne la place utilisée et restante', () => {
    expect(resumeEspace({ utiliseOctets: 100, quotaOctets: 1000, persistant: true }, formater)).toBe('100 o utilisés · 900 o restants');
  });
  it('ne dit rien si le navigateur ne donne pas d’estimation', () => {
    expect(resumeEspace({ utiliseOctets: null, quotaOctets: null, persistant: null }, formater)).toBeNull();
  });
});
