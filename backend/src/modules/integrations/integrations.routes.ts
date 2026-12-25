import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import {
  createIntegrationSchema,
  discoveriesQuerySchema,
  importCsvSchema,
  linkDiscoverySchema,
  updateIntegrationSchema,
  uuidParamSchema,
} from './integrations.schemas';
import {
  createIntegration,
  deleteDiscovery,
  deleteIntegration,
  getIntegrationSnippets,
  getIntegrationsSummary,
  importDudeCsv,
  linkDiscovery,
  listIntegrations,
  listUnmappedDiscoveries,
  rotateWebhookToken,
  syncIntegration,
  testIntegration,
  updateIntegration,
} from './integrations.service';

export const integrationsRoutes = Router();

integrationsRoutes.use(authenticate, requireTenant);

// Resumo para Dashboard (visível para todos que podem ler a rede)
integrationsRoutes.get('/summary', requirePermission('network:read'), async (req, res) => {
  const data = await getIntegrationsSummary(req.tenant!.organizationId);
  res.json({ data });
});

// Fila de descobertas não vinculadas
integrationsRoutes.get(
  '/discoveries',
  requirePermission('network:write'),
  validate({ query: discoveriesQuerySchema }),
  async (req, res) => {
    const { integrationId } = req.query as unknown as { integrationId?: string };
    const data = await listUnmappedDiscoveries(req.tenant!.organizationId, integrationId);
    res.json({ data });
  },
);

integrationsRoutes.post(
  '/discoveries/:id/link',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema, body: linkDiscoverySchema }),
  async (req, res) => {
    const data = await linkDiscovery(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.status(201).json({ data });
  },
);

integrationsRoutes.delete(
  '/discoveries/:id',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deleteDiscovery(req.tenant!.organizationId, req.params.id as string);
    res.json({ data: { ok: true } });
  },
);

// Gestão de integrações (OWNER/ADMIN)
integrationsRoutes.get('/', requirePermission('integrations:manage'), async (req, res) => {
  const data = await listIntegrations(req.tenant!.organizationId);
  res.json({ data });
});

integrationsRoutes.post(
  '/',
  requirePermission('integrations:manage'),
  validate({ body: createIntegrationSchema }),
  async (req, res) => {
    const data = await createIntegration(
      req.tenant!.organizationId,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.status(201).json({ data });
  },
);

integrationsRoutes.patch(
  '/:id',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema, body: updateIntegrationSchema }),
  async (req, res) => {
    const data = await updateIntegration(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

integrationsRoutes.delete(
  '/:id',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deleteIntegration(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.ip ?? null,
    );
    res.json({ data: { ok: true } });
  },
);

integrationsRoutes.post(
  '/:id/test',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await testIntegration(req.tenant!.organizationId, req.params.id as string);
    res.json({ data });
  },
);

integrationsRoutes.post(
  '/:id/sync',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await syncIntegration(req.tenant!.organizationId, req.params.id as string);
    res.json({ data });
  },
);

integrationsRoutes.post(
  '/:id/rotate-webhook',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await rotateWebhookToken(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

integrationsRoutes.get(
  '/:id/snippets',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await getIntegrationSnippets(req.tenant!.organizationId, req.params.id as string);
    res.json({ data });
  },
);

integrationsRoutes.post(
  '/:id/import-csv',
  requirePermission('integrations:manage'),
  validate({ params: uuidParamSchema, body: importCsvSchema }),
  async (req, res) => {
    const data = await importDudeCsv(
      req.tenant!.organizationId,
      req.params.id as string,
      req.body.csvText,
    );
    res.json({ data });
  },
);
