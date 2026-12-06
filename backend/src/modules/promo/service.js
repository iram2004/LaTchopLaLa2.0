// Verification d'un code promo cote client (F-23) : message explicite si expire ou epuise.
import { prisma } from '../../core/prisma.js';
import cartService from '../cart/service.js';
import { assertPromoUsable, discountOf } from '../cart/pricing.js';

export function createPromoService({ database = prisma, cart = cartService } = {}) {
  return {
    async validate(userId, { code, subtotal }) {
      const promo = await database.promoCode.findUnique({ where: { code: code.toUpperCase() } });
      assertPromoUsable(promo);
      const base = subtotal ?? (await cart.getCart(userId)).subtotal;
      return {
        code: promo.code,
        type: promo.type,
        value: promo.value,
        endsAt: promo.endsAt,
        subtotal: base,
        discount: discountOf(promo, base),
      };
    },
  };
}

const promoService = createPromoService();
export default promoService;
