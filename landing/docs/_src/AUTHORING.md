# 文档站写作规范

文档站源文件在 `landing/docs/_src/content/<section>/<slug>.md`，`node landing/docs/_src/build.mjs` 生成 `landing/docs/` 下的静态页面（无依赖，file:// 和任何静态服务器都能打开）。
仓库 `docs/` 下的设计、评估、调研文档由构建脚本自动收进「设计与研究」栏目，不需要手写。

## 文件头

```
---
title: 个性化渲染
desc: 一句话摘要，出现在标题下方、目录卡片和搜索结果里（40–70 字）
group: 言外协调者        # 栏目内的分组名（侧边栏和栏目首页按它分组）
order: 30               # 栏目内排序，小的在前
out: more/x.html        # 可选：自定义输出路径，路由是去掉 .html 的部分（/more/x）
tables: cards           # 可选：本页表格在窄屏（≤640px）上每行显示成一张卡片，单元格前标列名
---
```

## 正文

- 标准 Markdown：`##` / `###` 标题（自动生成锚点和右侧目录；不要写 `#` 一级标题，标题由 title 生成），段落、`-` / `1.` 列表（可两空格缩进嵌套）、GFM 表格、`**粗体**`、`` `代码` ``、``` ```ts ``` 代码块、`---` 分隔线。
- 站内链接写成以 `/` 开头的路由：`[个性化渲染](/engineering/rendering)`、`[设计文档 §10](/design/design#10-可见性矩阵)`。构建时转成相对路径。仓库文档的路由：`/design/design`、`/design/evaluation`、`/design/report-outline`、`/design/research`（research/README.md）、`/design/research-<文件名>`。
- 图片：`![说明](/docs/evidence/google-translate/x.jpg)`，以 `/` 开头的路径相对仓库根目录（和代码出处一样），仓库文档里的相对路径相对该文档。构建时只把被引用的图片复制到 `landing/docs/assets/img/<仓库路径>`，不要手动拷贝。单独成段的图片（可连续多行）渲染成截图卡片：说明文字作图注，点图打开原图，窄屏上按可读的高度横向滑动。图片不存在时构建会给出警告。
- 提示框：
  ```
  > [!note] 标题（可省略）
  > 内容
  ```
  类型：`note`（说明）、`tip`（建议）、`warn`（注意 / 已知限制）。
- 代码出处（行内）：`[[server/src/coordinator/index.ts:79]]` 或 `[[server/src/coordinator/index.ts:79-101]]`。渲染成可点开的小标签，点开在原地展示那几行真实代码（构建时从仓库读取，所以行号必须准确）。用它替代"去 GitHub 看"。
- 代码出处（整段）：
  ````
  ```code server/src/llm.ts:19-26
  ```
  ````
  构建时把这几行真实代码嵌进来，带文件名和行号。块内容留空。
- 流程图（逐步演示，类似 thinkloft 的"01 / 06"）：
  ````
  ```flow
  {
    "title": "一条消息的旅程",
    "cols": 4,
    "nodes": [
      {"id": "web", "label": "浏览器", "sub": "Web 客户端", "col": 1, "row": 1},
      {"id": "ws", "label": "/ws", "sub": "WebSocket", "col": 2, "row": 1}
    ],
    "edges": [
      {"from": "web", "to": "ws", "label": "send"}
    ],
    "steps": [
      {"nodes": ["web", "ws"], "edges": [0], "text": "kk 在输入框按下发送，客户端通过 WebSocket 发出 send 帧。"}
    ]
  }
  ```
  ````
  `col` / `row` 从 1 开始，最多 5 列 4 行；`edges` 的下标从 0 开始；每一步高亮列出的节点和连线，其余变淡。`label` ≤ 8 个字，`sub` ≤ 14 个字，每步 `text` 一两句话。每页最多一张图，只在流程确实有先后时用。
- 标注示例（展示真实渲染效果）：
  ````
  ```render
  {"who": "Lucas → kk", "text": "这版 PPT 绝绝子，数据那页 yyds", "marks": [
    {"anchor": "绝绝子", "kind": "slang", "title": "网络梗：绝绝子", "short": "好到极致，强烈夸赞"}
  ]}
  ```
  ````
  kind 取 slang / term / culture / tone / honorific / subtext。

## 内容要求

- 读者：想看懂言外怎么实现的同学、老师和以后接手的人。中文写，语气平实，像资深工程师写给同事的说明。
- **一切以代码为准**：每个机制、数字（超时、窗口条数、缓存时长、上限）、字段名、接口路径都要能在代码里找到，并用 `[[path:line]]` 标出处。写不出出处的，不写。代码里没有的功能不写成已实现；设计里有但代码没做的，用 `> [!warn]` 注明"尚未实现"。
- 每页结构：开头一两段说这页讲什么、用户能看到什么效果；然后按机制分节；结尾可加"设计取舍"一节，说为什么这样做、代价是什么。
- 不写空话和营销腔，不用 emoji，不用破折号连缀长句。
