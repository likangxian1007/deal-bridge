---
title: 存储与评估事件
desc: 全部业务数据放在内存里，以 300ms 合并、临时文件加重命名的方式写入 db.json；评估事件逐行追加到 events.jsonl，可按 JSON 或 CSV 导出。
group: 实时与存储
order: 120
---

言外是一个研究原型，存储做得尽量简单：没有数据库，用户、会话、消息、私下提示全部放在一个内存对象里，定期整份写进 `db.json`。评估实验需要的行为数据另记在 `events.jsonl`，一行一个事件，研究者通过 `/api/events` 导出。

这一页讲两件事：业务数据怎么存，评估事件怎么记、记了什么。

## 数据目录

数据目录由环境变量 `DATA_DIR` 决定，默认是仓库根目录下的 `data/` [[server/src/config.ts:5]] [[server/src/config.ts:16]]。里面有三样东西：

| 路径 | 内容 |
|---|---|
| `db.json` | 全部业务数据 [[server/src/store.ts:19]] |
| `events.jsonl` | 评估事件日志 [[server/src/store.ts:20]] |
| `audio/` | 录音原件和合成语音，启动时创建 [[server/src/store.ts:27]]，通过 `/audio` 静态路径对外提供 [[server/src/index.ts:370]] |

删掉 `data/` 再启动，就会重新写入演示数据。也可以调用 `POST /api/demo/reset`，它清空数据库、删除 `events.jsonl`、重新写入演示数据并在后台渲染 [[server/src/index.ts:357-366]]。

## db.json：内存为主，定期落盘

整个数据库是一个 `DB` 对象，包含用户、会话、按会话分组的消息和 Insight 列表 [[server/src/store.ts:11-17]]：

```code server/src/store.ts:11-22
```

`store` 对象提供的读写方法都直接操作这个内存对象 [[server/src/store.ts:59-100]]。读方法返回的是对象引用而不是副本，所以代码里常见的写法是：直接修改拿到的对象，然后调用 `store.touch()` 通知需要保存 [[server/src/store.ts:99]]。比如私下问答在后台写完答案后调用 `store.touch()` [[server/src/coordinator/index.ts:507]]，消息渲染完成后也是这样 [[server/src/coordinator/index.ts:239]]。

ID 由 nanoid 生成，12 位小写字母和数字 [[server/src/store.ts:9]]。

### 启动加载

`loadStore()` 创建数据目录和 `audio/` 子目录，读取并解析 `db.json` [[server/src/store.ts:25-37]]。文件存在且能解析时返回 `true`；不存在，或者内容损坏无法解析，返回 `false`，内存里保留一个空库。

启动时 `seedIfEmpty()` 根据这个返回值决定是否写入演示数据 [[server/src/index.ts:29-42]]。

> [!warn] 损坏的 db.json 会被覆盖
> `db.json` 解析失败时只打一条错误日志 [[server/src/store.ts:33]]。如果 `SEED_DEMO` 开着（默认开启 [[server/src/config.ts:38]]），接下来会写入演示数据并立即保存 [[server/src/index.ts:31-33]]，原来的损坏文件随之被覆盖。正式跑评估实验前，应先备份 `data/`。

### 300ms 合并写入

`save()` 不立即写盘，而是安排 300 毫秒后写一次 [[server/src/store.ts:44-50]]：

```code server/src/store.ts:44-57
```

计时器已经在等待时，新的 `save()` 直接返回，不会重置计时器 [[server/src/store.ts:45]]。所以准确地说，这是「第一次改动后最多 300 毫秒落盘，期间的改动合并成一次写入」。一条消息的渲染过程会连续触发很多次保存，这样合并后只写一两次。

### 原子写

`saveNow()` 先把整个数据库写到 `db.json.tmp`，再用 `rename` 替换 `db.json` [[server/src/store.ts:52-57]]。同一文件系统上的重命名是原子的，进程在写入中途崩溃时，`db.json` 要么是旧版本，要么是新版本，不会是写了一半的文件。

需要立刻落盘的地方直接调用 `saveNow()`：写入演示数据后 [[server/src/index.ts:33]]、重置数据库时 [[server/src/store.ts:41]]、收到 `SIGINT`（Ctrl+C）退出前 [[server/src/index.ts:443-446]]。

> [!note] 可能丢失的窗口
> 代码只处理了 `SIGINT`。进程被 `SIGTERM` 结束或意外崩溃时，最后不超过 300 毫秒内的改动可能没有写盘。另外每次保存都整份序列化，数据量越大写入越慢；整个设计也假设只有一个服务进程。

## 评估事件

评估方案需要统计各功能被看到、被使用、被忽略的情况。所有事件都通过 `logEvent()` 追加到 `events.jsonl` [[server/src/store.ts:104-116]]：

```code server/src/store.ts:102-116
```

每行在调用方给出的字段之外，自动补上四项：

- `at`：毫秒时间戳。调用方传了 `at` 时以调用方为准，因为 `...e` 展开在后 [[server/src/store.ts:109-113]]。
- `anonUserId`：匿名编号，见下文 [[server/src/store.ts:110]]。
- `condition`：事件所属会话的实验条件，找不到会话时记为 `B` [[server/src/store.ts:111]]。
- `taskId`：会话设置里研究者填的任务编号 [[server/src/store.ts:112]]。

写入用异步的 `fs.appendFile`，错误被忽略 [[server/src/store.ts:115]]，记录失败不会影响业务。并发写入时行的先后不严格保证，分析时应以 `at` 排序。

事件记录的字段定义见 `EvalEvent` [[shared/types.ts:278-289]]。

### 匿名编号

`anonId()` 对用户 id 取 SHA-1，保留前 8 位十六进制，前面加 `P-`，例如 `P-1a2b3c4d` [[server/src/store.ts:102]]。同一用户在所有事件里编号相同，便于按人统计。`userId` 为空或为 `ai`（AI 自动收录词条时）时原样保留。

> [!warn] 这是假名化，不是匿名化
> 哈希没有加盐，知道用户 id 就能算出编号。更重要的是，`logEvent()` 把调用方的全部字段原样展开进记录，原始 `userId` 也在里面 [[server/src/store.ts:113]]；`render.shown` 等事件的 `data` 还带着消息原文和译文 [[server/src/coordinator/index.ts:228-236]]。对外分享数据前需要另行删除 `userId` 和文本字段。

## /api/events

**上报** `POST /api/events`，请求体带 `name`、`userId`，可选 `convId`、`messageId`、`data` [[server/src/index.ts:336-341]]。`name` 和 `userId` 缺一返回 400。事件名只做类型断言，服务端不校验它是否在事件列表里 [[server/src/index.ts:339]]。客户端侧的交互（点开标注、展开原文、处理检查卡等）都通过这个接口上报。

**导出** `GET /api/events` [[server/src/index.ts:343-355]]。`readEvents()` 同步读入整个文件，逐行解析，跳过坏行 [[server/src/store.ts:118-132]]。

- 默认返回 JSON 数组，包含每条记录的全部字段。
- 带 `?format=csv` 时返回 CSV，表头是 `at,name,userId,convId,messageId,data` [[server/src/index.ts:348]]。`at` 转成 ISO 时间，`data` 序列化成 JSON，所有值加双引号，内部双引号按 CSV 规则写成两个 [[server/src/index.ts:349]]。

> [!warn] CSV 列不全
> CSV 只有上面六列，**不含** `anonUserId`、`condition` 和 `taskId`，并且用的是原始 `userId`。按实验条件分组统计时，请用 JSON 导出，或从会话设置里另行关联。这个接口也没有任何访问控制。

## 事件名列表

事件名定义在 `EvalEventName` [[shared/types.ts:255-276]]，与设计文档 §13 对应，另多了 `presend.cancelled` 和 `annotation.shared`。下表标出每个事件在服务端代码里的记录位置；没有记录位置的，只能由客户端通过 `POST /api/events` 上报。

| 事件 | 记录位置 | 说明 |
|---|---|---|
| `render.shown` | [[server/src/coordinator/index.ts:223-237]] [[server/src/coordinator/index.ts:319-325]] | 每位接收方一条；条件 B 带标注数量和类别，A/B' 标注数为 0 |
| `annotation.opened` | 客户端上报 | 设计文档要求带 `kind` 和水平 |
| `original.expanded` | 客户端上报 | |
| `presend.shown` / `accepted` / `edited` / `sent_as_is` / `cancelled` | 客户端上报 | 发送前检查卡的展示和处理 |
| `misunderstanding.shown` | [[server/src/coordinator/index.ts:451-457]] | 每条提示一条，带角色、置信度、文本 |
| `misunderstanding.clarify_inserted` / `dismissed` | [[server/src/index.ts:179-185]] | 由 `PATCH /api/insights/:id` 触发 |
| `private_qa.asked` | [[server/src/coordinator/index.ts:480]] [[server/src/coordinator/index.ts:509]] | 提问时一条，作答后一条（带 `phase: 'answered'`） |
| `glossary.auto_added` | [[server/src/coordinator/index.ts:274]] | `userId` 为 `ai` |
| `glossary.edited` | [[server/src/index.ts:229]] [[server/src/index.ts:251]] [[server/src/index.ts:283]] | `data.op` 为 `add` / `edit` / `remove` |
| `glossary.reverted` | [[server/src/index.ts:271]] | `data.to` 为目标版本 |
| `voice.recorded` | [[server/src/voice/index.ts:165]] | 上传录音时 |
| `voice.restored_removed_span` | 客户端上报 | 恢复被整理掉的片段 |
| `voice.sent` | [[server/src/index.ts:425]] | 语音消息发出时 |
| `tts.played` / `tts.switched_to_original` | 客户端上报 | |
| `annotation.shared` | [[server/src/index.ts:309]] | 标注分享给群 |

## 设计取舍

- **JSON 文件而不是数据库。** 零依赖，`db.json` 可以直接打开看，删掉就能重置，适合原型和小规模评估。代价是每次整份重写、只能单进程、数据量大了会慢。`store.ts` 开头的注释也写明了需要时换成 SQLite 或 Postgres [[server/src/store.ts:1]]。
- **事件与业务数据分开。** 事件只追加不修改，用 JSONL 一行一条，坏一行不影响其他行；重置演示数据时可以单独清掉。
- **自动补实验条件。** 调用方只管记事件，`logEvent()` 统一补上条件和任务编号，避免每个调用点各自查会话设置。代价是这些字段依赖事件里带了 `convId`。
