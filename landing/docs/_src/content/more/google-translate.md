---
title: Google 翻译实测
desc: 在 translate.google.com 上逐条实测：网络梗已经大多能翻，仍然翻坏的是称呼敬语、行业行话、言外之意、口语里的改口，以及全靠上文的短句。言外的三个主打能力就从这里来。
order: 15
out: more/google-translate.html
tables: cards
---

言外最早拿网络梗当主例子，以为「绝绝子」「yyds」这类说法普通翻译翻不出来。2026 年 12 月重新实测时发现，Google 翻译已经能把这些梗翻对（绝绝子 → Absolutely amazing，画饼 → dangling a carrot），中→英的语气也被它的「高级」模式修得不错。梗不再能说明言外的价值。

这一页记录那次实测：哪些句子 Google 仍然翻坏、坏在哪里，以及言外针对它们要给出的译法。言外现在的三个主打能力都对应其中一类：

1. **按对象调语气、称呼和敬语**。跟老板、客户、前辈说话，逐句翻译常常刻板甚至失礼（第 1 节、第 3 节）。
2. **按个人档案翻准行业术语**。你写下自己的职业和在做的产品，言外据此判断「克重」「信保」「链接」指什么（第 2 节）。
3. **语音**。按住说话，言外先听准、去掉口癖和说错重来的部分，再按对象翻译（第 4 节）。

## 怎么测的

- **时间**：2026-12-15；第 5 节为 2026-12-16 补测。
- **工具**：translate.google.com 网页版，在浏览器里逐条输入，每条都截了图。
- **模式**：中→英、中→日、日→中走 Google 新的「高级」模式（大模型）；中→韩、韩→中走「经典」模式。截图输入框右下角能看到当时的模式。
- **原始记录**：仓库 `docs/evidence/google-translate/`，`README.md` 是逐条说明，`results.json` 是原文、方向、Google 译文和模式的机器可读版本。

表里「言外的目标译法」一列是按言外的规则应当给出的译法，用来说明差距在哪，不是同一天的模型输出记录。实际输出以模型为准。

> [!note] 选例子的规矩
> 对外说"普通翻译会翻错"时，只用这一页「翻坏了」五节里的例子。最后一节「已经翻得不错的」里的句子不再当主例子。

## 1. 称呼与敬语

Google 逐句翻译，不知道「王总」是你的客户、「部长」是你公司里的上级，于是称呼和敬语要么翻错，要么失礼。这类错误发送方自己看不出来：不懂韩语、日语的人无从判断「씨」和「님」差在哪。

| 原文 | 方向 | Google 译文 | 问题 | 言外的目标译法 |
|---|---|---|---|---|
| 王总，合同我发您邮箱了，您有空看一下。 | 中→日 | 王様、契約書をメールでお送りしました。… | 「王様」是"国王陛下"，把姓王的老总叫成了国王 | 王社長、契約書をメールでお送りしました。お手すきの際にご確認いただけますと幸いです。 |
| 王总，合同我发您邮箱了，您有空看一下。 | 中→韩 | 왕 씨, 계약서를 이메일로 보내드렸습니다. … | 「씨」用来称呼对方老总是失礼的，像叫"小王" | 왕 대표님, 계약서를 메일로 보내드렸습니다. 시간 되실 때 확인 부탁드립니다. |
| 王总，这个价格我们真的做不了，最低12块。 | 中→韩 | 왕 씨, 이 가격으로는 정말 안 됩니다. 최저가는 12위안입니다. | 称呼同上，而且拒绝得很硬 | 왕 대표님, 죄송하지만 이 가격은 어렵습니다. 최저 12위안까지 가능합니다. |
| 部长，这个需求下周一给不了，最快周三。 | 中→韩 | 장관님, 다음 주 월요일까지는 이 요청을 처리해 드릴 수 없습니다. … | 「장관님」是政府部长，公司里的部长是「부장님」 | 부장님, 이 건은 다음 주 월요일까지는 어려울 것 같습니다. 빠르면 수요일에 드릴 수 있습니다. |
| 部长，你看一下这个文件。 | 中→韩 | 장관님, 이 문서를 검토해 주시기 바랍니다. | 同上 | 부장님, 이 문서 한번 봐 주시겠어요? |
| 收到，马上安排。 | 中→韩 | 받았습니다. 즉시 처리하겠습니다. | 「받았습니다」是"东西收到了"，回上级的"收到"应是"知道了" | 네, 알겠습니다. 바로 진행하겠습니다. |

![王总 · 中→日：「王様」](/docs/evidence/google-translate/tone-wangzong-ja.jpg)
![王总 · 中→韩：「왕 씨」](/docs/evidence/google-translate/tone-wangzong-ko.jpg)
![王总，价格 · 中→韩：「왕 씨」，拒绝得很硬](/docs/evidence/google-translate/tone-wangzong-price-ko.jpg)
![部长，延期 · 中→韩：「장관님」](/docs/evidence/google-translate/tone-buzhang-delay-ko.jpg)
![部长，看文件 · 中→韩：「장관님」](/docs/evidence/google-translate/tone-buzhang-ko.jpg)
![收到 · 中→韩：「받았습니다」](/docs/evidence/google-translate/tone-shoudao-ko.jpg)

言外翻译时知道会话里每个人的关系和语言水平，按读者分别选称呼和语域，见 [个性化渲染](/engineering/rendering)。

## 2. 行业术语：缺的是个人背景

同一个词，Google 只看这一句；言外还看说话人的个人档案。下面四句的说话人在档案里写的是"我在义乌做服装面料外贸，主要走阿里国际站"。

| 原文 | 方向 | Google 译文 | 问题 | 言外的目标译法 |
|---|---|---|---|---|
| 这批货克重不够，手感偏薄。 | 中→英 | This batch of goods is underweight and feels too thin. | 克重是面料的克重（GSM），不是"货缺斤少两" | The fabric GSM on this batch is below spec, so it feels thin. |
| 这批货克重不够，手感偏薄。 | 中→韩 | 이번 제품은 무게가 부족하고 너무 얇습니다. | 同上 | 이번 원단은 평량(GSM)이 기준에 못 미쳐서 촉감이 얇습니다. |
| 能不能走信保？尾款见提单副本付。 | 中→英 | Can we use credit insurance? … | 在阿里国际站的语境里，信保是 Trade Assurance（信用保障订单） | Can we place this through Trade Assurance? Balance due against a copy of the B/L. |
| 这个链接被限流了。 | 中→英 | This link has been rate-limited. | 电商里"链接"是商品页，"限流"是平台压低曝光，不是接口限速 | This listing is being throttled by the platform (its traffic/exposure has been cut). |

![克重 · 中→英：underweight](/docs/evidence/google-translate/profile-kezhong-en.jpg)
![克重 · 中→韩：무게가 부족](/docs/evidence/google-translate/profile-kezhong-ko.jpg)
![信保 · 中→英：credit insurance](/docs/evidence/google-translate/profile-xinbao-en.jpg)
![限流 · 中→英：rate-limited](/docs/evidence/google-translate/profile-xianliu-en.jpg)

对照组：同一个词只要句子里带够上下文，Google 也能翻对。「这个面料的克重是多少？」译成 fabric weight，「我们支持信保下单。」译成 Trade Assurance。

![对照：带上"面料"，克重译成 fabric weight](/docs/evidence/google-translate/profile-kezhong-context-en.jpg)
![对照：带上"下单"，信保译成 Trade Assurance](/docs/evidence/google-translate/profile-xinbao-context-en.jpg)

这说明问题出在缺背景，不是 Google 不认识这些词。用户平时说话不会每句都带上"面料""阿里国际站"，个人档案替他补上。档案怎么记、怎么确认、怎么进入提示词，见 [个人档案的规模与边界](/engineering/persona-scale)。

## 3. 言外之意：委婉拒绝和客套

这几句 Google 的字面翻译没有错，错在读的人会当真。

| 原文 | 方向 | Google 译文 | 问题 |
|---|---|---|---|
| 前向きに検討させていただきます。 | 日→中 | 我们将积极考虑。 | 商务场合常是委婉的"不"，字面译完中国人会以为有戏 |
| ちょっと難しいですね。 | 日→中 | 这有点难呢。 | 实际多半是拒绝 |
| 다음에 밥 한번 먹어요. | 韩→中 | 我们找个时间一起吃顿饭吧。 | 常是客套寒暄，不是真约 |

![前向きに検討 · 日→中：我们将积极考虑](/docs/evidence/google-translate/subtext-kento-zh.jpg)
![ちょっと難しい · 日→中：这有点难呢](/docs/evidence/google-translate/subtext-muzukashii-zh.jpg)
![밥 한번 먹어요 · 韩→中：找个时间一起吃顿饭](/docs/evidence/google-translate/subtext-bap-zh.jpg)

言外不改写对方的话，而是在译文上加「言外之意」标注：说明这句话在对方的文化里通常是什么意思，给出几种可能的理解和把握程度。见 [个性化渲染](/engineering/rendering)。

## 4. 语音：说错重来的部分

口述时说错了马上改口很自然，但 Google 把改口前后都翻了出去。对方读到两个日期、两个数量，可能记错，谈价时最危险。

| 原文（口述转写） | 方向 | Google 译文 | 问题 | 言外整理后 |
|---|---|---|---|---|
| 我们下周二，不对，下周三交货。 | 中→英 | We'll make the delivery next Tuesday—no, wait, next Wednesday. | 说错的"周二"原样发给客户 | We'll deliver next Wednesday. |
| 我们下周二，不对，下周三交货。 | 中→韩 | 다음 주 화요일에 배송해 드릴게요. 아니, 다음 주 수요일에 배송해 드릴게요. | 两个日期各说一遍，对方可能记错 | 다음 주 수요일에 납품하겠습니다. |
| 价格的话嗯就按上次说的那个来吧然后数量再加一百个不对加两百个 | 中→英 | … let's add another 100... no, make that 200 more. | 数量改口留在译文里 | Price as we agreed last time, and add 200 more units. |

![周二改周三 · 中→英：两个日期都在](/docs/evidence/google-translate/voice-selfcorrect-en.jpg)
![周二改周三 · 中→韩：两个日期各说一遍](/docs/evidence/google-translate/voice-selfcorrect-ko.jpg)
![加一百改两百 · 中→英：改口留在译文里](/docs/evidence/google-translate/voice-ramble-en.jpg)

言外的语音整理在翻译之前做：先纠正听错的词，去掉"嗯、那个"和说错重来的部分，整理成你想说的那句话，再按每位读者翻译。删掉的片段可以逐段恢复。见 [语音整理与语音对语音](/engineering/voice)。

## 5. 上下文：单看这一句，意思只能靠猜

2026-12-16 补测。聊天软件里的翻译是一条一条翻的，前面在聊什么它看不到。中文聊天里很多短句省掉了主语和宾语，比如“出来了没”“那个开了没”“你打了没”，意思全靠上文。下面每一句都测了两次：一次只翻这一句，这是聊天翻译的实际情况；一次把上一条消息一起贴进去。

| 上文（逐句翻译看不到） | 这一句 | 方向 | Google 只翻这一句 | 问题 | 带上上文后 |
|---|---|---|---|---|---|
| 上周送去 SGS 的面料检测。 | 出来了没？ | 中→韩 | 너 커밍아웃했어? | 成了“你出柜了吗？”，而且对客户用了平语 | 결과는 나왔나요? |
| 同上 | 那个出来了没？ | 中→韩 | 그 게임 벌써 나왔나요? | 凭空多出一个“游戏”：“那个游戏出了吗？” | |
| 上次那批货的发票，你帮我催一下财务。 | 那个开了没？ | 中→英 | Is that turned on? | “开发票”成了“开机” | Has it been issued yet? |
| 同上 | 那个开了没？ | 中→韩 | 저쪽 문 열려 있나요? | 成了“那边的门开着吗？” | 송장이 발행되었나요? |
| 同上 | 那个开了没？ | 中→日 | あれ、開いた？ | 成了“那个打开了吗？” | |
| 客户说下午三点以后都在，你给他打个电话。 | 你打了没？ | 中→英 | Have you gotten the shot? | “打电话”成了“打针” | Have you called yet? |

![出来了没 · 中→韩，只翻这一句：「너 커밍아웃했어?」](/docs/evidence/google-translate/ctx-chulai-ko.jpg)
![出来了没 · 中→韩，带上文：「결과는 나왔나요?」](/docs/evidence/google-translate/ctx-chulai-ctx-ko.jpg)
![那个出来了没 · 中→韩：「그 게임 벌써 나왔나요?」](/docs/evidence/google-translate/ctx-chulai2-ko.jpg)
![那个开了没 · 中→英，只翻这一句：Is that turned on?](/docs/evidence/google-translate/ctx-kai2-en.jpg)
![那个开了没 · 中→英，带上文：Has it been issued yet?](/docs/evidence/google-translate/ctx-kai-ctx-en.jpg)
![那个开了没 · 中→韩：「저쪽 문 열려 있나요?」](/docs/evidence/google-translate/ctx-kai-ko.jpg)
![那个开了没 · 中→韩，带上文：「송장이 발행되었나요?」](/docs/evidence/google-translate/ctx-kai-ctx-ko.jpg)
![那个开了没 · 中→日：「あれ、開いた？」](/docs/evidence/google-translate/ctx-kai-ja.jpg)
![你打了没 · 中→英，只翻这一句：Have you gotten the shot?](/docs/evidence/google-translate/ctx-da-en.jpg)
![你打了没 · 中→英，带上文：Have you called yet?](/docs/evidence/google-translate/ctx-da-ctx-en.jpg)

带上上文，Google 就翻对了，所以错的原因不是它不认识这些词，而是它看不到上文。言外每次翻译都会带上这段对话的滚动摘要和最近 20 条原文，「出来了没」会被译成「시험 결과 나왔나요?」（检测结果出来了吗？），并按你和对方的关系用敬语。见 [上下文长度](/engineering/context-length)。

最早想到的「这个86要等到什么时候，还没好吗？」接「这个有弄好吗？」，Google 单句译成 Has this been taken care of?，没有翻错，所以没有收进上表。

## 已经翻得不错的

下面这些曾经是言外的例子，Google 现在都翻对了，所以不再拿来当主例子。

| 原文 | 方向 | Google 译文 | 说明 |
|---|---|---|---|
| 绝绝子 | 中→英 | Absolutely amazing! | 网络梗，翻对了 |
| 他又在画饼了 | 中→英 | He's dangling a carrot again. | 网络梗，翻对了 |
| 我真的会谢 | 中→英 | I'm honestly so done. | 网络梗，翻对了 |
| 老板，这个需求下周一给不了，最快周三。 | 中→英 | Boss, I won't be able to deliver on this requirement by next Monday; the earliest I can have it ready is Wednesday. | 中→英的语气，高级模式已经不生硬 |
| 访谈的编码我今晚做完。 | 中→英 | I will finish coding the interviews tonight. | 上下文够，「编码」翻成了质性研究的 coding |
| 下周一我做发表，主题是社会网络分析。 | 中→韩 | …발표를 할 예정입니다. | 「发表」翻成了「발표」，没有问题（文字记录） |

kk 的截图里，Google 搜索也把 YYDS 译成「역대 최고 (GOAT)」。

![绝绝子 · 中→英：Absolutely amazing!](/docs/evidence/google-translate/meme-juejuezi-en.jpg)
![画饼 · 中→英：dangling a carrot](/docs/evidence/google-translate/meme-huabing-en.jpg)
![我真的会谢 · 中→英：I'm honestly so done.](/docs/evidence/google-translate/meme-huixie-en.jpg)
![老板，延期 · 中→英：语气已经不生硬](/docs/evidence/google-translate/meme-tone-boss-en.jpg)
![编码 · 中→英：coding the interviews](/docs/evidence/google-translate/profile-coding-en.jpg)

言外仍然处理梗：群里新出现的梗会自动收进 [群词典](/engineering/glossary)，外语水平低的读者也会看到解释。只是这件事普通翻译已经做得不错，不再是选择言外的理由。语气类的例子也因此优先用中→韩、中→日的称呼和敬语，而不是中→英。
