// Minimal client for any OpenAI-compatible /chat/completions endpoint (DeepSeek by default).
//
// Reliability rules (all numbers in config.ts / .env.example):
// - a process-wide limiter keeps at most LLM_CONCURRENCY requests in flight; the rest queue (FIFO);
// - HTTP 429 / 5xx / network errors are retried with exponential backoff + jitter, honouring Retry-After;
// - a timed-out attempt is NEVER retried (the caller falls back instead);
// - `deadlineMs` is an overall budget for one call: queue wait + every attempt + backoff. No retry starts
//   when the budget cannot fit it, so user-facing paths degrade within a bounded time.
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
  /** cancels the call (queue wait, request and backoff); e.g. a superseded render */
  signal?: AbortSignal;
  /** overall budget in ms (queue wait + attempts + backoff); default: no overall budget */
  deadlineMs?: number;
  /** retries for 429 / 5xx / network errors; default LLM_MAX_RETRIES */
  maxRetries?: number;
}

export type LLMErrorKind = 'config' | 'http' | 'network' | 'timeout' | 'aborted' | 'empty' | 'parse';

export class LLMError extends Error {
  constructor(
    message: string,
    public kind: LLMErrorKind = 'http',
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
  /** 429, 5xx and network failures are worth another attempt; timeouts, aborts and other 4xx are not */
  get retryable(): boolean {
    if (this.kind === 'network') return true;
    if (this.kind !== 'http' || this.status === undefined) return false;
    return this.status === 429 || this.status >= 500;
  }
}

// ---------------------------------------------------------------- backoff

/**
 * Retry-After (seconds or HTTP-date) or retry-after-ms → milliseconds; undefined when absent / unparsable.
 */
export function parseRetryAfter(value: string | null | undefined, now = Date.now(), msValue?: string | null): number | undefined {
  if (msValue && /^\d+(\.\d+)?$/.test(msValue.trim())) return Math.round(Number(msValue));
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : Math.max(0, t - now);
}

/**
 * Delay before retry number `attempt + 1` (attempt 0 = after the first failure): exponential
 * base·2^attempt capped at maxMs, with "equal jitter" (uniform in [exp/2, exp]). A Retry-After from the server
 * is a lower bound (capped at max(maxMs, 60 s) so a hostile header cannot park a request forever).
 */
export function backoffDelay(
  attempt: number,
  o: { baseMs?: number; maxMs?: number; retryAfterMs?: number; random?: () => number } = {},
): number {
  const base = o.baseMs ?? config.llm.retryBaseMs;
  const max = o.maxMs ?? config.llm.retryMaxMs;
  const rnd = o.random ?? Math.random;
  const exp = Math.min(max, base * 2 ** Math.max(0, attempt));
  const jittered = exp / 2 + rnd() * (exp / 2);
  const delay = o.retryAfterMs !== undefined ? Math.max(Math.min(o.retryAfterMs, Math.max(max, 60_000)), jittered) : jittered;
  return Math.round(delay);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new LLMError('LLM request aborted', 'aborted'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new LLMError('LLM request aborted', 'aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// ---------------------------------------------------------------- concurrency limiter

/** Counting semaphore with a FIFO queue; a waiter whose signal aborts leaves the queue. */
export class Limiter {
  private active = 0;
  private queue: { grant: (release: () => void) => void }[] = [];
  constructor(public max: number) {}

  get running() {
    return this.active;
  }
  get waiting() {
    return this.queue.length;
  }

  private releaser(): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.queue.shift();
      if (next) next.grant(this.releaser()); // hand the slot over: `active` is unchanged
      else this.active--;
    };
  }

  acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new LLMError('aborted', 'aborted'));
    if (this.active < this.max) {
      this.active++;
      return Promise.resolve(this.releaser());
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const i = this.queue.indexOf(waiter);
        if (i >= 0) this.queue.splice(i, 1);
        reject(signal!.reason ?? new LLMError('aborted', 'aborted'));
      };
      const waiter = {
        grant: (release: () => void) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(release);
        },
      };
      this.queue.push(waiter);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  async run<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const release = await this.acquire(signal);
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

export const llmLimiter = new Limiter(config.llm.concurrency);

// ---------------------------------------------------------------- request

function reasoningParams(effort: Effort): Record<string, unknown> {
  const flavor = config.llm.reasoningFlavor;
  if (flavor === 'none') return {};
  if (flavor === 'deepseek') {
    return effort === 'off' ? { thinking: { type: 'disabled' } } : { reasoning_effort: effort };
  }
  return effort === 'off' ? {} : { reasoning_effort: effort };
}

/** An AbortSignal that fires on `parent` or after `ms`; `timedOut()` tells which. */
function timeoutSignal(ms: number, parent?: AbortSignal) {
  const ctrl = new AbortController();
  let timedOut = false;
  // no timer for an unbounded budget (setTimeout would clamp Infinity to 1 ms)
  const timer = Number.isFinite(ms)
    ? setTimeout(
        () => {
          timedOut = true;
          ctrl.abort(new LLMError('LLM request timed out', 'timeout'));
        },
        Math.max(0, ms),
      )
    : undefined;
  const onAbort = () => ctrl.abort(new LLMError('LLM request aborted', 'aborted'));
  if (parent?.aborted) onAbort();
  else parent?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: ctrl.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
  };
}

/** Do not start an attempt (or a retry) with less budget than this. */
const MIN_ATTEMPT_MS = 1500;

async function attempt(body: Record<string, unknown>, opts: ChatOptions, deadline: number): Promise<string> {
  // queue wait counts against the overall budget
  const queued = timeoutSignal(deadline - Date.now(), opts.signal);
  let release: () => void;
  try {
    release = await llmLimiter.acquire(queued.signal);
  } catch {
    throw queued.timedOut() ? new LLMError('LLM request timed out (waiting for a free slot)', 'timeout') : new LLMError('LLM request aborted', 'aborted');
  } finally {
    queued.done();
  }
  const budget = Math.min(config.llm.timeoutMs, deadline - Date.now());
  const t = timeoutSignal(budget, opts.signal);
  try {
    const res = await fetch(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: t.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new LLMError(
        `LLM HTTP ${res.status}: ${text.slice(0, 300)}`,
        'http',
        res.status,
        parseRetryAfter(res.headers.get('retry-after'), Date.now(), res.headers.get('retry-after-ms')),
      );
    }
    const data = (await res.json()) as any;
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    if (process.env.LLM_DEBUG) console.error('[llm raw]', data?.choices?.[0]?.finish_reason, content);
    if (!content) throw new LLMError('LLM returned empty content', 'empty');
    return content;
  } catch (e: any) {
    if (e instanceof LLMError) throw e;
    if (t.signal.aborted || e?.name === 'AbortError' || e?.name === 'TimeoutError') {
      throw t.timedOut() ? new LLMError('LLM request timed out', 'timeout') : new LLMError('LLM request aborted', 'aborted');
    }
    // fetch() TypeError: connection refused / reset / DNS
    throw new LLMError(`LLM network error: ${e?.cause?.code || e?.message || e}`, 'network');
  } finally {
    t.done();
    release();
  }
}

export async function chat(opts: ChatOptions): Promise<string> {
  if (!llmConfigured()) throw new LLMError('LLM_API_KEY 未配置：复制 .env.example 为 .env 并填入 key', 'config');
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

  const deadline = opts.deadlineMs !== undefined ? Date.now() + opts.deadlineMs : Infinity;
  const maxRetries = opts.maxRetries ?? config.llm.maxRetries;
  for (let n = 0; ; n++) {
    try {
      return await attempt(body, opts, deadline);
    } catch (e) {
      if (!(e instanceof LLMError) || !e.retryable || n >= maxRetries || opts.signal?.aborted) throw e;
      const delay = backoffDelay(n, { retryAfterMs: e.retryAfterMs });
      // no budget left for the wait plus a meaningful attempt: give up now so the caller can fall back
      if (Date.now() + delay + MIN_ATTEMPT_MS > deadline) throw e;
      console.warn(`[llm] ${e.status ?? e.kind} — retry ${n + 1}/${maxRetries} in ${delay} ms`);
      await sleep(delay, opts.signal);
    }
  }
}

/** Extract the first JSON object from a model answer (tolerates code fences / prose). */
export function parseJSON<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) throw new LLMError('No JSON object in model output', 'parse');
  const body = raw.slice(start, end + 1);
  try {
    return JSON.parse(body) as T;
  } catch (e) {
    // models occasionally emit unescaped quotes or stray commas inside long explanations
    try {
      return JSON.parse(jsonrepair(body)) as T;
    } catch {
      if (process.env.LLM_DEBUG) console.error('[llm unparsable]', body);
      throw new LLMError(`Unparsable JSON in model output: ${(e as Error)?.message}`, 'parse');
    }
  }
}

/**
 * chat() + JSON parsing. An unparsable or empty answer is asked again `retries` times (budget permitting);
 * transport errors are already retried inside chat(); a timeout or abort is never retried.
 */
export async function chatJSON<T>(opts: ChatOptions, retries = 1): Promise<T> {
  const deadline = opts.deadlineMs !== undefined ? Date.now() + opts.deadlineMs : undefined;
  for (let i = 0; ; i++) {
    const remaining = deadline !== undefined ? deadline - Date.now() : undefined;
    try {
      const out = await chat({ ...opts, json: true, deadlineMs: remaining });
      return parseJSON<T>(out);
    } catch (e) {
      const again = e instanceof LLMError && (e.kind === 'parse' || e.kind === 'empty');
      if (!again || i >= retries || opts.signal?.aborted) throw e;
      if (deadline !== undefined && deadline - Date.now() < MIN_ATTEMPT_MS) throw e;
    }
  }
}
