# 相关工作素材（供课程报告“相关工作”部分使用）

> 核对说明：下表“已核对”的条目，研究线程于 2026-12-02 打开原始页面（arXiv / 出版方 / 官方产品页）逐一核对过标题、作者和核心结论；“经典文献”为本领域广泛引用、信息稳定的文献，未在本次重新打开页面，写进报告前建议在 Google Scholar 再点开确认一次。没有任何一条是凭印象编造的；凡是信息不全的地方都已标出“待核”。产品信息来自官网或媒体报道，以访问日期为准，可能随版本更新变化。

## 1. 可直接改写进报告的段落

### 1.1 人机协作的设计来源：SparkTales

SparkTales（Zhao 等，2026）面向跨语言儿童协作讲故事场景，设计了一个支持“协调者”的 AI 系统：AI 为协调者提供故事框架、提问建议等支持，由协调者把控整个活动，用户研究显示它提升了协调者效率和儿童参与度。本项目借鉴的不是讲故事的任务本身，而是它的人机分工思路：**AI 在幕后提供理解与表达的“支架”，人保留最终决定权**。在 DealBridge 中，“协调者”对应外贸卖家本人：AI 负责解释俚语、提示潜台词、润色回复、核对数字，但每一条发出去的消息都必须经过卖家确认。

### 1.2 机器翻译降低了跨境贸易的语言成本，但只解决了“字面”

Brynjolfsson、Hui 和 Liu（2019）利用 eBay 引入机器翻译系统这一自然实验发现，机器翻译上线后平台出口量增长约 17.5%，并把效果解释为翻译显著降低了跨语言搜索与沟通成本。这说明语言障碍确实是跨境电商的真实成本。但他们研究的是商品标题等相对规范的文本；买卖双方在议价、售后中的聊天充满口语、缩写和委婉表达，现有翻译工具对这类文本的处理正是本项目关注的空白。

### 1.3 大模型翻译的能力边界：俚语、文化与语用

Hendy 等（2023）对 GPT 系列模型的系统评测表明，大语言模型在高资源语言对上的翻译质量已经可以与专用翻译系统竞争，这为本项目直接用大模型做“理解+改写”提供了可行性依据。但在非正式语言上问题依然明显：Sun、Zemel 和 Xu（2022）指出俚语的含义高度依赖语境，并提出利用语境和语义信息改进俚语解释，进而改善俚语的机器翻译；CSM-MTBench（2026）专门针对中文社交媒体文本（俚语、新词、风格化表达）构建翻译基准，发现 20 多个模型在语气和风格保持上差异很大；Yang 等（2025）对中文成语翻译的评测显示，最好的系统仍有约 28% 的成语译错，且常用自动指标与人工判断相关性弱；Yao 等（2023）构建了带文化专有项标注的翻译基准，发现大模型比传统神经翻译更会利用文化知识，但仍需专门评估。这些工作共同说明：**“译对字面”和“传达说话人的真实意图”是两件事**，后者需要额外的解释与核对机制，也需要专门的评测数据。这也是本项目自建带“潜台词”和“关键数字”标注的评测集的原因。

### 1.4 以人为中心的机器翻译：信任与核对

HCI 领域已经关注到普通用户在使用翻译时“看不懂译文、无法判断对错”的困境。Liebling 等（2020）的三项实地研究发现，移动翻译工具对简短的事务性交流（包括商业和工作场景）有效，但在较长的真实对话中容易失效，用户对译文的信任与能否看到自己话语的准确转写密切相关。Robertson 等（2021）基于用户调查提出了以人为中心的机器翻译的三个设计方向：帮助用户写出更好的输入、帮助用户理解译文、增加交互性与适应性。Deng 等（2022）在医疗场景中访谈 20 名医生，发现由于信任不足，机器翻译往往只是“最后的选择”，并呼吁针对具体场景研究如何建立“恰当的信任”。Ki、Duh 和 Carpuat（2025）通过 73 人实验比较了几种质量反馈方式，发现**回译（back-translation）和问答式核对表**能显著提升用户判断“这条译文能不能发”的准确率，而单纯的错误高亮效果不明显。Savoldi 等（2025）进一步指出，大模型聊天式翻译让普通用户的过度依赖问题更加突出，可用性、信任和用户的翻译素养是三个关键因素。

DealBridge 的“说给买家”流程直接对应这些发现：口语输入后先展示润色结果（对应“帮用户写好输入”），英文回复附带回译和数字核对（对应“帮用户理解译文”和 Ki 等的回译结论），最终由用户确认发送（对应“恰当信任”而非盲目依赖）。

### 1.5 语音输入与 AI 润色产品

近两年出现了一类“说话即成文”的语音输入产品。Typeless 宣称可以去掉口头填充词、重复和自我纠正，按应用场景调整语气，并支持把语音直接变成可发送的翻译消息；Wispr Flow 类似地把口述转成润色后的文字，支持按应用设置正式或随意的风格、个人词典，覆盖 100 多种语言的听写（官网未宣称翻译功能）；MosMos（mosmos.io）提供“原样输出 / 改善语法 / 改写为精简稿”多档润色，以及选中文本后解释、翻译或改写的功能。这类产品证明了“口语 → 书面”的润色体验已被用户接受，但它们是通用工具，**不理解交易上下文**：不会核对价格、数量是否和之前说的一致，也不会提醒报价低于底价。

### 1.6 跨境电商沟通工具

面向跨境电商的客服聊天平台（如 SaleSmartly）提供 134 种语言的实时翻译、自动识别客户语言、“翻译后发送”等功能，主要解决多渠道客服的效率问题；翻译硬件（如 Timekettle W4 Pro 耳机支持 40 种语言的通话实时翻译，科大讯飞翻译耳机/翻译机面向展会谈判、外贸等场景）主要解决“当面或通话中听得见、说得出”的问题。这两类产品都以“准确、快速地翻译”为目标，很少在翻译之外解释对方的语气和潜台词，也不支持卖家把自己的业务约束（底价、起订量、交期）纳入沟通过程。

## 2. 竞品对比表（可放进报告）

| 能力 | 通用机器翻译 | SaleSmartly 类客服平台 | Timekettle / 讯飞翻译硬件 | Typeless / Wispr Flow / MosMos | **DealBridge（本项目）** |
|---|---|---|---|---|---|
| 主要场景 | 通用文本 | 多渠道客服聊天 | 面对面 / 通话 | 通用语音输入 | 外贸议价与售后聊天 |
| 外语 → 中文翻译 | ✓ | ✓ | ✓ | 部分（翻译为附加功能） | ✓ |
| 俚语 / 行话卡片解释 | ✗ | ✗ | ✗ | ✗ | ✓ |
| 语气、紧急度、潜台词提示 | ✗ | ✗ | ✗ | ✗ | ✓ |
| 建议向对方追问的问题 | ✗ | ✗ | ✗ | ✗ | ✓ |
| 中文口语 → 得体商务英文 | 仅直译 | 仅直译 | 仅直译 | ✓（但不针对商务语境） | ✓ |
| 回译核对 | 需手动 | ✗ | ✗ | ✗ | ✓ |
| 价格/数量/交期数字核对 | ✗ | ✗ | ✗ | ✗ | ✓ |
| 违反业务档案（底价、起订量、交期）标红 | ✗ | ✗ | ✗ | ✗ | ✓ |
| 谈判回顾（已谈条款、待办、个人俚语本） | ✗ | 有聊天记录 | 有通话摘要（Timekettle 宣称） | MosMos 有会议纪要 | ✓ |
| 发送前用户确认 | — | 可选 | 实时、无确认 | 可编辑 | 强制确认 |

> 表中“✗”表示在 2026-12-02 查阅的官网/报道中**未看到**该功能的宣传，不代表产品一定没有；写报告时建议用“据公开资料”来限定。

## 3. 参考文献

### 已核对（2026-12-02 打开原文核对）

1. Zhao, W., Zhang, P., Gu, H., Zhou, H., Huo, X., Wang, L., Zheng, W., Lu, T., & Gu, N. (2026). SparkTales: Facilitating Cross-Language Collaborative Storytelling through Coordinator-AI Collaboration. arXiv:2603.04806. https://arxiv.org/abs/2603.04806 〔课程资料标注发表于 CHI 2026；arXiv 页面未写会议与 DOI，正式引用前请在 ACM DL 上确认 DOI〕
2. Brynjolfsson, E., Hui, X., & Liu, M. (2019). Does Machine Translation Affect International Trade? Evidence from a Large Digital Platform. *Management Science*, 65(12), 5449–5460. https://doi.org/10.1287/mnsc.2019.3388 （工作论文版：NBER Working Paper 24917, 2018）
3. Liebling, D. J., Lahav, M., Evans, A., Donsbach, A., Holbrook, J., Smus, B., & Boran, L. (2020). Unmet Needs and Opportunities for Mobile Translation AI. In *Proceedings of CHI 2020*. https://doi.org/10.1145/3313831.3376260
4. Robertson, S., Deng, W. H., Gebru, T., Mitchell, M., Liebling, D. J., Lahav, M., Heller, K., Díaz, M., Bengio, S., & Salehi, N. (2021). Three Directions for the Design of Human-Centered Machine Translation. Google Research. https://research.google/pubs/three-directions-for-the-design-of-human-centered-machine-translation/ 〔他人引用中标为 EACL 2021 HCI+NLP Workshop，待核〕
5. Deng, W. H., Mehandru, N., Robertson, S., & Salehi, N. (2022). Beyond General Purpose Machine Translation: The Need for Context-specific Empirical Research to Design for Appropriate User Trust. arXiv:2205.06920. https://arxiv.org/abs/2205.06920
6. Ki, D., Duh, K., & Carpuat, M. (2025). Should I Share this Translation? Evaluating Quality Feedback for User Reliance on Machine Translation. arXiv:2505.24683. https://arxiv.org/abs/2505.24683
7. Savoldi, B., Ramponi, A., Negri, M., & Bentivogli, L. (2025). Translation in the Hands of Many: Centering Lay Users in Machine Translation Interactions. arXiv:2502.13780. https://arxiv.org/abs/2502.13780
8. Hendy, A., Abdelrehim, M., Sharaf, A., Raunak, V., Gabr, M., Matsushita, H., Kim, Y. J., Afify, M., & Awadalla, H. H. (2023). How Good Are GPT Models at Machine Translation? A Comprehensive Evaluation. arXiv:2302.09210. https://arxiv.org/abs/2302.09210
9. Sun, Z., Zemel, R., & Xu, Y. (2022). Semantically Informed Slang Interpretation. arXiv:2205.00616. https://arxiv.org/abs/2205.00616
10. Yao, B., Jiang, M., Bobinac, T., Yang, D., & Hu, J. (2023). Benchmarking Machine Translation with Cultural Awareness. arXiv:2305.14328. https://arxiv.org/abs/2305.14328
11. Yang, C., Dou, Y., Heineman, D., Wu, X., & Xu, W. (2025). Evaluating LLMs on Chinese Idiom Translation. arXiv:2508.10421. https://arxiv.org/abs/2508.10421
12. CSM-MTBench：Benchmarking Machine Translation on Chinese Social Media Texts (2026). arXiv:2601.22931. https://arxiv.org/abs/2601.22931 〔作者列表本次未能取到，引用前请打开页面补全〕

> 第 9、10 条可能已正式发表在 ACL 系列会议上，本次核对的 arXiv 页面未写明，引用时可以只写 arXiv 版本，最稳妥。

### 经典方法文献（研究方案中使用）

13. Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In P. W. Jordan et al. (Eds.), *Usability Evaluation in Industry* (pp. 189–194). Taylor & Francis.
14. Bangor, A., Kortum, P., & Miller, J. (2009). Determining what individual SUS scores mean: Adding an adjective rating scale. *Journal of Usability Studies*, 4(3), 114–123.
15. Jian, J.-Y., Bisantz, A. M., & Drury, C. G. (2000). Foundations for an empirically determined scale of trust in automated systems. *International Journal of Cognitive Ergonomics*, 4(1), 53–71.
16. Amershi, S., Weld, D., Vorvoreanu, M., et al. (2019). Guidelines for Human-AI Interaction. In *Proceedings of CHI 2019*. https://doi.org/10.1145/3290605.3300233
17. Braun, V., & Clarke, V. (2006). Using thematic analysis in psychology. *Qualitative Research in Psychology*, 3(2), 77–101.
18. Freitag, M., Foster, G., Grangier, D., Ratnakar, V., Tan, Q., & Macherey, W. (2021). Experts, Errors, and Context: A Large-Scale Study of Human Evaluation for Machine Translation. *Transactions of the ACL*, 9, 1460–1474.

### 产品与网页资料（访问日期 2026-12-02）

19. Typeless: AI Voice Keyboard（App Store 页面）. https://apps.apple.com/app/id6749257650
20. Wispr Flow 官网. https://www.wisprflow.ai
21. MosMos 官网. https://mosmos.io
22. SaleSmartly. Break Language Barriers with Ease: SaleSmartly Offers Real-Time Translation in 134 Languages. https://www.salesmartly.com/en/blog/docs/instant-translation-tool
23. Heater, B. (2025, January 5). Timekettle's new earbuds offer real-time translation on calls. *TechCrunch*. https://techcrunch.com/2025/01/05/timekettles-new-earbuds-offer-real-time-translation-on-calls
24. 中关村在线（新浪财经转载）. (2025-10-21). 科大讯飞同传技术升级暨翻译耳机新品发布会：以全场景生态重塑全球沟通体验. https://finance.sina.com.cn/roll/2025-10-21/doc-infurtur9048989.shtml

## 4. 写报告时的提醒

- 不要把产品官网的宣传数据（例如“4 倍于打字速度”“68% 的消费者放弃购买”）当成研究结论引用；如需引用，写“据该产品官网宣称”。
- “本项目首次提出……”之类的说法风险较高，建议改成“现有公开产品中较少见到……”。
- SparkTales 是儿童讲故事场景，迁移到外贸是本项目自己的论证，报告中应明确写出对应关系（协调者 ↔ 卖家，故事框架 ↔ 回复框架，理解辅助 ↔ 俚语卡片，审核反馈 ↔ 数字核对与确认发送），并在“局限”部分承认场景差异。
