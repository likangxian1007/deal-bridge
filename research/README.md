# research/：DealBridge 调研与评测材料

本目录不含原型代码，只放课程报告和评测要用的材料。全部数据为作者构造的合成数据；本目录**没有任何用户研究结果**，结果需在真实实验后填写到 `study/results_template.md`。

| 路径 | 内容 |
|---|---|
| `related-work.md` | 相关工作素材：可改写进报告的段落、竞品对比表、24 条已核对/经典参考文献 |
| `eval/` | 评测数据集：58 条外国买家消息、21 条卖家中文口语、2 个业务档案、JS 镜像、字段与评分规范（`eval/README.md`） |
| `study/protocol.md` | 用户研究方案（被试内对比：普通直译 vs DealBridge），含分析计划和伦理说明 |
| `study/interview_guide.md` | 半结构访谈提纲 |
| `study/questionnaire.md` | 问卷：背景、SUS、信任（改编自 Jian 等）、感知准确性、可选 NASA-TLX |
| `study/blind_rating_rubric.md` | 盲评量表（理解方向 U1–U6，回复方向 R1–R7） |
| `study/results_template.md` | 结果记录模板 |

与原型的衔接：`eval/run_eval.py`（仓库根目录）读取 `research/eval/buyer_messages.json` 和 `seller_utterances.json`；静态页面可用 `<script src="research/eval/data.js">` 读取 `window.DEALBRIDGE_EVAL`。修改数据请改 `research/eval/build_dataset.py` 后重新运行。
