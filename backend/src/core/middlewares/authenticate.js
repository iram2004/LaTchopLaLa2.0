import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { forbidden, unauthorized } from '../errors.js';
import { prisma } from '../prisma.js';

// Verifie un jeton d'acces et renvoie { id, role }. Leve 401 si invalide.
export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (payload.type && payload.type !== 'access') throw new Error('type');
    return { id: payload.sub, role: payload.role };
  } catch {
    throw unauthorized('Jeton invalide ou expire');
  }
}

// Un compte suspendu (ou supprime) ne peut plus utiliser l'API, meme avec un jeton encore valide (F-52).
async function assertActiveAccount(user, database = prisma) {
  const account = await database.user.findUnique({
    where: { id: user.id },
    select: { status: true, role: true },
  });
  if (!account) throw unauthorized('Compte introuvable');
  if (account.status === 'SUSPENDED') throw forbidden('Compte suspendu');
  if (account.status !== 'ACTIVE') throw forbidden('Compte en attente de validation');
  return { ...user, role: account.role };
}

const bearerToken = (req) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
};

// Place req.user = { id, role } si le jeton d'acces est valide et le compte actif, sinon 401/403.
export async function authenticate(req, _res, next) {
  const token = bearerToken(req);
  if (!token) return next(unauthorized());
  try {
    req.user = await assertActiveAccount(verifyAccessToken(token));
    return next();
  } catch (error) {
    return next(error);
  }
}

// Variante pour EventSource (SSE) : le navigateur ne peut pas envoyer d'en-tete Authorization,
// le jeton est donc aussi accepte en query (?token=). A n'utiliser que sur les routes SSE.
export async function authenticateSse(req, _res, next) {
  const token = bearerToken(req) ?? (typeof req.query.token === 'string' ? req.query.token : null);
  if (!token) return next(unauthorized());
  try {
    req.user = await assertActiveAccount(verifyAccessToken(token));
    return next();
  } catch (error) {
    return next(error);
  }
}

// Authentification facultative : req.user est renseigne si un jeton valide est fourni.
export async function optionalAuthenticate(req, _res, next) {
  const token = bearerToken(req);
  if (!token) return next();
  try {
    req.user = await assertActiveAccount(verifyAccessToken(token));
  } catch {
    req.user = undefined;
  }
  return next();
}
