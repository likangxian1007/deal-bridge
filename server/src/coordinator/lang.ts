// Cheap script-based language guess, used before the model answers.
export function guessLang(text: string): string {
  let han = 0,
    hangul = 0,
    kana = 0,
    latin = 0,
    cyr = 0,
    thai = 0,
    arabic = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0xac00 && c <= 0xd7af) hangul++;
    else if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0x31f0 && c <= 0x31ff)) kana++;
    else if (c >= 0x4e00 && c <= 0x9fff) han++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) latin++;
    else if (c >= 0x400 && c <= 0x4ff) cyr++;
    else if (c >= 0xe00 && c <= 0xe7f) thai++;
    else if (c >= 0x600 && c <= 0x6ff) arabic++;
  }
  if (hangul > 0 && hangul * 2 >= han) return 'ko';
  if (kana > 0) return 'ja';
  if (han > 0 && han * 2 >= latin / 3) return 'zh';
  if (cyr > latin) return 'ru';
  if (thai > latin) return 'th';
  if (arabic > latin) return 'ar';
  return 'en';
}
