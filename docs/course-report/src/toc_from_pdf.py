"""Read heading page numbers from a rendered PDF of the report and write toc.json.

python toc_from_pdf.py report.pdf
Headings (levels 1-2) come from report.md; body page 1 is the page that holds 摘　要.
"""
import json
import os
import re
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
pdf = pymupdf.open(sys.argv[1])
pages = [re.sub(r"\s+", "", p.get_text()) for p in pdf]


def norm(s):
    return re.sub(r"\s+", "", s)


heads = []
for line in open(os.path.join(HERE, "report.md"), encoding="utf-8"):
    if line.startswith("# "):
        t = line[2:].strip()
        heads.append([1, "摘　要" if t == "摘要" else t])
    elif line.startswith("## "):
        heads.append([2, line[3:].strip()])

body_start = next(i for i, t in enumerate(pages) if "摘要" in t)
first_ch = norm(next(t for lvl, t in heads if lvl == 1 and re.match(r"^\d", t)))
cur = max(i for i, t in enumerate(pages) if first_ch in t)  # the body heading, not the TOC line
out = []
for lvl, text in heads:
    key = norm(text)
    if text == "摘　要":
        out.append([lvl, text, 1])
        continue
    found = next((i for i in range(cur, len(pages)) if key in pages[i]), None)
    if found is None:
        print("NOT FOUND", text)
        continue
    cur = found
    out.append([lvl, text, found - body_start + 1])
json.dump(out, open(os.path.join(HERE, "toc.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(out), "entries;", out[:3], out[-3:])
