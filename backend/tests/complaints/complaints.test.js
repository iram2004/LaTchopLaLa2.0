// Tests du module complaints (F-56) : creation par le client, echange de messages.
import { jest } from '@jest/globals';
import { createComplaintsService } from '../../src/modules/complaints/service.js';

const CLIENT = { id: 'c1', role: 'CLIENT' };
const ADMIN = { id: 'a1', role: 'ADMIN' };

function setup(
  complaint = {
    id: 'cp1',
    authorId: 'c1',
    status: 'OPEN',
    order: { number: 'LTL-1' },
    messages: [],
  },
) {
  const tx = { complaintMessage: { create: jest.fn() }, complaint: { update: jest.fn() } };
  const database = {
    order: {
      findUnique: jest.fn().mockResolvedValue({ id: 'o1', clientId: 'c1', number: 'LTL-1' }),
    },
    complaint: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'cp1' }),
      findUnique: jest.fn().mockResolvedValue(complaint),
    },
    $transaction: jest.fn(async (fn) => fn(tx)),
  };
  const notifier = jest.fn();
  const adminNotifier = jest.fn();
  return {
    service: createComplaintsService({ database, notifier, adminNotifier }),
    database,
    tx,
    notifier,
    adminNotifier,
  };
}

describe('complaints', () => {
  it('le client ouvre une reclamation sur sa commande, l admin est prevenu', async () => {
    const { service, database, adminNotifier } = setup();
    await service.createComplaint(CLIENT, { orderId: 'o1', message: 'Plat froid' });
    expect(database.complaint.create.mock.calls[0][0].data).toMatchObject({
      orderId: 'o1',
      authorId: 'c1',
      status: 'OPEN',
      messages: { create: { authorId: 'c1', content: 'Plat froid' } },
    });
    expect(adminNotifier).toHaveBeenCalled();
  });

  it('refuse la commande d un autre client et une reclamation en double', async () => {
    const other = setup();
    other.database.order.findUnique.mockResolvedValue({ id: 'o1', clientId: 'x' });
    await expect(
      other.service.createComplaint(CLIENT, { orderId: 'o1', message: 'xxxxx' }),
    ).rejects.toMatchObject({ status: 404 });
    const dup = setup();
    dup.database.complaint.count.mockResolvedValue(1);
    await expect(
      dup.service.createComplaint(CLIENT, { orderId: 'o1', message: 'xxxxx' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('une reponse admin passe la reclamation en cours et notifie le client', async () => {
    const { service, tx, notifier } = setup();
    await service.addMessage('cp1', ADMIN, { content: 'Nous regardons' });
    expect(tx.complaint.update).toHaveBeenCalledWith({
      where: { id: 'cp1' },
      data: { status: 'IN_PROGRESS' },
    });
    expect(notifier).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ type: 'COMPLAINT_REPLY' }),
    );
  });

  it('pas de message sur une reclamation cloturee ni sur celle d un autre', async () => {
    await expect(
      setup({
        id: 'cp1',
        authorId: 'c1',
        status: 'CLOSED',
        order: { number: 'L' },
      }).service.addMessage('cp1', CLIENT, { content: 'x' }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      setup({
        id: 'cp1',
        authorId: 'zz',
        status: 'OPEN',
        order: { number: 'L' },
      }).service.getComplaint('cp1', CLIENT),
    ).rejects.toMatchObject({ status: 404 });
  });
});
