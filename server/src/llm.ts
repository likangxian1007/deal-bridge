// Minimal client for any OpenAI-compatible /chat/completions endpoint (DeepSeek by default).
import { jsonrepair } from 'jsonrepair';
import { config, llmConfigured } from './config.js';

export type Effort = 'off' | 'low' | 'high';

export interface ChatOptions {
  system: string;
  user: string;
  model?: string;
  effort?: Effort;
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
  signal?: AbortSignal;
}

export class LLMError extends Error {}

function reasoningParams(effort: Effort): Record<string, unknown> {
  const flavor = config.llm.reasoningFlavor;
  if (flavor === 'none') return {};
  if (flavor === 'deepseek') {
    return effort === 'off' ? { thinking: { type: 'disabled' } } : { reasoning_effort: effort };
  }
  return effort === 'off' ? {} : { reasoning_effort: effort };
}

export async function chat(opts: ChatOptions): Promise<string> {
  if (!llmConfigured()) throw new LLMError('LLM_API_KEY 未配置：复制 .env.example 为 .env 并填入 key');
  const body: Record<string, unknown> = {
    model: opts.model || config.llm.model,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.user },
    ],
    temperature: opts.temperature ?? 0.3,
    max_tokens: opts.maxTokens ?? 4000,
    stream: false,
    ...reasoningParams(opts.effort ?? 'off'),
  };
  if (opts.json && config.llm.jsonMode) body.response_format = { type: 'json_object' };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.llm.timeoutMs);
  opts.signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new LLMError(`LLM HTTP ${res.status}: ${t.slice(0, 300)}`);
    }
    const data = (await res.json()) as any;
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    if (process.env.LLM_DEBUG) console.error('[llm raw]', data?.choices?.[0]?.finish_reason, content);
    if (!content) throw new LLMError('LLM returned empty content');
    return content;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new LLMError('LLM request timed out');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Extract the first JSON object from a model answer (tolerates code fences / prose). */
export function parseJSON<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) throw new LLMError('No JSON object in model output');
  const body = raw.slice(start, end + 1);
  try {
    return JSON.parse(body) as T;
  } catch (e) {
    // models occasionally emit unescaped quotes or stray commas inside long explanations
    try {
      return JSON.parse(jsonrepair(body)) as T;
    } catch {
      if (process.env.LLM_DEBUG) console.error('[llm unparsable]', body);
      throw e;
    }
  }
}

export async function chatJSON<T>(opts: ChatOptions, retries = 1): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      const out = await chat({ ...opts, json: true });
      return parseJSON<T>(out);
    } catch (e) {
      lastErr = e;
      if (opts.signal?.aborted) break;
    }
  }
  throw lastErr;
}
