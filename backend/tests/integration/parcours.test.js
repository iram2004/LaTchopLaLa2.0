// Test d'integration du parcours complet, sur une VRAIE base PostgreSQL (aucun mock).
// Desactive par defaut. Pour le lancer :
//   1. creer une base de test et appliquer les migrations :
//        DATABASE_URL=postgresql://.../latchoplala_test npx prisma migrate deploy
//   2. RUN_INTEGRATION=1 DATABASE_URL=postgresql://.../latchoplala_test npm test -- integration
// Parcours : inscription -> compte pro valide -> restaurant valide -> menu -> panier -> commande
// -> paiement simule + webhook signe -> acceptation -> preparation -> prete -> course acceptee
// -> recuperation -> livraison par code -> avis.
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../../src/app.js';
import { prisma } from '../../src/core/prisma.js';

const RUN = process.env.RUN_INTEGRATION === '1';
const suite = RUN ? describe : describe.skip;
const api = (path) => `/api/v1${path}`;
const stamp = Date.now();
const password = 'Password123!';

async function login(email) {
  const res = await request(app).post(api('/auth/login')).send({ email, password });
  expect(res.status).toBe(200);
  return res.body.accessToken;
}

suite('parcours complet LaTchopLaLa (integration)', () => {
  const emails = {
    admin: `admin.${stamp}@it.test`,
    client: `client.${stamp}@it.test`,
    resto: `resto.${stamp}@it.test`,
    courier: `livreur.${stamp}@it.test`,
  };
  const t = {};
  const ids = {};

  beforeAll(async () => {
    await prisma.user.create({
      data: {
        name: 'Admin IT',
        email: emails.admin,
        phone: '690000000',
        passwordHash: await bcrypt.hash(password, 4),
        role: 'ADMIN',
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('inscriptions client et professionnels, validation par l admin', async () => {
    const base = { phone: '690000001', password };
    expect(
      (
        await request(app)
          .post(api('/auth/register'))
          .send({ ...base, name: 'Client IT', email: emails.client })
      ).status,
    ).toBe(201);
    const resto = await request(app)
      .post(api('/auth/register/partner'))
      .send({ ...base, name: 'Resto IT', email: emails.resto, role: 'RESTAURATEUR' });
    const courier = await request(app)
      .post(api('/auth/register/partner'))
      .send({ ...base, name: 'Livreur IT', email: emails.courier, role: 'COURIER', zone: 'Akwa' });
    expect(resto.body.user.status).toBe('PENDING');

    // Compte en attente : connexion refusee
    expect(
      (await request(app).post(api('/auth/login')).send({ email: emails.resto, password })).status,
    ).toBe(401);

    t.admin = await login(emails.admin);
    for (const id of [resto.body.user.id, courier.body.user.id]) {
      const res = await request(app)
        .patch(api(`/admin/partners/${id}/validate`))
        .set('Authorization', `Bearer ${t.admin}`);
      expect(res.status).toBe(200);
    }
    t.client = await login(emails.client);
    t.resto = await login(emails.resto);
    t.courier = await login(emails.courier);
  });

  it('restaurant cree, valide, menu publie', async () => {
    const auth = { Authorization: `Bearer ${t.resto}` };
    const created = await request(app)
      .post(api('/restaurants'))
      .set(auth)
      .send({
        name: `Chez IT ${stamp}`,
        cuisine: 'Camerounaise',
        deliveryFee: 500,
        deliveryZone: 'Akwa',
      });
    expect(created.status).toBe(201);
    ids.restaurant = created.body.id;

    const category = await request(app)
      .post(api(`/restaurants/${ids.restaurant}/categories`))
      .set(auth)
      .send({ name: 'Plats' });
    const dish = await request(app)
      .post(api(`/restaurants/${ids.restaurant}/dishes`))
      .set(auth)
      .send({ categoryId: category.body.id, name: 'Ndole', price: 2500 });
    expect(dish.status).toBe(201);
    ids.dish = dish.body.id;
    const option = await request(app)
      .post(api(`/dishes/${ids.dish}/options`))
      .set(auth)
      .send({ groupName: 'Taille', name: 'Grande', priceDelta: 500 });
    ids.option = option.body.id;

    // Invisible tant que l'admin n'a pas valide
    expect((await request(app).get(api(`/restaurants/${ids.restaurant}/menu`))).status).toBe(404);
    expect(
      (
        await request(app)
          .patch(api(`/admin/restaurants/${ids.restaurant}/validate`))
          .set('Authorization', `Bearer ${t.admin}`)
      ).status,
    ).toBe(200);
    await request(app)
      .patch(api(`/restaurants/${ids.restaurant}`))
      .set(auth)
      .send({ isOpen: true });

    const menu = await request(app).get(api(`/restaurants/${ids.restaurant}/menu`));
    expect(menu.status).toBe(200);
    expect(menu.body.categories[0].dishes[0].options[0].priceDelta).toBe(500);
    const search = await request(app).get(api('/restaurants?search=ndole'));
    expect(search.body.items.some((r) => r.id === ids.restaurant)).toBe(true);
  });

  it('panier, commande, paiement simule et webhook', async () => {
    const auth = { Authorization: `Bearer ${t.client}` };
    const cart = await request(app)
      .put(api('/cart'))
      .set(auth)
      .send({ items: [{ dishId: ids.dish, quantity: 2, optionIds: [ids.option] }] });
    expect(cart.status).toBe(200);
    expect(cart.body.subtotal).toBe(6000);

    const order = await request(app)
      .post(api('/orders'))
      .set(auth)
      .send({
        mode: 'DELIVERY',
        address: { street: 'Rue de la Joie', district: 'Akwa', city: 'Douala' },
        note: 'Sans piment',
      });
    expect(order.status).toBe(201);
    expect(order.body).toMatchObject({
      status: 'PENDING_PAYMENT',
      subtotal: 6000,
      deliveryFee: 500,
      total: 6500,
    });
    ids.order = order.body.id;
    expect((await request(app).get(api('/cart')).set(auth)).body.items).toHaveLength(0);

    const payment = await request(app)
      .post(api(`/orders/${ids.order}/payment`))
      .set(auth);
    expect(payment.status).toBe(201);
    const confirm = await request(app)
      .post(api('/payments/mock/confirm'))
      .set(auth)
      .send({ externalRef: payment.body.externalRef, status: 'SUCCEEDED' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.order.status).toBe('PAID');

    // Rejeu du webhook : sans effet
    const again = await request(app)
      .post(api('/payments/mock/confirm'))
      .set(auth)
      .send({ externalRef: payment.body.externalRef, status: 'SUCCEEDED' });
    expect(again.body.alreadyProcessed).toBe(true);

    const notifications = await request(app)
      .get(api('/notifications'))
      .set('Authorization', `Bearer ${t.resto}`);
    expect(notifications.body.items.some((n) => n.type === 'ORDER_NEW')).toBe(true);
  });

  it('acceptation, course acceptee par le livreur, preparation, prete', async () => {
    const resto = { Authorization: `Bearer ${t.resto}` };
    const courier = { Authorization: `Bearer ${t.courier}` };
    await request(app)
      .patch(api('/deliveries/availability'))
      .set(courier)
      .send({ isAvailable: true });

    const accepted = await request(app)
      .patch(api(`/orders/${ids.order}/status`))
      .set(resto)
      .send({ status: 'ACCEPTED' });
    expect(accepted.status).toBe(200);

    const available = await request(app).get(api('/deliveries/available')).set(courier);
    const offer = available.body.items.find((d) => d.orderId === ids.order);
    expect(offer).toBeDefined();
    expect(offer.confirmationCode).toBeUndefined();
    ids.delivery = offer.id;
    expect(
      (
        await request(app)
          .post(api(`/deliveries/${ids.delivery}/accept`))
          .set(courier)
      ).status,
    ).toBe(200);

    // Recuperation impossible tant que la commande n'est pas prete
    expect(
      (
        await request(app)
          .patch(api(`/deliveries/${ids.delivery}/status`))
          .set(courier)
          .send({ status: 'PICKED_UP' })
      ).status,
    ).toBe(409);

    for (const status of ['PREPARING', 'READY']) {
      const res = await request(app)
        .patch(api(`/orders/${ids.order}/status`))
        .set(resto)
        .send({ status });
      expect(res.body.status).toBe(status);
    }
  });

  it('recuperation, livraison par code, avis', async () => {
    const courier = { Authorization: `Bearer ${t.courier}` };
    const client = { Authorization: `Bearer ${t.client}` };
    expect(
      (
        await request(app)
          .patch(api(`/deliveries/${ids.delivery}/status`))
          .set(courier)
          .send({ status: 'PICKED_UP' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(api(`/deliveries/${ids.delivery}/status`))
          .set(courier)
          .send({ status: 'DELIVERING' })
      ).status,
    ).toBe(200);

    const order = await request(app)
      .get(api(`/orders/${ids.order}`))
      .set(client);
    const code = order.body.delivery.confirmationCode;
    expect(code).toMatch(/^\d{4}$/);
    const wrong = code === '0000' ? '1111' : '0000';
    const bad = await request(app)
      .post(api(`/deliveries/${ids.delivery}/confirm`))
      .set(courier)
      .send({ confirmationCode: wrong });
    expect(bad.status).toBe(400);
    expect(bad.body.details.remainingAttempts).toBe(4);

    const ok = await request(app)
      .post(api(`/deliveries/${ids.delivery}/confirm`))
      .set(courier)
      .send({ confirmationCode: code });
    expect(ok.status).toBe(200);
    expect(ok.body.order.status).toBe('DELIVERED');

    const review = await request(app)
      .post(api(`/orders/${ids.order}/review`))
      .set(client)
      .send({ rating: 5, comment: 'Parfait' });
    expect(review.status).toBe(201);
    expect(review.body.restaurantRating).toEqual({ avgRating: 5, ratingCount: 1 });
    expect(
      (
        await request(app)
          .post(api(`/orders/${ids.order}/review`))
          .set(client)
          .send({ rating: 4 })
      ).status,
    ).toBe(409);

    const history = await request(app)
      .get(api(`/orders/${ids.order}/history`))
      .set(client);
    expect(history.body.history.map((h) => h.status)).toEqual([
      'PENDING_PAYMENT',
      'PAID',
      'ACCEPTED',
      'PREPARING',
      'READY',
      'DELIVERING',
      'DELIVERED',
    ]);
  });
});
