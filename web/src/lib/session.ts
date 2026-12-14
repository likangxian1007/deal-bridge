// Identity switching ("以谁的身份看"): keeps the conversation when the new viewer is in it,
// and lets the bubbles glide to their new sides instead of re-rendering cold.
import { startSession, getState, endSession } from './store';
import { getUI, setUI } from './ui';
import { armLens } from './flight';
import { closePop } from '../ui/overlay';

function syncUrl(userId: string | null) {
  const u = new URL(location.href);
  if (userId) u.searchParams.set('as', userId);
  else u.searchParams.delete('as');
  history.replaceState(null, '', u);
}

export async function viewAs(userId: string) {
  const st = getState();
  if (st.meId === userId && st.conn !== 'error') return;
  closePop();
  armLens(document.querySelector<HTMLElement>('.list'));
  syncUrl(userId);
  try {
    const b = await startSession(userId);
    const cur = getUI().convId;
    const keep = cur && b.conversations.some((c) => c.id === cur);
    setUI((u) => ({
      convId: keep ? cur : b.conversations[0]?.id ?? null,
      panelView: u.panelView?.type === 'member' ? null : u.panelView?.type === 'ask' ? null : u.panelView,
      pane: keep || innerWidth >= 820 ? u.pane : 'list',
    }));
  } catch {
    /* the store shows the error state */
  }
}

export function leave() {
  closePop();
  syncUrl(null);
  try {
    localStorage.removeItem('yanwai.as');
  } catch {
    /* private mode */
  }
  endSession();
  setUI({ convId: null, page: 'chat', pane: 'list', panelView: null });
}
