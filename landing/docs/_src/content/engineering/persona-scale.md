---
title: 个人档案的规模与边界
desc: 「言外眼中的你」在开发分支实现：从本人消息里推断事实，本人确认后才进入提示词。本页讲推断怎么触发和去重、事实变了怎么办、跨会话的隐私边界，以及还没解决的问题。
group: 工程难点
order: 204
---

> [!warn] 开发中
> 个人档案只在开发分支里：`deal-bridge-chat` 工作区的 `feat/web-ui` 分支，主要文件是 `server/src/coordinator/persona.ts` 和 `server/src/coordinator/keyfacts.ts`，相关改动分布在 `context.ts`、`prompts.ts`、`hub.ts`、`index.ts`、`store.ts` 和 `shared/types.ts`。这些改动尚未提交、未合入主分支，主分支没有个人档案。本页的代码块从该工作区摘出，标注的行号以它为准，合入前可能变化。

主分支里，言外对一个人的了解只有自填的母语、地区、各语言水平和关系 [[server/src/coordinator/context.ts:19-40]]。这够决定"译成什么语言、用不用敬语"，但不够决定"他说的「编码」是写代码还是给访谈资料编码""PR 是 pull request 还是公关"。个人档案补的就是这一块：言外记下每个人是做什么的、常用哪些词、这些词在他嘴里是什么意思，翻译时据此消歧，解释时据此选类比。

这个能力天然是跨会话的，也天然涉及隐私。词典是群里的公共约定，档案却是关于某一个人的推断。所以它的工程难点集中在三处：推断出来的东西什么时候可以当真；事实变了或者互相矛盾怎么办；一个人在 A 群里说的话，能不能影响 B 群里的翻译。

## 数据结构

```ts title="shared/types.ts:42-59（开发分支）"
export interface PersonaFact {
  id: string;
  kind: PersonaFactKind;            // role | domain | project | term | style
  /** in the owner's native language, e.g. 复旦社会计算方向研究生 / 说「编码」时指质性研究的 coding */
  text: string;
  /** 'self' = written by the owner; 'inferred' = proposed by 言外 from a conversation */
  source: 'self' | 'inferred';
  fromConvId?: string;
  evidenceMsgIds?: string[];
  /** inferred facts start as 'pending'; only the owner confirms or rejects */
  status: 'confirmed' | 'pending' | 'rejected';
  /** default 'self'; 'contacts' = other members may see it (and 言外 may cite it in explanations) */
  visibleTo: 'self' | 'contacts';
  createdAt: number;
  updatedAt: number;
}
```

档案挂在用户对象上，是一个事实列表，不属于任何会话。五种类别是身份与职业、专业领域、在做的事、常用术语、说话风格。

## 推断：什么时候做，看什么

### 触发

```ts title="server/src/coordinator/persona.ts:119-143（开发分支）"
const EVERY = 5;
const DEBOUNCE_MS = 8_000;
const counters = new Map<string, number>(); // convId|userId -> messages since the last inference
const timers = new Map<string, NodeJS.Timeout>();
const running = new Set<string>();

export function notePersonaActivity(m: Message) {
  if (!llmConfigured() || m.authorId === 'system') return;
  const conv = store.conversation(m.convId);
  if (!conv || (conv.settings.condition ?? 'B') !== 'B') return;
  const key = `${m.convId}|${m.authorId}`;
  const n = (counters.get(key) ?? 0) + 1;
  counters.set(key, n);
  if (n < EVERY) return;
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => { /* reset counter, inferPersona(convId, authorId) */ }, DEBOUNCE_MS));
}
```

- 每个人在每个会话里每发 5 条消息，安排一次推断；
- 推断延后 8 秒，期间又满足条件就重新计时，连发时只推断一次；
- 只在完整模式（条件 B）的会话里做；
- 计数器和定时器都在内存里，服务重启后归零。

### 输入和过滤

`inferPersona()` 只看**这个人自己**在**这一个会话**里最近 20 条消息，别人的消息不进入推断 [persona.ts:156-159]。提示词里同时列出他已有的所有事实，包括待确认和被否认的，要求模型不要重复、改写或提出与之矛盾的建议 [persona.ts:164-173]。调用用快模型、关推理、输出上限 800 [persona.ts:174]。

模型返回后，服务端逐条过滤 [persona.ts:175-185]：

- 每次最多取 3 条；
- 类别不在五种之内、文本为空或超过 120 字的丢掉；
- **必须引用证据**：每条事实要列出支持它的消息 id，而且这些 id 必须在这次给模型的 20 条之内，一条有效证据都没有的丢掉；
- 和已有事实、已删除的建议重复的丢掉（见下一节）；
- 通过的事实一律是 `source: 'inferred'`、`status: 'pending'`、`visibleTo: 'self'`。

新建议只推给本人 [persona.ts:191]，并记一条 `persona.fact_suggested` 事件。

### 去重

```ts title="server/src/coordinator/persona.ts:33-37, 71-85（开发分支）"
const normText = (s: string) =>
  s.toLowerCase().normalize('NFKC').replace(/[\s\p{P}\p{S}]+/gu, '');

export function isDuplicateFact(text: string, existing: Pick<PersonaFact, 'text'>[], tombstones: string[] = []): boolean {
  const t = normText(text);
  if (!t) return true;
  const terms = quotedTerms(text);
  return [...existing.map((f) => f.text), ...tombstones].some((o) => {
    const n = normText(o);
    if (!n) return false;
    if (n === t) return true;
    // two facts about the same quoted term (「编码」 / 「编码本」) are the same suggestion
    const ot = quotedTerms(o);
    if (terms.some((a) => ot.some((b) => a.includes(b) || b.includes(a)))) return true;
    if (Math.min(n.length, t.length) >= 4 && (n.includes(t) || t.includes(n))) return true;
    return similarity(n, t) >= 0.7;
  });
}
```

四条规则依次判断：归一后完全相同；引号里的术语互相包含；归一后较短的一方至少 4 个字且被另一方包含；字符二元组的 Dice 相似度不低于 0.7。和主分支词典只转小写相比，这里的归一化强得多（全半角、标点、空白都处理了），见 [词条变多之后](/engineering/glossary-scale#去重与大小写全半角归一)。

## 推断出来的事实为什么要本人确认

只有 `confirmed` 的事实进入提示词：

```ts title="server/src/coordinator/context.ts:31-38（开发分支）"
  // only facts the person confirmed feed the model; pending / rejected suggestions never do
  const facts = (u.persona ?? []).filter((f) => f.status === 'confirmed');
  return [
    // ...
    facts.length ? `  persona (what this person does and what their words mean; confirmed by them):` : '',
    ...facts.map((f) => `    - [${f.kind}] [${f.visibleTo === 'contacts' ? 'shareable' : 'private'}] ${f.text}`),
```

改状态、改内容、删除都只允许本人操作：接口比较请求里的 `userId` 和档案主人，不一致返回 403 [index.ts:92-105]。

如果不要求确认，模型的猜测会直接变成下一次调用里的"事实"。档案是跨会话、长期有效的，一次误判（例如把一句玩笑当成职业）会在这个人所有的群、所有的消息里持续起作用，而且没有人会察觉，因为档案不出现在别人的界面上。确认这一步把"推断"和"事实"分开：推断只是建议，事实由本人说了算。

### 规模变大后的问题

- **待确认的建议会堆积。** 建议没有过期时间。本人不处理，它们就一直是 `pending`，永远不起作用；而它们又会出现在下一次推断的"已知"列表里 [persona.ts:168-169]，阻止同类的新建议。时间一长，档案里可能堆着一批过时的待确认建议。
- **删除记录只增不减。** 本人删除一条推断出来的事实时，它的文本被记进这个人的删除记录，之后不再提出 [index.ts:157-159]：

  ```ts title="server/src/index.ts:157-159（开发分支）"
  u.persona = u.persona!.filter((x) => x !== f);
  // a deleted suggestion must not come back
  if (f.source === 'inferred') store.addPersonaTombstone(u.id, f.text);
  ```

  删除记录没有上限 [store.ts:101-105]，每次推断都要把每个候选和全部已有事实、全部删除记录逐一算相似度。几十条时无所谓，长期使用后这是一个随时间线性增长的开销。
- **推断成本随活跃度增长。** 每人每会话每 5 条消息一次快模型调用。一个人在多个活跃群里，推断次数按群数叠加，而每次只能看到一个群里的 20 条消息。

## 事实变了，或者互相矛盾

### 现在怎么做

没有专门的冲突处理。代码层面只有去重；提示词层面明确要求模型"不要提出与已知事实矛盾的建议" [persona.ts:168]。也就是说，矛盾是被**压下去**的，而不是被**解决**的。

### 规模变大后的症状

人的情况会变：换了课题、从硕士读到博士、从采购转去做销售。按现在的代码，这类变化很难进入档案，原因有两个：

1. **提示词禁止"矛盾建议"。** 新情况往往和旧事实矛盾，模型被要求不提。
2. **相似度去重会把更新当成重复。** 变化前后的两句话往往只差一两个字。用上面的 `normText` 和二元组 Dice 系数算：

| 已有事实 | 新情况 | 相似度 | 结果 |
|---|---|---|---|
| 复旦社会计算方向硕士生 | 复旦社会计算方向博士生 | 0.80 | 当作重复丢弃 |
| 在一家家居用品店做采购 | 在一家家居用品店做销售 | 0.80 | 当作重复丢弃 |
| 正在做小红书用户访谈的编码 | 正在做微博用户访谈的编码 | 0.70 | 当作重复丢弃 |

这三组都达到 0.7 的阈值。另一个方向也有问题：同一个引号术语的两种用法（例如「编码」在课题讨论里指 coding，在另一个场合指写代码）会被引号规则判成同一条建议，第二种用法记不进来。

事实只能由本人手动修改。如果本人没意识到档案过时了，言外会一直按旧身份翻译他的话。

### 跨会话的矛盾

档案属于人，不属于会话。一个人在课程群里是学生，在电商群里是卖家；在 A 群里「编码」指 coding，在 B 群里指写代码。档案里两条都可能被确认，模型在每个群里都同时看到两条，只能靠上下文猜哪条适用。

> [!warn] 尚未实现：更新建议与作用范围
> - **把"相似但不同"当成更新建议。** 候选和某条已确认事实相似度高但不相等时，不丢弃，而是提成"把 X 改成 Y？"，本人一键替换。
> - **事实带作用范围。** 默认全局；本人可以把某条限定在某几个会话里，推断出来的事实默认限定在来源会话 `fromConvId`。
> - **过期提醒。** 已确认事实带最后一次被证据支持的时间，长时间没有新证据时提醒本人核对，而不是自动删除。
> - **待确认建议过期。** 一段时间没处理的建议自动撤回，不再挡住新建议。

## 隐私边界

### 现在怎么做

有三道边界：

1. **别人在界面上看到什么。** 本人看到全部事实；别人只看到本人已确认、且设为 `contacts` 可见的事实 [hub.ts:10-13]：

   ```ts title="server/src/hub.ts:10-13（开发分支）"
   export function publicUser(u: User, viewerId?: string): User {
     if (viewerId && u.id === viewerId) return u;
     return { ...u, persona: (u.persona ?? []).filter((f) => f.status === 'confirmed' && f.visibleTo === 'contacts') };
   }
   ```

   新事实默认 `visibleTo: 'self'`。
2. **模型能引用什么。** 已确认的事实无论是否公开都进入提示词，但带 `[private]` 或 `[shareable]` 标签；公共立场要求私密事实"可以默默影响输出，但绝不能在给别人看的文字里引用、转述或透露" [prompts.ts:8-9]；渲染时可以给接收方写一句"已按对方的专业背景翻译"，只能点名可公开的事实 [prompts.ts:36-37]。
3. **推断能推什么。** 推断提示词禁止推断健康、宗教、政治、性取向、族裔、财务、家庭问题，以及本人没说过的位置信息 [prompts.ts:79]；事实只能来自本人自己的消息，并且要引用证据。

### 边界在哪里会漏

- **第 2、3 道都只靠提示词。** 服务端不检查模型输出里有没有出现私密事实的内容，也不检查推断结果是否属于敏感类别。模型不遵守时，没有任何代码能拦下来。
- **"默默影响"本身就是信息。** 一条私密事实决定了某个词的译法，接收方从译法里就能反推出这条事实。例如 kk 把"做质性研究"设成私密，但 B 群的成员看到「编码」被一致译成 coding of interview data，大致就能猜到。
- **跨会话流动。** 推断只看一个会话的消息，但结果是全局的。一个人在私聊里透露的信息，经他确认后，会影响他在所有群里的翻译。确认的时候，本人未必意识到这一点。
- **事件日志里有原文。** `persona.fact_suggested` 事件记录了事实文本 [persona.ts:193]，评估事件文件里因此会出现推断内容。
- **身份不校验。** 和主分支一样，原型以请求里的 `userId` 作为"我是谁"。查看档案时传入别人的 id 作为观看者 [index.ts:107-111]，就能看到对方的私密事实。这是整个原型的身份模型问题，不只是档案的问题。

> [!warn] 尚未实现
> - **输出侧的确定性检查。** 对展示给别人的文字（译文、解释、私下问答、误会提示）扫描私密事实里的关键词和引号术语，命中时去掉相关句子或改走不引用档案的重试。这是部分防线，挡不住改写过的转述。
> - **按会话授权。** 本人确认事实时同时选择"在哪些群里使用"，默认只在来源会话。
> - **敏感类别的服务端过滤。** 对推断结果做关键词和分类检查，不只靠提示词。
> - **事件日志只记事实 id 和类别**，不记文本。
> - **真正的身份认证。**

## 同一分支里的确定性核对

同一个工作区里还有 `keyfacts.ts`，做的是另一件事：价格、币种、数量、日期、贸易术语在翻译和改写之后必须不变。它的做法值得档案借鉴：**模型负责抽取和对齐，代码负责核对**。

```ts title="server/src/coordinator/keyfacts.ts:7-34（开发分支，节选）"
/** Full-width ASCII (０-９, ．, ，, ￥ ...) → half-width; ideographic space → space. */
export function toHalfWidth(s: string): string {
  return s.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ');
}

/**
 * All numbers in a text as canonical strings, in order of appearance (duplicates kept once).
 * "¥12.50" → "12.5", "1,000" / "１０００" → "1000", "1.2万" / "1만 2천"(→ "10000","2000") → "12000" / …, "15k" → "15000".
 */
export function extractNumbers(text: string): string[] { /* ... */ }
```

模型给出"这条消息里有哪些关键事实、在每份译文里对应哪几个字"，代码把数字归一（全半角、千分位、万和만和 k 这类倍数）后逐个比对，币种按别名表比对 [keyfacts.ts:81-97]；发送前检查里，改写比草稿多出或少掉的数字会被列为"新承诺"或"变了的关键事实" [keyfacts.ts:153-174]。

隐私检查可以用同样的结构：模型在输出时声明"这段解释用到了哪些档案事实"，代码核对这些事实是否都是可公开的，再对输出做关键词扫描兜底。语音整理也可以复用数字比对，整理后丢了数字就提醒说话人，见 [语音链路的延迟与准确率](/engineering/voice-latency#还没做的)。

## 设计取舍

- **推断要确认，而不是直接生效。** 用"大部分建议可能没人处理"换"档案里的每一条都是本人认可的"。档案跨会话、长期生效，错一条的代价比少一条大得多。
- **只看本人的消息。** 推断不使用别人对他的描述，避免"别人怎么说你"变成"言外认为你是"。代价是能推断的东西少，而且只能看到他说出来的部分。
- **私密事实也进提示词。** 不进提示词就失去了消歧的作用，这是这个能力存在的意义；代价是隐私保护落在提示词和事后检查上，而不是数据隔离上。另一种做法是只在来源会话里使用私密事实，牺牲一部分跨群的效果，换一条由代码保证的边界。
- **去重偏严。** 0.7 的相似度阈值有效地压住了换个说法的重复建议，代价是更新类的变化也被压住了。在加上"更新建议"之前，这个阈值偏向"少打扰"。
