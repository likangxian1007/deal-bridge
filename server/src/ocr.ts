// F16: reading chat screenshots pasted from other apps. Pluggable: a provider can be registered (e.g. a local
// OCR service); otherwise a vision model is used when VISION_MODEL is configured. DeepSeek is text-only, so with
// the default setup screenshots are refused with `vision_unsupported` and the client may OCR in the browser.
import { config } from './config.js';

export interface OcrResult {
  text: string;
  provider: string;
}
export type OcrProvider = (imageDataUrl: string, opts: { langHint?: string }) => Promise<OcrResult>;

export class OcrUnavailable extends Error {
  constructor() {
    super('vision_unsupported');
  }
}

let custom: OcrProvider | null = null;

/** Register (or clear with null) a custom OCR provider; it takes precedence over the vision model. */
export function registerOcr(p: OcrProvider | null) {
  custom = p;
}

export const visionConfigured = () => Boolean(config.vision.model) && (Boolean(config.vision.apiKey) || /localhost|127\.0\.0\.1/.test(config.vision.baseUrl));
export const ocrAvailable = () => Boolean(custom) || visionConfigured();

export const isImageDataUrl = (s: unknown): s is string => typeof s === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s);

export async function ocr(imageDataUrl: string, opts: { langHint?: string } = {}): Promise<OcrResult> {
  if (custom) return custom(imageDataUrl, opts);
  if (visionConfigured()) return visionOcr(imageDataUrl, opts);
  throw new OcrUnavailable();
}

const OCR_PROMPT = `This is a screenshot of a chat app (WeChat, KakaoTalk, LINE, Telegram...). Transcribe the chat messages exactly as written, oldest first, one message per line, prefixed with "them:" for messages from the other person (usually on the left) and "me:" for the owner's own messages (usually on the right). Keep the original language, emoji, numbers and punctuation; do not translate. Skip timestamps, UI labels, input box and status bar. Output only the transcription.`;

async function visionOcr(imageDataUrl: string, opts: { langHint?: string }): Promise<OcrResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.llm.timeoutMs);
  try {
    const res = await fetch(`${config.vision.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(config.vision.apiKey ? { Authorization: `Bearer ${config.vision.apiKey}` } : {}) },
      body: JSON.stringify({
        model: config.vision.model,
        temperature: 0,
        max_tokens: 1500,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: OCR_PROMPT + (opts.langHint ? ` The messages are probably in ${opts.langHint}.` : '') },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`vision HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    const data = (await res.json()) as any;
    const text = String(data?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) throw new Error('vision model returned no text');
    return { text, provider: config.vision.model };
  } finally {
    clearTimeout(timer);
  }
}
