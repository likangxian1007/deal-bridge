// Voice provider contract. Implement it in ./providers/<name>.ts and register it in ./providers/index.ts.
import type { Prosody } from '../../../shared/types.js';

export interface TranscribeHints {
  langs: string[]; // likely languages (members' languages)
  userId: string;
  convId: string;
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
}
