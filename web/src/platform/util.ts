// Small browser helpers shared by the platform screens (F15–F19).

/** Copy inside the click that asked for it; falls back to a hidden textarea where the Clipboard API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** In-app browsers (WeChat, KakaoTalk, LINE…) often block the microphone. */
export function inAppBrowser(): string | null {
  const ua = navigator.userAgent;
  if (/MicroMessenger/i.test(ua)) return '微信';
  if (/KAKAOTALK/i.test(ua)) return 'KakaoTalk';
  if (/\bLine\//i.test(ua)) return 'LINE';
  if (/FBAN|FBAV|Instagram/i.test(ua)) return 'Facebook / Instagram';
  return null;
}

export const absUrl = (path: string) => new URL(path, location.origin).toString();

/** where the chat app lives: `/` under vite dev, `/app/` behind the server's Caddy (landing page owns `/`) */
export const APP_HOME = import.meta.env.DEV ? '/' : '/app/';

/** read an image file as a data: URL (screenshots for F16) */
export function fileToDataUrl(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}
