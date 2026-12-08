// Logique metier du module "reviews" : un avis (1 a 5) par commande livree, moyenne recalculee (F-51).
import { prisma } from '../../core/prisma.js';
import { ORDER_STATUS } from '../../core/constants/orderStatus.js';
import { badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { pageArgs, paginated } from '../../core/pagination.js';
import { notify } from '../notifications/service.js';

// Un avis peut etre modifie par son auteur pendant 7 jours (pas de nouvel avis : un par commande).
export const REVIEW_EDIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Recalcule note moyenne et nombre d'avis d'un restaurant (dans la transaction appelante).
export async function recomputeRating(tx, restaurantId) {
  const agg = await tx.review.aggregate({
    where: { restaurantId },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const avgRating = Math.round((agg._avg.rating ?? 0) * 10) / 10;
  const ratingCount = agg._count._all;
  await tx.restaurant.update({ where: { id: restaurantId }, data: { avgRating, ratingCount } });
  return { avgRating, ratingCount };
}

export function createReviewsService({ database = prisma, notifier = notify } = {}) {
  return {
    async createReview(orderId, user, { rating, comment }) {
      const result = await database.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { review: true, restaurant: { select: { ownerId: true, name: true } } },
        });
        if (!order || order.clientId !== user.id) throw notFound('Commande introuvable');
        if (order.status !== ORDER_STATUS.DELIVERED) {
          throw forbidden('Vous pourrez noter cette commande apres sa livraison');
        }
        if (order.review) throw conflict('Vous avez deja laisse un avis pour cette commande');
        let review;
        try {
          review = await tx.review.create({
            data: {
              orderId,
              clientId: user.id,
              restaurantId: order.restaurantId,
              rating,
              comment: comment || null,
            },
          });
        } catch (error) {
          if (error?.code === 'P2002')
            throw conflict('Vous avez deja laisse un avis pour cette commande');
          throw error;
        }
        const restaurantRating = await recomputeRating(tx, order.restaurantId);
        return {
          review,
          restaurantRating,
          ownerId: order.restaurant.ownerId,
          number: order.number,
        };
      });
      await notifier(result.ownerId, {
        type: 'REVIEW_NEW',
        content: `Nouvel avis ${rating}/5 sur la commande ${result.number}.`,
      });
      return { ...result.review, restaurantRating: result.restaurantRating };
    },

    async updateReview(orderId, user, { rating, comment }, now = new Date()) {
      if (rating === undefined && comment === undefined) {
        throw badRequest('Indiquez une note ou un commentaire');
      }
      return database.$transaction(async (tx) => {
        const review = await tx.review.findUnique({ where: { orderId } });
        if (!review || review.clientId !== user.id) throw notFound('Avis introuvable');
        if (now.getTime() - new Date(review.createdAt).getTime() > REVIEW_EDIT_WINDOW_MS) {
          throw forbidden('Un avis ne peut plus etre modifie 7 jours apres sa publication');
        }
        const updated = await tx.review.update({
          where: { id: review.id },
          data: {
            ...(rating !== undefined && { rating }),
            ...(comment !== undefined && { comment: comment || null }),
          },
        });
        const restaurantRating = await recomputeRating(tx, review.restaurantId);
        return { ...updated, restaurantRating };
      });
    },

    async getOrderReview(orderId, user) {
      const order = await database.order.findUnique({
        where: { id: orderId },
        include: { review: true, restaurant: { select: { ownerId: true } } },
      });
      const allowed =
        order &&
        (order.clientId === user.id ||
          order.restaurant.ownerId === user.id ||
          user.role === 'ADMIN');
      if (!allowed) throw notFound('Commande introuvable');
      if (!order.review) throw notFound('Aucun avis pour cette commande');
      return order.review;
    },

    // Lecture publique des avis d'un restaurant (nom du client abrege).
    async listRestaurantReviews(restaurantId, { page = 1, size = 20 } = {}) {
      const where = { restaurantId };
      const [total, items, restaurant] = await database.$transaction([
        database.review.count({ where }),
        database.review.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          ...pageArgs({ page, size }),
          select: {
            id: true,
            rating: true,
            comment: true,
            createdAt: true,
            client: { select: { name: true } },
          },
        }),
        database.restaurant.findUnique({
          where: { id: restaurantId },
          select: { avgRating: true, ratingCount: true },
        }),
      ]);
      if (!restaurant) throw notFound('Restaurant introuvable');
      const anonymised = items.map(({ client, ...r }) => ({
        ...r,
        author: client.name.split(' ')[0],
      }));
      return { ...paginated(anonymised, total, { page, size }), ...restaurant };
    },
  };
}

const reviewsService = createReviewsService();
export default reviewsService;
