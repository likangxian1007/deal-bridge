---
title: 个性化渲染
desc: 每条消息为每个接收方各生成一份译文：先由快模型给出无标注的首译，再由主模型给出带语域和分级标注的完整版本，失败时降级为直译。
group: 言外协调者
order: 50
---

个性化渲染是言外最核心的能力。一条消息发出后，群里每个母语与原文不同的成员都会收到一份只属于自己的译文：语言是他的母语，语域按他和发送者的关系选（比如对前辈用韩语敬语），难懂的地方原地标注，解释深浅按他对原文语言的水平定。发送者能预览每个人看到的版本，并看到"为什么用了敬语"之类的说明。

用户看到的过程是：消息发出后，接收方先看到一个占位，一两秒后出现一版没有标注的译文，再过一会儿被替换成带语域和标注的完整版本。整个过程由 `server/src/coordinator/index.ts` 里的 `renderMessage` 驱动 [[server/src/coordinator/index.ts:79-164]]。

## 整体流程

```flow
{
  "title": "一条消息的渲染",
  "cols": 5,
  "nodes": [
    {"id": "send", "label": "发送", "sub": "WS send 帧", "col": 1, "row": 1},
    {"id": "entry", "label": "渲染入口", "sub": "renderMessage", "col": 2, "row": 1},
    {"id": "quick", "label": "快速首译", "sub": "quickRender", "col": 3, "row": 1},
    {"id": "full", "label": "完整渲染", "sub": "主模型 JSON", "col": 3, "row": 2},
    {"id": "apply", "label": "写入结果", "sub": "applyRender", "col": 4, "row": 2},
    {"id": "gloss", "label": "词典收录", "sub": "最多 4 条候选", "col": 5, "row": 2},
    {"id": "fallback", "label": "降级直译", "sub": "fallbackRender", "col": 4, "row": 3},
    {"id": "hub", "label": "推送", "sub": "按观看者过滤", "col": 5, "row": 1},
    {"id": "hooks", "label": "后续钩子", "sub": "afterRender", "col": 5, "row": 3}
  ],
  "edges": [
    {"from": "send", "to": "entry", "label": "onMessage"},
    {"from": "entry", "to": "hub", "label": "pending"},
    {"from": "entry", "to": "quick", "label": "并行"},
    {"from": "entry", "to": "full", "label": "并行"},
    {"from": "quick", "to": "hub", "label": "refining"},
    {"from": "full", "to": "apply", "label": "成功"},
    {"from": "apply", "to": "gloss", "label": "候选"},
    {"from": "apply", "to": "hub", "label": "done"},
    {"from": "full", "to": "fallback", "label": "失败"},
    {"from": "fallback", "to": "hub", "label": "fallback"},
    {"from": "hub", "to": "hooks", "label": "随后"}
  ],
  "steps": [
    {"nodes": ["send", "entry"], "edges": [0], "text": "服务端写入消息后调用 onMessage，渲染与误会检测、滚动摘要三件事同时启动。"},
    {"nodes": ["entry", "hub"], "edges": [1], "text": "先本地猜原文语言，给每个接收方建好 same-lang 或 pending 的空位并立即推送。"},
    {"nodes": ["entry", "quick", "full"], "edges": [2, 3], "text": "先发出完整渲染请求（主模型、全部记忆），同时用快模型做一次只看最近 6 条的首译。"},
    {"nodes": ["quick", "hub"], "edges": [4], "text": "首译通常先到，填进仍是 pending 的空位，标记 refining 后推送。"},
    {"nodes": ["full", "apply", "gloss"], "edges": [5, 6], "text": "完整结果到达后先收录词典候选，再逐个接收方定位标注锚点。"},
    {"nodes": ["apply", "hub"], "edges": [7], "text": "每个接收方的 Rendering 被整体替换为带语域和标注的 done 版本，并记一条 render.shown 事件。"},
    {"nodes": ["full", "fallback", "hub"], "edges": [8, 9], "text": "完整渲染失败时，已有首译的保留并标 fallback，其余接收方改用快模型直译。"},
    {"nodes": ["hub", "hooks"], "edges": [10], "text": "推送完成后执行 afterRender 钩子，目前用于给语音消息合成各接收方的母语语音。"}
  ]
}
```

## 第一步：确定谁需要翻译

`renderMessage` 一开始先用 `guessLang` 按字符区段猜原文语言，写入 `original.lang`（已有值时不覆盖）[[server/src/coordinator/index.ts:84-85]]。然后给每个非作者成员建一个空位：母语等于猜测语言的标为 `same-lang`，其余标为 `pending`，立刻推送一次 [[server/src/coordinator/index.ts:87-95]]。

```code server/src/coordinator/index.ts:87-95
```

真正的翻译目标由 `targetsFor` 决定：排除作者本人和母语等于原文语言的成员 [[server/src/coordinator/index.ts:75-77]]。如果没有目标（比如中文群里发中文），直接跑后续钩子然后返回 [[server/src/coordinator/index.ts:97-101]]。

接着检查实验条件：不是 `B` 的会话走 `baselineRender`，不做本页后面的任何事，详见 [实验条件 A/B/B'](/engineering/experiment) [[server/src/coordinator/index.ts:103-109]]。

## 第二步：拼提示词

用户提示词由几部分组成 [[server/src/coordinator/index.ts:111-135]]：

- 完整的会话记忆 `memoryBlock(conv, { upToId: m.id })`，只包含这条消息之前的内容（见 [会话记忆](/engineering/memory)）。
- 要渲染的新消息；语音消息附一句"这是口语、自动整理过，保持口语语气"；有发送者附注时一并附上。
- 发送者是谁、母语是什么，要求 `register_note` 用发送者的母语写。
- 每个接收方一行：译成什么语言、与发送者的关系、这个人的**标注策略**（按他对原文语言的水平分级，由 `explainPolicy` 生成）。
- 群成员用到的全部语言，用于生成词典候选的多语释义。

系统提示词 `RENDER_SYSTEM` 规定了输出格式和规则：译文要用上下文消解指代、梗和反讽；按关系选语域；只在语域选择出乎发送者预料时写 `register_note`；标注的 `anchor` 必须是译文中的原样子串；言外之意和语气类标注必须给出至少一种备选解读；通常 0 到 3 条标注 [[server/src/coordinator/prompts.ts:13-35]]。

## 第三步：两段式，快译与完整渲染并行

完整渲染带推理、要生成标注，往往需要好几秒。为了不让接收方对着空白等，代码同时发出两个请求 [[server/src/coordinator/index.ts:137-150]]：

```code server/src/coordinator/index.ts:137-150
```

- **完整渲染**先发出：主模型，推理强度取 `RENDER_EFFORT`（默认 `low`）[[server/src/config.ts:35]]，`max_tokens` 6000。
- **快速首译** `quickRender`：快模型、关闭推理、`max_tokens` 1200，上下文只有最近 6 条原文，不带档案和词典，只返回"接收方 id → 译文"的映射 [[server/src/coordinator/index.ts:283-298]]。它的提示词仍要求按关系选语域、按意思翻梗，所以首译不是逐字直译。

两者的竞争用一个 `fullDone` 标志处理：首译回来时，如果完整渲染已经结束就丢弃；否则只填充那些**仍是 `pending`** 的空位，标为 `done` 且 `refining: true` [[server/src/coordinator/index.ts:142-147]]。首译失败被静默忽略。

## 第四步：applyRender 写入完整结果

完整结果到达后，`applyRender` 按以下顺序处理 [[server/src/coordinator/index.ts:166-240]]：

1. **修正语言**：用模型返回的 `source_lang`（取前两个字母）覆盖本地猜测，`langs` 记下消息里用到的所有语言 [[server/src/coordinator/index.ts:167-169]]。
2. **先收录词典**，这样同一批标注可以链接到刚收录的词条 [[server/src/coordinator/index.ts:171-173]]。只在会话开启 `autoCollectGlossary` 时进行，见下一节。
3. **逐个接收方生成 Rendering**：
   - 如果模型判断的原文语言恰好是这个人的母语（本地猜错了），改为 `same-lang` [[server/src/coordinator/index.ts:179-182]]。
   - 模型漏掉了这个人的译文时，标为 `error` [[server/src/coordinator/index.ts:183-186]]。注意这里是在原空位上展开修改，已有的首译文本和 `refining` 标志都会保留在对象里，只是状态变成了错误。
   - 否则把每条标注规范化：用 `locate` 找到锚点在译文中的位置；`glossary_term` 不区分大小写地匹配到未删除的词条，写入 `glossaryId`；`kind` 不在六类之内时做映射（`idiom` 归为文化，`implied` 归为言外之意，其余未知值归为文化），把握程度不认识时按中等处理 [[server/src/coordinator/index.ts:24-27]]；可见性一律为 `self` [[server/src/coordinator/index.ts:187-212]]。
   - 整体替换这个人的 Rendering，`refining` 标志随之消失，并记录 `modelVersion` [[server/src/coordinator/index.ts:213-222]]。
4. **记评估事件** `render.shown`，带上原文、译文、语域、标注数量和种类 [[server/src/coordinator/index.ts:223-237]]。

### locate：把锚点放回译文

```code server/src/coordinator/index.ts:68-73
```

先精确查找，找不到再忽略大小写查找。找到时用译文里的原样片段替换模型给的锚点（修正大小写差异）；找不到时保留模型的锚点，`start` / `end` 记为 -1，由前端决定如何展示这条无法定位的标注。只取第一次出现的位置，如果锚点在译文里出现多次，标注总是落在第一处。

## 词典候选收录

模型在渲染时顺带给出 `glossary_candidates`：新出现的梗、术语、群内特有说法，每条带各成员语言的释义 [[server/src/coordinator/prompts.ts:32]]。`collectGlossary` 的处理规则 [[server/src/coordinator/index.ts:242-281]]：

- 每条消息最多处理前 4 个候选，词条长度超过 40 个字符的跳过 [[server/src/coordinator/index.ts:244-246]]。
- 同名词条（不区分大小写）已存在时不新建：成员删过的不复活；成员锁定的、且当前没有待处理建议的，把这次的释义放进 `suggestion` 等成员确认；其他情况直接跳过 [[server/src/coordinator/index.ts:247-255]]。
- 新词条以 `source: 'ai'`、版本 1 写入，`history` 里有一条初始快照，`fromMessageId` 指向这条消息，并记一条 `glossary.auto_added` 事件 [[server/src/coordinator/index.ts:256-274]]。
- 有新增时保存会话并推送给全体成员 [[server/src/coordinator/index.ts:276-279]]；新增的词条名写入 `Message.collected`，前端据此提示"新收录 N 条"。

成员如何编辑、锁定和回滚词条见 [群词典](/engineering/glossary)。

## 标注示例

演示数据里，지민（前辈）在私聊里对 kk 说："kk씨, 오늘 발표 진짜 잘했어요! 언제 밥 한번 먹어요 ㅎㅎ"。kk 的韩语是入门水平，按策略会标注文化和语气，并给出读音。下面是按提示词格式构造的示意，实际内容以模型输出为准：

```render
{"who": "지민 → kk", "text": "kk，今天的发表真的很棒！改天一起吃个饭吧 嘿嘿", "marks": [
  {"anchor": "改天一起吃个饭吧", "kind": "subtext", "title": "韩式寒暄：改天吃饭", "short": "常用作友好的客套话，不一定是具体邀约；想真约可以接一句问时间"},
  {"anchor": "嘿嘿", "kind": "tone", "title": "ㅎㅎ 的语气", "short": "轻松的笑，表示友好，没有调侃意味"}
]}
```

kk 如果还拿不准"改天吃饭"是不是真的约，可以对这条消息[私下问言外](/engineering/ask)；冒烟测试脚本里正好有这个问题 [[server/scripts/smoke.ts:56]]。

## 失败与降级

完整渲染抛错（网络错误、超时、两次都解析不出 JSON）时进入降级分支 [[server/src/coordinator/index.ts:155-161]]：

```code server/src/coordinator/index.ts:151-163
```

- 已经拿到首译的接收方：保留首译文本，`refining` 改为 `false`，`fallback` 改为 `true`。
- 其余接收方：调用 `fallbackRender`，用快模型做一次不带任何上下文的直译，成功时 `fallback: true`；直译也失败时标为 `error`，错误信息用完整渲染的那个 [[server/src/coordinator/index.ts:347-366]]。

`fallback` 标志对应 [设计文档 §11](/design/design#11-失败与降级) 里"先显示通用直译并标'上下文翻译未完成'"。降级的译文没有标注、没有语域说明，也不记 `render.shown` 事件。

> [!warn] 尚未实现：自动重试
> 设计文档要求降级后"后台重试"，`fallbackRender` 的注释也写了 retry later，但代码里没有任何定时重试。降级或出错的消息只能由用户手动重试。另外 `guessLang` 总会返回一个语言（兜底为英语）[[server/src/coordinator/lang.ts:26]]，设计里"语言识别不出时提示无法确定语言"的分支也没有实现。

## 后续钩子

无论走哪条分支，渲染结束、推送之后都会调用 `afterRender`，逐个执行注册的钩子，钩子的异常只记日志 [[server/src/coordinator/index.ts:368-372]]。钩子通过 `onRendered` 注册 [[server/src/coordinator/index.ts:29-34]]，目前唯一的使用者是语音模块：语音消息渲染完成后为每个接收方合成母语语音 [[server/src/voice/index.ts:149]]。合成用的是 `done` 状态的译文，`same-lang` 的接收方用原文 [[server/src/voice/index.ts:127]]。所以带 `fallback` 的降级译文也会被合成成语音。详见 [语音](/engineering/voice)。

## 重试与编辑后重新渲染

- **手动重试**：`POST /api/messages/:id/retry` 直接再调一次 `renderMessage` [[server/src/index.ts:313-318]]。这是一次完整的重来：所有接收方的空位重新置为 `pending`，已有的译文在新结果到达前会被占位覆盖。因为上下文按 `upToId` 截止，重试时模型看到的仍是这条消息发出时之前的对话。
- **编辑**：作者编辑消息后，旧原文进入 `versions`，`renderings` 清空，然后重新渲染 [[server/src/index.ts:320-333]]。新的 `original` 对象不带 `lang`，会重新识别语言。
- **演示数据**：首次启动时，种子消息按顺序逐条渲染，每条都等上一条完成，这样后面的消息能看到前面的上下文 [[server/src/index.ts:35-41]]。

## 设计取舍

**一次调用渲染所有接收方。** 一个四人群里一条消息只调用一次主模型，而不是每个接收方一次。好处是成本低，模型对同一句话的理解在不同接收方之间一致；代价是输出很长（所以 `max_tokens` 给到 6000），任何一个接收方出问题都会拖累整次调用，失败时所有人一起降级。

**快译和完整版并行而不是串行。** 两个请求同时发出，首译只是用来填补等待。代价是每条消息多花一次快模型调用，而且首译和完整版可能措辞不同，用户会看到译文"跳一下"。`refining` 标志让前端可以把这种变化表现为"正在完善"而不是"内容被改了"。

**锚点用子串而不是下标。** 让模型数字符位置很不可靠，所以要求模型复制原样子串，由服务端定位。代价是锚点出现多次时只能落在第一处，模型改写了锚点文字时会定位失败。
