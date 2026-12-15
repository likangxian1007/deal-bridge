# Google 翻译实测：哪些例子它真的翻不好

**测试时间**：2026-12-15，translate.google.com 网页版（浏览器实际操作，每条都有截图）。中→英、中→日走的是 Google 新的「高级」模式（大模型），中→韩、韩→中走「经典」模式；截图右下角能看到当时的模式。

**结论先说**：梗和网络用语 Google 已经大多能翻（绝绝子 → Absolutely amazing，画饼 → dangling a carrot），中→英的语气也被高级模式修得不错。它仍然翻坏、而且翻坏了用户自己看不出来的，集中在五类：**称呼与敬语**、**行业行话**、**言外之意**、**口语里说错重来的部分**，以及**省掉主语宾语、全靠上文的短句**（第 5 节，2026-12-16 补测）。对外展示只用下面「翻坏了」表里的例子。

## 翻坏了（可以当对外例子）

### 1. 对象关系与语气：称呼、敬语

| 原文 | 方向 | Google 译文 | 问题 | 言外应给出 | 截图 |
|---|---|---|---|---|---|
| 王总，合同我发您邮箱了，您有空看一下。 | 中→日 | 王様、契約書をメールでお送りしました。… | 「王様」是“国王陛下”，把姓王的老总叫成了国王 | 王社長、契約書をメールでお送りしました。お手すきの際にご確認いただけますと幸いです。 | [tone-wangzong-ja.jpg](tone-wangzong-ja.jpg) |
| 王总，合同我发您邮箱了，您有空看一下。 | 中→韩 | 왕 씨, 계약서를 이메일로 보내드렸습니다. … | 「씨」用来称呼对方老总是失礼的，像叫“小王” | 왕 대표님, 계약서를 메일로 보내드렸습니다. 시간 되실 때 확인 부탁드립니다. | [tone-wangzong-ko.jpg](tone-wangzong-ko.jpg) |
| 王总，这个价格我们真的做不了，最低12块。 | 中→韩 | 왕 씨, 이 가격으로는 정말 안 됩니다. 최저가는 12위안입니다. | 同上，而且拒绝得很硬 | 왕 대표님, 죄송하지만 이 가격은 어렵습니다. 최저 12위안까지 가능합니다. | [tone-wangzong-price-ko.jpg](tone-wangzong-price-ko.jpg) |
| 部长，这个需求下周一给不了，最快周三。 | 中→韩 | 장관님, 다음 주 월요일까지는 이 요청을 처리해 드릴 수 없습니다. … | 「장관님」是政府部长（部长级官员），公司里的部长是「부장님」 | 부장님, 이 건은 다음 주 월요일까지는 어려울 것 같습니다. 빠르면 수요일에 드릴 수 있습니다. | [tone-buzhang-delay-ko.jpg](tone-buzhang-delay-ko.jpg) |
| 部长，你看一下这个文件。 | 中→韩 | 장관님, 이 문서를 검토해 주시기 바랍니다. | 同上 | 부장님, 이 문서 한번 봐 주시겠어요? | [tone-buzhang-ko.jpg](tone-buzhang-ko.jpg) |
| 收到，马上安排。 | 中→韩 | 받았습니다. 즉시 처리하겠습니다. | 「받았습니다」是“东西收到了”，回上级的“收到”应是“知道了” | 네, 알겠습니다. 바로 진행하겠습니다. | [tone-shoudao-ko.jpg](tone-shoudao-ko.jpg) |

### 2. 个人背景决定的行业术语

同一个词，Google 只看这一句；言外看你的档案（比如“我在义乌做服装面料外贸，主要走阿里国际站”）。

| 原文 | 方向 | Google 译文 | 问题 | 言外应给出 | 截图 |
|---|---|---|---|---|---|
| 这批货克重不够，手感偏薄。 | 中→英 | This batch of goods is underweight and feels too thin. | 克重是面料的克重（GSM），不是“货缺斤少两” | The fabric GSM on this batch is below spec, so it feels thin. | [profile-kezhong-en.jpg](profile-kezhong-en.jpg) |
| 这批货克重不够，手感偏薄。 | 中→韩 | 이번 제품은 무게가 부족하고 너무 얇습니다. | 同上 | 이번 원단은 평량(GSM)이 기준에 못 미쳐서 촉감이 얇습니다. | [profile-kezhong-ko.jpg](profile-kezhong-ko.jpg) |
| 能不能走信保？尾款见提单副本付。 | 中→英 | Can we use credit insurance? … | 信保在阿里国际站语境里是 Trade Assurance（信用保障订单） | Can we place this through Trade Assurance? Balance due against a copy of the B/L. | [profile-xinbao-en.jpg](profile-xinbao-en.jpg) |
| 这个链接被限流了。 | 中→英 | This link has been rate-limited. | 电商里“链接”是商品页，“限流”是平台压低曝光，不是接口限速 | This listing is being throttled by the platform (its traffic/exposure has been cut). | [profile-xianliu-en.jpg](profile-xianliu-en.jpg) |

对照：同一个词只要上下文给够，Google 也能翻对（「这个面料的克重是多少？」→ fabric weight，[截图](profile-kezhong-context-en.jpg)；「我们支持信保下单。」→ Trade Assurance，[截图](profile-xinbao-context-en.jpg)）。这正说明问题出在**缺背景**：用户平时说话不会每句都带上“面料”“阿里国际站”，个人档案替他补上。

### 3. 言外之意（委婉拒绝、客套）

| 原文 | 方向 | Google 译文 | 问题 | 截图 |
|---|---|---|---|---|
| 前向きに検討させていただきます。 | 日→中 | 我们将积极考虑。 | 商务场合常是委婉的“不”，字面译完中国人会以为有戏 | [subtext-kento-zh.jpg](subtext-kento-zh.jpg) |
| ちょっと難しいですね。 | 日→中 | 这有点难呢。 | 实际多半是拒绝 | [subtext-muzukashii-zh.jpg](subtext-muzukashii-zh.jpg) |
| 다음에 밥 한번 먹어요. | 韩→中 | 我们找个时间一起吃顿饭吧。 | 常是客套寒暄，不是真约 | [subtext-bap-zh.jpg](subtext-bap-zh.jpg) |

### 4. 语音：口语里说错重来

| 原文（口述转写） | 方向 | Google 译文 | 问题 | 言外整理后 | 截图 |
|---|---|---|---|---|---|
| 我们下周二，不对，下周三交货。 | 中→英 | We’ll make the delivery next Tuesday—no, wait, next Wednesday. | 说错的“周二”原样发给客户 | We’ll deliver next Wednesday. | [voice-selfcorrect-en.jpg](voice-selfcorrect-en.jpg) |
| 我们下周二，不对，下周三交货。 | 中→韩 | 다음 주 화요일에 배송해 드릴게요. 아니, 다음 주 수요일에 배송해 드릴게요. | 两个日期各说一遍，对方可能记错 | 다음 주 수요일에 납품하겠습니다. | [voice-selfcorrect-ko.jpg](voice-selfcorrect-ko.jpg) |
| 价格的话嗯就按上次说的那个来吧然后数量再加一百个不对加两百个 | 中→英 | … let’s add another 100... no, make that 200 more. | 数量改口留在译文里，谈价时最危险 | Price as we agreed last time, and add 200 more units. | [voice-ramble-en.jpg](voice-ramble-en.jpg) |

### 5. 上下文：单看这一句，意思是猜的

**测试时间**：2026-12-16，同样在网页版。聊天软件里的翻译是一条消息一条消息地翻，前面在聊什么，翻译看不到。中文聊天里大量的短句省掉了主语和宾语（“出来了没”“那个开了没”“你打了没”），意思全靠上文。下表每一句都测了两次：只翻这一句（聊天翻译的实际情况），和把上一条消息一起贴进去。只要带上上文，Google 就翻对了，说明错的原因确实是缺上下文。

| 上文（翻译看不到） | 这一句 | 方向 | Google 只翻这一句 | 问题 | 带上上文后 Google 的译文 | 言外应给出 | 截图 |
|---|---|---|---|---|---|---|---|
| 上周送去 SGS 的面料检测。 | 出来了没？ | 中→韩 | 너 커밍아웃했어? | 成了“你出柜了吗？”，还是对客户用的平语 | 결과는 나왔나요? | 시험 결과 나왔나요? | [单句](ctx-chulai-ko.jpg) · [带上文](ctx-chulai-ctx-ko.jpg) |
| 同上 | 那个出来了没？ | 中→韩 | 그 게임 벌써 나왔나요? | 凭空多出一个“游戏”：“那个游戏出了吗？” | | 그 시험 결과 나왔나요? | [单句](ctx-chulai2-ko.jpg) |
| 上次那批货的发票，你帮我催一下财务。 | 那个开了没？ | 中→英 | Is that turned on? | “开发票”成了“开机” | Has it been issued yet? | Has the invoice been issued yet? | [单句](ctx-kai2-en.jpg) · [带上文](ctx-kai-ctx-en.jpg) |
| 同上 | 那个开了没？ | 中→韩 | 저쪽 문 열려 있나요? | 成了“那边的门开着吗？” | 송장이 발행되었나요? | 송장 발행됐나요? | [单句](ctx-kai-ko.jpg) · [带上文](ctx-kai-ctx-ko.jpg) |
| 同上 | 那个开了没？ | 中→日 | あれ、開いた？ | “那个打开了吗？” | | 請求書はもう発行されましたか？ | [单句](ctx-kai-ja.jpg) |
| 客户说下午三点以后都在，你给他打个电话。 | 你打了没？ | 中→英 | Have you gotten the shot? | “打电话”成了“打针” | Have you called yet? | Have you called the client yet? | [单句](ctx-da-en.jpg) · [带上文](ctx-da-ctx-en.jpg) |

kk 最早想到的例子「这个86要等到什么时候，还没好吗？」之后的「这个有弄好吗？」，Google 单句译成 Has this been taken care of?（[截图](ctx-hao-en.jpg)），没有错，所以没收进上表。

## 没翻坏（不要再当主例子）

| 原文 | 方向 | Google 译文 | 截图 |
|---|---|---|---|
| 绝绝子 | 中→英 | Absolutely amazing! | [meme-juejuezi-en.jpg](meme-juejuezi-en.jpg) |
| 他又在画饼了 | 中→英 | He’s dangling a carrot again. | [meme-huabing-en.jpg](meme-huabing-en.jpg) |
| 我真的会谢 | 中→英 | I’m honestly so done. | [meme-huixie-en.jpg](meme-huixie-en.jpg) |
| 老板，这个需求下周一给不了，最快周三。 | 中→英 | Boss, I won’t be able to deliver on this requirement by next Monday; the earliest I can have it ready is Wednesday. | [meme-tone-boss-en.jpg](meme-tone-boss-en.jpg) |
| 访谈的编码我今晚做完。 | 中→英 | I will finish coding the interviews tonight. | （文字记录，见 results.json） |
| 下周一我做发表，主题是社会网络分析。 | 中→韩 | …발표를 할 예정입니다. | （文字记录） |

kk 截图里 Google 搜索把 YYDS 译成「역대 최고 (GOAT)」也属这一类。注意：中→英的语气问题（“对老板太硬”）在 Google 高级模式下已经明显改善，所以语气类例子优先用中→韩、中→日的称呼和敬语。

`results.json` 是每条的原文、方向和 Google 译文的机器可读版本。
