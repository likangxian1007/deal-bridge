// 设置: conversation switches, experiment condition, appearance (themes), demo tools.
import { useState } from 'react';
import type { Condition, Conversation, ConversationSettings } from '../lib/types';
import { useStore, putConversation, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { THEMES, usePrefs, setPrefs } from '../lib/theme';
import { Switch } from '../ui/Seg';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/overlay';
import { viewAs } from '../lib/session';
import { cx } from '../lib/lex';

const CONDS: { v: Condition; t: string; d: string }[] = [
  { v: 'A', t: '逐句机器翻译', d: '对照组：只翻译，不批注、不检查、不能问言外' },
  { v: "B'", t: '同模型逐句翻译', d: '同一个大模型，但每句话单独翻译，不看上下文和人物信息' },
  { v: 'B', t: '完整的言外', d: '按人、按关系翻译，批注、发送前检查、误会提示、问言外、词典' },
];

export function Settings({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const prefs = usePrefs();
  const [title, setTitle] = useState(conv.title);
  const [reset, setReset] = useState(false);
  const s = conv.settings;
  const patch = async (p: Partial<ConversationSettings> & { title?: string }) => {
    const { title: t, ...settings } = p;
    const prev = conv;
    putConversation({ ...conv, title: t ?? conv.title, settings: { ...conv.settings, ...settings } });
    try {
      putConversation(await api.patchConversation(conv.id, { title: t, settings: Object.keys(settings).length ? settings : undefined }));
    } catch (e) {
      putConversation(prev);
      toast({ text: e instanceof ApiError ? e.message : '没保存成功', tone: 'bad' });
    }
  };
  const full = s.condition === 'B';
  return (
    <>
      {conv.kind === 'group' && (
        <>
          <div className="p-h">群名称</div>
          <form
            className="d-top"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim() && title.trim() !== conv.title) patch({ title: title.trim() });
            }}
          >
            <input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} aria-label="群名称" />
            <button className="btn sm sec" disabled={!title.trim() || title.trim() === conv.title}>
              保存
            </button>
          </form>
        </>
      )}
      <div className="p-h">言外 在这个会话里</div>
      <div className="set">
        <Switch on={s.precheck && full} disabled={!full} onChange={(v) => patch({ precheck: v })} title="发送前检查" desc="可能冒犯或被误解的话，发出前悄悄提醒你（只有你看得到）" />
        <Switch on={s.discloseAiRewrite} onChange={(v) => patch({ discloseAiRewrite: v })} title="公开「经 AI 调整语气」" desc="用了言外的改写时，让对方看到这个标识" />
        <Switch on={s.autoCollectGlossary && full} disabled={!full} onChange={(v) => patch({ autoCollectGlossary: v })} title="自动收录词典" desc="出现新的术语和说法时，言外收进群词典（人改过的不会覆盖）" />
      </div>

      <div className="p-h">
        外观 <span>只影响你这台设备</span>
      </div>
      <div className="set">
        <div className="cond-grid" role="radiogroup" aria-label="配色">
          {THEMES.map((t) => (
            <button key={t.id} className="cond-o" role="radio" aria-checked={prefs.theme === t.id} onClick={() => setPrefs({ theme: t.id })}>
              <span className="theme-sw" aria-hidden="true">
                {t.swatch.map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </span>
              <span>
                <b>{t.name}</b>
                <small>{t.note}</small>
              </span>
            </button>
          ))}
        </div>
        <Switch on={prefs.reduce} onChange={(v) => setPrefs({ reduce: v })} title="减少动效" desc="关掉飞入、弹出和换边动画（系统设置了减少动效时也会自动关）" />
      </div>

      <div className="p-h">
        实验条件 <span>研究用：同一个会话可以切换对照组</span>
      </div>
      <div className="set">
        <div className="cond-grid" role="radiogroup" aria-label="实验条件">
          {CONDS.map((c) => (
            <button key={c.v} className="cond-o" role="radio" aria-checked={s.condition === c.v} onClick={() => s.condition !== c.v && patch({ condition: c.v })}>
              <span className="cl">{c.v}</span>
              <span>
                <b>{c.t}</b>
                <small>{c.d}</small>
              </span>
            </button>
          ))}
        </div>
        <label className="sw-row" style={{ cursor: 'default' }}>
          <span className="sw-t">
            <b>任务编号</b>
            <small>写进每条评估事件，方便按任务统计</small>
          </span>
          <input
            className="inp"
            style={{ width: 120 }}
            defaultValue={s.taskId ?? ''}
            placeholder="例如 T3"
            onBlur={(e) => e.target.value.trim() !== (s.taskId ?? '') && patch({ taskId: e.target.value.trim() || undefined })}
          />
        </label>
      </div>

      <div className="p-h">演示</div>
      <div className="set">
        <button className="sw-row danger" onClick={() => setReset(true)}>
          <span className="sw-t">
            <b>重置演示数据</b>
            <small>恢复到初始的三个会话，清掉所有新消息和修改</small>
          </span>
          <Icon n="refresh" />
        </button>
      </div>
      <Modal open={reset} onClose={() => setReset(false)} title="重置演示数据？">
        <p>所有人的新消息、词典修改、「我」里确认过的信息都会清掉，回到初始状态。打开着的其他窗口也会一起刷新。</p>
        <div className="modal-a">
          <button className="btn ghost" onClick={() => setReset(false)} data-autofocus>
            取消
          </button>
          <button
            className={cx('btn', 'danger')}
            onClick={async () => {
              setReset(false);
              try {
                await api.resetDemo();
                await viewAs(meId);
                toast({ text: '已重置' });
              } catch {
                toast({ text: '重置失败', tone: 'bad' });
              }
            }}
          >
            重置
          </button>
        </div>
      </Modal>
    </>
  );
}
