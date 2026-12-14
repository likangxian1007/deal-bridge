// Register voice providers here. With none registered (or none reachable),
// the web client falls back to the browser's SpeechRecognition / speechSynthesis.
import { registerVoiceProvider } from '../index.js';
import { sidecarProvider } from './sidecar.js';

export function registerProviders() {
  // local Python sidecar in /voice-service (npm run voice); skipped automatically while it is not running
  registerVoiceProvider(sidecarProvider);
}
