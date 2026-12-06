// Logique metier du module "complaints" : reclamation sur une commande, echange de messages,
// statut OPEN -> IN_PROGRESS -> CLOSED (traitement admin : PATCH /admin/complaints/:id/status).
import { prisma } from '../../core/prisma.js';
import { conflict, notFound } from '../../core/errors.js';
import { pageArgs, paginated } from '../../core/pagination.js';
import { notify, notifyAdmins } from '../notifications/service.js';

const author = { select: { id: true, name: true, role: true } };

export function createComplaintsService({
  database = prisma,
  notifier = notify,
  adminNotifier = notifyAdmins,
} = {}) {
  const loadComplaint = async (id, user) => {
    const complaint = await database.complaint.findUnique({
      where: { id },
      include: {
        author,
        order: {
          select: {
            id: true,
            number: true,
            status: true,
            restaurant: { select: { id: true, name: true } },
          },
        },
        messages: { orderBy: { createdAt: 'asc' }, include: { author } },
      },
    });
    if (!complaint || (user.role !== 'ADMIN' && complaint.authorId !== user.id)) {
      throw notFound('Reclamation introuvable');
    }
    return complaint;
  };

  return {
    async createComplaint(user, { orderId, message }) {
      const order = await database.order.findUnique({ where: { id: orderId } });
      if (!order || order.clientId !== user.id) throw notFound('Commande introuvable');
      const open = await database.complaint.count({
        where: { orderId, authorId: user.id, status: { not: 'CLOSED' } },
      });
      if (open > 0) throw conflict('Une reclamation est deja ouverte pour cette commande');
      const complaint = await database.complaint.create({
        data: {
          orderId,
          authorId: user.id,
          message,
          status: 'OPEN',
          messages: { create: { authorId: user.id, content: message } },
        },
      });
      await adminNotifier({
        type: 'COMPLAINT_NEW',
        content: `Nouvelle reclamation sur la commande ${order.number}.`,
      });
      return loadComplaint(complaint.id, user);
    },

    async listComplaints(user, { page = 1, size = 20, status } = {}) {
      const where = {
        ...(user.role !== 'ADMIN' && { authorId: user.id }),
        ...(status && { status }),
      };
      const [total, items] = await database.$transaction([
        database.complaint.count({ where }),
        database.complaint.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          ...pageArgs({ page, size }),
          include: {
            author,
            order: { select: { id: true, number: true } },
            _count: { select: { messages: true } },
          },
        }),
      ]);
      return paginated(items, total, { page, size });
    },

    getComplaint: loadComplaint,

    async addMessage(id, user, { content }) {
      const complaint = await loadComplaint(id, user);
      if (complaint.status === 'CLOSED') throw conflict('Reclamation cloturee');
      await database.$transaction(async (tx) => {
        await tx.complaintMessage.create({ data: { complaintId: id, authorId: user.id, content } });
        // Une reponse de l'administration fait passer la reclamation "en cours".
        if (user.role === 'ADMIN' && complaint.status === 'OPEN') {
          await tx.complaint.update({ where: { id }, data: { status: 'IN_PROGRESS' } });
        } else {
          await tx.complaint.update({ where: { id }, data: { updatedAt: new Date() } });
        }
      });
      if (user.role === 'ADMIN') {
        await notifier(complaint.authorId, {
          type: 'COMPLAINT_REPLY',
          content: `Nouvelle reponse a votre reclamation sur la commande ${complaint.order.number}.`,
          email: true,
        });
      } else {
        await adminNotifier({
          type: 'COMPLAINT_MESSAGE',
          content: `Nouveau message sur la reclamation de la commande ${complaint.order.number}.`,
        });
      }
      return loadComplaint(id, user);
    },
  };
}

const complaintsService = createComplaintsService();
export default complaintsService;
