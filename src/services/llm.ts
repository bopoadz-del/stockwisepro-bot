import { config } from '../config';
import { logger } from '../utils/logger';

/**
 * LLM client for /explain and /api/live/insights/explain. Entirely optional:
 * when no provider is configured or every provider fails, callers fall back to
 * the deterministic insights text.
 *
 * Providers, in order:
 *  1. OpenRouter — OpenAI-compatible /chat/completions. Enabled by OPENROUTER_API_KEY;
 *     OPENROUTER_MODEL (default "openrouter/free", OpenRouter's free-model router).
 *  2. Ollama (self-hosted or Ollama Cloud) — /api/chat. Enabled by OLLAMA_URL (+ OLLAMA_API_KEY).
 */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

type Msg = { role: 'system' | 'user'; content: string };

export function isLlmEnabled(): boolean {
  return !!config.openrouterApiKey || !!config.ollamaUrl;
}
async function postJson(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function openrouterGenerate(messages: Msg[], timeoutMs: number): Promise<string | null> {
  const model = config.openrouterModel;
  try {
    const call = () => postJson(
      OPENROUTER_URL,
      { model, messages, temperature: 0.3, max_tokens: 1200 },
      {
        Authorization: `Bearer ${config.openrouterApiKey}`,
        'HTTP-Referer': 'https://stockwise-bot.cerebrum-dev.com',
        'X-Title': 'StockWise',
      },
      timeoutMs,
    );
    let r = await call();
    // Free models rate-limit / flap: retry once, then let the caller fall back.
    if (r.status === 429 || r.status >= 500) {
      await new Promise(res => setTimeout(res, 2500));
      r = await call();
    }
    if (!r.ok) {
      logger.warn('OpenRouter request failed', { model, status: r.status, error: r.json?.error?.code ?? undefined });
      return null;
    }
    const content = String(r.json?.choices?.[0]?.message?.content || '').trim();
    if (!content) logger.warn('OpenRouter returned empty content', { model: r.json?.model || model });
    return content || null;
  } catch (err) {
    logger.warn('OpenRouter request error', { model, error: String(err) });
    return null;
  }
}

async function ollamaGenerate(messages: Msg[], timeoutMs: number): Promise<string | null> {
  const headers: Record<string, string> = {};
  // Ollama Cloud (and other hosted gateways) require a bearer token.
  if (config.ollamaApiKey) headers.Authorization = `Bearer ${config.ollamaApiKey}`;
  try {
    const r = await postJson(
      `${config.ollamaUrl}/api/chat`,
      { model: config.ollamaModel, messages, stream: false },
      headers,
      timeoutMs,
    );
    if (!r.ok) {
      logger.warn('Ollama request failed', { status: r.status });
      return null;
    }
    const content = String(r.json?.message?.content || '').trim();
    return content || null;
  } catch (err) {
    logger.warn('Ollama request error', { error: String(err) });
    return null;
  }
}

/** Generate a completion with the first configured provider that succeeds. Returns null on any failure. */
export async function llmGenerate(prompt: string, system?: string, timeoutMs = 30000): Promise<string | null> {
  const messages: Msg[] = [
    ...(system ? [{ role: 'system' as const, content: system }] : []),
    { role: 'user', content: prompt },
  ];
  if (config.openrouterApiKey) {
    const out = await openrouterGenerate(messages, Math.max(timeoutMs, 45000));
    if (out) return out;
  }
  if (config.ollamaUrl) {
    return ollamaGenerate(messages, timeoutMs);
  }
  return null;
}
