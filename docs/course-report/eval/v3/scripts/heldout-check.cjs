// Leak check for a held-out case file, run BEFORE any model call.
//   node scripts/heldout-check.cjs <heldout-cases.jsonl> [out.json]
// 1. the prompt-leak keyword rule of leak-analysis.cjs (verbatim keyword in target text)
// 2. surface overlap with the four source files that carry example sentences in f8e5116:
//    server/src/coordinator/prompts.ts, server/src/coordinator/index.ts, server/src/voice/polish-prompt.ts, server/src/seed.ts
//    - every CJK / kana / hangul substring of length >= 2 of the case text (target, context, persona) that occurs in a file
//    - every lower-cased English word 3-gram of the case text that occurs in a file
//    (shared substrings are listed for manual adjudication: common function words vs same stem / same sentence pattern)
// 3. the same overlap against docs/evaluation-cases.jsonl (target texts), for information
const fs = require('fs');
const path = require('path');
const ROOTDIR = path.join(__dirname, '..', '..');
const file = path.resolve(process.argv[2]);
const outFile = process.argv[3];

const la = fs.readFileSync(path.join(__dirname, 'leak-analysis.cjs'), 'utf8');
const P = { render: 'server/src/coordinator/prompts.ts', quick: 'server/src/coordinator/index.ts', precheck: 'server/src/coordinator/prompts.ts', polish: 'server/src/voice/polish-prompt.ts' };
const KEYWORDS = new Function('P', 'return ' + la.slice(la.indexOf('const KEYWORDS = [') + 'const KEYWORDS = '.length, la.indexOf('];', la.indexOf('const KEYWORDS = [')) + 1))(P);

const SOURCES = ['server/src/coordinator/prompts.ts', 'server/src/coordinator/index.ts', 'server/src/voice/polish-prompt.ts', 'server/src/seed.ts'];
const src = Object.fromEntries(SOURCES.map((f) => [f, fs.readFileSync(path.join(ROOTDIR, f), 'utf8')]));
const oldCases = fs.readFileSync(path.join(ROOTDIR, 'docs', 'evaluation-cases.jsonl'), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const oldText = oldCases.map((c) => [c.target.text ?? c.target.raw_transcript, ...c.context.map((x) => x.text)].join('\n')).join('\n');

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g;
function cjkOverlaps(text, hay) {
  const found = new Set();
  for (const run of text.match(CJK) || [])
    for (let i = 0; i < run.length; i++)
      for (let j = i + 2; j <= run.length; j++) if (hay.includes(run.slice(i, j))) found.add(run.slice(i, j));
  // keep maximal substrings only
  return [...found].filter((s) => ![...found].some((t) => t !== s && t.includes(s))).sort((a, b) => b.length - a.length);
}
function enTrigrams(text, hay) {
  const w = (text.toLowerCase().match(/[a-z']+/g) || []);
  const h = ' ' + (hay.toLowerCase().match(/[a-z']+/g) || []).join(' ') + ' ';
  const out = new Set();
  for (let i = 0; i + 3 <= w.length; i++) {
    const g = w.slice(i, i + 3).join(' ');
    if (h.includes(' ' + g + ' ')) out.add(g);
  }
  return [...out];
}

const cases = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const rows = cases.map((c) => {
  const target = c.target.text ?? c.target.raw_transcript;
  const kw = KEYWORDS.filter((k) => {
    const ms = k.match ? [].concat(k.match) : [k.kw];
    if (k.voiceOnly && !c.target.raw_transcript) return false;
    return k.exact ? ms.some((m) => target.trim() === m) : ms.some((m) => target.includes(m) || c.context.some((x) => x.text.includes(m)));
  }).map((k) => k.kw);
  const fields = { target, context: c.context.map((x) => x.text).join(' / '), persona: c.members.flatMap((m) => m.persona || []).join(' / ') };
  const overlap = {};
  for (const [fname, text] of Object.entries(fields)) {
    if (!text) continue;
    for (const f of SOURCES) {
      const cj = cjkOverlaps(text, src[f]);
      const en = enTrigrams(text, src[f]);
      if (cj.length || en.length) (overlap[fname] ??= {})[f] = { cjk: cj, en_trigrams: en };
    }
  }
  const vsOld = { cjk: cjkOverlaps(target, oldText), en_trigrams: enTrigrams(target, oldText) };
  return { id: c.id, category: c.category, direction: c.direction, target, keyword_hits: kw, overlap, vs_existing_testset: vsOld };
});
const res = { file: path.basename(file), checked_at: new Date().toISOString(), sources: SOURCES, keywords: KEYWORDS.map((k) => k.kw), rows };
if (outFile) fs.writeFileSync(outFile, JSON.stringify(res, null, 2));
for (const r of rows) {
  console.log(`${r.id} [${r.category} ${r.direction}] keyword_hits=${JSON.stringify(r.keyword_hits)}`);
  for (const [fname, per] of Object.entries(r.overlap)) for (const [f, o] of Object.entries(per)) console.log(`   ${fname} ∩ ${f}: cjk ${JSON.stringify(o.cjk)} en3 ${JSON.stringify(o.en_trigrams)}`);
  if (r.vs_existing_testset.cjk.length || r.vs_existing_testset.en_trigrams.length) console.log(`   target ∩ evaluation-cases.jsonl: cjk ${JSON.stringify(r.vs_existing_testset.cjk)} en3 ${JSON.stringify(r.vs_existing_testset.en_trigrams)}`);
}
