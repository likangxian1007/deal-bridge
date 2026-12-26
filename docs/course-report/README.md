# 课程报告：言外——跨语言工作沟通中上下文感知翻译的设计与评估

复旦大学「社会计算引论」期末课程报告（方向三：国际传播）。

- [社会计算引论课程报告-言外.docx](社会计算引论课程报告-言外.docx)：报告全文（Word）。仓库版的封面不含学号。
- [社会计算引论课程报告-言外（预览）.pdf](社会计算引论课程报告-言外（预览）.pdf)：同一文件的 PDF 预览。

## 目录结构

| 路径 | 内容 |
|---|---|
| `src/report.md` | 报告正文源文件（Markdown 扩展语法，见 `src/build_docx.py` 文件头） |
| `src/build_docx.py` | 生成 Word：封面取自 `src/cover-template.docx`，正文楷体 / Times New Roman、小四、1.5 倍行距 |
| `src/toc_from_pdf.py` | 从渲染后的 PDF 读出各标题页码，写入 `src/toc.json` 作为静态目录 |
| `src/make_arch.py` | 绘制架构图 `figures/architecture.png` |
| `figures/`、`eval_assets/` | 报告插图：应用界面截图、架构图、Google 翻译实测截图 |
| `eval/SUMMARY.md` | 第一轮离线评估：A / B′ / B 三条件各 1 次，以及 22 条 Google 失败例对照 |
| `eval/v2/` | 第二轮：每条件 3 次重复、两个消融（去档案、去上文）、四条件对照、评审一致性、提示词泄漏分析 |
| `eval/v3/` | 留出测试集：24 条冻结的新用例（sha256 见 `heldout-cases.sha256`），只完成部分运行 |

每轮的 `SUMMARY.md` 写明运行时间、代码提交（`f8e5116`）、模型、失败情况和局限，`raw/` 下是原始 JSON，`scripts/` 下是评估脚本与相对 `f8e5116` 的补丁，`logs/` 下是运行日志（不含 API key）。

## 重新生成

```bash
cd docs/course-report/src
python build_docx.py ../社会计算引论课程报告-言外.docx     # 需要 python-docx、Pillow
```

改动正文后，先把 docx 转成 PDF，运行 `python toc_from_pdf.py <pdf>` 更新目录页码，再生成一次。

## 复现评估

把 `eval/v2/scripts/v2-vs-origin-main-f8e5116.patch`（或 `eval/v3/scripts/v3-vs-origin-main-f8e5116.patch`）`git apply` 到提交 `f8e5116`，在 `server/` 下按各轮 `SUMMARY.md` 末尾的命令运行。需要 OpenAI 兼容的模型接口，默认 DeepSeek；评审模型由 `JUDGE_MODEL` 指定。
