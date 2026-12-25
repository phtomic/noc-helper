import { Router } from 'express';
import { logger } from '../../config/logger';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import { getLlmAdapter } from './adapters';
import { NOC_PROMPT_PRESETS } from './ai.presets';
import {
  createAiProviderSchema,
  createConversationSchema,
  sendMessageSchema,
  updateAiProviderSchema,
  updateConversationSchema,
  uuidIdParamSchema,
} from './ai.schemas';
import {
  createConversation,
  createProvider,
  deleteConversation,
  deleteProvider,
  getConversation,
  listConversations,
  listProviders,
  prepareChatExecution,
  saveAssistantMessage,
  testProviderConnection,
  updateConversation,
  updateProvider,
} from './ai.service';

export const aiRoutes = Router();

aiRoutes.use(authenticate, requireTenant, requirePermission('ai:use'));

aiRoutes.get('/presets', (_req, res) => {
  res.json({ data: NOC_PROMPT_PRESETS });
});

aiRoutes.get('/providers', async (req, res) => {
  const data = await listProviders(req.tenant!.organizationId, req.auth!.userId);
  res.json({ data });
});

aiRoutes.post('/providers', validate({ body: createAiProviderSchema }), async (req, res) => {
  const data = await createProvider(
    req.tenant!.organizationId,
    req.auth!.userId,
    req.tenant!.role,
    req.body,
    req.ip ?? null,
  );
  res.status(201).json({ data });
});

aiRoutes.patch(
  '/providers/:id',
  validate({ params: uuidIdParamSchema, body: updateAiProviderSchema }),
  async (req, res) => {
    const data = await updateProvider(
      req.params.id as string,
      req.tenant!.organizationId,
      req.auth!.userId,
      req.tenant!.role,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

aiRoutes.delete('/providers/:id', validate({ params: uuidIdParamSchema }), async (req, res) => {
  await deleteProvider(
    req.params.id as string,
    req.tenant!.organizationId,
    req.auth!.userId,
    req.tenant!.role,
    req.ip ?? null,
  );
  res.json({ data: { ok: true } });
});

aiRoutes.post('/providers/:id/test', validate({ params: uuidIdParamSchema }), async (req, res) => {
  const data = await testProviderConnection(
    req.params.id as string,
    req.tenant!.organizationId,
    req.auth!.userId,
    req.tenant!.role,
  );
  res.json({ data });
});

aiRoutes.get('/conversations', async (req, res) => {
  const data = await listConversations(req.tenant!.organizationId, req.auth!.userId);
  res.json({ data });
});

aiRoutes.post('/conversations', validate({ body: createConversationSchema }), async (req, res) => {
  const data = await createConversation(req.tenant!.organizationId, req.auth!.userId, req.body);
  res.status(201).json({ data });
});

aiRoutes.get('/conversations/:id', validate({ params: uuidIdParamSchema }), async (req, res) => {
  const data = await getConversation(
    req.params.id as string,
    req.tenant!.organizationId,
    req.auth!.userId,
  );
  res.json({ data });
});

aiRoutes.patch(
  '/conversations/:id',
  validate({ params: uuidIdParamSchema, body: updateConversationSchema }),
  async (req, res) => {
    const data = await updateConversation(
      req.params.id as string,
      req.tenant!.organizationId,
      req.auth!.userId,
      req.body,
    );
    res.json({ data });
  },
);

aiRoutes.delete('/conversations/:id', validate({ params: uuidIdParamSchema }), async (req, res) => {
  await deleteConversation(
    req.params.id as string,
    req.tenant!.organizationId,
    req.auth!.userId,
  );
  res.json({ data: { ok: true } });
});

aiRoutes.post(
  '/conversations/:id/messages',
  validate({ params: uuidIdParamSchema, body: sendMessageSchema }),
  async (req, res) => {
    const exec = await prepareChatExecution(
      req.params.id as string,
      req.tenant!.organizationId,
      req.auth!.userId,
      req.body,
    );

    const abortController = new AbortController();
    let clientClosed = false;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    req.on('close', () => {
      clientClosed = true;
      abortController.abort();
    });

    writeEvent({
      type: 'meta',
      conversationTitle: exec.generatedTitle,
      userMessage: exec.userMessage,
      providerUsed: exec.resolvedConfig.name,
      modelUsed: exec.resolvedConfig.model,
    });

    const adapter = getLlmAdapter(exec.provider.providerType);
    const startTime = Date.now();
    let fullContent = '';
    let tokensInput: number | undefined;
    let tokensOutput: number | undefined;

    try {
      for await (const chunk of adapter.streamChat(
        exec.resolvedConfig,
        exec.llmMessages,
        abortController.signal,
      )) {
        if (chunk.type === 'delta' && chunk.content) {
          fullContent += chunk.content;
          writeEvent({ type: 'delta', content: chunk.content });
        } else if (chunk.type === 'error') {
          writeEvent({ type: 'error', errorMessage: chunk.errorMessage ?? 'Erro ao gerar resposta.' });
          break;
        } else if (chunk.type === 'done') {
          tokensInput = chunk.usage?.inputTokens;
          tokensOutput = chunk.usage?.outputTokens;
        }
      }

      const latencyMs = Date.now() - startTime;
      if (fullContent.trim().length > 0) {
        const assistantMessage = await saveAssistantMessage({
          conversationId: exec.conversation.id,
          content: fullContent,
          providerUsed: exec.resolvedConfig.name,
          modelUsed: exec.resolvedConfig.model,
          tokensInput,
          tokensOutput,
          latencyMs,
        });
        writeEvent({ type: 'done', message: assistantMessage });
      } else if (!clientClosed) {
        writeEvent({ type: 'done' });
      }
    } catch (err) {
      if (abortController.signal.aborted && fullContent.trim().length > 0) {
        await saveAssistantMessage({
          conversationId: exec.conversation.id,
          content: fullContent,
          providerUsed: exec.resolvedConfig.name,
          modelUsed: exec.resolvedConfig.model,
          latencyMs: Date.now() - startTime,
        });
      } else if (!abortController.signal.aborted) {
        logger.warn({ err, providerId: exec.provider.id }, 'Erro no streaming LLM');
        writeEvent({
          type: 'error',
          errorMessage: err instanceof Error ? err.message : 'Erro de comunicação com o provedor de IA.',
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  },
);
