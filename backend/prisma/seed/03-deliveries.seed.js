// Proprietaire : B. Reglages de la plateforme et code promo de demonstration.
export default async function seed(prisma) {
  await prisma.setting.upsert({
    where: { key: 'cashOnDelivery' },
    update: {},
    create: { key: 'cashOnDelivery', value: true }, // F-35 active pour la demonstration
  });
  await prisma.promoCode.upsert({
    where: { code: 'BIENVENUE10' },
    update: {},
    create: { code: 'BIENVENUE10', type: 'PERCENT', value: 10, usageLimit: 100 },
  });
}
