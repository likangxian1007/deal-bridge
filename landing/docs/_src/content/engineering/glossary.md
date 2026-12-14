---
title: 群词典
desc: 每个会话一份共享词典：AI 在渲染时自动收录梗和术语，成员可增删改；人改过的条目锁定，AI 只能提建议；带版本号、历史和回滚。
group: 言外协调者
order: 90
---

群词典对应设计文档里的 F6。一个小组聊久了，会长出自己的黑话：课题缩写、群内梗、某个人的口头禅。词典把这些说法和它们在各成员语言里的意思记下来，之后言外渲染、检查、解释时都按词典来，保证同一个词在不同人眼里始终是同一个意思。

词典有两个作者：言外在渲染消息时自动收录，成员可以手动增删改。两者冲突时人说了算。

## 数据结构

词典挂在会话对象上，`Conversation.glossary` 是一个 `GlossaryEntry` 数组 [[shared/types.ts:204]]。每个条目的字段见 [[shared/types.ts:161-179]]：

| 字段 | 含义 |
|---|---|
| `term` / `lang` / `kind` | 词条本身、它所属的语言、类别（与标注的六类相同） |
| `meanings` | 语言代码到释义，例如 `{ zh: "...", ko: "..." }` |
| `note` | 用法备注 |
| `source` | `ai` 或 `member`，最后一次由谁写入 |
| `lockedBy` | 编辑过它的成员 id；有值即为人工锁定 |
| `suggestion` | 锁定条目上 AI 的待确认建议 |
| `version` / `history` | 当前版本号和每个版本的快照 [[shared/types.ts:152-159]] |
| `fromMessageId` | AI 收录时的来源消息 |
| `removed` | 软删除标记 |

所有修改都通过 `broadcastConversation()` 把整个会话对象（含词典）推给每位成员 [[server/src/hub.ts:59-61]]，客户端用它整体替换本地副本。

## AI 自动收录

个性化渲染的提示词要求模型顺带输出 `glossary_candidates`：新消息里值得收录的梗、术语和群内说法，跳过词典里已有的和普通词，每条给出所有成员语言的释义，通常 0 到 2 条 [[server/src/coordinator/prompts.ts:32]]。

渲染结果回来后，若会话设置 `autoCollectGlossary` 打开，`applyRender()` 先处理候选再处理标注，这样标注可以链接到刚收录的条目 [[server/src/coordinator/index.ts:171-173]]。处理逻辑在 `collectGlossary()`：

```code server/src/coordinator/index.ts:242-255
```

- **上限**：每条消息最多看前 4 个候选 [[server/src/coordinator/index.ts:244]]；词条为空或超过 40 个字符的跳过 [[server/src/coordinator/index.ts:246]]。
- **查重**：按词条忽略大小写匹配，包括已删除的条目 [[server/src/coordinator/index.ts:247]]。
- **不复活**：匹配到已被成员删除的条目，直接跳过 [[server/src/coordinator/index.ts:250]]。
- **不覆盖**：匹配到人工锁定的条目，且它还没有待确认建议时，把候选写成 `suggestion` [[server/src/coordinator/index.ts:251-253]]；已有建议则保留旧的。匹配到未锁定的 AI 条目，同样不改。
- **新建**：没有匹配时建一个 `source: 'ai'`、版本 1 的条目，历史里记下第一版，`createdBy` 和 `editedBy` 都是 `ai` [[server/src/coordinator/index.ts:256-273]]，并记 `glossary.auto_added` 埋点 [[server/src/coordinator/index.ts:274]]。

本条消息新收录的词条名会写进 `Message.collected` [[server/src/coordinator/index.ts:173]] [[shared/types.ts:146-147]]，客户端可以据此在消息旁显示「新收录 N 条」并提供撤销（撤销即调用下文的删除接口）。

> [!note] 只在完整渲染路径上收录
> 自动收录发生在 `applyRender()` 里，只有条件 B 的完整渲染会走到。对照条件 A、B' 的基线渲染和失败时的兜底直译都不收录。

## 成员编辑与锁定

成员操作都在 `/api/conversations/:id/glossary` 下 [[server/src/index.ts:191-295]]。其中新增、编辑、回滚三个接口会把 `lockedBy` 设为操作者，从此 AI 只能对这个条目提建议。

**新增** `POST .../glossary` [[server/src/index.ts:202-231]]：

- 同名条目存在且未删除时返回 409 `exists`，并带回当前条目 `current`，客户端可以转成编辑 [[server/src/index.ts:207-208]]。
- 同名条目已被删除时，用新条目替换它 [[server/src/index.ts:225]]。旧条目的历史随之丢弃。
- 新条目 `source: 'member'`、`lockedBy: userId`、版本 1 [[server/src/index.ts:217-220]]。

**编辑** `PATCH .../glossary/:gid` [[server/src/index.ts:233-253]]：

```code server/src/index.ts:237-248
```

- 请求带 `baseVersion` 且与当前版本不一致时返回 409 `version conflict`，同时带回最新条目，由后来者合并后重试 [[server/src/index.ts:238]]。不带 `baseVersion` 则不做检查，后写覆盖先写。
- `meanings` 按语言合并，只改传入的语言 [[server/src/index.ts:240]]。
- 版本号加一，`lockedBy` 改为本次编辑者，`source` 改为 `member`，**清空 `suggestion`** [[server/src/index.ts:243-246]]，并把新版本追加进历史 [[server/src/index.ts:248]]。

服务端没有单独的「采纳建议」或「忽略建议」接口。采纳就是客户端把 `suggestion.meanings` 作为编辑内容 PATCH 回来；任何一次编辑都会顺带清掉建议。

**回滚** `POST .../glossary/:gid/revert`，请求体带目标 `version` [[server/src/index.ts:255-273]]。在历史里找不到该版本返回 404 [[server/src/index.ts:260-261]]。找到后把 `term`、`meanings`、`note` 恢复成那一版，然后**生成一个新版本**并追加到历史 [[server/src/index.ts:262-268]]，记 `glossary.reverted` 埋点。回滚不会抹掉中间的历史，回滚本身也可以再回滚。

> [!warn] 回滚的边界
> 回滚不检查 `baseVersion`，不恢复 `kind`，也不清空 `suggestion`。演示数据里预置的 `SNA` 条目 `history` 为空 [[server/src/seed.ts:84]]，在它被编辑之前无法回滚。

## 软删除与恢复

**删除** `DELETE .../glossary/:gid` 只把 `removed` 设为 `true`，不删数据，也不改版本号 [[server/src/index.ts:275-285]]。操作者 id 从查询参数 `userId` 读取，记一条 `op: 'remove'` 的 `glossary.edited` 埋点 [[server/src/index.ts:283]]。

已删除的条目在三个地方被排除：

- 不进入提示词 [[server/src/coordinator/context.ts:53]]；
- 渲染标注不会链接到它 [[server/src/coordinator/index.ts:192]]；
- AI 不会把同名候选重新收录回来 [[server/src/coordinator/index.ts:250]]。

第三点是软删除存在的主要理由：如果真删掉，下一条提到这个词的消息就会让 AI 把它再收录一遍，成员的删除等于白做。

**恢复** `POST .../glossary/:gid/restore` 把 `removed` 设回 `false` [[server/src/index.ts:287-295]]。恢复不改版本号，也不记埋点。

## 词典如何进入提示词

`glossaryBlock()` 把未删除的条目格式化成一行一条的文本 [[server/src/coordinator/context.ts:52-63]]：

```code server/src/coordinator/context.ts:52-63
```

每行形如 `- "SNA" [term, member-locked: MUST follow] zh: 社会网络分析 | ko: ...`。人工锁定的条目带 `member-locked: MUST follow` 标记，与公共立场提示里的「遵循群词典，成员锁定的条目具有约束力」相呼应 [[server/src/coordinator/prompts.ts:11]]。

这段文本放在 `memoryBlock()` 的「Group glossary (agreed meanings; follow them)」一节 [[server/src/coordinator/context.ts:92-93]]。个性化渲染、发送前检查、误会检测、私下问答 [[server/src/coordinator/index.ts:119]] [[server/src/coordinator/index.ts:535]] [[server/src/coordinator/index.ts:397]] [[server/src/coordinator/index.ts:485]] 和语音整理 [[server/src/voice/index.ts:69]] 都调用 `memoryBlock()`，因此词典对言外的所有能力同时生效。

渲染时模型可以在标注上填 `glossary_term`，服务端按名字找到未删除的条目，写入标注的 `glossaryId` [[server/src/coordinator/index.ts:191-192]] [[server/src/coordinator/index.ts:209]]，客户端可以从标注跳到词条。

## 设计取舍

- **人优先于 AI。** 锁定后 AI 只能写 `suggestion`，并且同一时间只保留一条建议。群体的共识由群体定义，AI 的新理解需要有人点头。代价是锁定条目的释义可能落后于用法的变化。
- **乐观并发。** 用版本号比较代替加锁，冲突时把最新内容带回去让后来者合并，对小群足够。`baseVersion` 是可选的，客户端不传就退化为后写覆盖。
- **整体广播。** 每次修改推送整个会话对象，实现简单，客户端不需要做增量合并。词典很大时会有冗余流量。
- **没有权限控制。** 原型以请求里的 `userId` 为准，也不校验调用者是否为会话成员。任何成员都能改、删、回滚任何条目，这与设计文档「所有成员可改」一致，但也意味着无法防止冒名。
