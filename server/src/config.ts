import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
loadEnv({ path: path.join(ROOT, '.env') });

function bool(v: string | undefined, d: boolean) {
  if (v === undefined || v === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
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
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 45000),
    jsonMode: bool(process.env.LLM_JSON_MODE, true),
  },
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
