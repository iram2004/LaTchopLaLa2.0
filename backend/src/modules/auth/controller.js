// Controleurs HTTP du module "auth" : lisent la requete, appellent le service, renvoient la reponse.
// Pas de logique metier ici.
import * as authService from './service.js';

export async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function refresh(req, res, next) {
  try {
    const result = await authService.refresh(req.body.refreshToken);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    await authService.logout(req.body.refreshToken);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
}

export async function requestPasswordReset(req, res, next) {
  try {
    await authService.requestPasswordReset(req.body.email);
    return res.status(202).json({
      message: 'Si un compte correspond a cette adresse, un code de verification a ete envoye',
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyPasswordResetCode(req, res, next) {
  try {
    const result = await authService.verifyPasswordResetCode(req.body.email, req.body.code);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    await authService.resetPassword(req.body.token, req.body.newPassword);
    return res.status(200).json({ message: 'Mot de passe reinitialise' });
  } catch (error) {
    return next(error);
  }
}

export async function registerPartner(req, res, next) {
  try {
    const result = await authService.registerPartner(req.body);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function me(req, res, next) {
  try {
    return res.status(200).json(await authService.me(req.user.id));
  } catch (error) {
    return next(error);
  }
}
