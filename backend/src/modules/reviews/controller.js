// Controleurs HTTP du module "reviews". Pas de logique metier ici.
import service from './service.js';

const handle =
  (operation, status = 200) =>
  async (req, res, next) => {
    try {
      return res.status(status).json(await operation(req));
    } catch (error) {
      return next(error);
    }
  };

export const createReview = handle(
  (req) => service.createReview(req.params.id, req.user, req.body),
  201,
);
export const updateReview = handle((req) =>
  service.updateReview(req.params.id, req.user, req.body),
);
export const getOrderReview = handle((req) => service.getOrderReview(req.params.id, req.user));
export const listRestaurantReviews = handle((req) =>
  service.listRestaurantReviews(req.params.id, req.query),
);
