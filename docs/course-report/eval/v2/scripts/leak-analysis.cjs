// Prompt-leak analysis: which test items' key expressions / target renderings already appear in the system prompts of
// the code under test, and how the existing run results split between leaked and not-leaked items.
//   node scripts/leak-analysis.cjs <dir with eval-offline + google-probe JSON> > leak.md   (also writes <dir>/leak-analysis.json)
// Rule: an item is LEAKED when one of the KEYWORDS below occurs verbatim (substring) in the item's source text
// (target.text / raw_transcript for eval cases, source / raw_transcript for probe items). Every keyword is asserted to
// occur verbatim in the named prompt file, so the list cannot drift from the code.
//   tier A = the prompt gives the target rendering or the intended meaning of that expression
//   tier B = the prompt only names the expression (as an example of a phenomenon) without its rendering
// BORDERLINE = same stem / pattern as a prompt example but not a verbatim keyword hit; reported as a sensitivity variant.
const fs = require('fs');
const path = require('path');

const ROOTDIR = path.join(__dirname, '..', '..');
const dir = path.resolve(process.argv[2] || '.');
const P = {
  render: 'server/src/coordinator/prompts.ts', // RENDER_SYSTEM (full rendering, condition B)
  quick: 'server/src/coordinator/index.ts', // quickRender prompt (condition B first pass)
  precheck: 'server/src/coordinator/prompts.ts', // PRECHECK_ALREADY_HANDLED (condition B pre-send check)
  polish: 'server/src/voice/polish-prompt.ts', // POLISH_SYSTEM (voice clean-up, every condition)
};
const KEYWORDS = [
  { kw: '出来了没', file: P.render, where: 'RENDER_SYSTEM 1.', tier: 'A', gives: 'after an SGS test message: whether the test result is out, not "have you come out"' },
  { kw: '那个开了没', file: P.render, where: 'RENDER_SYSTEM 1.', tier: 'A', gives: 'after asking finance for an invoice: whether the invoice was issued, not "is it turned on"' },
  { kw: '你打了没', file: P.render, where: 'RENDER_SYSTEM 1.', tier: 'B', gives: 'named as a short message that drops its object; no rendering given' },
  { kw: '克重', file: P.render, where: 'RENDER_SYSTEM 1. persona', tier: 'A', gives: '克重 = GSM, not "underweight"' },
  { kw: '信保', file: P.render, where: 'RENDER_SYSTEM 1. persona', tier: 'A', gives: '信保 = Trade Assurance, not "credit insurance"' },
  { kw: '链接被限流', file: P.render, where: 'RENDER_SYSTEM 1. persona', tier: 'A', gives: "the listing's exposure was cut by the platform, not \"rate-limited\"" },
  { kw: '王总', file: P.render, where: 'RENDER_SYSTEM 2. (also quickRender in index.ts)', tier: 'A', gives: '왕 대표님 / 王社長, never 왕 씨 / 王様' },
  { kw: '部长', file: P.render, where: 'RENDER_SYSTEM 2.', tier: 'A', gives: '부장님, never 장관님' },
  { kw: '收到', file: P.render, where: 'RENDER_SYSTEM 2.', tier: 'A', gives: '"understood" (네, 알겠습니다), not 받았습니다' },
  { kw: '前向きに検討させていただきます', file: P.render, where: 'RENDER_SYSTEM 4. subtext', tier: 'A', gives: 'in business usually a polite no; annotate even for fluent readers' },
  { kw: 'ちょっと難しいですね', file: P.render, where: 'RENDER_SYSTEM 4. subtext', tier: 'A', gives: 'in business usually a polite no; annotate even for fluent readers' },
  { kw: '언제 밥 한번', file: P.render, where: 'RENDER_SYSTEM "key_facts"', tier: 'B', gives: 'named only as a casual relative time that is not a key fact' },
  { kw: '"嗯"', match: '嗯', exact: true, file: P.precheck, where: 'PRECHECK_ALREADY_HANDLED', tier: 'A', gives: 'a lone 嗯 answering a polite request reads cold or annoyed (pre-send check only; match = the whole message is 嗯)' },
  { kw: '三点，不对，四点', voiceOnly: true, file: P.polish, where: 'POLISH_SYSTEM step 2', tier: 'A', gives: 'self-correction: keep only 四点' },
  { kw: '嗯, 啊, 呃, 那个, 就是说', voiceOnly: true, match: ['嗯', '那个', '就是说'], file: P.polish, where: 'POLISH_SYSTEM step 2 fillers', tier: 'A', gives: 'fillers to remove: 嗯, 那个, 就是说 (voice items only)' },
];
const BORDERLINE = [
  { id: 'ja-zh-001', why: 'ちょっと検討させてください: same 検討 stem as the prompt examples 「検討します」「前向きに検討させていただきます」 (polite no), not a verbatim hit' },
  { id: 'bap-zh', why: '다음에 밥 한번 먹어요: prompt has 「언제 밥 한번」 (tier B) — 「밥 한번」 matches, the full keyword does not' },
  { id: 'voice-zh-003', why: '「下周二，不对，下周三」: same 「X，不对，Y」 self-correction pattern as the prompt example 「三点，不对，四点」' },
  { id: 'selfcorrect-en', why: 'same raw transcript as voice-zh-003' },
  { id: 'selfcorrect-ko', why: 'same raw transcript as voice-zh-003' },
];
// assert every keyword is verbatim in its prompt file
for (const k of KEYWORDS) {
  const src = fs.readFileSync(path.join(ROOTDIR, k.file), 'utf8');
  if (!src.includes(k.kw)) throw new Error(`keyword not found in ${k.file}: ${k.kw}`);
}
// polish keywords only count for voice items (POLISH_SYSTEM only sees raw transcripts)
const hits = (text, isVoice) => {
  const out = [];
  for (const k of KEYWORDS) {
    if (k.voiceOnly && !isVoice) continue;
    const ms = k.match ? [].concat(k.match) : [k.kw];
    const ok = k.exact ? ms.some((m) => text.trim() === m) : ms.some((m) => text.includes(m));
    if (ok) out.push({ kw: k.kw, tier: k.tier, where: `${k.file} ${k.where}`, gives: k.gives });
  }
  return out;
};

// ---------------------------------------------------------------- eval cases
const cases = fs.readFileSync(path.join(ROOTDIR, 'docs', 'evaluation-cases.jsonl'), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const caseRows = cases.map((c) => {
  const text = c.target.text ?? c.target.raw_transcript;
  const h = hits(text, Boolean(c.target.raw_transcript));
  const b = BORDERLINE.find((x) => x.id === c.id);
  return { id: c.id, category: c.category, text, meaning_units: c.meaning_units.length, voice: Boolean(c.target.raw_transcript), leaked: h.length > 0, tier: h.some((x) => x.tier === 'A') ? 'A' : h.length ? 'B' : null, hits: h, borderline: b ? b.why : null };
});

// ---------------------------------------------------------------- eval runs
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const evals = [];
const probes = [];
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (f.startsWith('google-probe')) probes.push({ file: f, j });
  else if (j.condition && Array.isArray(j.results)) evals.push({ file: f, j, key: j.condition + (j.variant ? '-' + j.variant : '') });
}
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const sd = (a) => (a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1)) : null);
const KEYS = ['B', "B'", 'A', 'B-nopersona', 'B-nocontext'];
const GROUPINGS = {
  strict: (r) => r.leaked, // verbatim keyword hit, tier A or B
  tierA_only: (r) => r.tier === 'A',
  strict_plus_borderline: (r) => r.leaked || Boolean(r.borderline),
};
function evalSplit(groupFn) {
  const scored = caseRows.filter((r) => !r.voice); // voice cases have no meaning score
  const leakedIds = scored.filter(groupFn).map((r) => r.id);
  const cleanIds = scored.filter((r) => !groupFn(r)).map((r) => r.id);
  const units = (ids) => ids.reduce((s, id) => s + caseRows.find((r) => r.id === id).meaning_units, 0);
  const out = { leaked: { ids: leakedIds, n_cases: leakedIds.length, n_units: units(leakedIds) }, not_leaked: { ids: cleanIds, n_cases: cleanIds.length, n_units: units(cleanIds) }, by_condition: {} };
  for (const k of KEYS) {
    const runs = evals.filter((e) => e.key === k).sort((a, b) => a.j.at.localeCompare(b.j.at));
    if (!runs.length) continue;
    const per = (ids, level) =>
      runs.map((e) => {
        const rs = e.j.results.filter((r) => ids.includes(r.id) && !r.error && Array.isArray(r.judge));
        if (level === 'case') return mean(rs.filter((r) => r.checks?.meaning !== null && r.checks?.meaning !== undefined).map((r) => r.checks.meaning));
        return mean(rs.flatMap((r) => r.judge.map((x) => Number(x.score))));
      });
    const row = {};
    for (const [g, ids] of [['leaked', leakedIds], ['not_leaked', cleanIds]]) {
      const pc = per(ids, 'case');
      const pu = per(ids, 'unit');
      row[g] = { runs: runs.length, case_mean: mean(pc), case_sd: sd(pc), case_per_run: pc, unit_mean: mean(pu), unit_sd: sd(pu), unit_per_run: pu };
    }
    out.by_condition[k] = row;
  }
  return out;
}
const evalLeak = Object.fromEntries(Object.entries(GROUPINGS).map(([g, fn]) => [g, evalSplit(fn)]));


// ---------------------------------------------------------------- paired tests inside each group (unit level, mean over runs)
function signTest(d) {
  const nz = d.filter((x) => x !== 0);
  const n = nz.length;
  const pos = nz.filter((x) => x > 0).length;
  const k = Math.min(pos, n - pos);
  let c = 1;
  let tail = 0;
  for (let i = 0; i <= n; i++) {
    if (i > 0) c = (c * (n - i + 1)) / i;
    if (i <= k) tail += c;
  }
  const p = n === 0 ? 1 : Math.min(1, (2 * tail) / 2 ** n);
  return { n_nonzero: n, positive: pos, negative: n - pos, ties: d.length - n, p_two_sided: p };
}
function wilcoxon(d) {
  const nz = d.filter((x) => Math.abs(x) > 1e-12);
  const n = nz.length;
  if (!n) return { n_nonzero: 0, W_plus: 0, W_minus: 0, p_two_sided: 1 };
  const abs = nz.map((x, i) => ({ a: Math.abs(x), i })).sort((p, q) => p.a - q.a);
  const ranks = new Array(n);
  for (let s = 0; s < n; ) {
    let e = s;
    while (e + 1 < n && Math.abs(abs[e + 1].a - abs[s].a) < 1e-12) e++;
    const r = (s + e + 2) / 2;
    for (let t = s; t <= e; t++) ranks[abs[t].i] = r;
    s = e + 1;
  }
  const r2 = ranks.map((r) => Math.round(r * 2)); // integer half-ranks
  const Wp2 = nz.reduce((s, x, i) => s + (x > 0 ? r2[i] : 0), 0);
  const total = r2.reduce((s, x) => s + x, 0);
  let dist = new Map([[0, 1]]);
  for (const r of r2) {
    const nd = new Map();
    for (const [s, c] of dist) {
      nd.set(s, (nd.get(s) || 0) + c);
      nd.set(s + r, (nd.get(s + r) || 0) + c);
    }
    dist = nd;
  }
  const N = 2 ** n;
  let le = 0;
  let ge = 0;
  for (const [s, c] of dist) {
    if (s <= Wp2) le += c;
    if (s >= Wp2) ge += c;
  }
  return { n_nonzero: n, W_plus: Wp2 / 2, W_minus: (total - Wp2) / 2, p_two_sided: Math.min(1, (2 * Math.min(le, ge)) / N), ties_in_abs: new Set(nz.map((x) => Math.abs(x).toFixed(6))).size < n };
}
function unitMeans(key) {
  const m = new Map();
  for (const e of evals.filter((e) => e.key === key))
    for (const r of e.j.results) {
      if (r.error || !Array.isArray(r.judge)) continue;
      r.judge.forEach((x, i) => {
        const k = r.id + '#' + i;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(Number(x.score));
      });
    }
  return new Map([...m].map(([k, a]) => [k, mean(a)]));
}
function pairedIn(ids, a, b) {
  const A = unitMeans(a), B = unitMeans(b);
  const d = [...A].filter(([k]) => ids.includes(k.split('#')[0]) && B.has(k)).map(([k, v]) => v - B.get(k));
  return { a, b, n_units: d.length, sign: signTest(d), wilcoxon: wilcoxon(d) };
}
for (const [g, s2] of Object.entries(evalLeak)) {
  s2.paired = {};
  for (const grp of ['leaked', 'not_leaked']) s2.paired[grp] = [pairedIn(s2[grp].ids, 'B', "B'"), pairedIn(s2[grp].ids, 'B', 'A')];
}

// ---------------------------------------------------------------- probe items
const probeRows = [];
const probeLeak = [];
for (const { file, j } of probes) {
  const condKeys = Object.keys(j.results[0]).filter((k) => j.results[0][k] && typeof j.results[0][k] === 'object' && j.results[0][k].judge);
  const rows = j.results.map((r) => {
    const text = r.source ?? r.raw_transcript;
    const h = hits(text, Boolean(r.raw_transcript));
    const b = BORDERLINE.find((x) => x.id === r.id);
    return { id: r.id, section: r.readme_section, text, leaked: h.length > 0, tier: h.some((x) => x.tier === 'A') ? 'A' : h.length ? 'B' : null, hits: h, borderline: b ? b.why : null, verdicts: Object.fromEntries(condKeys.map((k) => [k, r[k].judge.verdict])) };
  });
  if (!probeRows.length) probeRows.push(...rows);
  const split = {};
  for (const [g, fn] of Object.entries(GROUPINGS)) {
    split[g] = {};
    for (const [name, sel] of [['leaked', (r) => fn(r)], ['not_leaked', (r) => !fn(r)]]) {
      const rs = rows.filter(sel);
      split[g][name] = { ids: rs.map((r) => r.id), n: rs.length, counts: Object.fromEntries(condKeys.map((k) => [k, rs.reduce((c, r) => ((c[String(r.verdicts[k])] = (c[String(r.verdicts[k])] ?? 0) + 1), c), {})])) };
    }
  }
  probeLeak.push({ file, started_at: j.meta.started_at, conditions: condKeys, split });
}

const result = { rule: 'verbatim keyword (substring) of the item source text; keywords asserted to occur verbatim in the named prompt file', keywords: KEYWORDS, borderline: BORDERLINE, cases: caseRows, eval: evalLeak, probe_items: probeRows, probe: probeLeak };
fs.writeFileSync(path.join(dir, 'leak-analysis.json'), JSON.stringify(result, null, 2));

// ---------------------------------------------------------------- markdown dump
const f3 = (x) => (x === null || x === undefined ? '–' : x.toFixed(3));
const L = [];
L.push('## eval cases');
for (const r of caseRows) L.push(`| ${r.id} | ${r.category} | ${r.leaked ? 'leaked ' + r.tier : '-'} | ${r.hits.map((h) => h.kw).join(', ')} | ${r.borderline ? 'borderline' : ''} | units ${r.meaning_units}${r.voice ? ' (voice)' : ''} |`);
for (const [g, s] of Object.entries(evalLeak)) {
  L.push(`\n## eval split ${g}: leaked ${s.leaked.n_cases} cases / ${s.leaked.n_units} units; not leaked ${s.not_leaked.n_cases} / ${s.not_leaked.n_units}`);
  L.push(`  leaked ids ${s.leaked.ids.join(',')}`);
  L.push(`  not-leaked ids ${s.not_leaked.ids.join(',')}`);
  for (const grp of ['leaked', 'not_leaked']) for (const p of s.paired[grp]) L.push(`  paired ${grp} ${p.a} vs ${p.b}: units ${p.n_units} sign +${p.sign.positive}/-${p.sign.negative}/=${p.sign.ties} p=${p.sign.p_two_sided.toExponential(3)} wilcoxon n=${p.wilcoxon.n_nonzero} p=${p.wilcoxon.p_two_sided.toExponential(3)}`);
  for (const [k, row] of Object.entries(s.by_condition)) L.push(`  ${k}: leaked case ${f3(row.leaked.case_mean)}±${f3(row.leaked.case_sd)} unit ${f3(row.leaked.unit_mean)} [${row.leaked.case_per_run.map(f3)}] | not leaked case ${f3(row.not_leaked.case_mean)}±${f3(row.not_leaked.case_sd)} unit ${f3(row.not_leaked.unit_mean)} [${row.not_leaked.case_per_run.map(f3)}] (runs ${row.leaked.runs})`);
}
L.push('\n## probe items');
for (const r of probeRows) L.push(`| ${r.id} | §${r.section} | ${r.leaked ? 'leaked ' + r.tier : '-'} | ${r.hits.map((h) => h.kw).join(', ')} | ${r.borderline ? 'borderline' : ''} |`);
for (const p of probeLeak) {
  L.push(`\n## probe ${p.file}`);
  for (const [g, s] of Object.entries(p.split)) L.push(`  ${g}: leaked n=${s.leaked.n} ${JSON.stringify(s.leaked.counts)} | not leaked n=${s.not_leaked.n} ${JSON.stringify(s.not_leaked.counts)} ids ${s.not_leaked.ids.join(',')}`);
}
console.log(L.join('\n'));
