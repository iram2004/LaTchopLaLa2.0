// Controleurs HTTP du module "orders". Pas de logique metier ici.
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

export const createOrder = handle((req) => service.createOrder(req.user, req.body), 201);
export const listOrders = handle((req) => service.listOrders(req.user, req.query));
export const getOrder = handle((req) => service.getOrder(req.params.id, req.user));
export const getHistory = handle((req) => service.getHistory(req.params.id, req.user));
export const cancelOrder = handle((req) => service.cancelOrder(req.params.id, req.user));
export const updateStatus = handle((req) =>
  service.updateStatus(req.params.id, req.user, req.body),
);
export const reorder = handle((req) => service.reorder(req.params.id, req.user, req.body));
