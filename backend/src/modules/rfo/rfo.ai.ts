import { decryptSecret } from '../../config/crypto';
import { env } from '../../config/env';
import { BadRequestError } from '../../shared/errors';
import { assertSafeOutboundUrl } from '../../shared/ssrf';
import { getLlmAdapter } from '../ai/adapters';
import { resolveProviderForUser } from '../ai/ai.service';
import type { LlmChatMessage } from '../ai/ai.types';
import {
  formatDuration,
  RFO_ROOT_CAUSE_LABELS,
  RFO_SEVERITY_LABELS,
  RFO_TIMELINE_LABELS,
  type RfoExportData,
} from './rfo.helpers';

async function runSingleCompletion(
  organizationId: string,
  userId: string,
  messages: LlmChatMessage[],
  aiProviderId?: string | null,
): Promise<{ text: string; providerUsed: string; modelUsed: string }> {
  const provider = await resolveProviderForUser(organizationId, userId, aiProviderId);
  if (provider.baseUrl) {
    await assertSafeOutboundUrl(provider.baseUrl, { allowPrivate: env.ALLOW_LOCAL_LLM_URLS });
  }

  const adapter = getLlmAdapter(provider.providerType);
  const extra = provider.extraConfigJson as { temperature?: number; maxTokens?: number } | null;

  let text = '';
  for await (const chunk of adapter.streamChat(
    {
      id: provider.id,
      name: provider.name,
      providerType: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.encryptedApiKey ? decryptSecret(provider.encryptedApiKey) : null,
      model: provider.defaultModel,
      temperature: extra?.temperature ?? 0.3,
      maxTokens: extra?.maxTokens ?? 2048,
    },
    messages,
    AbortSignal.timeout(45_000),
  )) {
    if (chunk.type === 'delta' && chunk.content) {
      text += chunk.content;
    } else if (chunk.type === 'error') {
      throw new BadRequestError(chunk.errorMessage ?? 'Erro ao gerar texto com IA.', 'AI_ERROR');
    }
  }

  return {
    text: text.trim(),
    providerUsed: provider.name,
    modelUsed: provider.defaultModel,
  };
}

function summarizeRfoContext(rfo: RfoExportData): string {
  return [
    `Protocolo: ${rfo.protocolNumber}`,
    `Título: ${rfo.title}`,
    `Severidade: ${RFO_SEVERITY_LABELS[rfo.severity]}`,
    `Categoria Causa Raiz: ${rfo.rootCauseCategory ? RFO_ROOT_CAUSE_LABELS[rfo.rootCauseCategory] : 'Não informada'}`,
    `Detalhe Causa Raiz: ${rfo.rootCauseDetail ?? 'Não informado'}`,
    `Impacto: ${rfo.impactSummary ?? 'Não informado'}`,
    `Clientes estimados: ${rfo.affectedCustomersEstimate ?? 'N/A'}`,
    `Duração: ${formatDuration(rfo.durationMinutes)} | MTTR: ${formatDuration(rfo.mttrMinutes)}`,
    `Ativos afetados: ${rfo.resources.map((r) => r.label).join(', ') || 'Não informados'}`,
    `Timeline:\n${
      rfo.timeline.length > 0
        ? rfo.timeline
            .map((t) => `- ${t.occurredAt.toISOString()} [${RFO_TIMELINE_LABELS[t.eventType]}]: ${t.description}`)
            .join('\n')
        : '- Vazia'
    }`,
    `Relatório técnico atual: ${rfo.technicalReport ?? 'Vazio'}`,
    `Relatório executivo atual: ${rfo.executiveReport ?? 'Vazio'}`,
    `Ações: ${
      rfo.actions.length > 0
        ? rfo.actions.map((a) => `- [${a.actionType}] ${a.description} (${a.ownerName})`).join('\n')
        : 'Nenhuma'
    }`,
  ].join('\n');
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function generateRfoDraftWithAi(
  organizationId: string,
  userId: string,
  rfo: RfoExportData,
  notes: string,
  aiProviderId?: string | null,
) {
  const messages: LlmChatMessage[] = [
    {
      role: 'system',
      content:
        'Você é um especialista sênior em NOC Telecom. Gere um rascunho estruturado de RFO em PT-BR respondendo SOMENTE com um objeto JSON válido contendo as chaves: "impactSummary" (string), "rootCauseDetail" (string) e "technicalReport" (string em Markdown). Não invente dados ausentes.',
    },
    {
      role: 'user',
      content: `Dados atuais do RFO:\n${summarizeRfoContext(rfo)}\n\nAnotações adicionais do plantão:\n${notes}`,
    },
  ];

  const completion = await runSingleCompletion(organizationId, userId, messages, aiProviderId);
  const parsed = extractJsonObject(completion.text);

  return {
    providerUsed: completion.providerUsed,
    modelUsed: completion.modelUsed,
    impactSummary: parsed?.impactSummary ? String(parsed.impactSummary) : rfo.impactSummary ?? '',
    rootCauseDetail: parsed?.rootCauseDetail ? String(parsed.rootCauseDetail) : rfo.rootCauseDetail ?? '',
    technicalReport: parsed?.technicalReport ? String(parsed.technicalReport) : completion.text,
  };
}

export async function generateRfoExecutiveWithAi(
  organizationId: string,
  userId: string,
  rfo: RfoExportData,
  aiProviderId?: string | null,
) {
  const messages: LlmChatMessage[] = [
    {
      role: 'system',
      content:
        'Você redige relatórios executivos de RFO para clientes finais de operadoras de telecom em PT-BR. Use tom formal, claro, empático e objetivo. REGRA CRÍTICA: NUNCA exponha endereços IP internos, senhas, hostnames internos, nomes confidenciais de upstream ou jargões desnecessários. Retorne apenas o texto final do relatório executivo.',
    },
    {
      role: 'user',
      content: `Com base nas informações abaixo, gere a Versão Executiva (Cliente Final) do RFO:\n\n${summarizeRfoContext(rfo)}`,
    },
  ];

  const completion = await runSingleCompletion(organizationId, userId, messages, aiProviderId);
  return {
    providerUsed: completion.providerUsed,
    modelUsed: completion.modelUsed,
    executiveReport: completion.text,
  };
}

export async function reviewRfoWithAi(
  organizationId: string,
  userId: string,
  rfo: RfoExportData,
  aiProviderId?: string | null,
) {
  const messages: LlmChatMessage[] = [
    {
      role: 'system',
      content:
        'Você revisa RFOs de telecom antes da aprovação. Verifique coerência de horários/MTTR, clareza da causa raiz, existência de ações preventivas e se a versão executiva não expõe IPs/dados internos. Responda SOMENTE em JSON válido com: {"score": 0-100, "summary": "string", "issues": ["string"], "suggestions": ["string"]}.',
    },
    {
      role: 'user',
      content: summarizeRfoContext(rfo),
    },
  ];

  const completion = await runSingleCompletion(organizationId, userId, messages, aiProviderId);
  const parsed = extractJsonObject(completion.text);

  return {
    providerUsed: completion.providerUsed,
    modelUsed: completion.modelUsed,
    score: typeof parsed?.score === 'number' ? parsed.score : 70,
    summary: parsed?.summary ? String(parsed.summary) : completion.text,
    issues: Array.isArray(parsed?.issues) ? parsed.issues.map(String) : [],
    suggestions: Array.isArray(parsed?.suggestions) ? parsed.suggestions.map(String) : [],
  };
}
