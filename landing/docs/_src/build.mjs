#!/usr/bin/env node
// 言外 Subtext 文档站构建脚本（零依赖）。
//   node landing/docs/_src/build.mjs
// 读取 _src/content/**.md 和仓库 docs/**.md，生成 landing/docs/ 下的静态页面、搜索索引。
// 页面只用相对链接，file:// 双击和任何静态服务器都能打开。
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(SRC, '..');
const REPO = path.resolve(OUT, '..', '..');
const CONTENT = path.join(SRC, 'content');
const REPO_URL = 'https://github.com/likangxian1007/deal-bridge';

const git = (cmd, d = '') => {
  try {
    return execSync(`git ${cmd}`, { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return d;
  }
};
const BUILD = {
  sha: git('rev-parse --short HEAD', 'local'),
  date: new Date().toISOString().slice(0, 10),
};

// ------------------------------------------------------------------ sections
const SECTIONS = [
  { id: 'start', title: '开始', desc: '言外是什么、怎么在本地跑起来、有哪些配置、怎样自己部署。', icon: 'start' },
  { id: 'engineering', title: '工程细节', desc: '协调者的五种能力、会话记忆、实时推送、语音管线、模型接入，每一页都对应到具体代码。', icon: 'gear' },
  { id: 'design', title: '设计与研究', desc: '产品设计、评估方案、报告框架和用户调研材料，与仓库 docs/ 同步生成。', icon: 'book' },
  { id: 'more', title: '更多', desc: '路线图、常见问题和更新日志。', icon: 'more' },
];

// repo docs rendered into the 设计与研究 section
const REPO_DOCS = [
  { file: 'docs/design.md', slug: 'design', title: '产品设计文档', group: '设计', order: 10, desc: '要解决的协作问题、需求编号、数据模型、言外的五种能力、可见性矩阵、失败降级与伦理取舍。' },
  { file: 'docs/platform-offline.md', slug: 'platform-offline', title: '跨平台与线下场景', group: '设计', order: 12, desc: '不开放的平台怎么接入、外部消息解读与帮我回，以及现场字幕、确认单和面对面模式。' },
  { file: 'docs/voice/research.md', slug: 'voice-research', title: '语音方案调研', group: '设计', order: 14, desc: '识别、整理、翻译和朗读各环节的方案对比与取舍。' },
  { file: 'docs/evaluation.md', slug: 'evaluation', title: '评估方案', group: '评估', order: 20, desc: '三种实验条件、参与者与任务、指标与误会编码、日志埋点、离线评估和分析方法。' },
  { file: 'docs/report-outline.md', slug: 'report-outline', title: '课程报告框架', group: '评估', order: 30, desc: '期末报告各章节写什么、引用哪些材料、讨论部分的四个问题和写作检查清单。' },
  { file: 'docs/research/README.md', slug: 'research', title: '调研材料总览', group: '用户调研', order: 40, desc: '说话方与接收方的访谈、问卷、情境题和双人标注任务怎么配合使用。' },
  { file: 'docs/research/interview-guide-speaker.md', slug: 'research-interview-guide-speaker', title: '访谈提纲：说话方', group: '用户调研', order: 41 },
  { file: 'docs/research/interview-guide-receiver.md', slug: 'research-interview-guide-receiver', title: '访谈提纲：接收方', group: '用户调研', order: 42 },
  { file: 'docs/research/survey-speaker.md', slug: 'research-survey-speaker', title: '问卷：说话方', group: '用户调研', order: 43 },
  { file: 'docs/research/survey-receiver.md', slug: 'research-survey-receiver', title: '问卷：接收方', group: '用户调研', order: 44 },
  { file: 'docs/research/vignettes.md', slug: 'research-vignettes', title: '情境题', group: '用户调研', order: 45 },
  { file: 'docs/research/dyad-annotation-task.md', slug: 'research-dyad-annotation-task', title: '双人标注任务', group: '用户调研', order: 46 },
  { file: 'docs/research/results-template.md', slug: 'research-results-template', title: '结果整理模板', group: '用户调研', order: 47 },
  { file: 'docs/research/consent.md', slug: 'research-consent', title: '知情同意书', group: '用户调研', order: 48 },
];

// ------------------------------------------------------------------ utils
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripMd = (s) =>
  String(s)
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/<[^>]+>/g, '');
function slugify(s) {
  return stripMd(s)
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '-')
    .replace(/[^\p{L}\p{N}\-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'section';
}
function readFront(src) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return [{}, src];
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = line.match(/^(\w[\w-]*):\s*(.*?)\s*(#.*)?$/);
    if (mm) meta[mm[1]] = /^\d+$/.test(mm[2]) ? Number(mm[2]) : mm[2].replace(/^["']|["']$/g, '');
  }
  return [meta, src.slice(m[0].length)];
}
const fileCache = new Map();
function repoLines(rel) {
  if (!fileCache.has(rel)) {
    const p = path.join(REPO, rel);
    fileCache.set(rel, fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').split('\n') : null);
  }
  return fileCache.get(rel);
}
const warnings = [];
const warn = (page, msg) => warnings.push(`${page}: ${msg}`);

// ------------------------------------------------------------------ syntax highlight
const KW = new Set('abstract as async await break case catch class const continue debugger default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield'.split(' '));
function highlight(code, lang) {
  lang = (lang || '').toLowerCase();
  if (['ts', 'tsx', 'js', 'mjs', 'javascript', 'typescript', 'json', 'jsonc'].includes(lang)) return hlJs(code, lang.startsWith('json'));
  if (['bash', 'sh', 'shell', 'zsh', 'console', 'env', 'dotenv', 'ini'].includes(lang)) return hlSh(code);
  return esc(code);
}
function hlJs(code, json) {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\[\s\S]|\$\{[^}]*\}|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(\b\d[\d_.]*(?:e\d+)?\b)|([A-Za-z_$][\w$]*)|([\s\S])/g;
  let out = '';
  let m;
  let prev = '';
  while ((m = re.exec(code))) {
    const [t, com, str, num, id] = m;
    if (com) out += `<span class="t-c">${esc(com)}</span>`;
    else if (str) {
      const isKey = json && /^\s*:/.test(code.slice(re.lastIndex));
      out += `<span class="${isKey ? 't-p' : 't-s'}">${esc(str)}</span>`;
    } else if (num) out += `<span class="t-n">${esc(num)}</span>`;
    else if (id) {
      const next = code.slice(re.lastIndex).match(/^\s*(\S)/)?.[1];
      if (!json && KW.has(id)) out += `<span class="t-k">${id}</span>`;
      else if (json && ['true', 'false', 'null'].includes(id)) out += `<span class="t-k">${id}</span>`;
      else if (prev === '.') out += next === '(' ? `<span class="t-f">${id}</span>` : `<span class="t-p">${id}</span>`;
      else if (next === '(') out += `<span class="t-f">${id}</span>`;
      else if (/^[A-Z]/.test(id)) out += `<span class="t-t">${id}</span>`;
      else out += id;
    } else out += esc(t);
    if (!/^\s+$/.test(t)) prev = t;
  }
  return out;
}
function hlSh(code) {
  return code
    .split('\n')
    .map((line) => {
      const c = line.match(/^(\s*)(#.*)$/);
      if (c) return `${c[1]}<span class="t-c">${esc(c[2])}</span>`;
      let rest = line;
      let trail = '';
      const ci = line.search(/\s#\s/);
      if (ci > 0) {
        rest = line.slice(0, ci);
        trail = `<span class="t-c">${esc(line.slice(ci))}</span>`;
      }
      const kv = rest.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (kv) return `<span class="t-p">${kv[1]}</span>=<span class="t-s">${esc(kv[2])}</span>${trail}`;
      const cmd = rest.match(/^(\s*)(\S+)(.*)$/);
      if (cmd) return `${cmd[1]}<span class="t-f">${esc(cmd[2])}</span>${esc(cmd[3]).replace(/(\s)(--?[\w-]+)/g, '$1<span class="t-k">$2</span>')}${trail}`;
      return esc(rest) + trail;
    })
    .join('\n');
}
const langOf = (file) => (/\.(ts|tsx|js|mjs)$/.test(file) ? 'ts' : /\.json$/.test(file) ? 'json' : /\.(sh|env)$/.test(file) ? 'bash' : '');

// ------------------------------------------------------------------ code refs
function parseRef(ref) {
  const m = ref.trim().match(/^([\w./\-]+?)(?::(\d+)(?:-(\d+))?)?$/);
  if (!m) return null;
  return { file: m[1], a: m[2] ? Number(m[2]) : null, b: m[3] ? Number(m[3]) : m[2] ? Number(m[2]) : null };
}
function snippet(ref, page, { context = true, max = 60 } = {}) {
  const r = parseRef(ref);
  if (!r) {
    warn(page, `bad code ref ${ref}`);
    return null;
  }
  const lines = repoLines(r.file);
  if (!lines) {
    warn(page, `missing file ${r.file}`);
    return null;
  }
  let a = r.a ?? 1;
  let b = r.b ?? Math.min(lines.length, 30);
  if (a > lines.length || b > lines.length) warn(page, `line out of range ${ref} (file has ${lines.length})`);
  a = Math.max(1, Math.min(a, lines.length));
  b = Math.max(a, Math.min(b, lines.length));
  let from = a;
  let to = b;
  if (context && a === b) {
    from = Math.max(1, a - 3);
    to = Math.min(lines.length, a + 5);
  } else if (context && r.a) {
    from = Math.max(1, a - 2);
    to = Math.min(lines.length, b + 2);
  }
  if (to - from + 1 > max) to = from + max - 1;
  const code = lines.slice(from - 1, to);
  // drop common indentation
  const ind = Math.min(...code.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length), 99);
  const body = highlight(code.map((l) => l.slice(ind)).join('\n'), langOf(r.file))
    .split('\n')
    .map((l, i) => {
      const n = from + i;
      // 只有展示了上下文时才高亮，整段都是引用范围时不高亮
      const hot = r.a && (from < a || to > b) && n >= a && n <= b ? ' hot' : '';
      return `<span class="ln${hot}" data-n="${n}">${l || ' '}</span>`;
    })
    .join('');
  const label = r.a ? (a === b ? `${r.file}:${a}` : `${r.file}:${a}–${b}`) : r.file;
  return { r, a, b, label, html: `<pre class="code numbered"><code>${body}</code></pre>` };
}

// ------------------------------------------------------------------ markdown
class Ctx {
  constructor(page) {
    this.page = page; // page object
    this.headings = [];
    this.slugs = new Map();
    this.refs = [];
    this.flows = 0;
  }
  anchor(text) {
    let s = slugify(text);
    const n = this.slugs.get(s) || 0;
    this.slugs.set(s, n + 1);
    return n ? `${s}-${n + 1}` : s;
  }
}

function inline(src, ctx) {
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
  let s = src;
  // code spans
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, __, c) => keep(`<code>${esc(c.trim())}</code>`));
  // code refs [[path:line]]
  s = s.replace(/\[\[([^\]\n]+)\]\]/g, (_, ref) => {
    const sn = snippet(ref, ctx.page.route);
    if (!sn) return keep(`<code>${esc(ref)}</code>`);
    const id = ctx.refs.push(sn);
    const short = sn.label.replace(/^(server\/src|shared|server)\//, '');
    return keep(`<button type="button" class="cref" data-ref="${id}" aria-expanded="false" title="${esc(sn.label)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4"/></svg>${esc(short)}</button>`);
  });
  // inline images ![alt](/repo/path.jpg)
  s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (_, alt, src) => keep(imgTag(alt, src, ctx)));
  // links
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, text, href) => {
    const h = resolveHref(href, ctx);
    const ext = /^https?:/.test(h);
    return keep(`<a href="${esc(h)}"${ext ? ' target="_blank" rel="noopener" class="ext"' : ''}>${inlineFmt(esc(text))}</a>`);
  });
  // bare urls
  s = s.replace(/(^|[\s(（])(https?:\/\/[^\s)）<]+)/g, (_, pre, url) => pre + keep(`<a href="${esc(url)}" target="_blank" rel="noopener" class="ext">${esc(url)}</a>`));
  s = inlineFmt(esc(s));
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[i]);
}
function inlineFmt(s) {
  return s
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
}

function resolveHref(href, ctx) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith('/')) {
    const [route, hash] = href.split('#');
    const target = ROUTES.get(route.replace(/\/$/, '') || '/');
    if (!target) warn(ctx.page.route, `unknown link ${href}`);
    return relHref(ctx.page.out, target ? target.out : 'index.html') + (hash ? '#' + hash : '');
  }
  // relative link inside a repo doc
  if (ctx.page.repoFile) {
    const [p, hash] = href.split('#');
    const abs = path.posix.normalize(path.posix.join(path.posix.dirname(ctx.page.repoFile), p));
    const rd = REPO_DOCS.find((d) => d.file === abs || d.file === abs.replace(/\/$/, '') + '/README.md');
    if (rd) return relHref(ctx.page.out, `design/${rd.slug}.html`) + (hash ? '#' + hash : '');
    const isDir = !path.extname(abs);
    return `${REPO_URL}/${isDir ? 'tree' : 'blob'}/main/${abs.replace(/\/$/, '')}`;
  }
  return href;
}
// images: a path starting with / is relative to the repo root (like code refs); inside a repo doc a
// relative path is relative to that doc. Referenced files are copied to assets/img/<repo path>.
const IMAGES = new Map(); // repo path -> output path
function imageDims(abs) {
  try {
    const d = fs.readFileSync(abs);
    if (d[0] === 0x89 && d[1] === 0x50) return [d.readUInt32BE(16), d.readUInt32BE(20)];
    if (d[0] === 0xff && d[1] === 0xd8) {
      let i = 2;
      while (i + 9 < d.length && d[i] === 0xff) {
        const m = d[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)];
        i += 2 + d.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}
function imgTag(alt, src, ctx) {
  if (/^https?:/.test(src)) return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;
  const rel = src.startsWith('/') ? src.slice(1) : ctx.page.repoFile ? path.posix.normalize(path.posix.join(path.posix.dirname(ctx.page.repoFile), src)) : src;
  const abs = path.join(REPO, rel);
  if (!fs.existsSync(abs)) {
    warn(ctx.page.route, `missing image ${src}`);
    return `<img src="${esc(src)}" alt="${esc(alt)}">`;
  }
  const out = `assets/img/${rel}`;
  IMAGES.set(rel, out);
  const dims = imageDims(abs);
  const href = relHref(ctx.page.out, out);
  return `<img src="${esc(href)}" alt="${esc(alt)}" loading="lazy" decoding="async"${dims ? ` width="${dims[0]}" height="${dims[1]}"` : ''}>`;
}
function relHref(fromOut, toOut) {
  const rel = path.posix.relative(path.posix.dirname(fromOut), toOut);
  return rel || path.posix.basename(toOut);
}

const isBlockStart = (l) => /^(#{1,6})\s|^```|^\s*>|^(---|\*\*\*|___)\s*$|^\s*([-*+]|\d+[.)])\s+|^\|/.test(l);

function blocks(src, ctx) {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  const out = [];
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    // fenced code
    const f = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`]*)\s*(.*)$/);
    if (f) {
      const fence = f[2];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++].slice(f[1].length));
      i++;
      out.push(fenceBlock(f[3], f[4], body.join('\n'), ctx));
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      let level = h[1].length;
      if (ctx.page.repoFile) level = Math.max(2, level); // repo docs: their # title becomes h2? no: drop it
      if (h[1].length === 1 && ctx.page.repoFile) {
        i++;
        continue; // title comes from metadata
      }
      const text = h[2];
      const id = ctx.anchor(text);
      if (level <= 3) ctx.headings.push({ level, text: stripMd(text), id });
      out.push(`<h${level} id="${id}"><a class="hd" href="#${id}" aria-label="本节链接">#</a>${inline(text, ctx)}</h${level}>`);
      i++;
      continue;
    }
    if (/^(---|\*\*\*|___)\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (/^\|/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      out.push(table(rows, ctx));
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(quote(body, ctx));
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line) || /^\s*([-*+]|\d+[.)])$/.test(line)) {
      const items = [];
      while (i < lines.length) {
        const l = lines[i];
        if (!l.trim()) {
          // blank: continue list only if next non-blank is indented or a list item
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          if (j < lines.length && (/^\s*([-*+]|\d+[.)])(\s+|$)/.test(lines[j]) || /^\s{2,}\S/.test(lines[j]))) {
            i = j;
            continue;
          }
          break;
        }
        const m = l.match(/^(\s*)([-*+]|\d+[.)])(?:\s+(.*)|$)/);
        if (m) items.push({ ind: m[1].length, ord: /\d/.test(m[2]), start: parseInt(m[2]) || 1, text: m[3] || '' });
        else if (items.length && (/^\s+\S/.test(l) || !isBlockStart(l))) {
          const t = l.trim();
          const last = items[items.length - 1];
          if (t.startsWith('```')) break;
          last.text += (/[\u4e00-\u9fff]$/.test(last.text) ? '' : ' ') + t;
        } else break;
        i++;
      }
      out.push(list(items, ctx));
      continue;
    }
    // paragraph
    const para = [];
    while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) para.push(lines[i++]);
    const text = para.map((l) => l.trim()).join('\n');
    const meta = text.match(/^::\s*(.+)$/);
    if (meta) {
      out.push(`<p class="entry-meta">${meta[1].split('·').map((x) => `<span>${inline(x.trim(), ctx)}</span>`).join('')}</p>`);
      continue;
    }
    // a paragraph made only of images: screenshots, each with its alt text as caption, click to open full size
    const imgs = para.map((l) => l.trim().match(/^!\[([^\]\n]*)\]\(([^)\s]+)\)$/));
    if (imgs.every(Boolean)) {
      const figs = imgs.map(([, alt, src]) => {
        const tag = imgTag(alt, src, ctx);
        const href = tag.match(/src="([^"]+)"/)[1];
        return `<figure class="shot"><a class="shot-sc" href="${href}" target="_blank" rel="noopener" aria-label="打开原图：${esc(alt)}">${tag}</a>${alt ? `<figcaption>${inline(alt, ctx)}</figcaption>` : ''}</figure>`;
      });
      out.push(`<div class="shots">${figs.join('')}</div>`);
      continue;
    }
    out.push(`<p>${inline(text, ctx).replace(/\n/g, (m, o, s) => '')}</p>`.replace(/<\/?p>/g, (t) => t));
  }
  return out.join('\n');
}

function list(items, ctx) {
  // build tree by indentation
  const root = { children: [], ind: -1 };
  const stack = [root];
  for (const it of items) {
    while (stack.length > 1 && it.ind <= stack[stack.length - 1].ind) stack.pop();
    const node = { ...it, children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  const render = (nodes) => {
    if (!nodes.length) return '';
    const ord = nodes[0].ord;
    const start = ord && nodes[0].start !== 1 ? ` start="${nodes[0].start}"` : '';
    const lis = nodes
      .map((n) => {
        const task = n.text.match(/^\[([ xX])\]\s+(.*)$/);
        const body = task ? `<span class="task${task[1] !== ' ' ? ' done' : ''}" aria-hidden="true"></span>${inline(task[2], ctx)}` : inline(n.text, ctx);
        return `<li>${body}${render(n.children)}</li>`;
      })
      .join('');
    return ord ? `<ol${start}>${lis}</ol>` : `<ul>${lis}</ul>`;
  };
  return render(root.children);
}

function table(rows, ctx) {
  const cells = (r) =>
    r
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replace(/\\\|/g, '|'));
  const head = cells(rows[0]);
  const align = cells(rows[1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : ''));
  const body = rows.slice(2).map(cells);
  const th = head.map((c, k) => `<th${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c, ctx)}</th>`).join('');
  // front matter `tables: cards`: on narrow screens each row becomes a card, cells labelled by their header
  const cards = ctx.page.tables === 'cards';
  const label = (k) => (cards ? ` data-label="${esc(stripMd(head[k]))}"` : '');
  const tb = body.map((r) => `<tr>${head.map((_, k) => `<td${label(k)}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(r[k] ?? '', ctx)}</td>`).join('')}</tr>`).join('\n');
  return `<div class="tbl${cards ? ' stack' : ''}"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`;
}

const CALLOUT = { note: '说明', tip: '建议', warn: '注意', warning: '注意', important: '注意', caution: '注意' };
function quote(body, ctx) {
  const m = body[0]?.match(/^\[!(\w+)\]\s*(.*)$/i);
  if (m) {
    const kind = m[1].toLowerCase() in CALLOUT ? m[1].toLowerCase().replace(/warning|important|caution/, 'warn') : 'note';
    const title = m[2] || CALLOUT[kind];
    const inner = blocks(body.slice(1).join('\n'), ctx);
    return `<aside class="callout c-${kind}"><div class="c-title">${calloutIcon(kind)}<span>${inline(title, ctx)}</span></div><div class="c-body">${inner}</div></aside>`;
  }
  return `<blockquote>${blocks(body.join('\n'), ctx)}</blockquote>`;
}
function calloutIcon(kind) {
  if (kind === 'warn') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2 14.6 13.5H1.4z"/><path d="M8 6.5v3.2M8 11.6v.1"/></svg>';
  if (kind === 'tip') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 12.5h4M6.6 14.5h2.8M8 1.6a4.6 4.6 0 0 0-2.7 8.3c.5.4.7.9.7 1.4v.2h4v-.2c0-.5.2-1 .7-1.4A4.6 4.6 0 0 0 8 1.6z"/></svg>';
  return '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M8 7.2v4M8 4.8v.1"/></svg>';
}

function fenceBlock(lang, info, body, ctx) {
  if (lang === 'code') {
    const ref = info.trim();
    const sn = snippet(ref, ctx.page.route, { context: false, max: 80 });
    if (!sn) return `<pre class="code"><code>${esc(body)}</code></pre>`;
    return `<figure class="codefig"><figcaption><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.5h6l3 3v10h-9z"/><path d="M9.5 1.5v3h3"/></svg><span title="${esc(sn.label)}">${esc(sn.label)}</span><button type="button" class="copy" aria-label="复制代码">复制</button></figcaption>${sn.html}</figure>`;
  }
  if (lang === 'flow') return flowBlock(body, ctx);
  if (lang === 'render') return renderBlock(body, ctx);
  const title = info.match(/title="([^"]+)"/)?.[1];
  return `<figure class="codefig">${
    title || lang ? `<figcaption>${title ? `<span title="${esc(title)}">${esc(title)}</span>` : `<span class="lang">${esc(lang)}</span>`}<button type="button" class="copy" aria-label="复制代码">复制</button></figcaption>` : ''
  }<pre class="code"><code>${highlight(body, lang)}</code></pre></figure>`;
}

function flowBlock(body, ctx) {
  let d;
  try {
    d = JSON.parse(body);
  } catch (e) {
    warn(ctx.page.route, `flow JSON: ${e.message}`);
    return '';
  }
  ctx.flows++;
  const cols = d.cols || Math.max(...d.nodes.map((n) => n.col));
  const rows = Math.max(...d.nodes.map((n) => n.row));
  const nodes = d.nodes
    .map(
      (n) =>
        `<div class="fnode${n.kind ? ' k-' + esc(n.kind) : ''}" data-id="${esc(n.id)}" style="grid-column:${n.col};grid-row:${n.row}"><b>${esc(n.label)}</b>${n.sub ? `<small>${esc(n.sub)}</small>` : ''}</div>`,
    )
    .join('');
  const steps = (d.steps || []).map((s, k) => `<li data-k="${k}">${inline(s.text, ctx)}</li>`).join('');
  const n = (d.steps || []).length;
  const data = esc(JSON.stringify({ edges: d.edges || [], steps: (d.steps || []).map((s) => ({ nodes: s.nodes || [], edges: s.edges || [] })) }));
  const dots = Array.from({ length: n }, (_, k) => `<button type="button" class="fdot" data-k="${k}" aria-label="第 ${k + 1} 步"></button>`).join('');
  return `<figure class="flow" data-flow="${data}" role="group" aria-roledescription="逐步示意图" aria-label="${esc(d.title || '流程')}">
<div class="flow-head"><span class="flow-title">${esc(d.title || '')}</span><span class="flow-count"><b>01</b> / ${String(n).padStart(2, '0')}</span></div>
<div class="flow-scroll"><div class="flow-stage" style="--cols:${cols};--rows:${rows}"><svg class="flow-wires" aria-hidden="true"></svg>${nodes}</div></div>
<div class="flow-foot"><ol class="flow-caps">${steps}</ol>
<div class="flow-ctl"><button type="button" class="fbtn fprev" aria-label="上一步"><svg viewBox="0 0 16 16"><path d="M10 3 5 8l5 5"/></svg></button><div class="fdots">${dots}</div><button type="button" class="fbtn fnext" aria-label="下一步"><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5"/></svg></button><button type="button" class="fbtn fplay" aria-label="自动播放" aria-pressed="false"><svg class="i-play" viewBox="0 0 16 16"><path d="M5 3.2v9.6L12.6 8z"/></svg><svg class="i-pause" viewBox="0 0 16 16"><path d="M5 3.5v9M11 3.5v9"/></svg></button></div></div>
</figure>`;
}

const KIND_LABEL = { slang: '网络梗', term: '术语', culture: '文化', tone: '语气', honorific: '敬语', subtext: '言外之意' };
function renderBlock(body, ctx) {
  let d;
  try {
    d = JSON.parse(body);
  } catch (e) {
    warn(ctx.page.route, `render JSON: ${e.message}`);
    return '';
  }
  let text = esc(d.text);
  const notes = [];
  (d.marks || []).forEach((m, k) => {
    const a = esc(m.anchor);
    const idx = text.indexOf(a);
    if (idx < 0) return warn(ctx.page.route, `render anchor not found: ${m.anchor}`);
    const cls = { honorific: 't-hon', subtext: 't-sub', tone: 't-tone' }[m.kind] || '';
    text = text.slice(0, idx) + `<button type="button" class="mk ${cls}" data-k="${k}" aria-expanded="false">${a}<sup>${k + 1}</sup></button>` + text.slice(idx + a.length);
    notes.push(
      `<div class="rnote ${cls}" data-k="${k}" hidden><div class="n-head"><span class="n-kind">${esc(KIND_LABEL[m.kind] || m.kind)}</span><span class="n-title">${esc(m.title || '')}</span></div><div class="n-body">${esc(m.short || '')}</div>${
        m.readings ? `<div class="n-foot">${m.readings.map((r) => `<span class="conf c-${esc(r.confidence)}">${esc(r.meaning)}</span>`).join('')}</div>` : ''
      }</div>`,
    );
  });
  return `<figure class="render"><figcaption>${esc(d.who || '渲染示例')}${d.note ? `<span>${esc(d.note)}</span>` : ''}</figcaption><div class="r-bubble">${text}</div>${
    d.original ? `<div class="r-orig"><span>原文</span>${esc(d.original)}</div>` : ''
  }<div class="r-notes">${notes.join('')}</div><p class="r-hint">点带下划线的词看言外给这位读者的解释</p></figure>`;
}

function renderMarkdown(page, src) {
  const ctx = new Ctx(page);
  const html = blocks(src, ctx);
  const refs = ctx.refs
    .map((sn, k) => `<template id="cref-${k + 1}"><div class="cref-head"><span>${esc(sn.label)}</span><button type="button" class="copy" aria-label="复制代码">复制</button></div>${sn.html}</template>`)
    .join('');
  return { html, headings: ctx.headings, refs };
}

// ------------------------------------------------------------------ collect pages
const pages = [];
const ROUTES = new Map();
function addPage(p) {
  pages.push(p);
  ROUTES.set(p.route, p);
}

for (const sec of ['start', 'engineering', 'more']) {
  const dir = path.join(CONTENT, sec);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const raw = fs.readFileSync(path.join(dir, f), 'utf8');
    const [meta, body] = readFront(raw);
    const slug = f.replace(/\.md$/, '');
    // front matter `out: more/x.html` overrides the output path; the route is that path without .html
    const out = meta.out || (sec === 'more' ? `${slug}.html` : `${sec}/${slug}.html`);
    const route = meta.out ? '/' + meta.out.replace(/\.html$/, '') : sec === 'more' ? `/${slug}` : `/${sec}/${slug}`;
    addPage({ section: sec, slug, route, out, title: meta.title || slug, desc: meta.desc || '', group: meta.group || '', order: meta.order ?? 999, tables: meta.tables || '', body, src: `landing/docs/_src/content/${sec}/${f}` });
  }
}
for (const d of REPO_DOCS) {
  const p = path.join(REPO, d.file);
  if (!fs.existsSync(p)) continue;
  const raw = fs.readFileSync(p, 'utf8');
  const [, body] = readFront(raw);
  let desc = d.desc;
  if (!desc) {
    const firstPara = body
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .find((b) => b && !b.startsWith('#') && !b.startsWith('|') && !b.startsWith('```'));
    desc = stripMd((firstPara || '').replace(/^>\s?/gm, '')).replace(/\s+/g, ' ').slice(0, 90);
  }
  const updated = git(`log -1 --format=%cs -- ${d.file}`, BUILD.date);
  addPage({ section: 'design', slug: d.slug, route: `/design/${d.slug}`, out: `design/${d.slug}.html`, title: d.title, desc, group: d.group, order: d.order, body, repoFile: d.file, updated, src: d.file });
}
// section index pages and home are generated, register routes for links
const SEC_INDEX = { start: '/start', engineering: '/engineering', design: '/design' };
ROUTES.set('/', { out: 'index.html', title: '文档首页' });
for (const [s, r] of Object.entries(SEC_INDEX)) ROUTES.set(r, { out: `${s}/index.html`, title: SECTIONS.find((x) => x.id === s).title, section: s });

const bySection = (s) => pages.filter((p) => p.section === s).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
const groupsOf = (s) => {
  const g = new Map();
  for (const p of bySection(s)) {
    const k = p.group || '';
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(p);
  }
  return [...g.entries()];
};

// ------------------------------------------------------------------ render content
for (const p of pages) {
  const r = renderMarkdown(p, p.body);
  Object.assign(p, r);
  const plain = stripMd(p.body.replace(/```[\s\S]*?```/g, ''));
  const chars = (plain.match(/[\u4e00-\u9fff]/g) || []).length + (plain.match(/[A-Za-z]+/g) || []).length;
  p.minutes = Math.max(1, Math.round(chars / 420));
  p.plain = plain;
}

// ------------------------------------------------------------------ chrome
const ICON = {
  sun: '<svg class="i-sun" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/></svg>',
  moon: '<svg class="i-moon" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.6 9.6A5.8 5.8 0 0 1 6.4 2.4a5.8 5.8 0 1 0 7.2 7.2z"/></svg>',
  search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.4 10.4 3.4 3.4"/></svg>',
  gh: '<svg viewBox="0 0 16 16" fill="currentColor" stroke="none" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
  menu: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/></svg>',
  clock: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.4"/></svg>',
  check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 13.4 3.6v4c0 3.4-2.4 5.6-5.4 6.8-3-1.2-5.4-3.4-5.4-6.8v-4z"/><path d="m5.6 8 1.7 1.7L10.6 6.3"/></svg>',
  file: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.5h6l3 3v10h-9z"/><path d="M9.5 1.5v3h3"/></svg>',
  arrow: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
  back: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H3M7 4 3 8l4 4"/></svg>',
  toc: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4h8M8.5 8h5M8.5 12h5M2.5 3v7.5a1.5 1.5 0 0 0 1.5 1.5h2"/><path d="M2.5 6.5h3.5"/></svg>',
  chev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>',
  start: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M10 5h9v9"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5v13c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z"/><path d="M12 6v13"/></svg>',
  map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/></svg>',
  faq: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.3 2.4c-.6.2-.9.7-.9 1.3v.6M12 16.6v.1"/></svg>',
  log: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v5l3 2"/><path d="M3.6 12a8.4 8.4 0 1 0 2.5-6"/><path d="M3.4 4.5v3.6H7"/></svg>',
};

const NAV = [
  { label: '开始', route: '/start/intro', sec: 'start' },
  { label: '工程细节', route: '/engineering', sec: 'engineering' },
  { label: '设计与研究', route: '/design', sec: 'design' },
  { label: '路线图', route: '/roadmap', sec: 'roadmap' },
  { label: '更新日志', route: '/changelog', sec: 'changelog' },
];

function header(cur, curSec) {
  const L = (r) => relHref(cur, ROUTES.get(r)?.out || 'index.html');
  const links = NAV.filter((n) => ROUTES.has(n.route))
    .map((n) => `<a href="${L(n.route)}"${n.sec === curSec ? ' class="on" aria-current="true"' : ''}>${n.label}</a>`)
    .join('');
  return `<a class="skip" href="#main">跳到正文</a>
<header class="nav" id="nav"><div class="nav-in">
  <button type="button" class="icon-btn menu-btn" aria-label="打开目录" aria-controls="side" aria-expanded="false">${ICON.menu}</button>
  <a class="logo" href="${relHref(cur, '../index.html')}" aria-label="言外 Subtext 首页"><span class="logo-mark">言</span><b>言外</b><i>Subtext</i></a>
  <a class="docs-tag" href="${L('/')}">文档</a>
  <nav class="nav-links" aria-label="文档栏目">${links}</nav>
  <button type="button" class="search-btn" data-search aria-label="搜索文档">${ICON.search}<span>搜索文档</span><kbd>Ctrl K</kbd></button>
  <button type="button" class="icon-btn theme-btn" aria-label="切换深色或浅色" title="切换深色或浅色">${ICON.sun}${ICON.moon}</button>
  <a class="icon-btn gh" href="${REPO_URL}" target="_blank" rel="noopener" aria-label="GitHub 仓库">${ICON.gh}</a>
</div></header>`;
}

function sidebar(cur, curPage) {
  const L = (out) => relHref(cur, out);
  const secs = [
    { id: 'start', title: '开始', items: groupsOf('start'), index: '/start' },
    { id: 'engineering', title: '工程细节', items: groupsOf('engineering'), index: '/engineering' },
    { id: 'design', title: '设计与研究', items: groupsOf('design'), index: '/design' },
    { id: 'more', title: '更多', items: groupsOf('more') },
  ];
  const curSec = curPage?.section;
  const html = secs
    .filter((s) => s.items.length)
    .map((s) => {
      const open = s.id === curSec || (!curSec && s.id === 'start');
      const groups = s.items
        .map(
          ([g, ps]) =>
            `${g && s.id !== 'more' ? `<div class="sg">${esc(g)}</div>` : ''}<ul>${ps
              .map((p) => `<li><a href="${L(p.out)}"${curPage && p.route === curPage.route ? ' class="on" aria-current="page"' : ''}>${esc(p.title)}</a></li>`)
              .join('')}</ul>`,
        )
        .join('');
      const head = s.index ? `<a class="ss-link${curPage?.route === s.index ? ' on' : ''}" href="${L(ROUTES.get(s.index).out)}">${s.title}</a>` : `<span class="ss-link">${s.title}</span>`;
      return `<section class="ss${open ? ' open' : ''}"><div class="ss-head">${head}<button type="button" class="ss-tog" aria-expanded="${open}" aria-label="展开或收起${s.title}">${ICON.chev}</button></div><div class="ss-body"><div>${groups}</div></div></section>`;
    })
    .join('');
  return `<aside class="side" id="side" aria-label="文档目录"><div class="side-in"><div class="side-top"><a class="side-home" href="${L('index.html')}">${ICON.back}文档首页</a></div>${html}<div class="side-foot">按代码核对 · <code>${BUILD.sha}</code></div></div></aside><div class="scrim" data-close-side></div>`;
}

function footer(cur) {
  const L = (r) => relHref(cur, ROUTES.get(r)?.out || 'index.html');
  return `<footer class="foot"><div class="foot-in">
<a class="logo sm" href="${relHref(cur, '../index.html')}"><span class="logo-mark">言</span><b>言外</b><i>Subtext</i></a>
<span>跨文化、跨语言的上下文感知聊天 · 复旦「社会计算」课程项目 · MIT</span>
<nav aria-label="页脚"><a href="${relHref(cur, '../index.html')}">产品首页</a><a href="${L('/start/quickstart')}">本地运行</a><a href="${L('/faq')}">常见问题</a><a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a></nav>
</div></footer>`;
}

function shell({ out, title, desc, body, sec, bodyClass = '' }) {
  const root = relHref(out, 'assets/x').replace(/assets\/x$/, '') || './';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#FFFFFF">
<script>try{var t=localStorage.getItem("docs-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%234D6BFE'/%3E%3Ctext x='32' y='43' font-size='30' text-anchor='middle' fill='%23FFFFFF' font-family='sans-serif'%3E%E8%A8%80%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&family=Noto+Sans+KR:wght@400;500&family=Noto+Sans+JP:wght@400;500&family=JetBrains+Mono:wght@400;500&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${root}assets/docs.css">
</head>
<body class="${bodyClass}" data-root="${root}">
${header(out, sec)}
${body}
${footer(out)}
<div class="palette" id="palette" hidden><div class="pal-scrim" data-close-pal></div><div class="pal" role="dialog" aria-modal="true" aria-label="搜索文档"><div class="pal-in">${ICON.search}<input id="pal-q" type="search" placeholder="搜索功能、接口、文件名或概念" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="pal-list"><kbd data-close-pal>Esc</kbd></div><div class="pal-list" id="pal-list" role="listbox"></div><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span class="pal-count"></span></div></div></div>
<div class="cref-pop" id="cref-pop" hidden role="dialog" aria-label="代码出处"></div>
<script src="${root}assets/search-index.js"></script>
<script src="${root}assets/docs.js"></script>
</body>
</html>
`;
}

const SEC_TITLE = { start: '开始', engineering: '工程细节', design: '设计与研究', more: '更多' };
function fmtDate(d) {
  const [y, m, dd] = d.split('-').map(Number);
  return `${y}年${m}月${dd}日`;
}

function articlePage(p) {
  const list = bySection(p.section);
  const idx = list.indexOf(p);
  const prev = list[idx - 1];
  const next = list[idx + 1];
  const L = (out) => relHref(p.out, out);
  const secIndex = SEC_INDEX[p.section];
  const crumbs = [
    secIndex ? `<a href="${L(ROUTES.get(secIndex).out)}">${SEC_TITLE[p.section]}</a>` : `<span>${SEC_TITLE[p.section]}</span>`,
    p.group && p.section !== 'more' ? `<span>${esc(p.group)}</span>` : '',
  ]
    .filter(Boolean)
    .join('<i aria-hidden="true">/</i>');
  const toc = p.headings.filter((h) => h.level <= 3);
  const tocHtml = toc.map((h) => `<li class="l${h.level}"><a href="#${h.id}" data-id="${h.id}">${esc(h.text)}</a></li>`).join('');
  const verified = p.repoFile
    ? `<span>${ICON.file}与仓库 <code>${esc(p.repoFile)}</code> 同步 · ${fmtDate(p.updated)}</span>`
    : p.section === 'engineering' || p.section === 'start'
      ? `<span>${ICON.check}按代码核对：${fmtDate(BUILD.date)} · <code>${BUILD.sha}</code></span>`
      : '';
  const body = `<div class="shell">
${sidebar(p.out, p)}
<main class="doc" id="main">
<article class="art" data-page="${esc(p.route)}">
  <nav class="crumbs" aria-label="位置">${crumbs}</nav>
  <h1>${esc(p.title)}</h1>
  ${p.desc ? `<p class="desc">${inline(p.desc, { page: p, refs: [], anchor: () => '' })}</p>` : ''}
  <div class="meta"><span>${ICON.clock}约 ${p.minutes} 分钟读完</span>${verified}</div>
  ${toc.length > 2 ? `<details class="mtoc"><summary>${ICON.toc}本页目录<span class="n">${toc.length}</span>${ICON.chev}</summary><ol>${tocHtml}</ol></details>` : ''}
  <div class="prose">${p.html}</div>
  ${p.refs}
  <nav class="pn" aria-label="上一篇和下一篇">${prev ? `<a class="pv" href="${L(prev.out)}"><small>上一篇</small><b>${esc(prev.title)}</b></a>` : '<span></span>'}${next ? `<a class="nx" href="${L(next.out)}"><small>下一篇</small><b>${esc(next.title)}</b></a>` : '<span></span>'}</nav>
  <div class="edit">本页按仓库代码核对，源文件 <code>${esc(p.src)}</code>。</div>
</article>
</main>
<aside class="toc" aria-label="本页目录">${toc.length ? `<div class="toc-in"><div class="toc-h">本页目录</div><ol>${tocHtml}</ol><button type="button" class="totop">${ICON.arrow}回到顶部</button></div>` : ''}</aside>
</div>`;
  return shell({ out: p.out, title: `${p.title} · 言外文档`, desc: p.desc, body, sec: p.section === 'more' ? p.slug : p.section, bodyClass: 'is-article' });
}

function cardList(ps, out, numbered = false) {
  return ps
    .map(
      (p, k) =>
        `<a class="row" href="${relHref(out, p.out)}">${numbered ? `<span class="row-n">${k + 1}</span>` : ''}<span class="row-b"><b>${esc(p.title)}</b><span>${esc(stripMd(p.desc))}</span></span><span class="row-m">约 ${p.minutes} 分钟</span><span class="row-go">${ICON.arrow}</span></a>`,
    )
    .join('');
}

function sectionIndex(secId) {
  const out = `${secId}/index.html`;
  const sec = SECTIONS.find((s) => s.id === secId);
  const groups = groupsOf(secId)
    .map(([g, ps]) => `<section class="grp"><h2 id="${slugify(g || sec.title)}">${esc(g || sec.title)}</h2><div class="rows">${cardList(ps, out)}</div></section>`)
    .join('');
  const total = bySection(secId).length;
  const body = `<div class="shell">
${sidebar(out, { section: secId, route: SEC_INDEX[secId] })}
<main class="doc" id="main"><article class="art wide" data-page="${SEC_INDEX[secId]}">
<nav class="crumbs" aria-label="位置"><a href="${relHref(out, 'index.html')}">文档</a><i aria-hidden="true">/</i><span>${sec.title}</span></nav>
<h1>${sec.title}</h1><p class="desc">${esc(sec.desc)}</p>
<div class="meta"><span>${total} 篇</span>${secId === 'design' ? `<span>${ICON.file}由仓库 <code>docs/</code> 自动生成</span>` : `<span>${ICON.check}按代码核对 · <code>${BUILD.sha}</code></span>`}</div>
${groups}
</article></main>
<aside class="toc"></aside>
</div>`;
  return shell({ out, title: `${sec.title} · 言外文档`, desc: sec.desc, body, sec: secId, bodyClass: 'is-index' });
}

function changelogEntries() {
  const p = ROUTES.get('/changelog');
  if (!p?.body) return [];
  const entries = [];
  const re = /^##\s+(.+)\n+::\s*(.+)$/gm;
  let m;
  while ((m = re.exec(p.body))) {
    const [date, ...rest] = m[2].split('·').map((x) => x.trim());
    entries.push({ title: m[1].trim(), date, tags: rest, id: slugify(m[1]) });
  }
  return entries;
}

function homePage() {
  const out = 'index.html';
  const L = (o) => relHref(out, o);
  const eng = bySection('engineering');
  const cards = [
    { t: '开始', d: '言外是什么、本地跑起来、配置项和自托管。', r: '/start/intro', n: bySection('start').length, i: 'start' },
    { t: '工程细节', d: '协调者五种能力、会话记忆、实时推送、语音、模型，每篇对应到代码。', r: '/engineering', n: eng.length, i: 'gear' },
    { t: '设计与研究', d: '设计文档、评估方案、报告框架和调研材料，与仓库同步。', r: '/design', n: bySection('design').length, i: 'book' },
    { t: '路线图', d: '正在做和打算做的：Web 界面、语音识别、个人档案、跨境电商场景。', r: '/roadmap', i: 'map' },
    { t: '常见问题', d: '跑不起来、没有译文、模型怎么换、数据在哪……按现象查。', r: '/faq', i: 'faq' },
    { t: '更新日志', d: '每次合入主分支的改动。', r: '/changelog', n: changelogEntries().length, i: 'log' },
  ]
    .filter((c) => ROUTES.has(c.r))
    .map(
      (c, k) =>
        `<a class="card" href="${L(ROUTES.get(c.r).out)}" style="--i:${k}"><span class="card-i">${ICON[c.i]}</span><b>${c.t}</b><span>${c.d}</span>${c.n ? `<small>${c.n} 篇</small>` : ''}</a>`,
    )
    .join('');
  const chips = [
    ['Google 翻译实测', '/more/google-translate'],
    ['个性化渲染', '/engineering/rendering'],
    ['发送前检查', '/engineering/precheck'],
    ['本地运行', '/start/quickstart'],
    ['群词典', '/engineering/glossary'],
    ['语音整理', '/engineering/voice'],
    ['HTTP 接口', '/engineering/api'],
  ]
    .filter(([, r]) => ROUTES.has(r))
    .map(([t, r]) => `<a href="${L(ROUTES.get(r).out)}">${t}</a>`)
    .join('');
  const overview = ROUTES.get('/engineering/overview');
  const flow = overview?.html.match(/<figure class="flow"[\s\S]*?<\/figure>/)?.[0] || '';
  const logs = changelogEntries()
    .slice(0, 3)
    .map((e) => `<a class="log" href="${L('changelog.html')}#${e.id}"><time>${esc(e.date)}</time><b>${esc(e.title)}</b>${e.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</a>`)
    .join('');
  const body = `<main class="home" id="main">
<section class="hero"><div class="home-in">
  <div class="eyebrow">言外 Subtext · 文档</div>
  <h1>把<span class="mk">字面之外</span>的部分，<br>也讲清楚它怎么做到。</h1>
  <p class="lede">从一条消息发出，到每位读者收到属于自己的译文和注解；从会话记忆怎么拼，到语音怎么整理。这里按代码写清楚言外的每一个机制。</p>
  <button type="button" class="hero-search" data-search>${ICON.search}<span>搜索功能、接口、文件名或概念</span><kbd>Ctrl K</kbd></button>
  <div class="chips"><span>常用</span>${chips}</div>
</div></section>
${flow ? `<section class="home-flow"><div class="home-in">${flow}</div></section>` : ''}
<section class="home-cards"><div class="home-in"><div class="cards">${cards}</div></div></section>
<section class="home-read"><div class="home-in two">
  <div><div class="sec-h"><h2>工程设计导读</h2><p>从整体架构读起，再到协调者的每种能力和底层管线，每篇都对应到具体代码。</p></div><div class="rows">${cardList(eng.slice(0, 8), out, true)}</div>${eng.length > 8 ? `<a class="more" href="${L('engineering/index.html')}">全部 ${eng.length} 篇工程文档 ${ICON.arrow}</a>` : ''}</div>
  <div><div class="sec-h"><h2>更新日志</h2><p>合入主分支的改动。</p></div><div class="logs">${logs}</div><a class="more" href="${L('changelog.html')}">查看全部 ${ICON.arrow}</a></div>
</div></section>
</main>`;
  return shell({ out, title: '言外 Subtext 文档 · 工程细节、设计与更新日志', desc: '言外 Subtext 的工程文档：协调者如何渲染、检查、提示误会，会话记忆、实时推送、语音管线和模型接入，均按代码核对。', body, sec: '', bodyClass: 'is-home' });
}

// ------------------------------------------------------------------ search index
function searchIndex() {
  const entries = [];
  for (const p of pages) {
    const secLabel = SEC_TITLE[p.section] + (p.group && p.section !== 'more' ? ` · ${p.group}` : '');
    entries.push({ t: p.title, s: secLabel, u: p.out, x: stripMd(p.desc).slice(0, 160), k: 0 });
    // split body by h2/h3 for section-level results
    const parts = p.body.replace(/```[\s\S]*?```/g, ' ').split(/^(#{2,3})\s+(.+)$/m);
    for (let i = 1; i < parts.length; i += 3) {
      const h = stripMd(parts[i + 1]).trim();
      const id = p.headings.find((x) => x.text === h)?.id;
      if (!id) continue;
      const text = stripMd(parts[i + 2] || '')
        .replace(/^\s*>\s?\[![a-z]+\]/gim, '')
        .replace(/[|#>-]{2,}/g, ' ')
        .replace(/\s\|\s/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
      entries.push({ t: p.title, h, s: secLabel, u: `${p.out}#${id}`, x: text, k: 1 });
    }
  }
  return `window.DOCS_INDEX=${JSON.stringify(entries)};\n`;
}

// ------------------------------------------------------------------ write
function write(rel, content) {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
// clean previously generated html (keep _src and assets sources)
for (const d of ['start', 'engineering', 'design', 'more', 'assets/img']) fs.rmSync(path.join(OUT, d), { recursive: true, force: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.html')) fs.rmSync(path.join(OUT, f));

for (const p of pages) write(p.out, articlePage(p));
for (const s of Object.keys(SEC_INDEX)) if (bySection(s).length) write(`${s}/index.html`, sectionIndex(s));
write('index.html', homePage());
write('assets/search-index.js', searchIndex());
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
for (const f of ['docs.css', 'docs.js']) fs.copyFileSync(path.join(SRC, 'assets', f), path.join(OUT, 'assets', f));
for (const [rel, out] of IMAGES) {
  fs.mkdirSync(path.dirname(path.join(OUT, out)), { recursive: true });
  fs.copyFileSync(path.join(REPO, rel), path.join(OUT, out));
}

console.log(`built ${pages.length} pages + home + ${Object.keys(SEC_INDEX).length} section indexes @ ${BUILD.sha}`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log('  - ' + w);
  if (process.argv.includes('--strict')) process.exit(1);
}
