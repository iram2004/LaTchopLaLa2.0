// Controleurs HTTP du module "restaurants". Pas de logique metier ici.
import { unlink } from 'node:fs/promises';
import { badRequest } from '../../core/errors.js';
import restaurantsService from './service.js';

const handle =
  (operation, status = 200) =>
  async (req, res, next) => {
    try {
      const result = await operation(req);
      return res.status(status).json(result);
    } catch (error) {
      return next(error);
    }
  };

export const listRestaurants = handle((req) => restaurantsService.listRestaurants(req.query));

export const listOwnedRestaurants = handle((req) =>
  restaurantsService.listOwnedRestaurants(req.user.id),
);

// Image obligatoire : fichier "photo" (Multer) ou URL "photo" dans le corps JSON.
export async function createRestaurant(req, res, next) {
  const photo = req.file ? `/uploads/${req.file.filename}` : req.body.photo;
  try {
    const restaurant = await restaurantsService.createRestaurant(req.user.id, {
      ...req.body,
      photo,
    });
    return res.status(201).json(restaurant);
  } catch (error) {
    // Pas de fichier orphelin si la creation echoue.
    if (req.file) await unlink(req.file.path).catch(() => {});
    return next(error);
  }
}

export const getOwnedRestaurant = handle((req) =>
  restaurantsService.getOwnedRestaurant(req.user.id, req.params.id),
);

export const getRestaurant = handle((req) =>
  restaurantsService.getRestaurant(req.params.id, req.user),
);

export const getMenu = handle((req) => restaurantsService.getMenu(req.params.id, req.user));

export const updateOwnedRestaurant = handle((req) =>
  restaurantsService.updateOwnedRestaurant(req.user.id, req.params.id, req.body),
);

export const uploadPhoto = handle((req) => {
  if (!req.file) throw badRequest('Fichier "photo" manquant (JPEG ou PNG, 2 Mo maximum)');
  return restaurantsService.setOwnedRestaurantPhoto(req.user.id, req.params.id, req.file.filename);
});

export const getStats = handle((req) =>
  restaurantsService.getOwnedRestaurantStats(req.user.id, req.params.id, req.query),
);
