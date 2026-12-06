import * as service from './service.js';

const SSE_HEARTBEAT_MS = 25_000;

export async function streamNotifications(req, res) {
  const userId = req.user.id;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  res.write('retry: 5000\n\n');
  res.write(`event: connected\ndata: ${JSON.stringify({ userId })}\n\n`);

  const unregister = service.registerSseClient(userId, res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(heartbeat);
      unregister();
    }
  }, SSE_HEARTBEAT_MS);
  heartbeat.unref?.();

  req.on('close', () => {
    clearInterval(heartbeat);
    unregister();
  });
}

export async function markAsRead(req, res, next) {
  try {
    const notification = await service.markNotificationAsRead(req.params.id, req.user.id);
    return res.status(200).json(notification);
  } catch (error) {
    return next(error);
  }
}

export async function list(req, res, next) {
  try {
    return res.status(200).json(await service.listNotifications(req.user.id, req.query));
  } catch (error) {
    return next(error);
  }
}

export async function markAllAsRead(req, res, next) {
  try {
    return res.status(200).json(await service.markAllAsRead(req.user.id));
  } catch (error) {
    return next(error);
  }
}
