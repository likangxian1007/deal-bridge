// Mic capture → 16 kHz mono PCM, live level + waveform, WAV encoding.
// No dependencies; the same file is reused by the chat app's HoldToTalk.

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('yw-tap', Tap);`;

export const TARGET_SR = 16000;

export class Recorder {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.chunks = [];
    this.length = 0;
    this.level = 0; // 0..1 smoothed loudness
    this.peaks = []; // one value per ~50 ms, for the scrolling waveform
    this._acc = 0;
    this._accN = 0;
    this.recording = false;
  }

  open() {
    if (this.ctx) return Promise.resolve();
    // one getUserMedia at a time, even if the user presses again while the permission prompt is open
    this._opening ||= this._open().finally(() => { this._opening = null; });
    return this._opening;
  }

  async _open() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'yw-tap');
    this.node.port.onmessage = (e) => this._onFrame(e.data);
    this.src.connect(this.node);
    // keep the graph pulling without making sound
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  _onFrame(f) {
    let sum = 0;
    for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
    const rms = Math.sqrt(sum / f.length);
    const lv = Math.min(1, Math.pow(rms * 6, 0.7));
    this.level = this.level * 0.7 + lv * 0.3;
    if (!this.recording) return;
    this.chunks.push(f);
    this.length += f.length;
    this._acc = Math.max(this._acc, lv);
    this._accN += f.length;
    if (this._accN >= this.ctx.sampleRate * 0.05) {
      this.peaks.push(this._acc);
      this._acc = 0;
      this._accN = 0;
    }
  }

  async start() {
    await this.open();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.chunks = [];
    this.length = 0;
    this.peaks = [];
    this.recording = true;
    this.t0 = performance.now();
  }

  stop() {
    this.recording = false;
    return this.snapshot();
  }

  get seconds() {
    return this.ctx ? this.length / this.ctx.sampleRate : 0;
  }

  /** Current buffer as 16 kHz Float32Array. */
  snapshot() {
    const all = new Float32Array(this.length);
    let o = 0;
    for (const c of this.chunks) {
      all.set(c, o);
      o += c.length;
    }
    return resample(all, this.ctx ? this.ctx.sampleRate : TARGET_SR, TARGET_SR);
  }

  close() {
    this.recording = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
    this.ctx = null;
  }
}

export function resample(x, from, to) {
  if (from === to) return x;
  const ratio = from / to;
  const n = Math.floor(x.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // box filter over the source window: cheap anti-aliasing for speech
    const a = Math.floor(i * ratio);
    const b = Math.min(x.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += x[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}

export function encodeWav(samples, sr = TARGET_SR) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * Stand-in for the microphone when there is none: plays a clip out loud and exposes the same
 * `level` / `peaks` / `seconds` the Recorder does, so the live waveform is driven by the real audio.
 * `blob` is the original file, which is what gets uploaded.
 */
export class ClipPlayer {
  constructor() {
    this.level = 0;
    this.peaks = [];
    this.recording = false;
    this.blob = null;
    this.onended = null;
  }

  async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`无法读取示例录音（${res.status}）`);
    this.blob = await res.blob();
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.buffer = await this.ctx.decodeAudioData(await this.blob.arrayBuffer());
    return this.buffer.duration;
  }

  async start() {
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.an = this.ctx.createAnalyser();
    this.an.fftSize = 1024;
    this.src = this.ctx.createBufferSource();
    this.src.buffer = this.buffer;
    this.src.connect(this.an).connect(this.ctx.destination);
    this.src.onended = () => {
      if (!this.recording) return;
      this.recording = false;
      this.onended && this.onended();
    };
    this.peaks = [];
    this.recording = true;
    this.t0 = this.ctx.currentTime;
    this.src.start();
    // Level is read straight from the decoded samples at the play head, so the waveform is
    // exact even when the output device is silent/virtual (analyser data can be empty there).
    const d = this.buffer.getChannelData(0), sr = this.buffer.sampleRate;
    const rmsAt = (t0, t1) => {
      const a = Math.max(0, Math.floor(t0 * sr)), b = Math.min(d.length, Math.floor(t1 * sr));
      let sum = 0, n = 0;
      for (let i = a; i < b; i += 4) { sum += d[i] * d[i]; n++; }
      return n ? Math.min(1, Math.pow(Math.sqrt(sum / n) * 6, 0.7)) : 0;
    };
    let lastPeak = 0;
    const tick = () => {
      if (!this.recording) return;
      const t = this.seconds;
      this.level = this.level * 0.6 + rmsAt(t - 0.04, t) * 0.4;
      while (t - lastPeak >= 0.05) { this.peaks.push(rmsAt(lastPeak, lastPeak + 0.05)); lastPeak += 0.05; }
      this._raf = requestAnimationFrame(tick);
    };
    tick();
  }

  get seconds() {
    return this.ctx && this.t0 != null ? Math.min(this.buffer.duration, this.ctx.currentTime - this.t0) : 0;
  }

  get duration() {
    return this.buffer ? this.buffer.duration : 0;
  }

  /** Stop early (cancel) or after the clip ended. */
  stop() {
    this.recording = false;
    cancelAnimationFrame(this._raf);
    try { this.src && this.src.stop(); } catch (e) { /* already ended */ }
  }

  close() {
    this.stop();
    this.ctx && this.ctx.close();
    this.ctx = null;
  }
}

/** Decode any audio URL/blob and return {peaks, duration} for drawing a static waveform. */
export async function audioPeaks(src, bars = 48) {
  const ab = src instanceof Blob ? await src.arrayBuffer() : await (await fetch(src)).arrayBuffer();
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  const audio = await ctx.decodeAudioData(ab);
  const d = audio.getChannelData(0);
  const step = Math.floor(d.length / bars) || 1;
  const peaks = [];
  for (let i = 0; i < bars; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(d[j]));
    peaks.push(m);
  }
  const max = Math.max(...peaks, 0.01);
  return { peaks: peaks.map((p) => Math.pow(p / max, 0.8)), duration: audio.duration, audio };
}
