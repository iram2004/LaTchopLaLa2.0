// Logique metier du module "menus" : categories, plats, photos et options (F-14, F-15).
// Controle d'acces par role ET par proprietaire : un restaurateur ne gere que ses restaurants.
import { prisma } from '../../core/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { syncRestaurantPublication } from '../restaurants/publication.js';

const isFkError = (error) => error?.code === 'P2003';

export function createMenusService({ database = prisma } = {}) {
  const assertOwner = (restaurant, user) => {
    if (!restaurant) throw notFound('Restaurant introuvable');
    if (user.role !== 'ADMIN' && restaurant.ownerId !== user.id) {
      throw forbidden('Ce restaurant ne vous appartient pas');
    }
  };

  const loadRestaurant = async (restaurantId, user) => {
    const restaurant = await database.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, ownerId: true },
    });
    assertOwner(restaurant, user);
    return restaurant;
  };

  const loadCategory = async (categoryId, user) => {
    const category = await database.category.findUnique({
      where: { id: categoryId },
      include: { restaurant: { select: { id: true, ownerId: true } } },
    });
    if (!category) throw notFound('Categorie introuvable');
    assertOwner(category.restaurant, user);
    return category;
  };

  const loadDish = async (dishId, user) => {
    const dish = await database.dish.findUnique({
      where: { id: dishId },
      include: { category: { include: { restaurant: { select: { id: true, ownerId: true } } } } },
    });
    if (!dish) throw notFound('Plat introuvable');
    assertOwner(dish.category.restaurant, user);
    return dish;
  };

  const loadOption = async (optionId, user) => {
    const option = await database.dishOption.findUnique({
      where: { id: optionId },
      include: {
        dish: { include: { category: { include: { restaurant: { select: { ownerId: true } } } } } },
      },
    });
    if (!option) throw notFound('Option introuvable');
    assertOwner(option.dish.category.restaurant, user);
    return option;
  };

  const stripDish = ({ category: _category, ...dish }) => dish;

  return {
    // --- Categories ---------------------------------------------------------
    async listCategories(restaurantId, user) {
      await loadRestaurant(restaurantId, user);
      return database.category.findMany({
        where: { restaurantId },
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        include: { _count: { select: { dishes: true } } },
      });
    },

    async createCategory(restaurantId, user, input) {
      await loadRestaurant(restaurantId, user);
      const position =
        input.position ?? (await database.category.count({ where: { restaurantId } })) + 1;
      return database.category.create({ data: { restaurantId, name: input.name, position } });
    },

    async updateCategory(categoryId, user, input) {
      await loadCategory(categoryId, user);
      return database.category.update({ where: { id: categoryId }, data: input });
    },

    async deleteCategory(categoryId, user) {
      const category = await loadCategory(categoryId, user);
      try {
        await database.$transaction(async (tx) => {
          await tx.cartItem.deleteMany({ where: { dish: { categoryId } } });
          await tx.category.delete({ where: { id: categoryId } });
        });
      } catch (error) {
        if (isFkError(error)) {
          throw conflict('Categorie contenant des plats deja commandes : masquez ces plats plutot');
        }
        throw error;
      }
      await syncRestaurantPublication(database, category.restaurantId);
      return { id: categoryId, deleted: true };
    },

    // --- Plats --------------------------------------------------------------
    async createDish(restaurantId, user, input) {
      await loadRestaurant(restaurantId, user);
      const category = await database.category.findUnique({ where: { id: input.categoryId } });
      if (!category || category.restaurantId !== restaurantId) {
        throw badRequest('La categorie n appartient pas a ce restaurant');
      }
      const created = await database.dish.create({ data: input, include: { options: true } });
      // Premier plat disponible : le restaurant est publie automatiquement.
      await syncRestaurantPublication(database, restaurantId);
      return created;
    },

    async updateDish(dishId, user, input) {
      const dish = await loadDish(dishId, user);
      if (input.categoryId && input.categoryId !== dish.categoryId) {
        const category = await database.category.findUnique({ where: { id: input.categoryId } });
        if (!category || category.restaurantId !== dish.category.restaurantId) {
          throw badRequest('La categorie n appartient pas a ce restaurant');
        }
      }
      // Les prix des commandes existantes sont figes dans OrderItem : aucune repercussion.
      const updated = await database.dish.update({
        where: { id: dishId },
        data: input,
        include: { options: true },
      });
      await syncRestaurantPublication(database, dish.category.restaurantId);
      return updated;
    },

    async setDishPhoto(dishId, user, filename) {
      await loadDish(dishId, user);
      return database.dish.update({
        where: { id: dishId },
        data: { photo: `/uploads/${filename}` },
        include: { options: true },
      });
    },

    async getDish(dishId, user) {
      const dish = await loadDish(dishId, user);
      const options = await database.dishOption.findMany({ where: { dishId } });
      return { ...stripDish(dish), options };
    },

    // Un plat deja commande ne peut pas etre supprime (historique) : il faut le masquer.
    async deleteDish(dishId, user) {
      const dish = await loadDish(dishId, user);
      const ordered = await database.orderItem.count({ where: { dishId } });
      if (ordered > 0) {
        throw conflict('Ce plat figure dans des commandes : masquez-le au lieu de le supprimer');
      }
      await database.$transaction([
        database.cartItem.deleteMany({ where: { dishId } }),
        database.dish.delete({ where: { id: dishId } }),
      ]);
      await syncRestaurantPublication(database, dish.category.restaurantId);
      return { id: dishId, deleted: true };
    },

    // --- Options (F-15) -----------------------------------------------------
    async createOption(dishId, user, input) {
      await loadDish(dishId, user);
      return database.dishOption.create({ data: { ...input, dishId } });
    },

    async updateOption(optionId, user, input) {
      await loadOption(optionId, user);
      return database.dishOption.update({ where: { id: optionId }, data: input });
    },

    async deleteOption(optionId, user) {
      await loadOption(optionId, user);
      await database.dishOption.delete({ where: { id: optionId } });
      return { id: optionId, deleted: true };
    },
  };
}

const menusService = createMenusService();
export default menusService;
