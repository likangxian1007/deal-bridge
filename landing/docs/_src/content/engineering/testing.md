---
title: 测试
desc: 项目的三道检查：不依赖模型的单元测试、tsc 类型检查、对着运行中服务器跑真实模型的端到端冒烟脚本，以及各自覆盖和没覆盖的范围。
group: 参考
order: 190
---

言外的核心输出来自大模型，没法用固定断言判断"译得好不好"，所以测试分成两类：一类是确定性的纯函数，用单元测试锁住；另一类是整条链路，用冒烟脚本对着真实模型跑一遍，由人看输出。再加上 TypeScript 类型检查，一共三道。

译文和提示的质量评估不在这一页，见 [评估方案](/design/evaluation)。

## 命令一览

根目录的 `package.json` 用 npm workspaces 把命令转发给 `server` 包 [[package.json:14-20]]，真正的定义在 `server/package.json` [[server/package.json:6-12]]。

| 命令 | 实际执行 | 需要模型 | 需要运行中的服务器 |
|---|---|---|---|
| `npm test` | `tsx --test test/*.test.ts` | 否 | 否 |
| `npm run typecheck` | `tsc --noEmit` | 否 | 否 |
| `npm run smoke` | `tsx scripts/smoke.ts` | 是 | 是，且要有演示数据 |

`npm run dev` 和 `npm start` 也在同一处定义，见 [本地运行](/start/quickstart)。

## 单元测试

单元测试用 Node 自带的 `node:test` 和 `node:assert/strict`，不引入测试框架；`tsx --test` 负责直接运行 TypeScript 文件 [[server/test/unit.test.ts:1-5]]。全部用例在一个文件里，目前三个，几乎瞬间跑完，也不会发任何网络请求。

### guessLang：按文字系统猜语言

```code server/test/unit.test.ts:7-12
```

`guessLang` 数各种文字系统的字符数来猜原文语言 [[server/src/coordinator/lang.ts:2-27]]。渲染时它决定谁是"同语言接收方"、谁需要翻译 [[server/src/coordinator/index.ts:84-94]]，发送前检查也用它告诉模型改写要用哪种语言 [[server/src/coordinator/index.ts:542]]。

四个断言用的就是演示数据里的四句真实消息，各自覆盖一个容易判错的情形：

- 中文句子里夹着 `Lucas`、`PPT`、`yyds` 等拉丁字母，仍应判为 `zh`。判断条件是汉字数的两倍不少于拉丁字母数的三分之一 [[server/src/coordinator/lang.ts:22]]。
- 韩文要排在中文之前判断，因为韩文里可能夹汉字 [[server/src/coordinator/lang.ts:20]]。
- 日文含汉字，只要出现假名就判为 `ja` [[server/src/coordinator/lang.ts:21]]。
- 带 emoji 的英文落到默认分支 `en`。

这只是模型返回前的粗判。完整渲染返回后，以模型给出的 `source_lang` 为准 [[server/src/coordinator/index.ts:167-168]]。

### parseJSON：容忍模型的格式噪音

```code server/test/unit.test.ts:14-17
```

所有结构化的模型调用都经过 `chatJSON`，它再调用 `parseJSON` 从回答里抠出 JSON [[server/src/llm.ts:73-80]]。即使请求了 JSON 模式，有些兼容接口仍会包一层 Markdown 代码块或者前后加说明文字。测试覆盖了这两种情况：优先取代码块内容，再从第一个 `{` 截到最后一个 `}`。

### locateRemoved：把删除片段定位回原文

```code server/test/unit.test.ts:19-31
```

语音整理时，模型返回"删掉了哪些片段"，服务端要把它们映射回原始转写的字符偏移，前端才能把被删的口癖和说错重来逐段标出、允许恢复 [[server/src/voice/index.ts:48-61]]。测试用一句典型的口语转写，检查三件事：

1. 模型编造的、原文里不存在的片段（`not present`）被丢弃，所以五个输入只剩四个结果。
2. 每个结果的 `start` / `end` 切出来的正好是那段文字。
3. 结果按位置排序。

函数从上一个匹配的末尾往后找，找不到再从头找 [[server/src/voice/index.ts:53-54]]，这样原文里重复出现的词（比如两个"我们"）会按顺序对应到不同位置。

## 类型检查

`npm run typecheck` 运行 `tsc --noEmit`，开启 `strict` [[server/tsconfig.json:6]]。检查范围是 `src`、`test` 和共享类型目录 `../shared` [[server/tsconfig.json:13]]。

> [!warn] 冒烟脚本不在类型检查范围内
> `tsconfig.json` 的 `include` 没有 `scripts`，所以 `scripts/smoke.ts` 不会被 `tsc` 检查。它大量使用 `any`，协议改动后要靠实际运行它才能发现问题。

服务端代码通过 `tsx` 直接运行 TypeScript，没有编译步骤，类型错误不会阻止服务器启动。提交前跑一遍 `typecheck` 是发现前后端协议不一致的主要手段，因为 `ClientEvent`、`ServerEvent`、`Message` 等类型都定义在 `shared/types.ts`，两端共用。

## 冒烟脚本

`server/scripts/smoke.ts` 是一个端到端脚本，模拟演示群里的三个成员同时在线，把言外的几种能力各触发一次，把模型的真实输出打到终端上 [[server/scripts/smoke.ts:1-2]]。

### 前置条件

- 服务器正在运行（另开一个终端 `npm run dev`）。
- 用的是演示数据：脚本写死了 `u_kk`、`u_lucas`、`u_yuki` 三个用户和 `c_group`、`c_dm_kk_jimin` 两个会话（[[server/src/seed.ts:64]]、[[server/src/seed.ts:93]]）。第 1 步的误会检测依赖演示群里 Yuki 那句委婉的意见作为前文 [[server/src/seed.ts:108]]。数据被改乱了可以先 `POST /api/demo/reset`。
- 模型已配置。没有模型时第 1 步会空等 20 秒，后面几步只打印错误信息。
- 服务器不在默认地址时，用环境变量 `BASE_URL` 指定，缺省 `http://localhost:8787` [[server/scripts/smoke.ts:5]]。WebSocket 地址由它把 `http` 换成 `ws` 得到。

### 它做了什么

脚本先用一个 `listen` 小函数为每个用户开一条 WebSocket，发 `hello`，收到 `ready` 后才算连上 [[server/scripts/smoke.ts:12-22]]。Yuki 和 Lucas 的连接收集所有 `insight` 帧；kk 的连接打印 Lucas 发来的消息在 kk 这边的译文和标注，快译阶段的输出会标上 `(quick)` [[server/scripts/smoke.ts:34-39]]。然后依次执行五步：

| 步骤 | 做法 | 期望看到 | 出处 |
|---|---|---|---|
| 1. 误会检测 | Lucas 在群里回 Yuki："Sure, take your time! No rush" | Yuki 说的"颜色让我再考虑一下"在日语里是委婉的异议，Lucas 的回复像是当成了字面意思；预期两人各收到一条私下提示，kk 看到这句的中文译文 | [[server/scripts/smoke.ts:41-44]] |
| 2. 发送前检查（有风险） | kk 给前辈지민发一句直接否定对方修改的话 | 风险较高，给出改写和对方会看到的韩文 | [[server/scripts/smoke.ts:46-49]] |
| 3. 发送前检查（无害） | kk 在群里发"好的，明天见！" | 风险为 `none`，没有问题条目 | [[server/scripts/smoke.ts:51-53]] |
| 4. 私下问答 | kk 问"她说改天吃饭是真的约我吗？" | 先拿到 `pending` 回执，几秒后通过推送拿到答案 | [[server/scripts/smoke.ts:55-60]] |
| 5. 语音整理 | 提交一段带"嗯""呃"和说错重来的混语转写 | 整理后的文本，以及带偏移的删除片段 | [[server/scripts/smoke.ts:62-75]] |

第 1 步最多等 20 秒（40 次、每次 500 毫秒），收到两条误会提示就提前结束 [[server/scripts/smoke.ts:43]]。第 2、3 步打印了请求耗时，可以顺带观察快模型和检查缓存的速度：同样的草稿 5 分钟内再查一次会直接命中缓存。

### 怎么读结果

脚本里没有任何断言，跑完总是以退出码 0 结束 [[server/scripts/smoke.ts:77-78]]。它的作用是让人亲眼看一遍真实输出，判断标准靠人：

- 第 1 步没有打印任何提示，说明模型这次认为没有误会，或者置信度为 `low` 被过滤了 [[server/src/coordinator/index.ts:413]]。这不一定是 bug，但如果连续几次都没有，就要检查误会检测的提示词。
- 第 2 步返回 `{"error": ...}`，多半是模型没配好或超时。
- 第 4 步什么都没打印，看服务端日志里有没有模型报错。

> [!note] 第 4 步的监听时机
> 脚本在 `POST /api/ask` 返回之后才为 kk 新开一条连接去等答案 [[server/scripts/smoke.ts:56-59]]。答案通常要几秒，所以一般能等到；如果模型极快，答案可能在新连接建立前就推送完了，这一步就会什么都不打印。

另外，冒烟脚本会真的往数据里写消息、记评估事件。跑过之后演示群里会多出 Lucas 的那句回复，`events.jsonl` 里也会多出记录。正式做实验前记得重置。

## 没有覆盖的部分

目前的测试只锁住了三个纯函数，下面这些没有自动化测试，改动时需要手动验证：

- HTTP 路由的参数校验和错误码，见 [HTTP 接口](/engineering/api)。
- WebSocket 的握手、成员校验和按观看者过滤，见 [WebSocket 协议](/engineering/websocket)。
- 词典的版本冲突和回滚逻辑。
- 渲染的降级路径：完整渲染失败时转为直译并标记 `fallback`。

其中按观看者过滤的 `viewMessage` [[server/src/hub.ts:36-45]] 和词典版本逻辑都是不依赖模型的确定性代码，是最适合补单元测试的地方。

## 设计取舍

- **不 mock 模型**。冒烟脚本直接打真实模型，好处是能看到真实的输出质量和延迟，坏处是结果不稳定、要花 token、不能放进 CI 做自动判定。
- **单元测试只测纯函数**。存储层是模块级的单例并且会写文件 [[server/src/store.ts:22]]，要测路由得先把它改成可注入的，目前没做。
- **用 Node 自带的测试运行器**。不引入 Jest 或 Vitest，少一组依赖，代价是缺少快照、覆盖率等便利功能。
