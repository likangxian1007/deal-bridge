// Register voice providers here. With none registered (or none reachable),
// the web client falls back to the browser's SpeechRecognition / speechSynthesis.
import { registerVoiceProvider } from '../index.js';

export function registerProviders() {
  // e.g.
  // import { sidecarProvider } from './sidecar.js';
  // registerVoiceProvider(sidecarProvider);
  void registerVoiceProvider;
}
