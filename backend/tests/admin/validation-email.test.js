// F-04 : quand l'administration valide un compte partenaire, il recoit un e-mail de felicitations.
import { jest } from '@jest/globals';

const prismaMock = {
  user: { findUnique: jest.fn(), update: jest.fn() },
};
const notify = jest.fn();
const syncOwnerRestaurants = jest.fn();

jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/modules/notifications/service.js', () => ({
  notify,
  notifyMany: jest.fn(),
  notifyAdmins: jest.fn(),
}));
jest.unstable_mockModule('../../src/modules/restaurants/publication.js', () => ({
  syncOwnerRestaurants,
}));

const { validatePartner, ACCOUNT_VALIDATED_MESSAGE } =
  await import('../../src/modules/admin/service.js');

beforeEach(() => jest.clearAllMocks());

describe('validation d un compte partenaire', () => {
  it.each(['RESTAURATEUR', 'COURIER'])('envoie l e-mail de felicitations (%s)', async (role) => {
    const user = { id: 'u1', name: 'Awa', email: 'awa@test.cm', role, status: 'PENDING' };
    prismaMock.user.findUnique.mockResolvedValue(user);
    prismaMock.user.update.mockResolvedValue({ ...user, status: 'ACTIVE' });

    const result = await validatePartner('u1', 'admin-1');

    expect(result.status).toBe('ACTIVE');
    expect(ACCOUNT_VALIDATED_MESSAGE).toBe(
      'Félicitations, votre compte a été validé par l’administration',
    );
    const [userId, payload] = notify.mock.calls[0];
    expect(userId).toBe('u1');
    expect(payload).toMatchObject({
      type: 'ACCOUNT_VALIDATED',
      email: 'awa@test.cm',
      content: ACCOUNT_VALIDATED_MESSAGE,
    });
    expect(payload.subject).toContain('Félicitations');
    expect(payload.emailText).toContain('Bonjour Awa');
    expect(payload.emailText).toContain(ACCOUNT_VALIDATED_MESSAGE);
    expect(payload.emailText).toContain('/connexion');
    expect(syncOwnerRestaurants).toHaveBeenCalledTimes(role === 'RESTAURATEUR' ? 1 : 0);
  });

  it('n envoie rien si le compte est deja actif', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'u1', role: 'COURIER', status: 'ACTIVE' });
    await expect(validatePartner('u1', 'admin-1')).rejects.toMatchObject({ status: 409 });
    expect(notify).not.toHaveBeenCalled();
  });
});
