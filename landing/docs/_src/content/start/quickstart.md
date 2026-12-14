---
title: 本地运行
desc: 从克隆仓库到在本机跑起言外服务端：安装依赖、配置模型、启动、用健康检查和演示数据确认一切正常，以及如何重置数据。
group: 开始
order: 20
---

这一页带你在自己的电脑上把言外的服务端跑起来。跑通之后，你会有一个监听在 `http://localhost:8787` 的服务器，里面已经有一组四人演示数据，消息由你配置的大模型实时渲染成每个人的母语译文。

> [!warn] Web 界面尚在开发
> 仓库目前只有服务端，没有 `web/` 目录。跑起来之后可以用 `curl`、WebSocket 客户端或者仓库自带的冒烟脚本和它交互，下文会给出具体做法。

## 准备

- **Node.js 20 或更高版本**。根目录 `package.json` 声明了 `"node": ">=20"` [[package.json:11-13]]。
- **一个大模型 API key**。默认用 DeepSeek，任何兼容 OpenAI `/chat/completions` 的服务都可以，也可以用本机的 Ollama，不需要 key。
- 不需要数据库。数据存在本地 JSON 文件里。

## 安装

```bash
git clone https://github.com/likangxian1007/deal-bridge.git
cd deal-bridge
npm install
```

在仓库根目录执行 `npm install` 即可。根目录用 npm workspaces 管理 `server` 包 [[package.json:8-10]]，依赖会一次装好。服务端依赖很少：Express、`ws`、`dotenv`、`nanoid`，开发依赖里有直接运行 TypeScript 的 `tsx` [[server/package.json:13-25]]。

## 配置模型

复制示例配置，填入 key：

```bash
cp .env.example .env      # Windows 上用 copy .env.example .env
```

最少只需要填一项：

```bash
LLM_API_KEY=sk-...
```

`.env` 放在仓库根目录，服务端启动时从那里读取 [[server/src/config.ts:5-6]]。它已经在 `.gitignore` 里，不会被提交。

用本机 Ollama 时不填 key，改三项：

```bash
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=qwen2.5:14b
LLM_REASONING_FLAVOR=none
```

服务端判断"模型已配置"的条件是填了 key，或者 `LLM_BASE_URL` 指向 `localhost` / `127.0.0.1` [[server/src/config.ts:41]]，所以本地模型不填 key 也能用。全部配置项见 [配置项](/start/config)。

## 启动

```bash
npm run dev
```

它会用 `tsx watch` 启动服务端，改了源码自动重启 [[server/package.json:7]]。启动成功后终端打印一行 [[server/src/index.ts:439-441]]：

```
言外 Subtext server on http://localhost:8787  (LLM: deepseek-chat)
```

括号里显示 `NOT CONFIGURED` 时，说明 key 没读到，检查 `.env` 是否在仓库根目录、变量名是否拼对。

## 健康检查

```bash
curl http://localhost:8787/api/health
```

正常时返回：

```json
{"ok": true, "llm": true, "model": "deepseek-chat"}
```

`llm` 只表示配置齐了 [[server/src/index.ts:45]]，服务端不会为健康检查真的请求一次模型。key 是否有效，要看演示消息有没有渲染出来。

## 演示数据

第一次启动时，如果数据目录里还没有 `db.json`，并且 `SEED_DEMO` 没有关掉，服务端会写入一组演示数据 [[server/src/index.ts:29-42]]。场景是复旦和首尔某高校的联合课题组 [[server/src/seed.ts:1]]：

| 用户 ID | 名字 | 母语 | 其他语言 | 和其他人的关系 |
|---|---|---|---|---|
| `u_kk` | kk | 中文 | 英语流利、韩语入门 | 지민 的后辈，其他人的同辈 |
| `u_jimin` | 지민 | 韩语 | 中文、英语日常 | 所有人的前辈，习惯用敬语 |
| `u_lucas` | Lucas | 英语 | 中文入门 | 지민 的后辈，其他人的同辈；说话直接随意 |
| `u_yuki` | Yuki | 日语 | 英语流利、中文入门 | 지민 的后辈，其他人的同辈；异议表达委婉 |

档案定义在 [[server/src/seed.ts:10-59]]。还有两个会话：

- `c_group`「首尔×上海 联合课题组」：四人群聊，词典里预置了一个由 Lucas 锁定的术语 `SNA` [[server/src/seed.ts:63-91]]。
- `c_dm_kk_jimin`：kk 和 지민 的私聊 [[server/src/seed.ts:92-100]]。

以及五条预先写好的消息，包括 kk 夸 Lucas 的 PPT"绝绝子""yyds"、Yuki 委婉地对图表颜色提出异议、지민 在私聊里说"改天一起吃饭" [[server/src/seed.ts:104-110]]。这些都是故意挑的：网络梗、敬语、日式委婉、客套邀约，正好覆盖言外要处理的几类情况。

模型已配置时，服务端会在后台按顺序渲染这五条消息，每条都能看到前面的上下文 [[server/src/index.ts:34-41]]，全部完成后终端打印 `[seed] demo messages rendered`。

## 看看效果

没有界面时，最直接的办法是用某个用户的身份取快照：

```bash
curl "http://localhost:8787/api/bootstrap?userId=u_lucas"
```

返回 Lucas 能看到的全部会话和消息。别人发的每条消息，`renderings` 里只有 Lucas 自己的那一份英文译文，`annotations` 里通常有对"绝绝子"之类词语的解释。换成 `userId=u_kk` 再取一次，kk 自己发的那条消息里能看到所有接收方的译文，这是作者独有的预览。字段含义见 [HTTP 接口](/engineering/api)。

想看实时推送和言外的几种能力，保持服务器运行，另开一个终端跑冒烟脚本：

```bash
npm run smoke
```

它会模拟三个成员同时在线，依次触发误会提示、发送前检查、私下问答和语音整理，把模型的真实输出打印出来。详见 [测试](/engineering/testing)。

## 重置数据

数据都在仓库根目录的 `data/` 下：`db.json` 是全部用户、会话和消息，`events.jsonl` 是评估事件，`audio/` 是录音 [[server/src/store.ts:19-20]]。重置有两种办法。

**停服后删文件**。先 `Ctrl+C` 停掉服务器，删除 `data/db.json`，再 `npm run dev`。服务器启动时发现没有 `db.json`，就会重新写入演示数据。

> [!tip] 一定要先停服再删
> 运行中的服务器把数据库放在内存里，收到 `Ctrl+C` 时还会再落盘一次 [[server/src/index.ts:443-446]]。如果先删文件再停服，删掉的文件会被原样写回来。

**调用重置接口**。不停服，直接：

```bash
curl -X POST http://localhost:8787/api/demo/reset
```

它清空数据库、删除 `events.jsonl`、重新写入演示数据并在后台重新渲染 [[server/src/index.ts:357-366]]。`audio/` 下的文件不会被删。

## 常见问题

**演示消息一直没有译文。** 第一次启动时如果模型没配置，演示数据照样会写入，但不会渲染 [[server/src/index.ts:34]]。之后补上 key 重启也不会自动补渲染，因为 `db.json` 已经存在。调一次 `/api/demo/reset`，或者对每条消息调 `POST /api/messages/:id/retry`。

**端口被占用。** 在 `.env` 里设 `PORT=其他端口`。

**终端报 `db.json is corrupt`。** 文件损坏时服务端会打印这条错误，然后当作空库启动并重新写入演示数据 [[server/src/store.ts:28-36]]。写入演示数据时会立即落盘 [[server/src/index.ts:33]]，损坏的文件随即被覆盖；需要留证据的话，先停服把它复制出来再启动。

**模型请求超时。** 默认 45 秒超时，可以用 `LLM_TIMEOUT_MS` 调整，见 [配置项](/start/config)。完整渲染失败后，译文会降级成快模型的普通直译并标记 `fallback`，不会卡住聊天 [[server/src/coordinator/index.ts:155-161]]。
