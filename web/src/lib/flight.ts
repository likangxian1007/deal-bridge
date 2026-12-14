// Send flight: the draft physically leaves the composer and lands where its bubble appears.
// Also: view-as lens FLIP (bubbles slide to their new side when the viewer changes).
import { M, SP, reduced, snapRects, playFlip, type RectMap } from './motion';

interface Armed {
  clientId: string;
  from: DOMRect;
  text: string;
  at: number;
}
let armed: Armed | null = null;

export function armFlight(clientId: string, from: DOMRect, text: string) {
  armed = reduced() ? null : { clientId, from, text, at: performance.now() };
}

/** Called by the freshly rendered local bubble. Returns true when the bubble should start hidden. */
export function land(clientId: string, bubble: HTMLElement): boolean {
  const a = armed;
  if (!a || a.clientId !== clientId || performance.now() - a.at > 1500) return false;
  armed = null;
  const to = bubble.getBoundingClientRect();
  if (!to.width || to.top > innerHeight || to.bottom < 0) return false;
  const fly = document.createElement('div');
  fly.className = 'fly';
  fly.textContent = a.text;
  fly.style.width = to.width + 'px';
  const left = Math.max(8, a.from.right - to.width - 6);
  const top = a.from.top + Math.max(0, (a.from.height - to.height) / 2);
  fly.style.left = left + 'px';
  fly.style.top = top + 'px';
  document.body.append(fly);
  bubble.style.opacity = '0';
  const mf = M(fly);
  mf.set({ x: 0, y: 0, s: 0.96, o: 0.6 });
  mf.to({ x: to.left - left, y: to.top - top, s: 1, o: 1 }, SP.flight, () => {
    bubble.style.opacity = '';
    // hand over: the real bubble is underneath, the clone fades out on top of it
    M(fly).to({ o: 0 }, SP.close, () => fly.remove());
  });
  // safety: never leave a hidden bubble behind
  window.setTimeout(() => {
    bubble.style.opacity = '';
    fly.remove();
  }, 1400);
  return true;
}

let lens: { rects: RectMap; at: number } | null = null;
export function armLens(list: HTMLElement | null) {
  lens = list && !reduced() ? { rects: snapRects(list), at: performance.now() } : null;
}
export function playLens(list: HTMLElement | null) {
  const l = lens;
  lens = null;
  if (!l || !list || performance.now() - l.at > 4000) return;
  playFlip(list, l.rects, SP.lens);
}
