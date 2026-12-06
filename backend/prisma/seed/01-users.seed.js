// Proprietaire : A. Comptes de demonstration pour chaque role (mot de passe : Password123!).
import bcrypt from 'bcrypt';

export default async function seed(prisma) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const users = [
    { name: 'Admin LaTchopLaLa', email: 'admin@latchoplala.test', role: 'ADMIN' },
    { name: 'Client Test', email: 'client@latchoplala.test', role: 'CLIENT' },
    { name: 'Restaurateur Test', email: 'resto@latchoplala.test', role: 'RESTAURATEUR' },
    {
      name: 'Livreur Test',
      email: 'livreur@latchoplala.test',
      role: 'COURIER',
      isAvailable: true,
      zone: 'Centre-ville',
    },
    // Comptes professionnels en attente, pour tester la validation par l'administrateur (F-04)
    {
      name: 'Restaurateur En Attente',
      email: 'resto.attente@latchoplala.test',
      role: 'RESTAURATEUR',
      status: 'PENDING',
    },
    {
      name: 'Livreur En Attente',
      email: 'livreur.attente@latchoplala.test',
      role: 'COURIER',
      status: 'PENDING',
    },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { status: 'ACTIVE', ...u, phone: '+237600000000', passwordHash },
    });
  }

  const client = await prisma.user.findUnique({ where: { email: 'client@latchoplala.test' } });
  if ((await prisma.address.count({ where: { userId: client.id } })) === 0) {
    await prisma.address.create({
      data: {
        userId: client.id,
        label: 'Maison',
        street: 'Rue Joss',
        district: 'Bonanjo',
        city: 'Douala',
        isDefault: true,
      },
    });
  }
}
