import service from './service.js';

export async function validatePromo(req, res, next) {
  try {
    return res.status(200).json(await service.validate(req.user.id, req.body));
  } catch (error) {
    return next(error);
  }
}
