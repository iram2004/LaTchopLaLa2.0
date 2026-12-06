// Logique metier du module "users" : profil et adresses (F-05).
import bcrypt from 'bcrypt';
import { prisma } from '../../core/prisma.js';
import { badRequest, notFound } from '../../core/errors.js';

const profileSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  isAvailable: true,
  zone: true,
  createdAt: true,
};

export function createUsersService({ database = prisma, password = bcrypt } = {}) {
  const findOwnedAddress = async (userId, id) => {
    const address = await database.address.findFirst({ where: { id, userId } });
    if (!address) throw notFound('Adresse introuvable');
    return address;
  };

  return {
    async getProfile(userId) {
      const user = await database.user.findUnique({ where: { id: userId }, select: profileSelect });
      if (!user) throw notFound('Utilisateur introuvable');
      const addresses = await database.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      return { ...user, addresses };
    },

    async updateProfile(user, input) {
      const data = { ...input };
      if (data.zone !== undefined && user.role !== 'COURIER') {
        throw badRequest('La zone ne concerne que les livreurs');
      }
      return database.user.update({ where: { id: user.id }, data, select: profileSelect });
    },

    async changePassword(userId, { currentPassword, newPassword }) {
      const user = await database.user.findUnique({ where: { id: userId } });
      if (!user) throw notFound('Utilisateur introuvable');
      if (!(await password.compare(currentPassword, user.passwordHash))) {
        throw badRequest('Mot de passe actuel incorrect');
      }
      const passwordHash = await password.hash(newPassword, 12);
      await database.$transaction([
        database.user.update({ where: { id: userId }, data: { passwordHash } }),
        database.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
      return { message: 'Mot de passe modifie : reconnectez-vous sur vos autres appareils' };
    },

    async listAddresses(userId) {
      return database.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
    },

    // La premiere adresse devient l'adresse par defaut ; une seule adresse par defaut a la fois.
    async createAddress(userId, input) {
      return database.$transaction(async (tx) => {
        const count = await tx.address.count({ where: { userId } });
        const isDefault = input.isDefault ?? count === 0;
        if (isDefault) {
          await tx.address.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.address.create({ data: { ...input, userId, isDefault } });
      });
    },

    async updateAddress(userId, id, input) {
      await findOwnedAddress(userId, id);
      return database.$transaction(async (tx) => {
        if (input.isDefault === true) {
          await tx.address.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.address.update({ where: { id }, data: input });
      });
    },

    async setDefaultAddress(userId, id) {
      return this.updateAddress(userId, id, { isDefault: true });
    },

    // Suppression : les commandes gardent l'adresse figee (Order.deliveryAddress).
    async deleteAddress(userId, id) {
      const address = await findOwnedAddress(userId, id);
      await database.$transaction(async (tx) => {
        await tx.address.delete({ where: { id } });
        if (address.isDefault) {
          const next = await tx.address.findFirst({
            where: { userId },
            orderBy: { createdAt: 'asc' },
          });
          if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
        }
      });
      return { id, deleted: true };
    },
  };
}

const usersService = createUsersService();
export default usersService;
