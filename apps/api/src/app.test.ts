import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { lireConfigAuth } from './auth/configuration';

// Ces tests tournent sans MongoDB ni service IA : on vérifie que l'API le dit clairement.
const auth = lireConfigAuth({ JWT_SECRET: 'secret-de-test-assez-long-pour-etre-accepte-123' });
const app = createApp(auth, { verifierIA: async () => 'indisponible' });

describe('API', () => {
  it('GET /api/v1/health répond même sans base ni IA', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ api: 'ok', mongo: 'indisponible', ia: 'indisponible' });
  });

  it('GET /api/v1/routes renvoie 503 tant que la base est injoignable', async () => {
    const res = await request(app).get('/api/v1/routes');
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('base_indisponible');
  });

  it('renvoie une erreur JSON 404 sur une route inconnue', async () => {
    const res = await request(app).get('/api/v1/nexiste-pas');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ code: 'introuvable', message: 'Route inconnue', details: null });
  });
});
