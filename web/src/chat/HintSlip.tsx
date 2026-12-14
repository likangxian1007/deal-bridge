// A private misunderstanding hint, placed in the stream right under the message it is about.
// Only the person it is for sees it. Filling the composer never sends.
import { useLayoutEffect, useRef, useState } from 'react';
import type { Insight, User } from '../lib/types';
import { api } from '../lib/api';
import { putInsight, toast } from '../lib/store';
import { fillDraft } from '../lib/ui';
import { M, SP } from '../lib/motion';
import { Icon, Seal } from '../ui/Icon';
import { Meter } from './Marked';

export function HintSlip({ i, other, fresh }: { i: Insight; other?: User; fresh: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [why, setWhy] = useState(false);
  useLayoutEffect(() => {
    if (fresh && ref.current) M(ref.current).set({ y: 10, o: 0, s: 0.97 }).to({ y: 0, o: 1, s: 1 }, SP.card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = async (status: 'inserted' | 'dismissed') => {
    putInsight({ ...i, status });
    try {
      putInsight(await api.patchInsight(i.id, status));
    } catch {
      putInsight(i);
      toast({ text: '没连上服务器，稍后再试', tone: 'bad' });
    }
  };
  if (i.status === 'inserted')
    return (
      <div className="row in hint-row" data-k={'h' + i.id}>
        <div className="avc" />
        <div className="col">
          <span className="slip priv mini">
            <Icon n="check" />
            澄清的话已填进输入框，要不要发、怎么改由你决定
          </span>
        </div>
      </div>
    );
  const forSpeaker = i.role === 'speaker';
  return (
    <div className="row in hint-row" data-k={'h' + i.id}>
      <div className="avc" />
      <div className="col" ref={ref}>
        <div className="slip priv hint" role="note">
          <div className="slip-h">
            <Seal />
            言外 · 可能有误会
            <span className="sp" />
            <span className="priv-tag">
              <Icon n="eyeOff" />
              只有你看得到
            </span>
          </div>
          <p className="serif">{i.answer}</p>
          {i.suggestion && (
            <div className="sug">
              <div className="sug-l">{forSpeaker ? '可以换个更直接的说法' : `可以问问 ${other?.name ?? '对方'}`}</div>
              <div className="sug-t">{i.suggestion}</div>
              {i.suggestionPreview && (
                <div className="sug-g" lang={other?.nativeLang}>
                  {other?.name ?? '对方'} 会读到：{i.suggestionPreview}
                </div>
              )}
            </div>
          )}
          {why && (
            <p className="sug-g reveal" style={{ marginTop: 8 }}>
              言外 比较了这条回复和它回应的那句话，发现两边的理解可能不一样。只有把握达到「中」以上才会提示；同一件事每对人最多提示一次。言外也可能判断错。
            </p>
          )}
          <div className="slip-a">
            {i.suggestion && (
              <button
                className="btn sm pri"
                onClick={() => {
                  fillDraft(i.convId, i.suggestion!);
                  set('inserted');
                }}
              >
                <Icon n="pen" />
                填入输入框
              </button>
            )}
            <button className="btn sm ghost" onClick={() => set('dismissed')}>
              不用了
            </button>
            <span className="sp" />
            {i.confidence && <Meter c={i.confidence} />}
            <button className="ob" aria-expanded={why} onClick={() => setWhy((w) => !w)}>
              为什么提示
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
