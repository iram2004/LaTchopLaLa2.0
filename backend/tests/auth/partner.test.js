// Tests F-04 : inscription restaurateur / livreur en attente de validation ; GET /auth/me.
import { jest } from '@jest/globals';

const notifyAdmins = jest.fn();
jest.unstable_mockModule('../../src/modules/notifications/service.js', () => ({ notifyAdmins }));
const { createAuthService } = await import('../../src/modules/auth/service.js');
const { registerPartnerSchema } = await import('../../src/modules/auth/schemas.js');

const config = {
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: 7,
  MAIL_FROM: 'test@latchoplala.test',
  MAIL_TRANSPORT: 'smtp',
  SMTP_HOST: 'localhost',
  SMTP_PORT: 1025,
  FRONTEND_URL: 'http://localhost:5173',
};

function setup() {
  const sendMail = jest.fn().mockResolvedValue({});
  const database = {
    user: {
      create: jest.fn(async ({ data }) => ({ id: 'u1', ...data })),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const service = createAuthService({
    database,
    password: { hash: jest.fn().mockResolvedValue('hash') },
    mailer: { createTransport: jest.fn(() => ({ sendMail })) },
    config,
  });
  return { service, database, sendMail };
}

describe('registerPartner', () => {
  it('seuls les roles RESTAURATEUR et COURIER sont acceptes', () => {
    const base = { name: 'Jean', email: 'j@test.cm', phone: '690000000', password: 'password123' };
    expect(registerPartnerSchema.safeParse({ ...base, role: 'ADMIN' }).success).toBe(false);
    expect(
      registerPartnerSchema.safeParse({ ...base, role: 'COURIER', zone: 'Akwa' }).success,
    ).toBe(true);
  });

  it('cree le compte en PENDING, envoie l e-mail et previent les admins', async () => {
    const { service, database, sendMail } = setup();
    const result = await service.registerPartner({
      name: 'Jean',
      email: 'J@Test.cm',
      phone: '690000000',
      password: 'password123',
      role: 'COURIER',
      zone: 'Akwa',
    });
    expect(database.user.create.mock.calls[0][0].data).toMatchObject({
      email: 'j@test.cm',
      role: 'COURIER',
      status: 'PENDING',
      zone: 'Akwa',
    });
    expect(sendMail.mock.calls[0][0].text).toContain('validation');
    expect(sendMail.mock.calls[0][0].subject).toBe(
      'Votre compte est en cours de validation - LaTchopLaLa',
    );
    expect(notifyAdmins).toHaveBeenCalled();
    expect(result.user.status).toBe('PENDING');
    // Feedback affiche par le frontend apres l'inscription.
    expect(result.pendingValidation).toBe(true);
    expect(result.message).toBe(
      'Votre compte est en cours de validation. Vous recevrez un e-mail.',
    );
  });

  it('me renvoie le profil sans mot de passe', async () => {
    const { service, database } = setup();
    database.user.findUnique.mockResolvedValue({ id: 'u1', name: 'Jean', role: 'CLIENT' });
    expect(await service.me('u1')).toEqual({ id: 'u1', name: 'Jean', role: 'CLIENT' });
    expect(database.user.findUnique.mock.calls[0][0].select.passwordHash).toBeUndefined();
  });
});
