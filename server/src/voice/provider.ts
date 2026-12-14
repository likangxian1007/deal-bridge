// Voice provider contract. Implement it in ./providers/<name>.ts and register it in ./providers/index.ts.
import type { Prosody } from '../../../shared/types.js';

export interface TranscribeHints {
  langs: string[]; // likely languages (members' languages)
  userId: string;
  convId: string;
  /**
   * recognition hints (design §7.5): the speaker's confirmed `term` / `domain` persona facts split into terms,
   * plus the conversation glossary terms, e.g. ["SNA", "信效度", "MOQ", "打样"]. At most 50, each ≤ 24 chars.
   */
  hotwords?: string[];
}

export interface TranscribeResult {
  text: string;
  langs?: string[];
  segments?: unknown[];
  emotion?: string; // happy / sad / angry / neutral ...
  events?: string[]; // laughter ...
  prosody?: Prosody;
}

export interface SynthesizeOptions {
  speakerUserId: string;
  /** local path of the sender's original recording (for voice cloning) */
  referenceAudioPath?: string;
  /** JSON string: {emotion, prosody, instruct} */
  style?: string;
}

export interface VoiceProvider {
  name: string;
  /** whether the provider is reachable right now (checked for /capabilities) */
  available?(): Promise<boolean>;
  /** true when synthesize() speaks in the speaker's own voice (cloning); false = synthetic voice */
  cloning?: boolean;
  transcribe?(audio: Buffer, mime: string, hints: TranscribeHints): Promise<TranscribeResult>;
  synthesize?(text: string, lang: string, opts: SynthesizeOptions): Promise<{ audio: Buffer; mime: string; voicePreserved?: boolean }>;
  /**
   * F17 face-to-face fast path. Forwards the client's multipart body (audio + meta JSON) unchanged and
   * returns the provider's streaming NDJSON response (asr -> delta* -> check -> done).
   */
  face?(body: Buffer, contentType: string, signal?: AbortSignal): Promise<Response>;
  /** fetch a file the provider produced (e.g. face-mode TTS); undefined when not found */
  file?(name: string): Promise<{ data: Buffer; mime: string } | undefined>;
}
