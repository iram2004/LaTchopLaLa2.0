// Controleurs HTTP du module "menus". Pas de logique metier ici.
import { badRequest } from '../../core/errors.js';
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

export const listCategories = handle((req) => service.listCategories(req.params.id, req.user));
export const createCategory = handle(
  (req) => service.createCategory(req.params.id, req.user, req.body),
  201,
);
export const updateCategory = handle((req) =>
  service.updateCategory(req.params.id, req.user, req.body),
);
export const deleteCategory = handle((req) => service.deleteCategory(req.params.id, req.user));

export const createDish = handle(
  (req) => service.createDish(req.params.id, req.user, req.body),
  201,
);
export const getDish = handle((req) => service.getDish(req.params.id, req.user));
export const updateDish = handle((req) => service.updateDish(req.params.id, req.user, req.body));
export const deleteDish = handle((req) => service.deleteDish(req.params.id, req.user));
export const uploadDishPhoto = handle((req) => {
  if (!req.file) throw badRequest('Fichier "photo" manquant (JPEG ou PNG, 2 Mo maximum)');
  return service.setDishPhoto(req.params.id, req.user, req.file.filename);
});

export const createOption = handle(
  (req) => service.createOption(req.params.id, req.user, req.body),
  201,
);
export const updateOption = handle((req) =>
  service.updateOption(req.params.id, req.user, req.body),
);
export const deleteOption = handle((req) => service.deleteOption(req.params.id, req.user));
