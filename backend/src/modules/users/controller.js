// Controleurs HTTP du module "users". Pas de logique metier ici.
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

export const getProfile = handle((req) => service.getProfile(req.user.id));
export const updateProfile = handle((req) => service.updateProfile(req.user, req.body));
export const changePassword = handle((req) => service.changePassword(req.user.id, req.body));
export const listAddresses = handle((req) => service.listAddresses(req.user.id));
export const createAddress = handle((req) => service.createAddress(req.user.id, req.body), 201);
export const updateAddress = handle((req) =>
  service.updateAddress(req.user.id, req.params.id, req.body),
);
export const setDefaultAddress = handle((req) =>
  service.setDefaultAddress(req.user.id, req.params.id),
);
export const deleteAddress = handle((req) => service.deleteAddress(req.user.id, req.params.id));
