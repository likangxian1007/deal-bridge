import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
loadEnv({ path: path.join(ROOT, '.env') });

function bool(v: string | undefined, d: boolean) {
  if (v === undefined || v === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

function num(v: string | undefined, d: number) {
  const n = Number(v);
  return v === undefined || v === '' || !Number.isFinite(n) ? d : n;
}

export const config = {
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '0.0.0.0',
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || 'data'),
  llm: {
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, ''),
    apiKey: process.env.LLM_API_KEY || '',
    /** main model: renderings, misunderstanding, private Q&A */
    model: process.env.LLM_MODEL || 'deepseek-chat',
    /** fast model for pre-send checks and voice polishing; defaults to the main model */
    fastModel: process.env.LLM_FAST_MODEL || process.env.LLM_MODEL || 'deepseek-chat',
    /**
     * Reasoning control flavour. 'deepseek' sends `thinking: {type: disabled}` / `reasoning_effort`;
     * 'openai' sends `reasoning_effort` only; 'none' sends nothing (Ollama, vLLM, older APIs).
     */
    reasoningFlavor: (process.env.LLM_REASONING_FLAVOR || 'deepseek') as 'deepseek' | 'openai' | 'none',
    /** per-attempt timeout; a timed-out attempt is never retried */
    timeoutMs: num(process.env.LLM_TIMEOUT_MS, 45000),
    jsonMode: bool(process.env.LLM_JSON_MODE, true),
    /** at most this many LLM requests in flight at once (process-wide); the rest wait in a FIFO queue */
    concurrency: Math.max(1, num(process.env.LLM_CONCURRENCY, 6)),
    /** retries for HTTP 429 / 5xx / network errors (exponential backoff + jitter, Retry-After honoured) */
    maxRetries: Math.max(0, num(process.env.LLM_MAX_RETRIES, 2)),
    retryBaseMs: num(process.env.LLM_RETRY_BASE_MS, 500),
    retryMaxMs: num(process.env.LLM_RETRY_MAX_MS, 8000),
  },
  /**
   * user-facing render path: by this time every recipient sees some text. The quick first pass has this
   * budget; a recipient it did not reach by then gets a literal fallback (RENDER_FALLBACK_DEADLINE_MS).
   */
  renderDeadlineMs: num(process.env.RENDER_DEADLINE_MS, 20000),
  /**
   * overall budget (queue wait + attempts + backoff) of the full annotated rendering, which replaces the
   * quick / fallback text when it lands; when it runs out the quick / fallback text stays
   */
  renderFullDeadlineMs: num(process.env.RENDER_FULL_DEADLINE_MS, 45000),
  /** budget of the literal fallback translation that follows a failed rendering */
  fallbackDeadlineMs: num(process.env.RENDER_FALLBACK_DEADLINE_MS, 5000),
  /** max characters of group glossary injected into one prompt (relevant entries first) */
  glossaryPromptBudget: num(process.env.GLOSSARY_PROMPT_BUDGET, 3000),
  /** at most this many locked / preset glossary entries are added when they do not occur in the message */
  glossaryLockedCap: num(process.env.GLOSSARY_LOCKED_CAP, 12),
  /**
   * 'demo' (default): identity is client-claimed (?userId), like the UI's "view as" switcher.
   * 'token': the server issues a per-user secret on first bootstrap and requires it for every request
   * acting as a user (persona reads/writes, bootstrap, WS hello ...); 401 otherwise.
   */
  authMode: (process.env.AUTH_MODE === 'token' ? 'token' : 'demo') as 'demo' | 'token',
  /**
   * optional vision model for reading screenshots (F16). DeepSeek is text-only, so screenshots are rejected
   * with 422 vision_unsupported unless VISION_MODEL is set (any OpenAI-compatible endpoint that accepts image_url).
   */
  vision: {
    model: process.env.VISION_MODEL || '',
    baseUrl: (process.env.VISION_BASE_URL || process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, ''),
    apiKey: process.env.VISION_API_KEY || process.env.LLM_API_KEY || '',
  },
  /** optional: DeepL key for condition A (plain MT baseline) */
  deeplKey: process.env.DEEPL_API_KEY || '',
  /** reasoning effort for personalised rendering: off | low | high */
  renderEffort: (process.env.RENDER_EFFORT || 'low') as 'off' | 'low' | 'high',
  contextMessages: Number(process.env.CONTEXT_MESSAGES || 20),
  summaryEvery: Number(process.env.SUMMARY_EVERY || 16),
  seedDemo: bool(process.env.SEED_DEMO, true),
};

export const llmConfigured = () => Boolean(config.llm.apiKey) || /localhost|127\.0\.0\.1/.test(config.llm.baseUrl);
