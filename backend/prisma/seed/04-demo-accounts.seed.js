// Proprietaire : A. Comptes de demonstration supplementaires (mot de passe : Password123!) :
// un client, un restaurateur valide avec son restaurant ouvert, et un livreur disponible.
// Idempotent : rien n'est recree si les comptes ou le restaurant existent deja.
import bcrypt from 'bcrypt';

const DEMO_RESTAURANT = 'Le Ndole Demo';

export default async function seed(prisma) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const users = [
    {
      name: 'Client Demo',
      email: 'client.demo@latchoplala.test',
      role: 'CLIENT',
      phone: '+237670000001',
    },
    {
      name: 'Restaurateur Demo',
      email: 'resto.demo@latchoplala.test',
      role: 'RESTAURATEUR',
      phone: '+237670000002',
      zone: 'Centre-ville',
    },
    {
      name: 'Livreur Demo',
      email: 'livreur.demo@latchoplala.test',
      role: 'COURIER',
      phone: '+237670000003',
      zone: 'Centre-ville',
      isAvailable: true,
    },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { status: 'ACTIVE', ...u, passwordHash },
    });
  }

  const owner = await prisma.user.findUnique({ where: { email: 'resto.demo@latchoplala.test' } });
  if (await prisma.restaurant.findFirst({ where: { ownerId: owner.id, name: DEMO_RESTAURANT } }))
    return;

  await prisma.restaurant.create({
    data: {
      ownerId: owner.id,
      name: DEMO_RESTAURANT,
      description: 'Restaurant de demonstration',
      cuisine: 'Camerounaise',
      deliveryZone: 'Centre-ville',
      deliveryFee: 500,
      estimatedMins: 30,
      openingHours: { text: 'Tous les jours, 10 h - 22 h' },
      isOpen: true,
      status: 'ACTIVE',
      categories: {
        create: [
          {
            name: 'Plats',
            position: 0,
            dishes: {
              create: [
                { name: 'Ndole complet', description: 'Ndole, crevettes et plantain', price: 3000 },
                { name: 'Poulet DG', price: 4000 },
                { name: 'Jus de bissap', price: 500 },
              ],
            },
          },
        ],
      },
    },
  });
}
