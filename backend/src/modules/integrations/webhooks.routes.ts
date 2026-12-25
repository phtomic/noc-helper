import { Router } from 'express';
import { validate } from '../../middlewares/validate';
import { webhookParamSchema } from './integrations.schemas';
import { ingestWebhook } from './integrations.service';

export const webhooksRoutes = Router();

webhooksRoutes.post('/:provider/:token', validate({ params: webhookParamSchema }), async (req, res) => {
  const { provider, token } = req.params as { provider: 'zabbix' | 'monsta' | 'dude'; token: string };
  const result = await ingestWebhook(provider, token, req.body);
  res.json({ data: result });
});
