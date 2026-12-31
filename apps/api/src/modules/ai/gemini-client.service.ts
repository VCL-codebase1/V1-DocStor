import {
  GatewayTimeoutException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';

export const GEMINI_RETRY_DELAYS_MS = Symbol('GEMINI_RETRY_DELAYS_MS');

const DEFAULT_RETRY_DELAYS_MS = [1000, 2500] as const;
const RETRYABLE_STATUSES = new Set([429, 503]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type GeminiInputPart =
  | { type: 'text'; text: string }
  | { type: 'document'; data: string; mime_type: string }
  | { type: 'image'; data: string; mime_type: string };

export interface GeminiInteractionRequest {
  systemInstruction?: string;
  input: GeminiInputPart[];
  jsonSchema?: Record<string, unknown>;
}

export interface GeminiInteractionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  modelName: string;
}

interface InteractionStep {
  type?: string;
  content?: Array<{ type?: string; text?: string }>;
}

interface RawInteractionResponse {
  output_text?: string | null;
  steps?: InteractionStep[];
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    input_tokens?: number;
    output_tokens?: number;
  };
  usage_metadata?: {
    prompt_token_count?: number;
    candidates_token_count?: number;
  };
}

export function extractInteractionText(raw: RawInteractionResponse): string {
  if (Array.isArray(raw.steps) && raw.steps.length > 0) {
    const parts: string[] = [];
    for (let i = raw.steps.length - 1; i >= 0; i -= 1) {
      const step = raw.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const chunk = step.content
          .filter((p) => p.type === 'text' && typeof p.text === 'string')
          .map((p) => p.text as string)
          .join('');
        parts.unshift(chunk);
      } else if (parts.length > 0) {
        break;
      }
    }
    const combined = parts.join('').trim();
    if (combined.length > 0) return combined;
  }
  return typeof raw.output_text === 'string' ? raw.output_text.trim() : '';
}

export function extractUsageTokens(raw: RawInteractionResponse): {
  inputTokens: number;
  outputTokens: number;
} {
  const inputTokens =
    raw.usage?.total_input_tokens ??
    raw.usage?.input_tokens ??
    raw.usage_metadata?.prompt_token_count ??
    0;
  const outputTokens =
    raw.usage?.total_output_tokens ??
    raw.usage?.output_tokens ??
    raw.usage_metadata?.candidates_token_count ??
    0;
  return {
    inputTokens: Math.max(0, Number(inputTokens) || 0),
    outputTokens: Math.max(0, Number(outputTokens) || 0),
  };
}

@Injectable()
export class GeminiClientService {
  private readonly logger = new Logger(GeminiClientService.name);
  private readonly apiKey: string | undefined;
  private readonly modelName: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly retryDelaysMs: readonly number[];

  constructor(
    @Inject(ConfigService) configService: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(GEMINI_RETRY_DELAYS_MS)
    retryDelaysMs?: readonly number[],
  ) {
    this.apiKey = configService.get('GEMINI_API_KEY', { infer: true });
    this.modelName = configService.get('GEMINI_MODEL', { infer: true });
    this.baseUrl = configService.get('GEMINI_API_BASE_URL', { infer: true }).replace(/\/$/, '');
    this.timeoutMs = configService.get('GEMINI_TIMEOUT_MS', { infer: true });
    this.retryDelaysMs = retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  getModelName(): string {
    return this.modelName;
  }

  async createInteraction(req: GeminiInteractionRequest): Promise<GeminiInteractionResult> {
    if (!this.isConfigured() || !this.apiKey) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Gemini API is not configured on this server. Set GEMINI_API_KEY to enable AI.',
      });
    }

    const body: Record<string, unknown> = {
      model: this.modelName,
      store: false,
      input: req.input,
    };

    if (req.systemInstruction) {
      body.system_instruction = req.systemInstruction;
    }

    if (req.jsonSchema) {
      body.response_format = {
        type: 'text',
        mime_type: 'application/json',
        schema: req.jsonSchema,
      };
    }

    const maxAttempts = this.retryDelaysMs.length + 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await fetch(`${this.baseUrl}/interactions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          if (RETRYABLE_STATUSES.has(response.status)) {
            if (attempt < this.retryDelaysMs.length) {
              const delayMs = this.retryDelaysMs[attempt] ?? 0;
              this.logger.warn(
                `Gemini Interactions API returned HTTP ${response.status} (attempt ${attempt + 1}/${maxAttempts}, retrying in ${delayMs}ms): ${errText.slice(0, 200)}`,
              );
              if (delayMs > 0) await sleep(delayMs);
              continue;
            }
            this.logger.warn(
              `Gemini Interactions API remained unavailable after ${maxAttempts} attempts (HTTP ${response.status}): ${errText.slice(0, 300)}`,
            );
            throw new ServiceUnavailableException({
              code: 'AI_PROVIDER_BUSY',
              message:
                'Docstor AI is temporarily busy due to high provider demand. Please retry in a moment.',
            });
          }
          this.logger.warn(
            `Gemini Interactions API returned HTTP ${response.status}: ${errText.slice(0, 300)}`,
          );
          throw new ServiceUnavailableException({
            code: 'AI_PROVIDER_ERROR',
            message: 'The AI service could not complete this request right now. Please try again.',
          });
        }

        const data = (await response.json()) as RawInteractionResponse;
        const text = extractInteractionText(data);
        const usage = extractUsageTokens(data);
        return {
          text,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          modelName: this.modelName,
        };
      } catch (err) {
        if (err instanceof HttpException) {
          throw err;
        }
        if ((err as Error).name === 'AbortError') {
          throw new GatewayTimeoutException({
            code: 'AI_TIMEOUT',
            message: 'The AI service took too long to analyse this document. Please try again.',
          });
        }
        this.logger.warn(
          `Gemini Interactions API request failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        throw new ServiceUnavailableException({
          code: 'AI_PROVIDER_UNREACHABLE',
          message: 'Unable to reach the AI service right now. Please try again.',
        });
      } finally {
        clearTimeout(timer);
      }
    }

    throw new ServiceUnavailableException({
      code: 'AI_PROVIDER_BUSY',
      message:
        'Docstor AI is temporarily busy due to high provider demand. Please retry in a moment.',
    });
  }
}
