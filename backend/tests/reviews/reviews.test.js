// Tests du module reviews (F-51) : apres livraison, un avis par commande, moyenne recalculee.
import { jest } from '@jest/globals';
import { createReviewsService } from '../../src/modules/reviews/service.js';
import { createReviewSchema } from '../../src/modules/reviews/schemas.js';

const CLIENT = { id: 'c1', role: 'CLIENT' };

function setup(order) {
  const tx = {
    order: { findUnique: jest.fn().mockResolvedValue(order) },
    review: {
      create: jest.fn(async ({ data }) => ({ id: 'rev-1', ...data })),
      aggregate: jest.fn().mockResolvedValue({ _avg: { rating: 4.333 }, _count: { _all: 3 } }),
    },
    restaurant: { update: jest.fn() },
  };
  const database = { $transaction: jest.fn(async (fn) => fn(tx)) };
  const notifier = jest.fn();
  return { service: createReviewsService({ database, notifier }), tx, notifier };
}

const delivered = {
  id: 'o1',
  number: 'LTL-1',
  clientId: 'c1',
  restaurantId: 'r1',
  status: 'DELIVERED',
  review: null,
  restaurant: { ownerId: 'owner-1' },
};

describe('reviews', () => {
  it('note entre 1 et 5', () => {
    expect(createReviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(createReviewSchema.safeParse({ rating: 6 }).success).toBe(false);
    expect(createReviewSchema.safeParse({ rating: 5, comment: 'Top' }).success).toBe(true);
  });

  it('cree l avis et met a jour la moyenne du restaurant', async () => {
    const { service, tx, notifier } = setup(delivered);
    const result = await service.createReview('o1', CLIENT, { rating: 5, comment: 'Excellent' });
    expect(tx.restaurant.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { avgRating: 4.3, ratingCount: 3 },
    });
    expect(result.restaurantRating).toEqual({ avgRating: 4.3, ratingCount: 3 });
    expect(notifier).toHaveBeenCalledWith(
      'owner-1',
      expect.objectContaining({ type: 'REVIEW_NEW' }),
    );
  });

  it('refuse avant livraison, en double, ou pour la commande d un autre', async () => {
    await expect(
      setup({ ...delivered, status: 'READY' }).service.createReview('o1', CLIENT, { rating: 4 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      setup({ ...delivered, review: { id: 'x' } }).service.createReview('o1', CLIENT, {
        rating: 4,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      setup({ ...delivered, clientId: 'other' }).service.createReview('o1', CLIENT, { rating: 4 }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
