import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { requireTenant } from '../../middlewares/requireTenant';
import { sseHub } from '../../shared/sseHub';

export const eventsRoutes = Router();

eventsRoutes.get('/stream', authenticate, requireTenant, (req, res) => {
  const clientId = sseHub.addClient(req.tenant!.organizationId, res);
  req.on('close', () => {
    sseHub.removeClient(clientId);
  });
});
