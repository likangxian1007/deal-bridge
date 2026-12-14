---
title: 系统总览
desc: 一条消息从发出到每位读者收到自己的译文和注解，中间经过哪些模块；言外的五种能力怎样共用一份会话记忆。
group: 总览
order: 10
---

言外是一个多语种聊天应用。和普通的"聊天 + 机器翻译"不同，每个会话里有一个看过整段对话的 AI 协调者（代码里叫 coordinator，产品里叫「言外」）。它不在聊天流里发言，只在三个地方出现：每位读者看到的译文和注解、发送前的检查卡、只给某个人看的私下提示。

这一页先把全局讲清楚：服务端由哪几块组成、一条消息怎么流动、五种能力分别在什么时候被触发。后面每一页再展开一个机制。

## 一条消息的旅程

```flow
{
  "title": "kk 在群里发出一条消息之后",
  "cols": 5,
  "nodes": [
    {"id": "web", "label": "发送方", "sub": "浏览器 · WebSocket", "col": 1, "row": 1, "kind": "user"},
    {"id": "ws", "label": "/ws 网关", "sub": "server/src/index.ts", "col": 2, "row": 1},
    {"id": "store", "label": "存储", "sub": "db.json · events.jsonl", "col": 2, "row": 2, "kind": "store"},
    {"id": "coord", "label": "言外协调者", "sub": "coordinator/index.ts", "col": 3, "row": 1, "kind": "ai"},
    {"id": "mem", "label": "会话记忆", "sub": "档案 · 关系 · 词典 · 摘要", "col": 3, "row": 2, "kind": "store"},
    {"id": "llm", "label": "大模型", "sub": "OpenAI 兼容接口", "col": 4, "row": 1, "kind": "ai"},
    {"id": "hub", "label": "推送中心", "sub": "hub.ts · 可见性过滤", "col": 4, "row": 2},
    {"id": "rx", "label": "每位读者", "sub": "各自的译文和注解", "col": 5, "row": 2, "kind": "user"}
  ],
  "edges": [
    {"from": "web", "to": "ws", "label": "send"},
    {"from": "ws", "to": "store", "label": "原文"},
    {"from": "ws", "to": "coord", "label": "onMessage"},
    {"from": "mem", "to": "coord", "label": "上下文"},
    {"from": "coord", "to": "llm", "label": "渲染"},
    {"from": "llm", "to": "hub", "label": "结果"},
    {"from": "hub", "to": "rx", "label": "推送"},
    {"from": "store", "to": "mem"}
  ],
  "steps": [
    {"nodes": ["web", "ws"], "edges": [0], "text": "kk 按下发送，浏览器通过 WebSocket 发出一个 send 帧，带上原文、是否语音、是否采纳了 AI 改写。"},
    {"nodes": ["ws", "store"], "edges": [1], "text": "服务端生成消息并先存原文。原文写入后不再修改，之后的一切译文和注解都挂在这条消息上。"},
    {"nodes": ["ws", "coord"], "edges": [2], "text": "消息立即广播出去（读者先看到原文和\"翻译中\"），同时交给言外：渲染、误会检测、滚动摘要三件事并行开始。"},
    {"nodes": ["mem", "coord", "store"], "edges": [3, 7], "text": "言外把成员档案、彼此关系、群词典、早前对话的摘要和最近 20 条原文拼成一份会话记忆，五种能力读的都是它。"},
    {"nodes": ["coord", "llm"], "edges": [4], "text": "快模型先给一版只看最近 6 条的译文，一两秒到达；主模型随后给出带语域和注解的完整渲染，替换快译文。"},
    {"nodes": ["llm", "hub", "rx"], "edges": [5, 6], "text": "推送中心按读者过滤：每个人只收到写给自己的那份译文和注解，作者能看到所有人的版本。"}
  ]
}
```

上面这条主线对应的代码入口：

| 环节 | 做什么 | 在哪里 |
|---|---|---|
| 接收 | 校验成员身份，生成 `Message`，存原文 | [[server/src/index.ts:405-423]] |
| 广播原文 | 先把原文推给会话成员，发送方用 `clientId` 认领自己的乐观消息 | [[server/src/index.ts:424]] |
| 交给言外 | 渲染、误会检测、滚动摘要三件事并发，互不等待 | [[server/src/coordinator/index.ts:594-598]] |
| 渲染 | 两段式：快译文 + 完整渲染，失败时降级为普通翻译 | [[server/src/coordinator/index.ts:79-164]] |
| 按人推送 | 每位读者只拿到自己的那份 | [[server/src/hub.ts:36]] |

## 服务端的几块

服务端是一个 Node.js 进程，Express 提供 HTTP 接口，同一个端口上挂 WebSocket。没有数据库服务，也没有消息队列：数据在一个 JSON 文件里，评估事件追加写进一个 JSONL 文件。这是为课程演示和小规模用户测试选的形态，好处是 `npm run dev` 一条命令就能跑起来，代价写在 [技术选型与取舍](/engineering/stack) 里。

| 模块 | 职责 | 文件 |
|---|---|---|
| 入口与路由 | HTTP 接口、WebSocket 网关、演示数据初始化 | `server/src/index.ts` |
| 言外协调者 | 渲染、发送前检查、误会检测、私下问、滚动摘要 | `server/src/coordinator/index.ts` |
| 会话记忆 | 把档案、关系、词典、摘要、最近消息拼成提示词 | `server/src/coordinator/context.ts` |
| 提示词 | 五种能力的系统提示和输出 JSON 约定 | `server/src/coordinator/prompts.ts` |
| 模型接入 | OpenAI 兼容的 `/chat/completions` 调用、JSON 解析、推理强度 | `server/src/llm.ts` |
| 推送中心 | 在线连接、按读者过滤消息、在线状态 | `server/src/hub.ts` |
| 存储 | `data/db.json` 读写、评估事件日志 | `server/src/store.ts` |
| 语音 | 语音整理、识别与合成的插件接口 | `server/src/voice/` |
| 共享类型 | 前后端共用的数据结构和事件名 | `shared/types.ts` |

## 五种能力，一份记忆

言外按事件工作，不常驻、不主动说话。五种能力在不同时机被触发，但读的是同一份会话记忆（[会话记忆](/engineering/memory)）：

| 能力 | 什么时候触发 | 谁能看到 | 详细 |
|---|---|---|---|
| 个性化渲染 | 每条新消息 | 每位读者各看各的 | [个性化渲染](/engineering/rendering) |
| 发送前检查 | 发送方停下输入、准备发送时 | 只有发送方 | [发送前检查](/engineering/precheck) |
| 误会检测 | 每条新消息之后 | 可能误解的一方、原说话人，各收一条不同的提示 | [误会检测](/engineering/misunderstanding) |
| 私下问言外 | 读者主动提问 | 只有提问的人 | [私下问言外](/engineering/ask) |
| 语音整理 | 按住说话松开后 | 只有说话人，确认后才发出 | [语音整理](/engineering/voice) |

另外两件后台工作支撑这五种能力：群词典在渲染时自动收录新梗和术语，成员可以改、锁定、回滚（[群词典](/engineering/glossary)）；滚动摘要把滑出窗口的旧消息压缩成一段话，让长对话的上下文不至于丢失（[滚动摘要](/engineering/summary)）。

## 两条不可违反的规则

整个系统的设计都围绕两条规则，代码里也守着它们：

1. **原文不可变**。消息发出后 `original` 不再改；作者编辑消息时，旧原文进入 `versions`，所有译文清空重新渲染 [[server/src/index.ts:320-333]]。
2. **AI 只在发送前改写，且由发送方点选**。发送前检查给出的改写建议，发送方采纳后才作为原文发出，消息带上 `aiAssisted` 标记；发出之后，言外只能加注释，不能改内容。是否把"经 AI 改写"告诉接收方，由会话设置 `discloseAiRewrite` 决定 [[server/src/hub.ts:36-45]]。

> [!note] 关于实验条件
> 为了课程评估，每个会话可以切到对照条件 A（普通机器翻译）或 B'（同一个模型但不给上下文）。对照条件下言外的检查、误会提示和私下问都会关闭，只保留翻译。见 [实验条件](/engineering/experiment)。

## 从哪里读起

- 想先跑起来：[本地运行](/start/quickstart)，然后看 [配置项](/start/config)。
- 想了解核心机制：按顺序读 [会话记忆](/engineering/memory)、[个性化渲染](/engineering/rendering)、[发送前检查](/engineering/precheck)、[误会检测](/engineering/misunderstanding)。
- 想接前端或写脚本：[HTTP 接口](/engineering/api) 和 [WebSocket 协议](/engineering/websocket)。
- 想知道为什么这么设计：[产品设计文档](/design/design)。
