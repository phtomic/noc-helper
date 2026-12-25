import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import { paginationQuerySchema } from '../../shared/pagination';
import { listAuditLogs } from './audit.service';

const auditQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().max(80).optional(),
});

export const auditRoutes = Router();

auditRoutes.use(authenticate, requireTenant, requirePermission('audit:read'));

auditRoutes.get('/', validate({ query: auditQuerySchema }), async (req, res) => {
  const { page, limit, action } = req.query as unknown as z.infer<typeof auditQuerySchema>;
  const result = await listAuditLogs({
    organizationId: req.tenant!.organizationId,
    page,
    limit,
    action,
  });
  res.json(result);
});
