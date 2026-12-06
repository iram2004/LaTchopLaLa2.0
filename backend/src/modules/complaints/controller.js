// Controleurs HTTP du module "complaints". Pas de logique metier ici.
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

export const createComplaint = handle((req) => service.createComplaint(req.user, req.body), 201);
export const createOrderComplaint = handle(
  (req) => service.createComplaint(req.user, { ...req.body, orderId: req.params.id }),
  201,
);
export const listComplaints = handle((req) => service.listComplaints(req.user, req.query));
export const getComplaint = handle((req) => service.getComplaint(req.params.id, req.user));
export const addMessage = handle(
  (req) => service.addMessage(req.params.id, req.user, req.body),
  201,
);
