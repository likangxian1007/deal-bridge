import re, pathlib
B = pathlib.Path(__file__).parent
css = (B / 'style.css').read_text(encoding='utf-8')
body = (B / 'body.html').read_text(encoding='utf-8')
js = (B / 'app.js').read_text(encoding='utf-8')

# --- css fixes: class collisions + order ---
css = css.replace('.lab{padding:22px 24px 20px', '.plab{padding:22px 24px 20px').replace('.lab-h', '.plab-h').replace('.lab .stack', '.plab .stack').replace(',.lab{padding:18px 16px}', ',.plab{padding:18px 16px}')
css = re.sub(r'(?m)^\.out(?=[ .{])', '.ocard', css)
navrow = re.search(r'\.nav-row\{display:none.*?\n\.nav-row::-webkit-scrollbar\{display:none\}\n\.nav-row a\{[^\n]*\}\n', css, re.S).group(0)
css = css.replace(navrow, '')
css = css.replace('@media (max-width:1080px){', navrow + '.measuring .fold,.measuring .orig{transition:none!important}\n.voice{border:1px solid var(--d-line)}\n@media (max-width:1080px){', 1)
css = css.replace('  .nav-top{height:56px}', '  .nav-top{height:56px}\n  html{scroll-padding-top:116px}')
body = body.replace('<div class="lab" id="lab">', '<div class="plab" id="lab">').replace('<div class="lab-h">', '<div class="plab-h">')
js = js.replace('class="out"', 'class="ocard"').replace("$('.out', host)", "$('.ocard', host)").replace("'#aOut .out'", "'#aOut .ocard'").replace("'#bOut .out'", "'#bOut .ocard'")
# simplify short-press branch
js = re.sub(r"    const hadMsg = !!clText\.textContent; setPipe\(0\);\n.*?\n    return;", "    setPipe(0); setListenEnabled(false, true); $('#vfoot').textContent = ''; clText.textContent = ''; removed.innerHTML = '';\n    return;", js, flags=re.S)
assert 'hadMsg' not in js

ICONS = {
 'GH': '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.950-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
 'LOCK': '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2.5" y="6" width="9" height="6.5" rx="1.5"/><path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6"/></svg>',
 'PLUS': '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
 'CHEV': '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>',
 'SEND': '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>',
 'TICK': '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 7.5 2.5 2.5L11 4.5"/></svg>',
 'INFO': '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 4.9v.1"/></svg>',
 'MIC': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
 'PLAY': '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4.5v11l9-5.5z"/></svg>',
 'SEARCH': '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>',
}
# take the exact GitHub path from the original file to avoid typos
orig = (B.parent / 'bak' / 'index.before.html').read_text(encoding='utf-8')
ICONS['GH'] = re.search(r'<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3\.58.*?</svg>', orig).group(0)
for k, v in ICONS.items():
    body = body.replace('@@%s@@' % k, v)
assert '@@' not in body, re.findall(r'@@\w+@@', body)

ALT = """
:root{color-scheme:dark; /* 对齐 docs/ui/tokens.css 的 night 主题 */
  --bg:#0E1014; --bg-2:#1D2129; --card:#171A21; --card-2:#14171D; --card-3:#1E222B;
  --ink:#ECEEF3; --ink-2:#C3C8D3; --ink-3:#8E95A3; --ink-4:#646B79;
  --line:#272B35; --line-2:#21252E;
  --brand:#6D86FF; --brand-2:#8196FF; --brand-soft:#1E2750; --brand-ink:#A9B8FF; --on-brand:#FFFFFF;
  --mine-bg:#232D58; --mine-line:#2E3A6E;
  --m-slang:#7C93FF; --m-slang-soft:rgba(124,147,255,.2); --m-slang-ink:#B3C1FF;
  --m-hon:#2CC3AC; --m-hon-soft:rgba(44,195,172,.17); --m-hon-ink:#7DE3D2;
  --m-sub:#FF6B70; --m-sub-soft:rgba(255,107,112,.17); --m-sub-ink:#FFA3A6;
  --m-tone:#F0A04B; --m-tone-soft:rgba(240,160,75,.17); --m-tone-ink:#F7C48A;
  --ok:#34C38F; --ok-soft:#12302A; --warn:#E5A53D; --warn-soft:#33270F; --warn-line:rgba(240,160,75,.42); --bad:#FF6B70; --bad-soft:#3A1C20;
  --d-bg:#08090C; --d-card:#121419; --d-card-2:#171A21; --d-line:#232833;
  --kk:#5A78D6; --jm:#2E9F80; --lc:#C98431; --yk:#C85C8A; --sy:#7D8CA3;
  --hero-glow:rgba(92,120,255,.2);
  --sh-1:0 1px 0 rgba(0,0,0,.25),0 1px 2px rgba(0,0,0,.3);
  --sh-2:0 16px 36px -20px rgba(0,0,0,.7),0 4px 12px -6px rgba(0,0,0,.4);
  --sh-3:0 28px 60px -28px rgba(0,0,0,.8),0 8px 20px -10px rgba(0,0,0,.45);
}
.seg .thumb{background:var(--card-3);box-shadow:inset 0 0 0 1px var(--line)}
.device,.dossier,.lcard,.lg-card{border-color:var(--line)}
"""

def page(alt=False):
    theme = '#0E1014' if alt else '#F6F8FC'
    c = css + (ALT if alt else '')
    title = '言外 Subtext · 把言外之意，也翻过去' + ('（深色配色方案）' if alt else '')
    head = f'''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="言外是一个开源的多语种聊天应用：它认识会话里的每个人，母语、外语水平、彼此关系和各自的专业，把梗、术语、敬语和语气连同字面意思一起送到对方那边。">
<meta property="og:title" content="言外 Subtext · 把言外之意，也翻过去">
<meta property="og:description" content="跨语言、跨文化的聊天：个人档案、带上下文的翻译、原地解释、发送前检查与关键信息核对、误会提示、按住说话。开源，可自部署。">
<meta name="theme-color" content="{theme}">
{'<meta name="color-scheme" content="dark">' if alt else ''}
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%234D6BFE'/%3E%3Ctext x='32' y='43' font-size='30' text-anchor='middle' fill='%23FFFFFF' font-family='sans-serif' font-weight='700'%3E%E8%A8%80%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500;700&family=Noto+Sans+KR:wght@400;500&family=Noto+Sans+JP:wght@400;500&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
{c}</style>
</head>
<body>
'''
    b = body
    if alt:
        b = b.replace('<a class="doc" href="docs/">文档</a>\n      </nav>', '<a class="doc" href="docs/">文档</a>\n      </nav>', 1)
    return head + b + '\n<script>\n' + js + '</script>\n</body>\n</html>\n'

out = B.parent / 'deal-bridge' / 'landing'
(out / 'index.html').write_text(page(False), encoding='utf-8')
(out / 'index-alt.html').write_text(page(True), encoding='utf-8')
print('ok', len(page(False)), len(page(True)))
