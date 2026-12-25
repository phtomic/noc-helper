import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import {
  runDnsLookup,
  runPing,
  runRdapLookup,
  runTcpCheck,
  runTraceroute,
} from './diagnostics.service';
import {
  createLocalRuleSchema,
  createPopSchema,
  createResourceSchema,
  diagnosticDnsSchema,
  diagnosticPingSchema,
  diagnosticRdapSchema,
  diagnosticTcpSchema,
  diagnosticTracerouteSchema,
  maintenanceSchema,
  metricsQuerySchema,
  updateLocalRuleSchema,
  updatePopSchema,
  updateResourceSchema,
  uuidParamSchema,
} from './network.schemas';
import {
  createAiConversationForResource,
  createLocalRule,
  createPop,
  createResource,
  deleteLocalRule,
  deletePop,
  deleteResource,
  getMapData,
  getResourceMetrics,
  listLocalRules,
  listPops,
  listResources,
  runLocalRuleNow,
  toggleResourceMaintenance,
  updateLocalRule,
  updatePop,
  updateResource,
} from './network.service';

export const networkRoutes = Router();

networkRoutes.use(authenticate, requireTenant);

// Mapa consolidado
networkRoutes.get('/map', requirePermission('network:read'), async (req, res) => {
  const data = await getMapData(req.tenant!.organizationId);
  res.json({ data });
});

// POPs
networkRoutes.get('/pops', requirePermission('network:read'), async (req, res) => {
  const data = await listPops(req.tenant!.organizationId);
  res.json({ data });
});

networkRoutes.post(
  '/pops',
  requirePermission('network:write'),
  validate({ body: createPopSchema }),
  async (req, res) => {
    const data = await createPop(req.tenant!.organizationId, req.auth!.userId, req.body, req.ip ?? null);
    res.status(201).json({ data });
  },
);

networkRoutes.patch(
  '/pops/:id',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema, body: updatePopSchema }),
  async (req, res) => {
    const data = await updatePop(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

networkRoutes.delete(
  '/pops/:id',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deletePop(req.tenant!.organizationId, req.params.id as string, req.auth!.userId, req.ip ?? null);
    res.json({ data: { ok: true } });
  },
);

// Recursos
networkRoutes.get('/resources', requirePermission('network:read'), async (req, res) => {
  const data = await listResources(req.tenant!.organizationId);
  res.json({ data });
});

networkRoutes.post(
  '/resources',
  requirePermission('network:write'),
  validate({ body: createResourceSchema }),
  async (req, res) => {
    const data = await createResource(req.tenant!.organizationId, req.auth!.userId, req.body, req.ip ?? null);
    res.status(201).json({ data });
  },
);

networkRoutes.patch(
  '/resources/:id',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema, body: updateResourceSchema }),
  async (req, res) => {
    const data = await updateResource(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

networkRoutes.delete(
  '/resources/:id',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deleteResource(req.tenant!.organizationId, req.params.id as string, req.auth!.userId, req.ip ?? null);
    res.json({ data: { ok: true } });
  },
);

networkRoutes.post(
  '/resources/:id/maintenance',
  requirePermission('network:write'),
  validate({ params: uuidParamSchema, body: maintenanceSchema }),
  async (req, res) => {
    const data = await toggleResourceMaintenance(
      req.tenant!.organizationId,
      req.params.id as string,
      req.body.enabled,
      req.auth!.userId,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

networkRoutes.get(
  '/resources/:id/metrics',
  requirePermission('network:read'),
  validate({ params: uuidParamSchema, query: metricsQuerySchema }),
  async (req, res) => {
    const { hours } = req.query as unknown as { hours: number };
    const data = await getResourceMetrics(req.tenant!.organizationId, req.params.id as string, hours);
    res.json({ data });
  },
);

networkRoutes.post(
  '/resources/:id/ask-ai',
  requirePermission('ai:use'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await createAiConversationForResource(
      req.tenant!.organizationId,
      req.auth!.userId,
      req.params.id as string,
    );
    res.status(201).json({ data });
  },
);

// Regras de Monitoramento Local
networkRoutes.get('/local-rules', requirePermission('network:read'), async (req, res) => {
  const data = await listLocalRules(req.tenant!.organizationId);
  res.json({ data });
});

networkRoutes.post(
  '/local-rules',
  requirePermission('monitoring:local_manage'),
  validate({ body: createLocalRuleSchema }),
  async (req, res) => {
    const data = await createLocalRule(req.tenant!.organizationId, req.body);
    res.status(201).json({ data });
  },
);

networkRoutes.patch(
  '/local-rules/:id',
  requirePermission('monitoring:local_manage'),
  validate({ params: uuidParamSchema, body: updateLocalRuleSchema }),
  async (req, res) => {
    const data = await updateLocalRule(req.tenant!.organizationId, req.params.id as string, req.body);
    res.json({ data });
  },
);

networkRoutes.delete(
  '/local-rules/:id',
  requirePermission('monitoring:local_manage'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deleteLocalRule(req.tenant!.organizationId, req.params.id as string);
    res.json({ data: { ok: true } });
  },
);

networkRoutes.post(
  '/local-rules/:id/run',
  requirePermission('diagnostics:run'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await runLocalRuleNow(req.tenant!.organizationId, req.params.id as string);
    res.json({ data });
  },
);

// Diagnósticos sob demanda
networkRoutes.post(
  '/diagnostics/ping',
  requirePermission('diagnostics:run'),
  validate({ body: diagnosticPingSchema }),
  async (req, res) => {
    const data = await runPing(req.body.target, req.body.count, req.body.timeoutMs);
    res.json({ data });
  },
);

networkRoutes.post(
  '/diagnostics/traceroute',
  requirePermission('diagnostics:run'),
  validate({ body: diagnosticTracerouteSchema }),
  async (req, res) => {
    const data = await runTraceroute(req.body.target, req.body.maxHops);
    res.json({ data });
  },
);

networkRoutes.post(
  '/diagnostics/tcp',
  requirePermission('diagnostics:run'),
  validate({ body: diagnosticTcpSchema }),
  async (req, res) => {
    const data = await runTcpCheck(req.body.target, req.body.port, req.body.timeoutMs);
    res.json({ data });
  },
);

networkRoutes.post(
  '/diagnostics/dns',
  requirePermission('diagnostics:run'),
  validate({ body: diagnosticDnsSchema }),
  async (req, res) => {
    const data = await runDnsLookup(req.body.host, req.body.recordType);
    res.json({ data });
  },
);

networkRoutes.post(
  '/diagnostics/rdap',
  requirePermission('diagnostics:run'),
  validate({ body: diagnosticRdapSchema }),
  async (req, res) => {
    const data = await runRdapLookup(req.body.query);
    res.json({ data });
  },
);
