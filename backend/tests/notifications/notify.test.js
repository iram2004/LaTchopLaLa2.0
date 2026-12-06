// Tests du service central de notifications : base + e-mail, jamais bloquant.
import { jest } from '@jest/globals';

const prismaMock = {
  notification: { create: jest.fn() },
  user: { findUnique: jest.fn(), findMany: jest.fn() },
};
const sendEmail = jest.fn();
jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/modules/notifications/mailer.js', () => ({ sendEmail }));
jest.unstable_mockModule('../../src/core/logger.js', () => ({
  logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() },
}));

const service = await import('../../src/modules/notifications/service.js');

beforeEach(() => jest.clearAllMocks());

describe('notify', () => {
  it('enregistre, pousse en SSE et envoie l e-mail a l adresse du compte', async () => {
    prismaMock.notification.create.mockResolvedValue({ id: 'n1', userId: 'u1' });
    prismaMock.user.findUnique.mockResolvedValue({ email: 'u1@test.cm' });
    const sse = { write: jest.fn() };
    service.registerSseClient('u1', sse);

    await service.notify('u1', { type: 'ORDER_ACCEPTED', content: 'Acceptee', email: true });

    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: { userId: 'u1', type: 'ORDER_ACCEPTED', content: 'Acceptee' },
    });
    expect(sse.write).toHaveBeenCalledWith(expect.stringContaining('event: notification'));
    expect(sendEmail).toHaveBeenCalledWith('u1@test.cm', expect.any(String), 'Acceptee');
  });

  it('un echec de base ou de SMTP ne leve jamais', async () => {
    prismaMock.notification.create.mockRejectedValue(new Error('db'));
    sendEmail.mockRejectedValue(new Error('smtp'));
    await expect(
      service.notify('u2', { type: 'X', content: 'y', email: 'a@b.cm' }),
    ).resolves.toBeNull();
  });

  it('notifyAdmins cible les administrateurs actifs', async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);
    prismaMock.notification.create.mockResolvedValue({});
    await service.notifyAdmins({ type: 'PARTNER_PENDING', content: 'x' });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(2);
  });
});
