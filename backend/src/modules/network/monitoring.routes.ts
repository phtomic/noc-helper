import { Router } from 'express';
import type { MonitoringEventStatus, MonitoringSeverity } from '@prisma/client';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import { eventsQuerySchema, uuidParamSchema } from './network.schemas';
import { ackMonitoringEvent, listMonitoringEvents, resolveMonitoringEvent } from './network.service';

export const monitoringRoutes = Router();

monitoringRoutes.use(authenticate, requireTenant);

monitoringRoutes.get(
  '/events',
  requirePermission('network:read'),
  validate({ query: eventsQuerySchema }),
  async (req, res) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      status?: MonitoringEventStatus;
      severity?: MonitoringSeverity;
      resourceId?: string;
    };
    const result = await listMonitoringEvents({
      organizationId: req.tenant!.organizationId,
      ...query,
    });
    res.json(result);
  },
);

monitoringRoutes.post(
  '/events/:id/ack',
  requirePermission('events:ack'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await ackMonitoringEvent(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
    );
    res.json({ data });
  },
);

monitoringRoutes.post(
  '/events/:id/resolve',
  requirePermission('events:ack'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await resolveMonitoringEvent(req.tenant!.organizationId, req.params.id as string);
    res.json({ data });
  },
);
