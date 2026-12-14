// Theme + motion preferences, persisted per browser. The palettes live in themes.css (design/ui/themes.css).
import { useSyncExternalStore } from 'react';
import { setForcedReduce } from './motion';

export type ThemeId = 'deepseek' | 'night' | 'paper' | 'auto';
export const THEMES: { id: ThemeId; name: string; note: string; swatch: [string, string, string] }[] = [
  { id: 'deepseek', name: 'DeepSeek 蓝', note: '白底冷灰，主蓝 #3F5CEB', swatch: ['#FFFFFF', '#3F5CEB', '#0F1115'] },
  { id: 'night', name: '深海夜间', note: '深藏青，适合暗光', swatch: ['#0E1014', '#6D86FF', '#ECEEF3'] },
  { id: 'paper', name: '纸墨朱批', note: '暖纸底，衬线批注', swatch: ['#F2EEE5', '#B5462B', '#1C1A17'] },
  { id: 'auto', name: '跟随系统', note: '白天 DeepSeek 蓝，夜里深海', swatch: ['#FFFFFF', '#3F5CEB', '#0E1014'] },
];

const KEY = 'yanwai.prefs';
interface Prefs {
  theme: ThemeId;
  reduce: boolean;
}
function read(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { theme: p.theme ?? 'deepseek', reduce: !!p.reduce };
  } catch {
    return { theme: 'deepseek', reduce: false };
  }
}
let prefs = read();
const ls = new Set<() => void>();
const dark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function apply() {
  const t = prefs.theme === 'auto' ? (dark?.matches ? 'night' : 'deepseek') : prefs.theme;
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', t === 'night' ? '#0E1014' : t === 'paper' ? '#F2EEE5' : '#FFFFFF');
  setForcedReduce(prefs.reduce);
}
apply();
dark?.addEventListener('change', () => prefs.theme === 'auto' && apply());

export function setPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: keep in memory */
  }
  apply();
  ls.forEach((l) => l());
}
export function usePrefs() {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => prefs,
  );
}
