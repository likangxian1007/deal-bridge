// Aggregates eval-offline reports (several runs per condition), google-probe reports and a judge-check report.
//   node scripts/analyze-eval.cjs <dir with *.json> > analysis.md   (also writes <dir>/analysis.json)
// Pure function of the JSON files: every number in the summary comes from here.
const fs = require('fs');
const path = require('path');

const dir = path.resolve(process.argv[2] || '.');
const casesFile = process.argv[3] || path.join(__dirname, '..', '..', 'docs', 'evaluation-cases.jsonl');
const cases = new Map(
  fs.readFileSync(casesFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).map((c) => [c.id, c]),
);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'analysis.json');
const evals = [];
const probes = [];
let judgeCheck = null;
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (f.startsWith('google-probe')) probes.push({ file: f, j });
  else if (f.startsWith('judge-check')) judgeCheck = { file: f, j };
  else if (j.condition) evals.push({ file: f, j, key: j.condition + (j.variant ? '-' + j.variant : '') });
}
evals.sort((a, b) => a.j.at.localeCompare(b.j.at));

const MAIN = ['honorific', 'term', 'implicature'];
const CATS = ['honorific', 'term', 'implicature', 'ellipsis', 'voice_disfluency', 'tone', 'presend_risk', 'misunderstanding', 'culture', 'slang'];
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const sd = (a) => (a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1)) : null);
const range = (a) => (a.length ? Math.max(...a) - Math.min(...a) : null);
const f2 = (x) => (x === null || x === undefined || Number.isNaN(x) ? '–' : x.toFixed(2));
const f3 = (x) => (x === null || x === undefined || Number.isNaN(x) ? '–' : x.toFixed(3));
const val = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v);

// ---------------------------------------------------------------- per run
function runStats(e) {
  const RA = e.j.results;
  const R = RA.filter((r) => !r.error); // errored cases: excluded from every check of this run, listed under errors
  const cat = {};
  for (const c of CATS) {
    const rs = R.filter((r) => r.category === c);
    const checks = {};
    for (const r of rs)
      for (const [k, v] of Object.entries(r.checks || {})) {
        if (v === null || v === undefined) continue;
        (checks[k] ??= []).push(val(v));
      }
    cat[c] = Object.fromEntries(Object.entries(checks).map(([k, a]) => [k, { n: a.length, mean: mean(a) }]));
  }
  const all = {};
  for (const r of R) for (const [k, v] of Object.entries(r.checks || {})) if (v !== null && v !== undefined) (all[k] ??= []).push(val(v));
  const main3 = mean(MAIN.map((c) => cat[c].meaning?.mean).filter((x) => x !== undefined));
  return {
    file: e.file,
    key: e.key,
    at: e.j.at,
    model: e.j.model,
    judge_model: e.j.judge_model ?? 'deepseek-v4-pro (v1 report: field not recorded; JUDGE_MODEL set on the command line)',
    n: RA.length,
    errors: RA.filter((r) => r.error).map((r) => `${r.id}: ${r.error}`),
    null_output: R.filter((r) => r.output === null || r.output === undefined).map((r) => r.id),
    fallback: R.filter((r) => r.fallback).map((r) => r.id),
    judge_missing: R.filter((r) => r.output && !String(r.category).startsWith('voice') && (!Array.isArray(r.judge) || !r.judge.length)).map((r) => r.id),
    sum_case_ms: RA.reduce((s, r) => s + (r.ms || 0), 0),
    main3,
    all_meaning: mean(all.meaning || []),
    cat,
    overall: Object.fromEntries(Object.entries(all).map(([k, a]) => [k, { n: a.length, mean: mean(a) }])),
  };
}
const runs = evals.map(runStats);
const groups = {};
for (const r of runs) (groups[r.key] ??= []).push(r);
const ORDER = ['B', "B'", 'A', 'B-nopersona', 'B-nocontext'].filter((k) => groups[k]);

// ---------------------------------------------------------------- per group
function groupStats(rs) {
  const out = { runs: rs.length, main3: [], all_meaning: [], cat: {} };
  for (const r of rs) {
    out.main3.push(r.main3);
    out.all_meaning.push(r.all_meaning);
  }
  for (const c of CATS) {
    const keys = new Set(rs.flatMap((r) => Object.keys(r.cat[c])));
    out.cat[c] = {};
    for (const k of keys) {
      const a = rs.map((r) => r.cat[c][k]?.mean).filter((x) => x !== undefined && x !== null);
      out.cat[c][k] = { n_cases: rs[0].cat[c][k]?.n, runs: a.length, mean: mean(a), sd: sd(a), range: range(a), per_run: a };
    }
  }
  const okeys = new Set(rs.flatMap((r) => Object.keys(r.overall)));
  out.overall = {};
  for (const k of okeys) {
    const a = rs.map((r) => r.overall[k]?.mean).filter((x) => x !== undefined);
    out.overall[k] = { n_cases: rs[0].overall[k]?.n, mean: mean(a), sd: sd(a), range: range(a), per_run: a };
  }
  out.main3 = { mean: mean(out.main3), sd: sd(out.main3), range: range(out.main3), per_run: out.main3 };
  out.all_meaning = { mean: mean(out.all_meaning), sd: sd(out.all_meaning), range: range(out.all_meaning), per_run: out.all_meaning };
  return out;
}
const G = Object.fromEntries(ORDER.map((k) => [k, groupStats(groups[k])]));

// ---------------------------------------------------------------- unit-level scores (mean over runs)
function unitScores(rs) {
  const m = new Map(); // `${case}#${i}` -> scores[]
  const caseM = new Map();
  for (const r of rs) {
    const e = evals.find((x) => x.file === r.file);
    for (const res of e.j.results) {
      const c = cases.get(res.id);
      if (!c || res.error || String(res.category).startsWith('voice')) continue;
      c.meaning_units.forEach((u, i) => {
        const s = Array.isArray(res.judge) ? res.judge[i] : undefined;
        const key = `${res.id}#${i}`;
        if (!m.has(key)) m.set(key, { case_id: res.id, category: res.category, i, type: u.type, scores: [] });
        if (s && s.score !== undefined && s.score !== null) m.get(key).scores.push(Number(s.score));
      });
      if (res.checks?.meaning !== undefined && res.checks?.meaning !== null) {
        if (!caseM.has(res.id)) caseM.set(res.id, { case_id: res.id, category: res.category, scores: [] });
        caseM.get(res.id).scores.push(res.checks.meaning);
      }
    }
  }
  return { units: m, cases: caseM };
}

// exact two-sided sign test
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
// Wilcoxon signed-rank, exact null distribution with mid-ranks (zero differences dropped)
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
function paired(aKey, bKey) {
  if (!groups[aKey] || !groups[bKey]) return null;
  const A = unitScores(groups[aKey]);
  const B = unitScores(groups[bKey]);
  const ud = [];
  for (const [k, u] of A.units) {
    const v = B.units.get(k);
    if (!u.scores.length || !v?.scores.length) continue;
    ud.push({ key: k, a: mean(u.scores), b: mean(v.scores), d: mean(u.scores) - mean(v.scores), category: u.category });
  }
  const cd = [];
  for (const [k, u] of A.cases) {
    const v = B.cases.get(k);
    if (!u.scores.length || !v?.scores.length) continue;
    cd.push({ key: k, a: mean(u.scores), b: mean(v.scores), d: mean(u.scores) - mean(v.scores), category: u.category });
  }
  const mainU = ud.filter((x) => MAIN.includes(x.category));
  const byCat = {};
  for (const c of CATS) {
    const u = ud.filter((x) => x.category === c);
    const k = cd.filter((x) => x.category === c);
    if (!u.length) continue;
    byCat[c] = { n_units: u.length, mean_a: mean(u.map((x) => x.a)), mean_b: mean(u.map((x) => x.b)), units_sign: signTest(u.map((x) => x.d)), units_wilcoxon: wilcoxon(u.map((x) => x.d)), n_cases: k.length, cases_sign: signTest(k.map((x) => x.d)), cases_wilcoxon: wilcoxon(k.map((x) => x.d)) };
  }
  return {
    a: aKey,
    b: bKey,
    units: { n: ud.length, mean_a: mean(ud.map((x) => x.a)), mean_b: mean(ud.map((x) => x.b)), sign: signTest(ud.map((x) => x.d)), wilcoxon: wilcoxon(ud.map((x) => x.d)) },
    cases: { n: cd.length, sign: signTest(cd.map((x) => x.d)), wilcoxon: wilcoxon(cd.map((x) => x.d)) },
    main_units: { n: mainU.length, sign: signTest(mainU.map((x) => x.d)), wilcoxon: wilcoxon(mainU.map((x) => x.d)) },
    by_category: byCat,
    unit_diffs: ud,
  };
}
const PAIRS = [paired('B', "B'"), paired('B', 'A'), paired("B'", 'A'), paired('B', 'B-nopersona'), paired('B', 'B-nocontext')].filter(Boolean);

// ---------------------------------------------------------------- persona / context subsets for the ablations
const personaCases = [...cases.values()].filter((c) => c.members.some((m) => m.persona?.length)).map((c) => c.id);
const contextCases = [...cases.values()].filter((c) => c.context?.length && !c.target.raw_transcript).map((c) => c.id);
function subsetMeaning(key, ids) {
  if (!groups[key]) return null;
  const per = groups[key].map((r) => {
    const e = evals.find((x) => x.file === r.file);
    return mean(e.j.results.filter((x) => !x.error && ids.includes(x.id) && x.checks?.meaning !== undefined && x.checks?.meaning !== null).map((x) => x.checks.meaning));
  });
  return { n_cases: ids.length, mean: mean(per), sd: sd(per), range: range(per), per_run: per };
}
const subsets = {
  persona_cases: { ids: personaCases, ...Object.fromEntries(ORDER.map((k) => [k, subsetMeaning(k, personaCases)])) },
  context_cases: { ids: contextCases, ...Object.fromEntries(ORDER.map((k) => [k, subsetMeaning(k, contextCases)])) },
};

// ---------------------------------------------------------------- probes
const probeOut = probes.map(({ file, j }) => ({
  file,
  started_at: j.meta.started_at,
  wall_ms: j.meta.wall_ms,
  model: j.meta.model_under_test,
  judge_model: j.meta.judge_model,
  n_items: j.meta.n_items,
  failures: j.meta.failures,
  verdict_counts: j.meta.verdict_counts,
  by_section: j.meta.verdict_counts_by_section ?? null,
  per_item: j.results.map((r) => ({ id: r.id, section: r.readme_section, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v && typeof v === 'object' && v.judge).map(([k, v]) => [k, v.judge.verdict])) })),
}));

const analysis = { generated_at: new Date().toISOString(), runs, groups: G, paired: PAIRS.map(({ unit_diffs, ...x }) => x), subsets, probes: probeOut, judge_check: judgeCheck ? { file: judgeCheck.file, meta: judgeCheck.j.meta, stats: judgeCheck.j.stats } : null };
fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify({ ...analysis, paired_unit_diffs: PAIRS.map((p) => ({ a: p.a, b: p.b, unit_diffs: p.unit_diffs })) }, null, 2));

// ---------------------------------------------------------------- markdown
const L = [];
L.push('## runs');
L.push('| key | file | at | model | judge | n | errors | null | fallback | judge_missing | sum_case_s | main3 | all_meaning |');
L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs) L.push(`| ${r.key} | ${r.file} | ${r.at} | ${r.model} | ${String(r.judge_model).split(' ')[0]} | ${r.n} | ${r.errors.length} | ${r.null_output.length} | ${r.fallback.length} | ${r.judge_missing.length} | ${(r.sum_case_ms / 1000).toFixed(0)} | ${f3(r.main3)} | ${f3(r.all_meaning)} |`);
L.push('\n## main3 and all meaning per group (mean, sd, range, per run)');
for (const k of ORDER) L.push(`- ${k}: main3 ${f3(G[k].main3.mean)} sd ${f3(G[k].main3.sd)} range ${f3(G[k].main3.range)} [${G[k].main3.per_run.map(f3).join(', ')}]; all ${f3(G[k].all_meaning.mean)} sd ${f3(G[k].all_meaning.sd)} [${G[k].all_meaning.per_run.map(f3).join(', ')}]`);
L.push('\n## category × check (mean over runs ± sd, [range], n_cases)');
L.push(`| cat | check | ${ORDER.join(' | ')} |`);
L.push(`|---|---|${ORDER.map(() => '---').join('|')}|`);
for (const c of CATS) {
  const keys = [...new Set(ORDER.flatMap((k) => Object.keys(G[k].cat[c])))];
  for (const ck of keys) L.push(`| ${c} | ${ck} | ${ORDER.map((k) => (G[k].cat[c][ck] ? `${f2(G[k].cat[c][ck].mean)} ±${f2(G[k].cat[c][ck].sd)} [${f2(G[k].cat[c][ck].range)}] (${G[k].cat[c][ck].n_cases})` : '–')).join(' | ')} |`);
}
L.push('\n## overall checks');
const okeys = [...new Set(ORDER.flatMap((k) => Object.keys(G[k].overall)))];
for (const ck of okeys) L.push(`| ${ck} | ${ORDER.map((k) => (G[k].overall[ck] ? `${f2(G[k].overall[ck].mean)} ±${f2(G[k].overall[ck].sd)} (${G[k].overall[ck].n_cases})` : '–')).join(' | ')} |`);
L.push('\n## paired tests');
for (const p of PAIRS) {
  L.push(`- ${p.a} vs ${p.b}: units n=${p.units.n} mean ${f3(p.units.mean_a)} vs ${f3(p.units.mean_b)}; sign +${p.units.sign.positive}/-${p.units.sign.negative}/=${p.units.sign.ties} p=${p.units.sign.p_two_sided.toExponential(3)}; wilcoxon n=${p.units.wilcoxon.n_nonzero} W+=${p.units.wilcoxon.W_plus} W-=${p.units.wilcoxon.W_minus} p=${p.units.wilcoxon.p_two_sided.toExponential(3)}`);
  L.push(`  cases n=${p.cases.n}: sign +${p.cases.sign.positive}/-${p.cases.sign.negative}/=${p.cases.sign.ties} p=${p.cases.sign.p_two_sided.toExponential(3)}; wilcoxon p=${p.cases.wilcoxon.p_two_sided.toExponential(3)}`);
  for (const [c, b] of Object.entries(p.by_category)) L.push(`  [${c}] units n=${b.n_units} mean ${f3(b.mean_a)} vs ${f3(b.mean_b)} sign +${b.units_sign.positive}/-${b.units_sign.negative}/=${b.units_sign.ties} p=${b.units_sign.p_two_sided.toExponential(3)} wil p=${b.units_wilcoxon.p_two_sided.toExponential(3)} | cases n=${b.n_cases} sign +${b.cases_sign.positive}/-${b.cases_sign.negative}/=${b.cases_sign.ties} p=${b.cases_sign.p_two_sided.toExponential(3)} wil p=${b.cases_wilcoxon.p_two_sided.toExponential(3)}`);
  L.push(`  main3 units n=${p.main_units.n}: sign +${p.main_units.sign.positive}/-${p.main_units.sign.negative}/=${p.main_units.sign.ties} p=${p.main_units.sign.p_two_sided.toExponential(3)}; wilcoxon p=${p.main_units.wilcoxon.p_two_sided.toExponential(3)}`);
}
L.push('\n## subsets');
for (const [name, s] of Object.entries(subsets)) L.push(`- ${name} (${s.ids.length}: ${s.ids.join(',')}): ${ORDER.map((k) => `${k} ${f3(s[k]?.mean)} ±${f3(s[k]?.sd)} [${(s[k]?.per_run || []).map(f2).join(',')}]`).join('; ')}`);
L.push('\n## probes');
for (const p of probeOut) {
  L.push(`- ${p.file} started ${p.started_at} wall ${p.wall_ms}ms model ${p.model} judge ${p.judge_model} n=${p.n_items} failures ${JSON.stringify(p.failures)}`);
  L.push(`  counts ${JSON.stringify(p.verdict_counts)}`);
  if (p.by_section) L.push(`  by_section ${JSON.stringify(p.by_section)}`);
  for (const it of p.per_item) L.push(`  ${JSON.stringify(it)}`);
}
if (judgeCheck) L.push('\n## judge check\n' + JSON.stringify({ meta: { ...judgeCheck.j.meta, strict_system_prompt: undefined }, stats: judgeCheck.j.stats }, null, 1));
console.log(L.join('\n'));
