import type { AiProviderType } from '@prisma/client';
import type { LlmProviderAdapter } from '../ai.types';
import { AnthropicAdapter } from './anthropic.adapter';
import { GeminiAdapter } from './gemini.adapter';
import { OllamaAdapter } from './ollama.adapter';
import { OpenAiCompatibleAdapter } from './openai.adapter';

const openAiAdapter = new OpenAiCompatibleAdapter();
const anthropicAdapter = new AnthropicAdapter();
const geminiAdapter = new GeminiAdapter();
const ollamaAdapter = new OllamaAdapter();

export function getLlmAdapter(providerType: AiProviderType): LlmProviderAdapter {
  switch (providerType) {
    case 'OPENAI':
    case 'OPENAI_COMPATIBLE':
      return openAiAdapter;
    case 'ANTHROPIC':
      return anthropicAdapter;
    case 'GEMINI':
      return geminiAdapter;
    case 'OLLAMA':
      return ollamaAdapter;
  }
}
