import type { CSSProperties } from 'react';
import type { User } from '../lib/types';

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/** Rounded-square name seal. Colours come from the profile; CSS mutes them into the paper palette. */
export function Avatar({ u, size = 'md', online }: { u?: User; size?: Size; online?: boolean }) {
  const style = { '--c': u?.color || '#7F776A' } as CSSProperties;
  return (
    <span className={`av ${size}`} style={style} lang={u?.nativeLang} aria-hidden="true">
      {u?.avatar || u?.name?.slice(0, 1) || '?'}
      {online !== undefined && <i className={'dot' + (online ? ' on' : '')} />}
    </span>
  );
}

export function GroupAvatar({ users }: { users: (User | undefined)[] }) {
  const shown = users.slice(0, 4);
  return (
    <span className={`gav n${shown.length}`} aria-hidden="true">
      {shown.map((u, i) => (
        <i key={u?.id ?? i} style={{ '--c': u?.color || '#7F776A' } as CSSProperties} lang={u?.nativeLang}>
          {u?.avatar || '?'}
        </i>
      ))}
    </span>
  );
}
