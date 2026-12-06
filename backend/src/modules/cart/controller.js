// Controleurs HTTP du module "cart". Pas de logique metier ici.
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

export const getCart = handle((req) => service.getCart(req.user.id));
export const replaceCart = handle((req) => service.replaceCart(req.user.id, req.body));
export const addItem = handle((req) => service.addItem(req.user.id, req.body));
export const updateItem = handle((req) => service.updateItem(req.user.id, req.params.id, req.body));
export const removeItem = handle((req) => service.removeItem(req.user.id, req.params.id));
export const clearCart = handle((req) => service.clearCart(req.user.id));
