// Reglages de la plateforme (modele Setting). F-35 : paiement a la livraison active par l'admin.
import { prisma } from '../../core/prisma.js';

export const SETTING_DEFAULTS = Object.freeze({ cashOnDelivery: false });

export async function getSettings(database = prisma) {
  const rows = await database.setting.findMany({
    where: { key: { in: Object.keys(SETTING_DEFAULTS) } },
  });
  const values = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...SETTING_DEFAULTS, ...values };
}

export async function updateSettings(input, database = prisma) {
  await database.$transaction(
    Object.entries(input).map(([key, value]) =>
      database.setting.upsert({ where: { key }, create: { key, value }, update: { value } }),
    ),
  );
  return getSettings(database);
}
