---
title: 实验条件 A/B/B'
desc: 会话设置里的 condition 字段把同一套聊天系统切换成普通机翻、言外完整版或同模型无上下文版，用于评估方案里的组内对照实验。
group: 实时与存储
order: 125
---

评估方案要回答两个问题：言外比普通翻译工具好吗？如果好，是因为大模型本身强，还是因为上下文、档案和协调设计有用？为此需要三种条件在**同一个聊天界面**里运行，参与者只知道是"系统 1 / 系统 2"（[评估方案 §2.1](/design/evaluation#21-三种条件)）。

实现方式是给每个会话一个 `condition` 字段，服务端在几个关键位置按它分流。参与者看到的界面外观不变，只是背后的渲染方式和可用功能不同。

## 三种条件

`Condition` 类型的注释直接引用了评估方案的定义 [[shared/types.ts:181-187]]：

```code shared/types.ts:181-196
```

| 条件 | 渲染方式 | 言外的其他能力 |
|---|---|---|
| `A` 普通机翻 | 配置了 DeepL 时用 DeepL；否则快模型按"逐句直译"的提示词翻译 | 全部关闭 |
| `B` 言外完整版 | 两段式个性化渲染（见 [个性化渲染](/engineering/rendering)） | 全部开启 |
| `B'` 同模型无上下文 | 快模型按"自然准确地翻译"的提示词翻译单条消息 | 全部关闭 |

## 设置条件

- **创建会话时**：请求体的 `condition` 写入设置，没给时默认 `B`；`taskId` 也在这里写入，供评估时区分任务 [[server/src/index.ts:118]]。
- **之后修改**：`PATCH /api/conversations/:id` 把请求体里的 `settings` 合并进现有设置 [[server/src/index.ts:129]]，可以随时切换条件。
- **读取时的默认值**：所有读取处都写成 `condition ?? 'B'`，旧数据没有这个字段时按完整版处理 [[server/src/coordinator/index.ts:103]] [[server/src/index.ts:147]] [[server/src/store.ts:111]]。
- 演示数据的两个会话都是 `B` [[server/src/seed.ts:62]]。

> [!warn] 没有取值校验
> 创建和修改接口都不检查 `condition` 是否为三个合法值之一。渲染只判断"是不是 `B`"，所以填错的值（比如 `C`）会被当作非 `B` 条件，并且因为不等于 `A`，实际按 `B'` 的方式翻译。研究者配置会话时需要自己保证取值正确。

## 渲染分流：baselineRender

`renderMessage` 在确定翻译目标之后、拼提示词之前检查条件，非 `B` 直接交给 `baselineRender`，完成后推送、执行后续钩子并返回 [[server/src/coordinator/index.ts:103-109]]。也就是说，同语言成员的 `same-lang` 标记在三种条件下行为一致，但快速首译、完整渲染、词典收录、语域说明都只在 `B` 下发生。

```code server/src/coordinator/index.ts:300-332
```

要点：

- 每个接收方单独调用一次，并发执行。输入只有这条消息的原文，**没有历史、没有档案、没有关系、没有词典**。
- `A` 的提示词要求"像普通机器翻译引擎一样逐句、字面地翻译，不加解释" [[server/src/coordinator/index.ts:311]]；`B'` 的提示词要求"自然准确地翻译这条聊天消息" [[server/src/coordinator/index.ts:312]]。两者都用快模型、关闭推理、`max_tokens` 800。
- 结果的 `annotations` 为空数组，`modelVersion` 记为 `deepl` 或快模型名 [[server/src/coordinator/index.ts:318]]，评估时可以据此核对每条译文的来源。
- 同样记录 `render.shown` 事件，标注数为 0 [[server/src/coordinator/index.ts:319-325]]，使三种条件的事件日志可以用同一套脚本统计。
- 失败时直接标为 `error`，**没有**降级直译 [[server/src/coordinator/index.ts:326-328]]。

## DeepL

条件 `A` 在配置了 `DEEPL_API_KEY` 时调用 DeepL 的 `/v2/translate` 接口 [[server/src/config.ts:32-33]] [[server/src/coordinator/index.ts:334-345]]：

```code server/src/coordinator/index.ts:334-345
```

- 目标语言代码：`en` 映射为 `EN-US`，`zh` 为 `ZH`，`pt` 为 `PT-BR`，其余直接转大写（`ko` → `KO`，`ja` → `JA`）。
- 密钥以 `:fx` 结尾时用免费版域名 `api-free.deepl.com`，否则用付费版 `api.deepl.com`。这是 DeepL 区分两种账户的惯例。
- 不传源语言，由 DeepL 自动识别。
- HTTP 非 2xx 时抛出 `DeepL HTTP <状态码>`，该接收方的译文标为 `error`。DeepL 失败时不会退回到大模型。

没有配置 DeepL 时，`A` 用快模型模拟逐句机翻。这样的对照条件比真正的商用机翻更"聪明"，评估报告里需要如实说明用的是哪一种。

## 功能门控

### 发送前检查与私下问答：403

两个 REST 接口用同一个判断函数 `fullFeatures`，非 `B` 条件返回 403 和 `disabled in this experiment condition` [[server/src/index.ts:146-164]]：

```code server/src/index.ts:147-152
```

前端收到 403 后应隐藏对应入口。由于门控在服务端，即使前端没做好，参与者在对照条件下也无法真正用到这些功能。

### 误会检测：静默跳过

误会检测在函数开头检查条件，非 `B` 直接返回，不调用模型，也不产生任何提示 [[server/src/coordinator/index.ts:388-389]]。这一点对评估很关键：评估方案把"误会次数"和"误会被发现的轮次"作为主要指标，对照条件下系统不能替参与者发现误会，误会只能由参与者自己察觉。

### 词典自动收录

自动收录发生在 `applyRender` 里，而对照条件根本不会走到那里，所以 `A` 和 `B'` 不会自动收录任何词条。

## 门控之外的部分

以下行为**不**区分条件，评估时需要注意：

- **滚动摘要**照常运行 [[server/src/coordinator/index.ts:562-568]]。对照条件的渲染不读取记忆，摘要调用是浪费，但不影响实验结果。
- **群词典的 REST 接口**（增删改、回滚）不检查条件。需要由前端在对照条件下隐藏词典入口。
- **语音整理** `POST /api/voice/polish` 不检查条件，并且会读取完整会话记忆 [[server/src/voice/index.ts:63-80]]。评估方案规定条件 `A` 的语音"不去口癖、不保留音色"，这需要前端在对照条件下不调用整理接口。
- **语音合成钩子**在对照条件下同样执行 [[server/src/coordinator/index.ts:107]]。语音服务开着时，对照条件的语音消息也会为每个接收方合成译音。主分支的语音服务不做音色克隆 [[server/src/voice/providers/sidecar.ts:37]]，但会按说话人的语速和情绪调整合成参数，和评估方案的"标准 TTS"并不完全一样；如果之后接入支持克隆的提供方，对照条件也会用发送者音色合成。
- **标注分享接口**不检查条件，但对照条件下没有标注可分享。

> [!warn] B' 不一定是"同一个模型"
> 评估方案要求 `B'` 使用与 `B` 相同的大模型。实现中 `B` 的完整渲染用主模型 `LLM_MODEL`，而 `B'` 用快模型 `LLM_FAST_MODEL`。两者只在没有单独配置快模型时相同 [[server/src/config.ts:21-23]]。另外 `B` 的完整渲染开启了推理（`RENDER_EFFORT` 默认 `low`），`B'` 关闭推理。做消融实验时应让 `LLM_FAST_MODEL` 留空，并在报告里说明推理强度的差别。

## 评估事件与条件

所有评估事件经 `logEvent` 写入 `data/events.jsonl`，写入时从会话设置里读取**当时的** `condition` 和 `taskId` 附在事件上，并把用户 id 转成 `P-` 加 8 位 SHA-1 前缀的匿名编号 [[server/src/store.ts:102-116]]：

```code server/src/store.ts:105-116
```

因为条件是在写事件时读取的，中途切换会话条件后，之前的事件仍保留旧条件，之后的事件带新条件。

> [!warn] CSV 导出不含条件
> `GET /api/events?format=csv` 只导出 `at, name, userId, convId, messageId, data` 六列 [[server/src/index.ts:345-352]]，不包含 `condition`、`taskId`、`anonUserId`，而且 `userId` 是原始 id 而非匿名编号。按条件分析时应使用 JSON 格式导出（不带 `format` 参数），或在 CSV 里通过 `convId` 关联会话设置。

条件值也随会话对象推送给客户端。如果要做到评估方案要求的"参与者不知道哪个是我们的产品"，前端不能在界面上显示条件名。

## 设计取舍

**按会话切换，而不是部署多套系统。** 同一个服务、同一个界面、同一份事件日志，组内设计里的两轮只需要建两个不同条件的会话。代价是门控点分散在渲染、误会检测和两个 REST 接口里，新增言外能力时必须记得加上条件判断，否则对照条件会"漏出"完整版功能。上面"门控之外的部分"列出的几处，就是目前依赖前端配合的地方。

**对照条件尽量简单。** `baselineRender` 不做降级、不做首译、不读记忆，代码路径与完整版几乎不共享。这让对照条件的行为容易解释，也避免完整版的改动意外影响对照组。
