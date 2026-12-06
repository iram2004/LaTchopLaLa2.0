// Service central des notifications : notification en base + push SSE + e-mail (F-40, F-47).
// Tous les modules passent par notify() / notifyMany() : aucune autre fonction d'envoi ailleurs.
// Les envois sont "best-effort" : un echec n'annule jamais l'action metier qui les declenche.
import { prisma } from '../../core/prisma.js';
import { forbidden, notFound } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { pageArgs, paginated } from '../../core/pagination.js';
import { sendEmail } from './mailer.js';

const sseClients = new Map();

export async function createNotification(userId, type, content) {
  const notification = await prisma.notification.create({
    data: { userId, type, content },
  });
  pushNotification(userId, notification);
  return notification;
}

/**
 * Notifie un utilisateur.
 * @param {string} userId
 * @param {{ type: string, content: string, email?: boolean|string, subject?: string, emailText?: string }} message
 *   email = true : e-mail envoye a l'adresse du compte ; chaine : a cette adresse.
 */
export async function notify(userId, { type, content, email, subject, emailText }) {
  if (!userId) return null;
  let notification = null;
  try {
    notification = await createNotification(userId, type, content);
  } catch (error) {
    logger.warn({ err: error, userId, type }, 'Notification non enregistree');
  }
  if (email) {
    try {
      let to = typeof email === 'string' ? email : null;
      if (!to) {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { email: true },
        });
        to = user?.email;
      }
      if (to) await sendEmail(to, subject ?? `LaTchopLaLa - ${content}`, emailText ?? content);
    } catch (error) {
      logger.warn({ errorCode: error?.code, userId, type }, 'E-mail de notification non envoye');
    }
  }
  return notification;
}

export async function notifyMany(userIds, message) {
  const unique = [...new Set(userIds.filter(Boolean))];
  return Promise.all(unique.map((userId) => notify(userId, message)));
}

// Notifie tous les administrateurs actifs (ex. compte professionnel a valider).
export async function notifyAdmins(message) {
  try {
    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });
    return notifyMany(
      admins.map((a) => a.id),
      message,
    );
  } catch (error) {
    logger.warn({ err: error }, 'Notification administrateurs impossible');
    return [];
  }
}

export function registerSseClient(userId, response) {
  if (!sseClients.has(userId)) {
    sseClients.set(userId, new Set());
  }
  sseClients.get(userId).add(response);
  return () => unregisterSseClient(userId, response);
}

export function unregisterSseClient(userId, response) {
  const clients = sseClients.get(userId);
  if (!clients) return;
  clients.delete(response);
  if (clients.size === 0) {
    sseClients.delete(userId);
  }
}

export function pushNotification(userId, payload) {
  const clients = sseClients.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: notification\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const response of clients) {
    try {
      response.write(frame);
    } catch (error) {
      logger.warn({ err: error, userId }, 'Echec envoi SSE, deconnexion du client');
      unregisterSseClient(userId, response);
    }
  }
}

export async function listNotifications(userId, { page = 1, size = 20, unread } = {}) {
  const where = { userId, ...(unread !== undefined && { read: !unread }) };
  const [total, items, unreadCount] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
    }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]);
  return { ...paginated(items, total, { page, size }), unreadCount };
}

export async function markNotificationAsRead(notificationId, userId) {
  const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
  if (!notification) throw notFound('Notification introuvable');
  if (notification.userId !== userId) throw forbidden('Acces refuse');
  if (notification.read) return notification;
  return prisma.notification.update({ where: { id: notification.id }, data: { read: true } });
}

export async function markAllAsRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
  return { updated: result.count };
}
