import { GatewayTimeoutException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';
import {
  extractInteractionText,
  extractUsageTokens,
  GeminiClientService,
} from './gemini-client.service.js';

function configOf(map: Record<string, unknown>): ConfigService<ApiEnv, true> {
  return { get: (k: string) => map[k] } as unknown as ConfigService<ApiEnv, true>;
}

describe('GeminiClientService (Interactions API v1)', () => {
  it('reports unconfigured and fails with 503 AI_NOT_CONFIGURED when GEMINI_API_KEY is missing', async () => {
    const client = new GeminiClientService(
      configOf({
        GEMINI_API_KEY: undefined,
        GEMINI_MODEL: 'gemini-helium',
        GEMINI_API_BASE_URL: 'https://generativelanguage.googleapis.com/v1',
        GEMINI_TIMEOUT_MS: 30000,
      }),
    );
    expect(client.isConfigured()).toBe(false);
    await expect(
      client.createInteraction({ input: [{ type: 'text', text: 'Hello' }] }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('posts to /v1/interactions with store:false, gemini-helium and polymorphic response_format', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};
    let capturedHeaders: Record<string, string> = {};

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          steps: [
            { type: 'thought', content: [{ type: 'thought', text: 'thinking' }] },
            { type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] },
          ],
          usage: { total_input_tokens: 42, total_output_tokens: 18 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof globalThis.fetch;
    try {
      const client = new GeminiClientService(
        configOf({
          GEMINI_API_KEY: 'test-key-123',
          GEMINI_MODEL: 'gemini-helium',
          GEMINI_API_BASE_URL: 'https://generativelanguage.googleapis.com/v1',
          GEMINI_TIMEOUT_MS: 30000,
        }),
      );
      const res = await client.createInteraction({
        input: [{ type: 'text', text: 'Return JSON' }],
        jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } } },
      });

      expect(capturedUrl).toBe('https://generativelanguage.googleapis.com/v1/interactions');
      expect(capturedHeaders['x-goog-api-key']).toBe('test-key-123');
      expect(capturedBody.model).toBe('gemini-helium');
      expect(capturedBody.store).toBe(false);
      expect(capturedBody.response_format).toEqual({
        type: 'text',
        mime_type: 'application/json',
        schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
      });
      expect(res.text).toBe('{"ok":true}');
      expect(res.inputTokens).toBe(42);
      expect(res.outputTokens).toBe(18);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('extracts text cleanly from steps[] and falls back to output_text', () => {
    expect(
      extractInteractionText({
        steps: [
          { type: 'user_input', content: [{ type: 'text', text: 'hi' }] },
          {
            type: 'model_output',
            content: [
              { type: 'text', text: 'Part 1 ' },
              { type: 'text', text: 'Part 2' },
            ],
          },
        ],
      }),
    ).toBe('Part 1 Part 2');
    expect(extractInteractionText({ output_text: 'Fallback text' })).toBe('Fallback text');
    expect(
      extractUsageTokens({ usage_metadata: { prompt_token_count: 10, candidates_token_count: 5 } }),
    ).toEqual({
      inputTokens: 10,
      outputTokens: 5,
    });
  });

  it('maps timeouts to 504 GatewayTimeoutException and retries persistent 503 into AI_PROVIDER_BUSY', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }) as typeof globalThis.fetch;

      const client = new GeminiClientService(
        configOf({
          GEMINI_API_KEY: 'test-key-123',
          GEMINI_MODEL: 'gemini-helium',
          GEMINI_API_BASE_URL: 'https://generativelanguage.googleapis.com/v1',
          GEMINI_TIMEOUT_MS: 5000,
        }),
        [0, 0],
      );
      await expect(
        client.createInteraction({ input: [{ type: 'text', text: 'Hi' }] }),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);

      let attempts = 0;
      globalThis.fetch = (async () => {
        attempts += 1;
        return new Response('{"error":"busy"}', { status: 503 });
      }) as typeof globalThis.fetch;
      await expect(
        client.createInteraction({ input: [{ type: 'text', text: 'Hi' }] }),
      ).rejects.toMatchObject({
        response: {
          code: 'AI_PROVIDER_BUSY',
          message:
            'Docstor AI is temporarily busy due to high provider demand. Please retry in a moment.',
        },
      });
      expect(attempts).toBe(3);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('recovers cleanly when a transient 503 is followed by 200 OK', async () => {
    const origFetch = globalThis.fetch;
    let attempts = 0;
    try {
      globalThis.fetch = (async () => {
        attempts += 1;
        if (attempts === 1) {
          return new Response('{"error":"high demand"}', { status: 503 });
        }
        return new Response(
          JSON.stringify({
            steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }],
            usage: { total_input_tokens: 12, total_output_tokens: 4 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof globalThis.fetch;

      const client = new GeminiClientService(
        configOf({
          GEMINI_API_KEY: 'test-key-123',
          GEMINI_MODEL: 'gemini-helium',
          GEMINI_API_BASE_URL: 'https://generativelanguage.googleapis.com/v1',
          GEMINI_TIMEOUT_MS: 5000,
        }),
        [0, 0],
      );
      const res = await client.createInteraction({ input: [{ type: 'text', text: 'Retry test' }] });
      expect(attempts).toBe(2);
      expect(res.text).toBe('{"ok":true}');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
