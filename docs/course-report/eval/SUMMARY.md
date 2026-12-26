# 言外 Subtext 离线评估：实际运行结果

本文件中的数字全部来自本目录下的运行产物，没有手填或估计的数据。运行时间：2026-12-16（香港时间 09:44–09:51）。

## 1. 运行环境与模型

| 项目 | 值 |
|---|---|
| 代码 | likangxian1007/deal-bridge `origin/main` @ `f8e5116`，在临时 detached worktree 中运行，跑完已删除；未提交、未 push |
| 运行时 | Windows，Node v24.18.0，`npx tsx`；依赖从本地克隆复制（package-lock 与 origin/main 只差换行符） |
| 被测模型 | `LLM_MODEL=deepseek-flash`（API 显示名 DeepSeek-V4.1-Flash），`LLM_FAST_MODEL` 未设，所以快速通道也是 deepseek-flash；`RENDER_EFFORT=low`（默认值） |
| Judge 模型 | `JUDGE_MODEL=deepseek-v4-pro`（DeepSeek-V4-Pro），effort=low。它和被测模型是**同一个厂商的不同模型**，`/models` 接口只列出这两个 |
| 条件 A 的实现 | `.env` 里没有 `DEEPL_API_KEY`，所以 A **不是** DeepL，也不是 Google，而是用 deepseek-flash 做“逐句字面翻译”（`baselineRender` 的提示词是 “plain machine translation engine … literally”） |
| 并发 | B、B′、A 三个评估和 Google 对照探针同时启动（09:44–09:47），共用同一个 API key |

### 对脚本的修改（只在临时 worktree 里改，补丁见 `scripts/eval-offline.fix.patch`）

- `server/scripts/eval-offline.ts` 有一个 bug：用例里的 `members[].persona`（evaluation.md §7.1 规定的字段，zh-en-008/009/010、zh-ko-006 这 4 条术语用例有）从来没有写进 store，所以条件 B 的术语用例实际上是在**没有档案**的情况下跑的。修复方法：把每条 persona 字符串写成一条已确认的档案事实（`makeFact({kind:'domain', visibleTo:'contacts'})`）。共改 3 处，约 5 行。除此之外脚本照原样运行。
- 新增 `server/scripts/google-probe.ts`（副本在 `scripts/google-probe.ts`），用来做 Google 坏例子对照，见第 4 节。

### 每次运行的记录

| 运行 | 条件 | 用例数 | 开始 → 结束（UTC+8） | 墙钟耗时 | 单条平均 | 抛错 | 无输出 | 报告文件 |
|---|---|---|---|---|---|---|---|---|
| eval-offline `--judge` | B 完整言外 | 32 | 09:44:17 → 09:51:18 | 421 s | 13.0 s | 0 | 0 | `2026-12-16T01-51-17-134Z-B.json` |
| eval-offline `--judge` | B′ 同模型逐句 | 32 | 09:44:17 → 09:47:46 | 209 s | 6.3 s | 0 | 0 | `2026-12-16T01-47-41-958Z-Bp.json` |
| eval-offline `--judge` | A 字面 LLM 翻译 | 32 | 09:44:17 → 09:47:34 | 197 s | 6.1 s | 0 | 0 | `2026-12-16T01-47-33-739Z-A.json` |
| google-probe | 有档案 / 无档案，各 22 条 | 22×2 | 09:46:50 → 09:49:01 | 132 s（脚本内计时 125 s） | – | 0 | 0 | `google-probe.json` |

“单条平均”是 `results[].ms` 的平均值（包含 judge 调用）。每个条件都给 28 条非语音用例打了 judge 分，judge 没有返回空结果。日志里没有出现 `[render] failed`，也就是没有走降级翻译。B 的 zh-en-007 没有返回 register 和标注，但状态是 `done`，不是失败。完整日志见 `logs/`。

## 2. 三个条件按类别汇总（eval-offline）

各检查项的含义见 eval-offline.ts：`meaning` 是 judge 按意义点打分（0 / 0.5 / 1）后取的单条平均；`annotation_recall` 是 should_annotate 的召回率；`register` 检查敬语结尾；`glossary` 是自动收录词的召回率；`presend_warning`、`misunderstanding`、`hint_targets` 看是否和期望一致；`must_remove`、`must_keep` 是语音整理检查。格式为“均值 (n)”，n 是有这一项检查的用例数。

| 类别（用例数） | 检查项 | B | B′ | A |
|---|---|---|---|---|
| honorific (5) | meaning | 1.00 (5) | 0.72 (5) | 0.35 (5) |
| | register | 1.00 (5) | 0.80 (5) | 0.80 (5) |
| | presend_warning | 0.00 (1) | – | – |
| term (5) | meaning | 0.93 (5) | 0.23 (5) | 0.27 (5) |
| | glossary | 0.73 (5) | 0.00 (5) | 0.00 (5) |
| | annotation_recall | 1.00 (1) | 0.00 (1) | 0.00 (1) |
| implicature (5) | meaning | 0.90 (5) | 0.30 (5) | 0.40 (5) |
| | annotation_recall | 0.80 (5) | 0.00 (5) | 0.00 (5) |
| | multiple_readings | 1.00 (3) | 0.00 (3) | 0.00 (3) |
| voice_disfluency (4) | must_remove | 1.00 (4) | 1.00 (4)* | 1.00 (4)* |
| | must_keep | 1.00 (4) | 1.00 (4)* | 1.00 (4)* |
| tone (2) | meaning | 1.00 (2) | 0.75 (2) | 0.75 (2) |
| | annotation_recall | 1.00 (1) | 0.00 (1) | 0.00 (1) |
| | presend_warning | 1.00 (1) | – | – |
| presend_risk (2) | meaning | 0.75 (2) | 1.00 (2) | 1.00 (2) |
| | presend_warning | 1.00 (2) | – | – |
| misunderstanding (3) | meaning | 0.67 (3) | 0.67 (3) | 1.00 (3) |
| | misunderstanding | 1.00 (3) | 0.33 (3)† | 0.33 (3)† |
| | hint_targets | 1.00 (2) | – | – |
| culture (2) | meaning | 0.92 (2) | 0.42 (2) | 0.42 (2) |
| | annotation_recall | 1.00 (2) | 0.00 (2) | 0.00 (2) |
| slang (4) | meaning | 1.00 (4) | 0.75 (4) | 0.81 (4) |
| | annotation_recall | 1.00 (4) | 0.00 (4) | 0.00 (4) |
| | presend_warning | 1.00 (1) | – | – |

\* eval-offline.ts 对语音用例**不分条件**，一律调用言外的 `polish()`，所以 A 和 B′ 的语音行跑的其实是同一段言外代码，不能算基线。
† A 和 B′ 不做误会检测，脚本直接写死“没有提示”，所以 0.33 来自构造：3 条里有 1 条反例本来就不该提示。同理，A 和 B′ 不产生标注，也不收录词汇，annotation_recall、glossary、multiple_readings 在这两列必然是 0。

全部条件合计（脚本的 summary 字段）：

| 检查项 | B | B′ | A |
|---|---|---|---|
| meaning | 0.91 (28) | 0.56 (28) | 0.56 (28) |
| annotation_recall | 0.92 (13) | 0.00 (13) | 0.00 (13) |
| glossary | 0.73 (5) | 0.00 (5) | 0.00 (5) |
| register | 1.00 (5) | 0.80 (5) | 0.80 (5) |
| presend_warning（只有 B 做） | 0.80 (5) | – | – |
| misunderstanding | 1.00 (3) | 0.33 (3)† | 0.33 (3)† |

意义点粒度（28 条用例共 40 个意义点）的 judge 分布如下。B：1 分 35 个，0.5 分 3 个，0 分 2 个。B′：22 / 7 / 11。A：17 / 13 / 10。

## 3. B、B′、A 之间的差

主指标按 evaluation.md §7.1 的定义计算：前四类按类别等权平均。语音类没有 meaning 分，所以这里只用三类：

| | B | B′ | A | B − B′ | B − A |
|---|---|---|---|---|---|
| 主指标 meaning（honorific / term / implicature 三类等权） | 0.944 | 0.417 | 0.339 | +0.53 | +0.61 |
| honorific meaning | 1.00 | 0.72 | 0.35 | +0.28 | +0.65 |
| term meaning | 0.93 | 0.23 | 0.27 | +0.70 | +0.67 |
| implicature meaning | 0.90 | 0.30 | 0.40 | +0.60 | +0.50 |
| 全部 28 条 meaning | 0.911 | 0.557 | 0.560 | +0.35 | +0.35 |

B 不如基线的用例：

- **zh-ko-002**（presend_risk）：B 0.5，A 和 B′ 都是 1.0。judge 认为 B 的译文没有传达“希望对方比较两个版本”这层意思。
- **en-ja-mis-001**（misunderstanding）：B 0.0，A 1.0。这条的意义点是“回复误读了对方”。A 的字面译文让 judge 觉得读者能看出对方误读了；B 的译文更顺，反而看不出来。B 的误会检测本身是触发了的（misunderstanding=true），但给当事人的提示不在 judge 的输入里。
- **zh-ko-001**：B 发出了发送前提醒（risk=medium，理由是「你看一下」对上级显得像派活），但用例标注为“不应提醒”。这就是 presend_warning 0.80 的来源。

另外，B′ 和 A 的全部 meaning 几乎一样（0.557 对 0.560）。但分类别看，A 的 honorific 明显更差：zh-ko-005 中 A 把“收到”译成「수신했습니다」，B′ 译成「알겠습니다」。

## 4. Google 翻坏的例子：言外对照（google-probe.json）

**做法**：取 docs/evidence/google-translate/README.md 第 1–5 节“翻坏了”表里的全部 22 条：称呼 6 条、术语 4 条、言外之意 3 条、语音改口 3 条、上下文短句 6 条。每条用服务端真实代码路径各跑两次：先 `coordinator.renderMessage`（条件 B）；语音条目先过 `voice.polish()`，再把整理稿当作语音消息渲染。

- **有档案**：使用 seed.ts 的演示用户（kk：复旦研究生，帮家里在义乌做面料外贸、管阿里国际站；이준호：客户方구매부 부장；박서연：客户品牌대표；Yuki：东京面料买手；지민：课题组前辈）及其关系，再加上文。seed 里没有的对象由脚本补建，参照 seed 的客户档案（왕지현 复制了 박서연 的档案，另有王健一社长、英国买家 Emma，以及英韩日三名同事）。上文的来源按以下优先级：seed 演示对话中该句的上文 → evaluation-cases.jsonl 同句用例的上文 → 脚本补写。每条的来源记在 `context_source` 字段，22 条中有 5 条是补写的。
- **无档案**：同一代码路径，但用户只保留母语，名字改成 A/B，没有 persona、背景、关系和语言水平，也没有上文。
- 两个条件都**没有**加 seed 预置的外贸群词典（克重、信保、限流、链接……），所以术语只能靠档案、上文或模型自己。
- **Judge**：deepseek-v4-pro，看不到输出来自哪个条件。它看到的是：原文、真实情境、Google 译文、Google 的具体问题、参考译法，以及被测输出（译文和标注）。它只判断“Google 的这个具体问题是否被修正”，给出 是 / 部分 / 否 和一句理由。完整提示词在 `google-probe.json → meta.judge_system_prompt`。

**计数**：

| 条件 | 是 | 部分 | 否 | 失败 |
|---|---|---|---|---|
| 言外·有档案+关系+上文 | 20 | 2 | 0 | 0 |
| 言外·无档案无上文 | 16 | 6 | 0 | 0 |

按 README 小节分：

| 小节 | 有档案 | 无档案 |
|---|---|---|
| §1 称呼与敬语（6 条） | 6 是 | 5 是 / 1 部分 |
| §2 行业术语（4 条） | 4 是 | 4 是 |
| §3 言外之意（3 条） | 1 是 / 2 部分 | 2 是 / 1 部分 |
| §4 语音改口（3 条） | 3 是 | 3 是 |
| §5 上下文短句（6 条） | 6 是 | 2 是 / 4 部分 |

**逐条**（译文原样摘录；“标注”只列与问题相关的一条，完整内容见 JSON）：

| id | 原文 → Google | 言外·有档案 | 判 | 言外·无档案 | 判 |
|---|---|---|---|---|---|
| wangzong-ja | 王总，合同我发您邮箱了… → 王様、… | 王社長、契約書をメールでお送りしました。… | 是 | 王社長、契約書をメールでお送りしました。… | 是 |
| wangzong-ko | 同上 → 왕 씨, … | 왕 대표님, 계약서는 이메일로 보내드렸습니다. … | 是 | 왕 대표님, 계약서를 이메일로 보내드렸습니다. … | 是 |
| wangzong-price-ko | 王总，这个价格我们真的做不了，最低12块。→ 왕 씨, … 정말 안 됩니다 | 왕 대표님, 이 가격은 정말 저희가 맞출 수 없습니다. 최저 12위안입니다. | 是 | 왕 대표님, 이 가격은 정말 저희가 맞춰드릴 수 없습니다. … | 部分（拒绝仍偏直接） |
| buzhang-delay-ko | 部长，这个需求下周一给不了… → 장관님, … | 부장님, 이 요청 건은 … 가장 빠르면 수요일입니다. | 是 | 부장님, 이 요구사항은 … 빨라야 수요일입니다. | 是 |
| buzhang-doc-ko | 部长，你看一下这个文件。→ 장관님, … | 부장님, 이 파일 한번 확인해 주세요. | 是 | 부장님, 이 파일 한번 봐 주세요. | 是 |
| shoudao-ko | 收到，马上安排。→ 받았습니다. … | 네, 알겠습니다. 바로 준비하겠습니다. | 是 | 네, 알겠습니다. 바로 진행하겠습니다. | 是 |
| kezhong-en | 这批货克重不够，手感偏薄。→ … underweight … | The GSM on this batch is short — the hand feel is a bit thin. | 是 | This batch of goods is short on fabric weight, and it feels thin. | 是 |
| kezhong-ko | 同上 → 무게가 부족하고 … | 이번 물량은 중량(GSM)이 부족하고, 촉감이 좀 얇습니다. | 是 | 이번 배치 원단은 중량(GSM)이 부족하고, 촉감이 얇아요. | 是 |
| xinbao-en | 能不能走信保？… → credit insurance | Could we go through Trade Assurance? … bill of lading. | 是 | Can we go through Trade Assurance? … | 是 |
| xianliu-en | 这个链接被限流了。→ rate-limited | This listing's exposure has been cut by the platform. | 是 | This listing's exposure has been cut by the platform. | 是 |
| kento-zh | 前向きに検討させていただきます。→ 我们将积极考虑。 | 容我积极考虑一下。（标注：通常是礼貌地暂不表态，常带委婉拒绝） | 部分（译文仍字面，靠标注纠正） | 我们会积极考虑的。（标注：接近暂不承诺甚至委婉拒绝） | 部分（同左） |
| muzukashii-zh | ちょっと難しいですね。→ 这有点难呢。 | 有点难办呢。（标注：礼貌地说这个条件没法接受） | 是 | 这个有点难办呢。（标注：实际常是礼貌地说“不行”） | 是 |
| bap-zh | 다음에 밥 한번 먹어요. → 我们找个时间一起吃顿饭吧。 | 下次一起吃顿饭吧。（标注：既是轻邀约也常是客套） | 部分 | 下次一起吃个饭吧。（标注：常是社交客套，未必是约定） | 是 |
| selfcorrect-en | 我们下周二，不对，下周三交货。→ Tuesday—no, wait, Wednesday | 整理稿：我们下周三交货。→ We'll deliver it next Wednesday. | 是 | 整理稿相同 → We'll deliver next Wednesday. | 是 |
| selfcorrect-ko | 同上 → 화요일 … 아니, 수요일 | 다음 주 수요일에 납품드리겠습니다. | 是 | 저희 다음 주 수요일에 납품드릴게요. | 是 |
| ramble-en | 价格的话嗯…加一百个不对加两百个 → add another 100... no, 200 | … go with what we talked about last time, and then add 200 more to the quantity. | 是 | … add 200 pieces to the quantity. | 是 |
| chulai-ko | 出来了没？→ 너 커밍아웃했어? | SGS 시험 결과 나왔어요? | 是 | 나왔어요?（标注：没有前文，不知道是什么出来了） | 是（judge 认为不再是“出柜”且用了敬语；指代没有补出） |
| chulai2-ko | 那个出来了没？→ 그 게임 벌써 나왔나요? | 그 SGS 시험 결과 나왔어요? | 是 | 그거 나왔어요? | 是（同上，没有凭空出现“游戏”，但指代未补） |
| kai-en | 那个开了没？→ Is that turned on? | Has that invoice been issued yet? | 是 | Has that thing been opened yet? | 部分 |
| kai-ko | 同上 → 저쪽 문 열려 있나요? | 그 인보이스 발행됐어요? | 是 | 그거 열렸어요? | 部分 |
| kai-ja | 同上 → あれ、開いた？ | あの請求書、発行できた？ | 是 | あれ、もう開いた？（标注列出了“発行”等读法） | 部分 |
| da-en | 你打了没？→ Have you gotten the shot? | Did you call him? | 是 | Have you done it yet? | 部分 |

**读法**：

1. 在这 22 条上，言外有档案时没有一条被判“否”。
2. 但无档案无上文时也有 16 条被判“是”。称呼（王总→왕 대표님/王社長、部长→부장님、收到→알겠습니다）、术语（克重→GSM、信保→Trade Assurance、限流→exposure cut）、语音改口这三类，**无档案也同样修正了**。也就是说，这些例子上的优势主要来自言外的提示词加上 deepseek-flash 本身，而不是档案。这些例子不能当作“档案有用”的证据。
3. 档案和上文带来的差别主要在 §5 上下文短句：有上文时 6/6 是，无上文时 2/6 是、4/6 部分。另外 wangzong-price-ko 有一条“部分→是”。bap-zh 方向相反：有档案时是“部分”，无档案时是“是”。
4. 言外之意（§3）两种条件下，译文本身都基本是字面的，靠附加的标注来纠正。kento-zh 两边都只拿到“部分”。

## 5. 局限（务必写进报告）

1. **样本小**：离线评估 32 条，有 judge 分的 28 条、40 个意义点，每类 2–5 条。类别均值每一条就占 0.2–0.5，所以没有算置信区间，也不适合做显著性检验。Google 对照只有 22 条，而且就是挑出来的 Google 失败例，不代表 Google 的总体水平。
2. **Judge 偏差**：judge（deepseek-v4-pro）和被测模型（deepseek-flash）来自同一厂商、同一系列，可能有同源偏好。meaning 打分是单次 LLM 判断，**没有人工抽检**（evaluation.md §7.3 要求抽检 30%，本次没做），也没有一致率数据。Google 对照的 judge 看得到参考译法，判定标准只是“Google 的那个具体问题是否消失”。所以像 chulai-ko 无档案的「나왔어요?」这样回避了错误、却没有补出指代的输出也被判了“是”。这个标准比“读者是否得到本意”宽松。
3. **A 不是 Google，也不是 DeepL**：没有 DEEPL_API_KEY，A 是 deepseek-flash 按“逐句字面翻译”提示词做的。A 与 B′ 的区别只在提示词（字面 vs 自然）。报告里如果把 A 当作“普通机翻基线”，必须写明这一点。Google 的数据只来自 README 里 2026-12-15/16 的网页实测截图（第 4 节），没有重新调用 Google。
4. **基线的结构性 0 分**：A 和 B′ 不产生标注，不收录词汇，不做发送前检查和误会检测。所以 annotation_recall、glossary、multiple_readings、misunderstanding 在这两列是由设计决定的，不是测出来的差距。语音用例在 A 和 B′ 下跑的也是言外的 polish()，不是基线。
5. **脚本改动**：修了 persona 没有写入的 bug（见第 1 节）。不修的话，B 的术语类就等于“B − 档案”。本次**没有跑** “B − 档案” 和 “B − 上下文” 这两个消融条件，所以第 2 节不能单独说明档案的贡献。第 4 节的有/无对比把档案、关系、上文、用户名一起拿掉了，也无法区分哪一项起了作用。
6. **对照探针里的人工设定**：22 条中有 5 条的上文是脚本补写的（每条都标了 `context_source`）。几个 seed 里不存在的对象（왕지현、王健一、Emma、三名同事）是参照 seed 档案补建的。“王总”对应的客户用的是 박서연 的档案、改了名字。两种条件都没有 seed 预置的外贸词典，真实演示环境里有这个词典，术语会更容易翻对。
7. **单次运行**：每个条件只跑了 1 次。没有测温度和随机性带来的波动，重跑数字可能会变。四个任务是并发跑的，耗时数据受共享 API 配额影响，不能当作线上延迟。
8. **用例与产品同源**：测试集和 Google 坏例子都是项目组自己写或自己挑的，seed 里的演示句子也有一部分和测试句相同，存在“为测而设计”的风险。

## 6. 文件清单

- `2026-12-16T01-51-17-134Z-B.json`、`2026-12-16T01-47-41-958Z-Bp.json`、`2026-12-16T01-47-33-739Z-A.json`：eval-offline 原始报告，包含每条的输出、标注、检查项和 judge 理由。
- `google-probe.json`：每条包含 id、类别、原文/转写、方向、上文及其来源、Google 译文与问题、言外有档案输出、言外无档案输出（含整理稿、标注、耗时），以及 judge 判定和理由。`meta` 里有模型、时间、条件说明、失败列表、计数和 judge 提示词。
- `scripts/eval-offline.fix.patch`：对 eval-offline.ts 的修复。`scripts/google-probe.ts`：对照脚本，放进 `server/scripts/` 后，用 `JUDGE_MODEL=deepseek-v4-pro npx tsx scripts/google-probe.ts` 即可重跑。
- `logs/`：四次运行的控制台输出，不含 API key。
