// Tests HTTP (Supertest) : authentification, compte suspendu, SSE ?token=, validation Zod.
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

const prismaMock = { user: { findUnique: jest.fn() } };
jest.unstable_mockModule('../src/core/prisma.js', () => ({ prisma: prismaMock }));

const { default: request } = await import('supertest');
const { default: app } = await import('../src/app.js');

const tokenFor = (role, sub = '11111111-1111-1111-1111-111111111111') =>
  jwt.sign({ type: 'access', role }, process.env.JWT_ACCESS_SECRET, {
    subject: sub,
    expiresIn: '15m',
  });

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.user.findUnique.mockResolvedValue({ status: 'ACTIVE', role: 'RESTAURATEUR' });
});

describe('routes', () => {
  it('401 sans jeton sur une route protegee', async () => {
    const res = await request(app).get('/api/v1/orders');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('403 pour un compte suspendu meme avec un jeton valide (F-52)', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ status: 'SUSPENDED', role: 'CLIENT' });
    const res = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${tokenFor('CLIENT')}`);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Compte suspendu');
  });

  it('403 si le role ne convient pas', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ status: 'ACTIVE', role: 'COURIER' });
    const res = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${tokenFor('COURIER')}`);
    expect(res.status).toBe(403);
  });

  it('refus sans motif : 400 avant tout acces a la base (F-41)', async () => {
    const res = await request(app)
      .patch('/api/v1/orders/22222222-2222-2222-2222-222222222222/status')
      .set('Authorization', `Bearer ${tokenFor('RESTAURATEUR')}`)
      .send({ status: 'REFUSED' });
    expect(res.status).toBe(400);
    expect(res.body.details.reason).toBeDefined();
  });

  it('SSE : jeton accepte en query sur /api/v1/events', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ status: 'ACTIVE', role: 'CLIENT' });
    const req = request(app).get(`/api/v1/events?token=${tokenFor('CLIENT')}`);
    const res = await new Promise((resolve, reject) => {
      req
        .buffer(false)
        .parse((response, callback) => {
          response.once('data', (chunk) => {
            resolve({
              status: response.statusCode,
              type: response.headers['content-type'],
              chunk: String(chunk),
            });
            response.destroy();
            callback(null, null);
          });
        })
        .end((err) => err && err.code !== 'ECONNRESET' && reject(err));
    });
    expect(res.status).toBe(200);
    expect(res.type).toContain('text/event-stream');
  });

  it('SSE : jeton invalide refuse', async () => {
    const res = await request(app).get('/api/v1/notifications/stream?token=faux');
    expect(res.status).toBe(401);
  });

  it('pagination bornee : size > 100 refuse', async () => {
    const res = await request(app).get('/api/v1/restaurants?size=500');
    expect(res.status).toBe(400);
  });
});
