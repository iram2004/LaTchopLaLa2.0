// Logique metier du module "auth" (acces base via prisma depuis ../../core/prisma.js).
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { badRequest, conflict, notFound, unauthorized } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { prisma } from '../../core/prisma.js';
import { createMailTransport } from '../notifications/mailer.js';
import { notifyAdmins } from '../notifications/service.js';
import { PARTNER_PENDING_MESSAGE, buildWelcomeEmail } from '../notifications/templates/welcome.js';

const AUTH_FAILURE_MESSAGE = 'Identifiants invalides';
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
// Reinitialisation par code : 6 chiffres, 15 min, 5 essais, renvoi possible apres 60 s.
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;
const RESET_CODE_RESEND_MS = 60 * 1000;
const RESET_CODE_ERROR = 'Code invalide ou expire';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  status: user.status,
});

const PARTNER_ROLE_LABELS = { RESTAURATEUR: 'restaurateur', COURIER: 'livreur' };

export function createAuthService({
  database = prisma,
  password = bcrypt,
  token = jwt,
  mailer = nodemailer,
  config = env,
  now = () => new Date(),
} = {}) {
  const transport = createMailTransport(config, mailer);
  // MAIL_TRANSPORT=log : rien n'est envoye. Hors production, le contenu est journalise pour que
  // l'equipe puisse lire le code de verification en local ; en production, seulement le sujet.
  const mailTransport = {
    async sendMail(message) {
      const info = await transport.sendMail(message);
      if (config.MAIL_TRANSPORT === 'log') {
        const content = config.NODE_ENV === 'production' ? {} : { text: message.text };
        logger.info(
          { to: message.to, subject: message.subject, ...content },
          'E-mail (mode log, non envoye)',
        );
      }
      return info;
    },
  };
  // Un code a 6 chiffres a peu d'entropie : HMAC avec un secret serveur (jamais en clair en base).
  const hashResetCode = (userId, code) =>
    createHmac('sha256', config.JWT_ACCESS_SECRET).update(`${userId}:${code}`).digest('hex');

  const createRefreshToken = async (transaction, userId) => {
    const createdAt = now();
    const expiresAt = new Date(createdAt.getTime() + config.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
    const refreshToken = token.sign({ type: 'refresh' }, config.JWT_REFRESH_SECRET, {
      subject: userId,
      expiresIn: `${config.REFRESH_TOKEN_TTL_DAYS}d`,
      jwtid: randomUUID(),
    });

    await transaction.refreshToken.create({
      data: { userId, tokenHash: hashToken(refreshToken), expiresAt },
    });
    return refreshToken;
  };

  const createSession = async (user, refreshToken) => ({
    accessToken: token.sign({ type: 'access', role: user.role }, config.JWT_ACCESS_SECRET, {
      subject: user.id,
      expiresIn: config.ACCESS_TOKEN_TTL,
    }),
    refreshToken,
    user: publicUser(user),
  });

  // E-mail de bienvenue adapte au role. Il n'est envoye qu'une fois, juste apres la creation
  // du compte, et ne bloque jamais l'inscription : un echec SMTP est seulement journalise.
  const sendWelcomeEmail = async (user) => {
    const { subject, text, html } = buildWelcomeEmail(user, { frontendUrl: config.FRONTEND_URL });
    try {
      await mailTransport.sendMail({ from: config.MAIL_FROM, to: user.email, subject, text, html });
      return true;
    } catch (error) {
      logger.error(
        { userId: user.id, role: user.role, errorCode: error.code, err: error.message },
        'Echec d’envoi de l’e-mail de bienvenue',
      );
      return false;
    }
  };

  const recordFailedLogin = async (userId) =>
    database.$transaction(async (transaction) => {
      const user = await transaction.user.update({
        where: { id: userId },
        data: { failedLogins: { increment: 1 } },
      });

      if (user.failedLogins >= MAX_FAILED_LOGINS) {
        await transaction.user.update({
          where: { id: userId },
          data: {
            failedLogins: 0,
            lockedUntil: new Date(now().getTime() + LOCK_DURATION_MS),
          },
        });
      }
    });

  const createAccount = async (input, { role, status, zone }) => {
    const passwordHash = await password.hash(input.password, 12);
    let user;
    try {
      user = await database.user.create({
        data: {
          name: input.name.trim(),
          email: input.email.trim().toLowerCase(),
          phone: input.phone.trim(),
          passwordHash,
          role,
          status,
          ...(zone && { zone }),
        },
      });
    } catch (error) {
      if (error.code === 'P2002' && String(error.meta?.target).includes('email')) {
        throw conflict('Cette adresse e-mail est deja utilisee');
      }
      throw error;
    }

    const welcomeEmailSent = await sendWelcomeEmail(user);
    return { user: publicUser(user), welcomeEmailSent };
  };

  return {
    // F-01 : inscription client, compte actif immediatement.
    async register(input) {
      return createAccount(input, { role: 'CLIENT', status: 'ACTIVE' });
    },

    // F-04 : inscription restaurateur ou livreur, compte inactif jusqu'a validation par l'admin.
    async registerPartner(input) {
      const result = await createAccount(input, {
        role: input.role,
        status: 'PENDING',
        zone: input.role === 'COURIER' ? input.zone : undefined,
      });
      await notifyAdmins({
        type: 'PARTNER_PENDING',
        content: `Nouveau compte ${PARTNER_ROLE_LABELS[input.role]} a valider : ${result.user.name} (${result.user.email}).`,
      });
      return {
        ...result,
        // Feedback affiche tel quel par le frontend.
        pendingValidation: true,
        message: `${PARTNER_PENDING_MESSAGE}. Vous recevrez un e-mail.`,
      };
    },

    async me(userId) {
      const user = await database.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          isAvailable: true,
          zone: true,
          createdAt: true,
        },
      });
      if (!user) throw notFound('Utilisateur introuvable');
      return user;
    },

    async login({ email, password: plainPassword }) {
      const user = await database.user.findUnique({ where: { email: email.toLowerCase() } });
      if (!user || user.status !== 'ACTIVE') throw unauthorized(AUTH_FAILURE_MESSAGE);

      const currentTime = now();
      if (user.lockedUntil && user.lockedUntil > currentTime) {
        throw unauthorized(AUTH_FAILURE_MESSAGE);
      }
      if (user.lockedUntil && user.lockedUntil <= currentTime) {
        await database.user.update({
          where: { id: user.id },
          data: { failedLogins: 0, lockedUntil: null },
        });
      }

      if (!(await password.compare(plainPassword, user.passwordHash))) {
        await recordFailedLogin(user.id);
        throw unauthorized(AUTH_FAILURE_MESSAGE);
      }

      await database.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: null },
      });
      const refreshToken = await createRefreshToken(database, user.id);
      return createSession(user, refreshToken);
    },

    async refresh(refreshToken) {
      let payload;
      try {
        payload = token.verify(refreshToken, config.JWT_REFRESH_SECRET);
      } catch {
        throw unauthorized('Jeton de renouvellement invalide');
      }
      if (payload.type !== 'refresh' || typeof payload.sub !== 'string') {
        throw unauthorized('Jeton de renouvellement invalide');
      }

      const tokenHash = hashToken(refreshToken);
      const record = await database.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });
      const currentTime = now();
      if (
        !record ||
        record.userId !== payload.sub ||
        record.revokedAt ||
        record.expiresAt <= currentTime ||
        record.user.status !== 'ACTIVE'
      ) {
        throw unauthorized('Jeton de renouvellement invalide');
      }

      const nextRefreshToken = token.sign({ type: 'refresh' }, config.JWT_REFRESH_SECRET, {
        subject: record.userId,
        expiresIn: `${config.REFRESH_TOKEN_TTL_DAYS}d`,
        jwtid: randomUUID(),
      });
      await database.$transaction(async (transaction) => {
        const revoked = await transaction.refreshToken.updateMany({
          where: { id: record.id, revokedAt: null, expiresAt: { gt: currentTime } },
          data: { revokedAt: currentTime },
        });
        if (revoked.count !== 1) {
          throw unauthorized('Jeton de renouvellement invalide');
        }
        const expiresAt = new Date(currentTime.getTime() + config.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
        await transaction.refreshToken.create({
          data: { userId: record.userId, tokenHash: hashToken(nextRefreshToken), expiresAt },
        });
      });

      return createSession(record.user, nextRefreshToken);
    },

    async logout(refreshToken) {
      await database.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: now() },
      });
    },

    async requestPasswordReset(email) {
      const user = await database.user.findUnique({
        where: { email: email.toLowerCase() },
        select: { id: true, name: true, email: true },
      });
      if (!user) return;

      const currentTime = now();
      // Renvoi : un nouveau code au plus toutes les 60 s (reponse identique pour ne rien reveler).
      const latest = await database.passwordResetToken.findFirst({
        where: { userId: user.id, usedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (latest && currentTime.getTime() - latest.createdAt.getTime() < RESET_CODE_RESEND_MS) {
        return;
      }

      const resetToken = randomBytes(32).toString('base64url');
      const resetCode = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const resetRecord = await database.$transaction(async (transaction) => {
        await transaction.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: currentTime },
        });
        return transaction.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: hashToken(resetToken),
            expiresAt: new Date(currentTime.getTime() + PASSWORD_RESET_TTL_MS),
            codeHash: hashResetCode(user.id, resetCode),
            codeExpiresAt: new Date(currentTime.getTime() + RESET_CODE_TTL_MS),
          },
        });
      });

      const frontendUrl = config.FRONTEND_URL.replace(/\/+$/, '');
      const resetLink = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
      try {
        await mailTransport.sendMail({
          from: config.MAIL_FROM,
          to: user.email,
          subject: 'Reinitialisation du mot de passe LaTchopLaLa',
          text: [
            `Bonjour ${user.name},`,
            '',
            'Une demande de reinitialisation du mot de passe a ete effectuee pour votre compte.',
            '',
            `Votre code de verification : ${resetCode}`,
            'Il est valable 15 minutes et ne peut servir qu’une seule fois.',
            '',
            `Vous pouvez aussi utiliser ce lien dans l’heure : ${resetLink}`,
            '',
            'LaTchopLaLa ne vous demandera jamais votre mot de passe.',
            '',
            'Si vous n’etes pas a l’origine de cette demande, ignorez ce courriel.',
          ].join('\n'),
        });
      } catch (error) {
        await database.passwordResetToken.updateMany({
          where: { id: resetRecord.id, usedAt: null },
          data: { usedAt: now() },
        });
        logger.warn({ errorCode: error.code }, 'Echec d’envoi du courriel de reinitialisation');
      }
    },

    // Etape 2 : verification du code. En cas de succes, renvoie un jeton de reinitialisation
    // a usage unique (le code est consomme) utilise ensuite par resetPassword.
    async verifyPasswordResetCode(email, code) {
      const currentTime = now();
      const user = await database.user.findUnique({
        where: { email: email.toLowerCase() },
        select: { id: true },
      });
      if (!user) throw badRequest(RESET_CODE_ERROR);
      const record = await database.passwordResetToken.findFirst({
        where: {
          userId: user.id,
          usedAt: null,
          codeHash: { not: null },
          codeExpiresAt: { gt: currentTime },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, codeHash: true, attempts: true, expiresAt: true },
      });
      if (!record || record.attempts >= RESET_CODE_MAX_ATTEMPTS) {
        throw badRequest(RESET_CODE_ERROR);
      }

      if (record.codeHash !== hashResetCode(user.id, code)) {
        const attempts = record.attempts + 1;
        await database.passwordResetToken.updateMany({
          where: { id: record.id, usedAt: null },
          // Trop d'essais : le code est invalide, il faut en redemander un.
          data: { attempts, ...(attempts >= RESET_CODE_MAX_ATTEMPTS && { usedAt: currentTime }) },
        });
        const remaining = Math.max(RESET_CODE_MAX_ATTEMPTS - attempts, 0);
        throw badRequest(
          remaining > 0
            ? `${RESET_CODE_ERROR} (${remaining} essai(s) restant(s))`
            : 'Trop d’essais : demandez un nouveau code',
        );
      }

      const resetToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(
        Math.min(record.expiresAt.getTime(), currentTime.getTime() + RESET_CODE_TTL_MS),
      );
      const updated = await database.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, codeHash: record.codeHash },
        // Le code est consomme (codeHash efface) ; le lien precedent est remplace.
        data: { tokenHash: hashToken(resetToken), codeHash: null, expiresAt },
      });
      if (updated.count !== 1) throw badRequest(RESET_CODE_ERROR);
      return { resetToken, expiresAt };
    },

    async resetPassword(resetToken, newPassword) {
      const currentTime = now();
      const resetRecord = await database.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(resetToken) },
        select: { id: true, userId: true, expiresAt: true, usedAt: true },
      });
      if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= currentTime) {
        throw badRequest('Lien de reinitialisation invalide ou expire');
      }

      const passwordHash = await password.hash(newPassword, 12);
      await database.$transaction(async (transaction) => {
        const consumed = await transaction.passwordResetToken.updateMany({
          where: {
            id: resetRecord.id,
            usedAt: null,
            expiresAt: { gt: currentTime },
          },
          data: { usedAt: currentTime },
        });
        if (consumed.count !== 1) {
          throw badRequest('Lien de reinitialisation invalide ou expire');
        }

        await transaction.user.update({
          where: { id: resetRecord.userId },
          data: { passwordHash, failedLogins: 0, lockedUntil: null },
        });
        await transaction.refreshToken.updateMany({
          where: { userId: resetRecord.userId, revokedAt: null },
          data: { revokedAt: currentTime },
        });
      });
    },
  };
}

const authService = createAuthService();
export const {
  register,
  registerPartner,
  me,
  login,
  refresh,
  logout,
  requestPasswordReset,
  verifyPasswordResetCode,
  resetPassword,
} = authService;
