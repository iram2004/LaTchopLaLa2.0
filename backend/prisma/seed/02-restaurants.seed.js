// Proprietaire : A. Restaurants de demonstration (valides et ouverts) avec categories, plats et options.
// Ordre garanti par le prefixe numerique du nom de fichier (01 = comptes, 02 = restaurants).
export default async function seed(prisma) {
  const owner = await prisma.user.findUnique({ where: { email: 'resto@latchoplala.test' } });
  if (!owner || (await prisma.restaurant.count()) > 0) return;

  await prisma.restaurant.create({
    data: {
      ownerId: owner.id,
      name: 'Chez Mama Demo',
      description: 'Cuisine locale de demonstration',
      cuisine: 'Camerounaise',
      deliveryZone: 'Centre-ville',
      deliveryFee: 500,
      estimatedMins: 35,
      isOpen: true,
      status: 'ACTIVE',
      categories: {
        create: [
          {
            name: 'Plats',
            position: 1,
            dishes: {
              create: [
                {
                  name: 'Ndole et plantain',
                  description: 'Ndole aux crevettes',
                  price: 2500,
                  options: {
                    create: [
                      { groupName: 'Accompagnement', name: 'Miondo', priceDelta: 0 },
                      { groupName: 'Accompagnement', name: 'Plantain mur', priceDelta: 200 },
                      { groupName: 'Supplements', name: 'Viande supplementaire', priceDelta: 700 },
                    ],
                  },
                },
                {
                  name: 'Poulet DG',
                  description: 'Poulet, plantain, legumes',
                  price: 3500,
                  options: {
                    create: [
                      { groupName: 'Taille', name: 'Portion normale', priceDelta: 0 },
                      { groupName: 'Taille', name: 'Grande portion', priceDelta: 1000 },
                    ],
                  },
                },
                { name: 'Eru', description: 'Eru et water fufu', price: 2000 },
              ],
            },
          },
          {
            name: 'Boissons',
            position: 2,
            dishes: {
              create: [
                { name: 'Jus de gingembre', price: 500 },
                { name: 'Jus de foleré', price: 500 },
              ],
            },
          },
        ],
      },
    },
  });

  await prisma.restaurant.create({
    data: {
      ownerId: owner.id,
      name: 'Grillades du Wouri',
      description: 'Poisson braise et soya',
      cuisine: 'Grillades',
      deliveryZone: 'Centre-ville',
      deliveryFee: 700,
      estimatedMins: 45,
      isOpen: true,
      status: 'ACTIVE',
      categories: {
        create: [
          {
            name: 'Braises',
            position: 1,
            dishes: {
              create: [
                { name: 'Bar braise', description: 'Avec baton de manioc', price: 4500 },
                { name: 'Soya de boeuf', price: 1500 },
              ],
            },
          },
        ],
      },
    },
  });
}
