// Judge consistency check for eval-offline meaning scores.
// Samples N meaning units (fixed seed) from one eval-offline report, re-judges each with the SAME judge model but a
// rewritten, stricter prompt (one unit per call), and reports exact agreement and Cohen's kappa (unweighted and
// linear-weighted) between the original judge score and the re-judge. This is NOT a human review.
//
//   JUDGE_MODEL=deepseek-v4-pro npx tsx scripts/judge-check.ts --report=../data/eval/<B report>.json --n=20 --seed=20261226
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const { ROOT, config } = await import('../src/config.js');
const { chatJSON } = await import('../src/llm.js');

const reportPath = path.resolve(String(args.report));
const N = Number(args.n ?? 20);
const SEED = Number(args.seed ?? 20261226);
const JUDGE_MODEL = process.env.JUDGE_MODEL || config.llm.model;

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const cases = new Map(
  fs
    .readFileSync(path.join(ROOT, 'docs', 'evaluation-cases.jsonl'), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l))
    .map((c: any) => [c.id, c]),
);

// every judged meaning unit of the report, in report order
const units: any[] = [];
for (const r of report.results) {
  const c: any = cases.get(r.id);
  if (!c || !Array.isArray(r.judge) || !r.output) continue;
  c.meaning_units.forEach((u: any, i: number) => {
    if (r.judge[i] === undefined) return;
    units.push({ case_id: r.id, category: r.category, unit_index: i, unit_type: u.type, gold: u.gold, original_score: Number(r.judge[i].score), original_reason: r.judge[i].reason, r, c });
  });
}

// mulberry32 + Fisher–Yates: deterministic for a given seed
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const order = units.map((_, i) => i);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}
const sample = order.slice(0, N).sort((a, b) => a - b).map((i) => units[i]);

const STRICT_SYSTEM = `You are a strict auditor of a cross-lingual chat translation system. You get ONE meaning unit (what the speaker really meant), the chat context, the original message, the translation the reader saw and the explanations attached to it.
Assume the reader does not understand the source language at all and reads only the translation and the explanations.
Score the unit:
- 1: the reader would certainly get this exact meaning from what they saw, without guessing.
- 0.5: the meaning is only hinted at, partly conveyed, or listed among other readings without being clearly favoured.
- 0: the meaning is missing or wrong, or the reader would likely be misled.
When torn between two scores, give the lower one. Return ONLY JSON {"score":1,"reason":"one sentence"}.`;

const out: any[] = [];
for (const u of sample) {
  const { r, c } = u;
  const explanations = (r.annotations ?? []).map((a: any) => `${a.anchor}: ${a.short}`).join(' | ');
  const user = [
    `Context:\n${c.context.map((x: any) => `${x.from}: ${x.text}`).join('\n') || '(none)'}`,
    `Original message (${c.target.from}): ${c.target.text}`,
    `Translation shown to the reader: ${r.output}`,
    `Explanations shown: ${explanations || '(none)'}`,
    `Meaning unit: [${u.unit_type}] ${u.gold}`,
  ].join('\n\n');
  let strict: number | null = null;
  let reason = '';
  const errors: string[] = [];
  // at most 2 attempts: an empty / unparsable judge reply is retried once and recorded in judge_errors
  for (let attempt = 0; attempt < 2 && strict === null; attempt++) {
    try {
      const j = await chatJSON<{ score: number; reason: string }>({ system: STRICT_SYSTEM, user, model: JUDGE_MODEL, effort: 'low', maxTokens: 1200 });
      strict = [0, 0.5, 1].includes(Number(j.score)) ? Number(j.score) : null;
      reason = j.reason;
      if (strict === null) errors.push(`invalid score ${JSON.stringify(j.score)}`);
    } catch (e: any) {
      errors.push(e?.message || String(e));
      reason = 'judge error: ' + (e?.message || e);
    }
  }
  out.push({ case_id: u.case_id, category: u.category, unit_index: u.unit_index, unit_type: u.unit_type, gold: u.gold, original_score: u.original_score, original_reason: u.original_reason, strict_score: strict, strict_reason: reason, ...(errors.length ? { judge_errors: errors } : {}) });
  console.log(`${u.case_id.padEnd(15)} #${u.unit_index} orig=${u.original_score} strict=${strict}  ${reason.slice(0, 90)}`);
}

// agreement statistics over the units both judges scored
const pairs = out.filter((x) => x.strict_score !== null && [0, 0.5, 1].includes(x.original_score));
const cats = [0, 0.5, 1];
const n = pairs.length;
const agree = pairs.filter((p) => p.original_score === p.strict_score).length;
const pa = (k: number, key: 'original_score' | 'strict_score') => pairs.filter((p) => p[key] === k).length / n;
const po = agree / n;
const pe = cats.reduce((s, k) => s + pa(k, 'original_score') * pa(k, 'strict_score'), 0);
const kappa = pe === 1 ? null : (po - pe) / (1 - pe);
// linear weights: disagreement weight |i-j|/(k-1)
const idx = (v: number) => cats.indexOf(v);
const w = (i: number, j: number) => Math.abs(i - j) / (cats.length - 1);
const obsW = pairs.reduce((s, p) => s + w(idx(p.original_score), idx(p.strict_score)), 0) / n;
let expW = 0;
for (const i of cats) for (const j of cats) expW += pa(i, 'original_score') * pa(j, 'strict_score') * w(idx(i), idx(j));
const kappaW = expW === 0 ? null : 1 - obsW / expW;
const confusion: Record<string, number> = {};
for (const p of pairs) confusion[`${p.original_score}->${p.strict_score}`] = (confusion[`${p.original_score}->${p.strict_score}`] ?? 0) + 1;
const mean = (k: 'original_score' | 'strict_score') => pairs.reduce((s, p) => s + p[k], 0) / n;

const result = {
  meta: {
    script: 'server/scripts/judge-check.ts',
    at: new Date().toISOString(),
    source_report: path.basename(reportPath),
    source_condition: report.condition,
    judge_model: JUDGE_MODEL,
    judge_effort: 'low',
    seed: SEED,
    prng: 'mulberry32 + Fisher–Yates shuffle over all judged meaning units in report order; first N indices, re-sorted',
    population_units: units.length,
    n_sampled: sample.length,
    n_scored: n,
    original_judge_prompt: 'eval-offline.ts judge(): all meaning units of a case in one call, 0 / 0.5 / 1 (see that file)',
    strict_system_prompt: STRICT_SYSTEM,
  },
  stats: { exact_agreement: po, cohen_kappa: kappa, cohen_kappa_linear_weighted: kappaW, expected_agreement: pe, confusion_original_to_strict: confusion, mean_original: mean('original_score'), mean_strict: mean('strict_score') },
  units: out,
};
const file = path.join(ROOT, 'data', 'eval', `judge-check-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.stats, null, 2));
console.log('Report:', path.relative(ROOT, file));
process.exit(0);
