// Offline evaluation / regression run over docs/evaluation-cases.jsonl (docs/evaluation.md §7).
//
//   npm run eval -w server                       # condition B (full 言外)
//   npm run eval -w server -- --condition=B'     # same model, sentence by sentence, no context / profiles
//   npm run eval -w server -- --condition=A      # plain MT baseline (DeepL if DEEPL_API_KEY, else literal LLM MT)
//   npm run eval -w server -- --no-persona       # ablation "B − 档案": B without members[].persona
//   npm run eval -w server -- --no-context       # ablation "B − 上下文": B without the context messages
//   npm run eval -w server -- --cases=path/to/heldout-cases.jsonl   # another case file, same format
//   npm run eval -w server -- --only=zh-en-001,zh-ko-001 --judge
//
// Automatic checks: annotation recall on should_annotate, register, pre-send warning, misunderstanding
// hint targets, voice must_remove / must_keep. --judge adds an LLM judge for meaning_units (0 / 0.5 / 1);
// set JUDGE_MODEL to a different model than the one under test when possible.
// Writes a JSON report to data/eval/<timestamp>-<condition>.json and prints a summary table.
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const condition = (args.condition || 'B') as 'A' | 'B' | "B'";
const only = args.only ? new Set(String(args.only).split(',')) : null;
// ablations of condition B (docs/evaluation.md §7.2): "B − 档案" and "B − 上下文"
//   --no-persona   members carry no persona facts (relations, levels, context kept)
//   --no-context   no context messages before the target (persona, relations, levels kept)
const noPersona = Boolean(args['no-persona']);
const noContext = Boolean(args['no-context']);
if ((noPersona || noContext) && condition !== 'B') throw new Error('--no-persona / --no-context are ablations of condition B');
const variant = [noPersona && 'nopersona', noContext && 'nocontext'].filter(Boolean).join('-');

// isolate the store: run against a throwaway data dir
const tmp = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', 'data', 'eval', `tmp-${process.pid}`);
fs.mkdirSync(tmp, { recursive: true });
process.env.DATA_DIR = tmp;
process.env.SEED_DEMO = 'false';

const { ROOT, config } = await import('../src/config.js');
const { store, loadStore, newId } = await import('../src/store.js');
const coord = await import('../src/coordinator/index.js');
const { polish } = await import('../src/voice/index.js');
const { chatJSON } = await import('../src/llm.js');
const { makeFact } = await import('../src/coordinator/persona.js');
type T = typeof import('../../shared/types.js');
type Message = import('../../shared/types.js').Message;
type User = import('../../shared/types.js').User;

loadStore();

interface Case {
  id: string;
  category: string;
  direction: string;
  members: { id: string; native: string; region?: string; levels?: Record<string, string>; persona?: string[] }[];
  relations: { from: string; to: string; kind: string; closeness: string }[];
  context: { from: string; text: string }[];
  target: { from: string; to?: string; text?: string; raw_transcript?: string };
  meaning_units: { type: string; gold: string }[];
  should_annotate?: string[];
  presend_warning_expected?: boolean;
  misunderstanding_expected?: boolean;
  expected_hint_targets?: string[];
  expected_register?: string;
  expects_multiple_readings?: boolean;
  glossary_candidates?: string[];
  expected_clean?: string;
  must_remove?: string[];
  must_keep?: string[];
}

// --cases=<path.jsonl> runs another case file in the same format (e.g. a held-out set); default docs/evaluation-cases.jsonl
const casesFile = args.cases ? path.resolve(String(args.cases)) : path.join(ROOT, 'docs', 'evaluation-cases.jsonl');
const casesRaw = fs.readFileSync(casesFile);
const casesSha256 = (await import('node:crypto')).createHash('sha256').update(casesRaw).digest('hex');
const cases: Case[] = casesRaw
  .toString('utf8')
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l))
  .filter((c: Case) => !only || only.has(c.id));

const HONORIFIC = /(요|니다|세요|시|십시오|です|ます|ください|でしょう)[.!?。！？~\s]*$/m;

function setup(c: Case) {
  const convId = 'c_' + c.id.replace(/[^a-z0-9]/gi, '');
  const uid = (id: string) => `${convId}_${id}`;
  for (const m of c.members) {
    const relations: User['relations'] = {};
    for (const r of c.relations.filter((r) => r.from === m.id)) relations[uid(r.to)] = { kind: r.kind as any, closeness: r.closeness as any };
    store.putUser({
      id: uid(m.id),
      name: m.id,
      avatar: m.id,
      color: '#888',
      nativeLang: m.native,
      region: m.region || '',
      levels: (m.levels || {}) as any,
      // eval fix: the case's members[].persona (docs/evaluation.md §7.1) was never put in the store, so the
      // persona-dependent term cases ran without a profile even in condition B
      ...(m.persona?.length && !noPersona ? { persona: m.persona.map((text) => makeFact({ kind: 'domain', text, visibleTo: 'contacts' })) } : {}),
      relations,
      createdAt: Date.now(),
    });
  }
  store.putConversation({
    id: convId,
    kind: c.members.length === 2 ? 'dm' : 'group',
    title: c.id,
    memberIds: c.members.map((m) => uid(m.id)),
    createdAt: Date.now(),
    glossary: [],
    settings: { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition },
  });
  let t = Date.now() - 600_000;
  for (const ctx of noContext ? [] : c.context) {
    store.addMessage({ id: newId(), convId, authorId: uid(ctx.from), createdAt: (t += 1000), original: { text: ctx.text }, sentVia: 'typed', renderings: {} });
  }
  return { convId, uid };
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

async function judge(c: Case, rendered: string, explanations: string) {
  const out = await chatJSON<{ scores: { score: number; reason: string }[] }>({
    system:
      'You grade a cross-lingual chat translation system. For each meaning unit (the speaker\'s real intent), decide whether a reader who only sees the translation and the attached explanations would get that meaning: 1 = clearly yes, 0.5 = partially / ambiguous, 0 = no or misled. Return ONLY JSON {"scores":[{"score":1,"reason":"..."}]} in the same order.',
    user: [
      `Context:\n${c.context.map((x) => `${x.from}: ${x.text}`).join('\n') || '(none)'}`,
      `Original message (${c.target.from}): ${c.target.text}`,
      `Translation shown to the reader: ${rendered}`,
      `Explanations shown: ${explanations || '(none)'}`,
      `Meaning units:\n${c.meaning_units.map((u, i) => `${i + 1}. [${u.type}] ${u.gold}`).join('\n')}`,
    ].join('\n\n'),
    model: process.env.JUDGE_MODEL || config.llm.model,
    effort: 'low',
  });
  return out.scores ?? [];
}

const results: any[] = [];
for (const c of cases) {
  const t0 = Date.now();
  const r: any = { id: c.id, category: c.category, direction: c.direction, checks: {} as Record<string, boolean | number | null> };
  try {
    const { convId, uid } = setup(c);
    const author = uid(c.target.from);
    const reader = c.target.to ? uid(c.target.to) : c.members.map((m) => uid(m.id)).find((id) => id !== author)!;

    if (c.target.raw_transcript) {
      // F9 voice clean-up
      const p = await polish({ convId, userId: author, raw: c.target.raw_transcript });
      r.output = p.text;
      r.removed = p.removed;
      r.checks.must_remove = (c.must_remove ?? []).every((x) => !p.text.includes(x.replace(/[，,、。\s]+$/, '')));
      // "Friday/周五" means either form is acceptable
      r.checks.must_keep = (c.must_keep ?? []).every((x) => x.split('/').some((alt) => p.text.includes(alt.trim())));
    } else {
      const text = c.target.text!;
      const m: Message = { id: newId(), convId, authorId: author, createdAt: Date.now(), original: { text }, sentVia: 'typed', renderings: {} };
      store.addMessage(m);

      const tasks: Promise<unknown>[] = [coord.renderMessage(m)];
      if (c.presend_warning_expected !== undefined && condition === 'B') {
        tasks.push(
          coord.precheck(convId, author, text).then((pc) => {
            r.precheck = { risk: pc.risk, rewrite: pc.rewrite, issues: pc.issues.map((i) => i.problem) };
            const warned = pc.risk === 'medium' || pc.risk === 'high';
            r.checks.presend_warning = warned === c.presend_warning_expected;
          }),
        );
      }
      if (c.misunderstanding_expected !== undefined) {
        if (condition === 'B') {
          tasks.push(
            coord.detectMisunderstanding(m).then(() => {
              const hints = c.members.flatMap((mm) => store.insightsOf(uid(mm.id)).filter((i) => i.kind === 'misunderstanding' && i.convId === convId));
              r.hints = hints.map((h) => ({ to: h.userId.replace(`${convId}_`, ''), role: h.role, text: h.answer }));
              const flagged = hints.length > 0;
              r.checks.misunderstanding = flagged === c.misunderstanding_expected;
              if (c.expected_hint_targets) {
                const got = new Set(hints.map((h) => h.userId.replace(`${convId}_`, '')));
                r.checks.hint_targets = c.expected_hint_targets.every((t) => got.has(t));
              }
            }),
          );
        } else r.checks.misunderstanding = c.misunderstanding_expected ? false : true;
      }
      await Promise.all(tasks);

      const rend = m.renderings[reader];
      r.output = rend?.text ?? null;
      r.status = rend?.status;
      if (rend?.fallback) r.fallback = true; // the full rendering failed and a plain fallback translation was shown
      r.register = rend?.register;
      r.registerNote = rend?.registerNote;
      r.annotations = (rend?.annotations ?? []).map((a) => ({ kind: a.kind, anchor: a.anchor, source: a.source, short: a.explanation.short, readings: a.readings?.length ?? 0 }));
      if (c.should_annotate?.length) {
        const hit = c.should_annotate.filter((s) => r.annotations.some((a: any) => norm(a.source).includes(norm(s)) || norm(s).includes(norm(a.source)) && a.source));
        r.checks.annotation_recall = hit.length / c.should_annotate.length;
        r.extra_annotations = r.annotations.filter((a: any) => !c.should_annotate!.some((s) => norm(a.source).includes(norm(s)) || norm(s).includes(norm(a.source)))).length;
      }
      if (c.expected_register === 'honorific' && rend?.text) r.checks.register = HONORIFIC.test(rend.text.trim());
      if (c.expects_multiple_readings) r.checks.multiple_readings = r.annotations.some((a: any) => a.readings >= 2);
      if (c.glossary_candidates?.length) {
        const g = store.conversation(convId)!.glossary.map((x) => norm(x.term));
        r.checks.glossary = c.glossary_candidates.filter((x) => g.includes(norm(x))).length / c.glossary_candidates.length;
      }
      if (args.judge && rend?.text) {
        r.judge = await judge(c, rend.text, (rend.annotations ?? []).map((a) => `${a.anchor}: ${a.explanation.short}`).join(' | '));
        r.checks.meaning = r.judge.length ? r.judge.reduce((s: number, x: any) => s + (Number(x.score) || 0), 0) / r.judge.length : null;
      }
    }
  } catch (e: any) {
    r.error = e?.message || String(e);
  }
  r.ms = Date.now() - t0;
  results.push(r);
  const flags = Object.entries(r.checks)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? v.toFixed(2) : v}`)
    .join(' ');
  console.log(`${r.error ? '✗' : '·'} ${c.id.padEnd(16)} ${String(r.ms).padStart(6)}ms  ${flags}${r.error ? '  ERROR ' + r.error : ''}`);
  console.log(`    → ${String(r.output ?? '').slice(0, 120)}`);
}

// summary
const agg: Record<string, { n: number; sum: number }> = {};
for (const r of results)
  for (const [k, v] of Object.entries(r.checks)) {
    if (v === null || v === undefined) continue;
    agg[k] ??= { n: 0, sum: 0 };
    agg[k].n++;
    agg[k].sum += typeof v === 'boolean' ? (v ? 1 : 0) : (v as number);
  }
console.log(`\nCondition ${condition}${variant ? ` (${variant})` : ''} · ${results.length} cases · model ${config.llm.model}`);
for (const [k, { n, sum }] of Object.entries(agg)) console.log(`  ${k.padEnd(20)} ${(sum / n).toFixed(2)}  (n=${n})`);

const outDir = path.join(ROOT, 'data', 'eval');
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${condition.replace("'", 'p')}${variant ? '-' + variant : ''}${args.cases ? '-' + path.basename(casesFile, '.jsonl') : ''}.json`);
fs.writeFileSync(
  file,
  JSON.stringify(
    {
      condition,
      variant: variant || null,
      model: config.llm.model,
      fast_model: config.llm.fastModel,
      judge_model: args.judge ? process.env.JUDGE_MODEL || config.llm.model : null,
      cases_file: path.basename(casesFile),
      cases_sha256: casesSha256,
      at: new Date().toISOString(),
      summary: agg,
      results,
    },
    null,
    2,
  ),
);
console.log(`\nReport: ${path.relative(ROOT, file)}`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(0);
void (null as unknown as T);
