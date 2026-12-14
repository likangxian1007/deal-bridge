// UI-only state (not from the server): selection, drafts, panel routing.
import { useSyncExternalStore, useCallback, useRef } from 'react';

export type PanelTab = 'margin' | 'glossary' | 'members' | 'settings';
export type PanelView = { type: 'ask'; messageId?: string } | { type: 'member'; userId: string } | { type: 'entry'; gid: string } | null;

export interface UI {
  convId: string | null;
  page: 'chat' | 'me' | 'external';
  /** F16: text handed over by the system share sheet (PWA share_target) or 「用这个思路回」 */
  shared: { text: string; at: number } | null;
  /** full-screen modes over the app: F17 face-to-face, F18 live captions */
  stage: { kind: 'face' | 'captions'; convId?: string } | null;
  /** narrow screens: which pane is in front */
  pane: 'list' | 'chat';
  panelTab: PanelTab;
  panelView: PanelView;
  /** < wide: whether the drawer is open */
  panelOpen: boolean;
  drafts: Record<string, string>;
  replyTo: Record<string, string | undefined>;
  /** set when a draft was filled by 言外 (hint / ask) so the composer can glow and focus */
  fillTick: number;
  /** a glossary entry or marker to flash after navigation */
  flash: { kind: 'entry' | 'message'; id: string; at: number; ann?: string } | null;
  /** convId -> last seen message createdAt (unread dots) */
  seen: Record<string, number>;
}

let ui: UI = {
  convId: null,
  page: 'chat',
  shared: null,
  stage: null,
  pane: 'list',
  panelTab: 'margin',
  panelView: null,
  panelOpen: false,
  drafts: {},
  replyTo: {},
  fillTick: 0,
  flash: null,
  seen: {},
};
const ls = new Set<() => void>();
export const getUI = () => ui;
export function setUI(p: Partial<UI> | ((u: UI) => Partial<UI>)) {
  ui = { ...ui, ...(typeof p === 'function' ? p(ui) : p) };
  ls.forEach((l) => l());
}
const sub = (l: () => void) => {
  ls.add(l);
  return () => ls.delete(l);
};
export function useUI<T>(sel: (u: UI) => T): T {
  const last = useRef<{ v: T } | null>(null);
  const get = useCallback(() => {
    const v = sel(ui);
    if (last.current && Object.is(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  return useSyncExternalStore(sub, get, get);
}

export function setDraft(convId: string, text: string) {
  setUI((u) => ({ drafts: { ...u.drafts, [convId]: text } }));
}
/** 言外 suggests words; the person decides. Never sends. */
export function fillDraft(convId: string, text: string) {
  setUI((u) => ({ drafts: { ...u.drafts, [convId]: text }, fillTick: u.fillTick + 1, convId, page: 'chat', pane: 'chat' }));
}
export function openPanel(tab: PanelTab, view: PanelView = null) {
  setUI({ panelTab: tab, panelView: view, panelOpen: true });
}
export function closePanel() {
  setUI({ panelOpen: false });
}
export function openConv(convId: string) {
  setUI((u) => ({ convId, page: 'chat', pane: 'chat', panelView: u.panelView?.type === 'ask' ? null : u.panelView }));
}
