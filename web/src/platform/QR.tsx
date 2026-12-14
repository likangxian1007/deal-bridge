// QR code as inline SVG. Module colours come from tokens (--qr-fg on --qr-bg), so the code stays
// dark-on-light in every theme: inverted codes are not read by every scanner (WeChat included).
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QR({ text, label, className }: { text: string; label: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(
      (s) => {
        if (!live) return;
        setSvg(
          s
            .replace(/<svg /, '<svg aria-hidden="true" focusable="false" ')
            .replace(/fill="#[0-9a-fA-F]{6}"/, 'class="qr-bg"')
            .replace(/stroke="#[0-9a-fA-F]{6}"/, 'class="qr-fg"'),
        );
      },
      () => live && setSvg(''),
    );
    return () => {
      live = false;
    };
  }, [text]);
  return <div className={'qr' + (className ? ' ' + className : '')} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
