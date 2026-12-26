"""Build the course report: Fudan cover (from the provided template) + body from report.md.

python build_docx.py [out.docx]
Body format follows the template's note: 中文楷体、英文 Times New Roman，小四，1.5 倍行距。
"""
import copy
import json
import os
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_COLOR_INDEX, WD_LINE_SPACING, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # report/
WS = os.path.dirname(ROOT)
COVER = os.path.join(HERE, "cover-template.docx")
if not os.path.exists(COVER):
    COVER = os.path.join(WS, "uploads", "复旦大学课程报告封面.docx")
SRC = os.path.join(HERE, "report.md")
FILL = os.path.join(HERE, "fill.json")  # optional {{TOKEN}} -> text
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "社会计算引论课程报告-言外.docx")

BODY_FONT_EA = "楷体"
HEAD_FONT_EA = "黑体"
LATIN = "Times New Roman"


# ---------------------------------------------------------------- helpers
def set_run_fonts(run, ea, latin=LATIN, size=None, bold=None, color=None):
    run.font.name = latin
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for k in ("w:ascii", "w:hAnsi", "w:cs"):
        rfonts.set(qn(k), latin)
    rfonts.set(qn("w:eastAsia"), ea)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color is not None:
        run.font.color.rgb = RGBColor.from_string(color)


def style_fonts(style, ea, size, bold=False, latin=LATIN):
    style.font.name = latin
    style.font.size = Pt(size)
    style.font.bold = bold
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for k in ("w:ascii", "w:hAnsi", "w:cs"):
        rfonts.set(qn(k), latin)
    rfonts.set(qn("w:eastAsia"), ea)
    for k in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if rfonts.get(qn(k)) is not None:
            del rfonts.attrib[qn(k)]


def set_outline(style, level):
    ppr = style.element.get_or_add_pPr()
    el = OxmlElement("w:outlineLvl")
    el.set(qn("w:val"), str(level))
    ppr.append(el)


def make_styles(doc):
    st = doc.styles

    def para_style(name, ea, size, bold=False, align=None, before=0, after=0,
                   spacing=1.5, indent_chars=0, keep_next=False, outline=None):
        s = st.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        s.base_style = st["Normal"]
        style_fonts(s, ea, size, bold)
        pf = s.paragraph_format
        pf.space_before = Pt(before)
        pf.space_after = Pt(after)
        pf.line_spacing = spacing
        if align is not None:
            pf.alignment = align
        if keep_next:
            pf.keep_with_next = True
        if indent_chars:
            ppr = s.element.get_or_add_pPr()
            ind = OxmlElement("w:ind")
            ind.set(qn("w:firstLineChars"), str(indent_chars * 100))
            ind.set(qn("w:firstLine"), str(int(indent_chars * size * 20)))
            ppr.append(ind)
        if outline is not None:
            set_outline(s, outline)
        ppr = s.element.get_or_add_pPr()
        sg = OxmlElement("w:snapToGrid")
        sg.set(qn("w:val"), "0")
        ppr.append(sg)
        return s

    para_style("报告正文", BODY_FONT_EA, 12, indent_chars=2, align=WD_ALIGN_PARAGRAPH.JUSTIFY)
    para_style("报告列表", BODY_FONT_EA, 12, align=WD_ALIGN_PARAGRAPH.JUSTIFY)
    para_style("报告题目", HEAD_FONT_EA, 16, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, before=6, after=6, spacing=1.3)
    para_style("报告副题", BODY_FONT_EA, 12, align=WD_ALIGN_PARAGRAPH.CENTER, after=12, spacing=1.3)
    para_style("报告标题1", HEAD_FONT_EA, 15, bold=True, before=18, after=8, spacing=1.3, keep_next=True, outline=0)
    para_style("报告标题2", HEAD_FONT_EA, 13, bold=True, before=12, after=4, spacing=1.3, keep_next=True, outline=1)
    para_style("报告标题3", HEAD_FONT_EA, 12, bold=True, before=8, after=2, spacing=1.3, keep_next=True, outline=2)
    para_style("报告无编号标题", HEAD_FONT_EA, 15, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, before=6, after=10, spacing=1.3, keep_next=True, outline=0)
    para_style("表题", HEAD_FONT_EA, 10.5, align=WD_ALIGN_PARAGRAPH.CENTER, before=8, after=4, spacing=1.2, keep_next=True)
    para_style("图题", HEAD_FONT_EA, 10.5, align=WD_ALIGN_PARAGRAPH.CENTER, before=2, after=10, spacing=1.2).paragraph_format.keep_together = True
    para_style("图片", BODY_FONT_EA, 10.5, align=WD_ALIGN_PARAGRAPH.CENTER, before=6, after=0, spacing=1.0, keep_next=True)
    para_style("表格文字", BODY_FONT_EA, 10, spacing=1.15)
    s = para_style("参考文献", BODY_FONT_EA, 10.5, spacing=1.2, after=2, align=WD_ALIGN_PARAGRAPH.LEFT)
    ppr = s.element.get_or_add_pPr()
    ind = OxmlElement("w:ind")
    ind.set(qn("w:left"), "420")
    ind.set(qn("w:hanging"), "420")
    ppr.append(ind)
    para_style("目录标题", HEAD_FONT_EA, 15, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, before=6, after=10, spacing=1.3)
    for lvl, ind_tw in ((1, 0), (2, 420), (3, 840)):
        try:
            t = st[f"toc {lvl}"]
        except KeyError:
            t = st.add_style(f"toc {lvl}", WD_STYLE_TYPE.PARAGRAPH)
        t.base_style = st["Normal"]
        style_fonts(t, BODY_FONT_EA, 12 if lvl == 1 else 11, bold=(lvl == 1))
        t.paragraph_format.line_spacing = 1.25
        t.paragraph_format.space_before = Pt(3 if lvl == 1 else 0)
        t.paragraph_format.space_after = Pt(0)
        t.paragraph_format.left_indent = Pt(ind_tw / 20)
        sg = OxmlElement("w:snapToGrid")
        sg.set(qn("w:val"), "0")
        t.element.get_or_add_pPr().append(sg)


INLINE = re.compile(r"(\*\*.+?\*\*|【待填[^】]*】)")


def add_inline(par, text, ea=BODY_FONT_EA, size=None):
    """Add text with **bold** and 【待填…】 (yellow highlight) support."""
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            r = par.add_run(part[2:-2])
            set_run_fonts(r, ea, size=size, bold=True)
        elif part.startswith("【待填"):
            r = par.add_run(part)
            set_run_fonts(r, ea, size=size)
            r.font.highlight_color = WD_COLOR_INDEX.YELLOW
        else:
            r = par.add_run(part)
            set_run_fonts(r, ea, size=size)


def shade(cell, hex_fill):
    tcpr = cell._element.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tcpr.append(shd)


def table_borders(table):
    tblpr = table._element.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge, sz in (("top", 12), ("bottom", 12), ("left", 4), ("right", 4), ("insideH", 4), ("insideV", 4)):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(sz))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "7F8596")
        borders.append(el)
    tblpr.append(borders)


def text_width(s):
    return sum(2 if ord(ch) > 0x2E80 else 1 for ch in s)


def add_table(doc, caption, rows):
    doc.add_paragraph(caption, style="表题")
    ncol = len(rows[0])
    t = doc.add_table(rows=len(rows), cols=ncol)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    table_borders(t)
    # column widths: short columns sized to their content, the rest share what is left (total 14.6 cm)
    UNIT = 0.185  # cm per half-width unit at 10 pt
    mxs, p80s = [], []
    for c in range(ncol):
        lens = sorted(text_width(r[c]) for r in rows if c < len(r))
        mxs.append(lens[-1] if lens else 4)
        p80s.append(lens[int(len(lens) * 0.8)] if lens else 4)
    fixed = {c: mxs[c] * UNIT + 0.75 for c in range(ncol) if mxs[c] <= 12}
    rest = 14.6 - sum(fixed.values())
    flex = {c: max(12, min(p80s[c], 46)) for c in range(ncol) if c not in fixed}
    tot = sum(flex.values()) or 1
    widths = [Cm(fixed[c]) if c in fixed else Cm(rest * flex[c] / tot) for c in range(ncol)]
    t.autofit = False
    grid = t._element.tblGrid
    for gc, wd in zip(grid.findall(qn("w:gridCol")), widths):
        gc.set(qn("w:w"), str(int(wd.twips)))
    lay = OxmlElement("w:tblLayout")
    lay.set(qn("w:type"), "fixed")
    t._element.tblPr.append(lay)
    for i, r in enumerate(rows):
        for c in range(ncol):
            cell = t.cell(i, c)
            cell.width = widths[c]
            p = cell.paragraphs[0]
            p.style = doc.styles["表格文字"]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            txt = r[c] if c < len(r) else ""
            if i == 0:
                rr = p.add_run(txt)
                set_run_fonts(rr, HEAD_FONT_EA, size=10, bold=True)
                shade(cell, "E9ECF6")
            else:
                add_inline(p, txt, size=10)
    for row in t.rows:
        cs = OxmlElement("w:cantSplit")
        cs.set(qn("w:val"), "true")
        row._tr.get_or_add_trPr().append(cs)
    # repeat header row
    trpr = t.rows[0]._tr.get_or_add_trPr()
    h = OxmlElement("w:tblHeader")
    h.set(qn("w:val"), "true")
    trpr.append(h)
    # small gap after table
    doc.add_paragraph("", style="图片").paragraph_format.keep_with_next = False


def add_figure(doc, path, caption, missing):
    full = os.path.normpath(os.path.join(HERE, path))
    if not os.path.exists(full):
        missing.append(path)
        p = doc.add_paragraph(style="报告列表")
        add_inline(p, f"【待填：插图 {os.path.basename(path)} 缺失】")
        doc.add_paragraph(caption, style="图题")
        return
    from PIL import Image
    with Image.open(full) as im:
        wpx, hpx = im.size
    width = 14.6
    if hpx / wpx > 0.75:  # tall screenshot: limit height
        width = min(14.6, 11.5 * wpx / hpx)
    p = doc.add_paragraph(style="图片")
    p.add_run().add_picture(full, width=Cm(width))
    doc.add_paragraph(caption, style="图题")


def add_field(par, instr, placeholder=""):
    r = par.add_run()
    fc = OxmlElement("w:fldChar")
    fc.set(qn("w:fldCharType"), "begin")
    fc.set(qn("w:dirty"), "true")
    r._element.append(fc)
    r2 = par.add_run()
    it = OxmlElement("w:instrText")
    it.set(qn("xml:space"), "preserve")
    it.text = instr
    r2._element.append(it)
    r3 = par.add_run()
    fc = OxmlElement("w:fldChar")
    fc.set(qn("w:fldCharType"), "separate")
    r3._element.append(fc)
    if placeholder:
        r4 = par.add_run(placeholder)
        set_run_fonts(r4, BODY_FONT_EA, size=11)
    r5 = par.add_run()
    fc = OxmlElement("w:fldChar")
    fc.set(qn("w:fldCharType"), "end")
    r5._element.append(fc)


TOC_JSON = os.path.join(HERE, "toc.json")  # [[level, text, page], ...] from a previous render


def fld(run, kind):
    fc = OxmlElement("w:fldChar")
    fc.set(qn("w:fldCharType"), kind)
    if kind == "begin":
        fc.set(qn("w:dirty"), "true")
    run._element.append(fc)


def add_toc(doc):
    instr = 'TOC \\o "1-2" \\h \\z \\u'
    entries = json.load(open(TOC_JSON, encoding="utf-8")) if os.path.exists(TOC_JSON) else []
    if not entries:
        p = doc.add_paragraph(style="报告列表")
        add_field(p, instr, "（在 Word 中右键此处选择“更新域”即可生成目录）")
        return
    for n, (lvl, text, page) in enumerate(entries):
        p = doc.add_paragraph(style=f"toc {lvl}")
        p.paragraph_format.tab_stops.add_tab_stop(Cm(14.6), alignment=WD_TAB_ALIGNMENT.RIGHT, leader=WD_TAB_LEADER.DOTS)
        if n == 0:
            fld(p.add_run(), "begin")
            r = p.add_run()
            it = OxmlElement("w:instrText")
            it.set(qn("xml:space"), "preserve")
            it.text = instr
            r._element.append(it)
            fld(p.add_run(), "separate")
        r = p.add_run(f"{text}\t{page}")
        set_run_fonts(r, BODY_FONT_EA, size=12 if lvl == 1 else 11, bold=(lvl == 1))
        if n == len(entries) - 1:
            fld(p.add_run(), "end")


def page_break(doc):
    p = doc.add_paragraph(style="报告列表")
    p.add_run().add_break(WD_BREAK.PAGE)


PPR_ORDER = ["pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr",
             "suppressLineNumbers", "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap",
             "overflowPunct", "topLinePunct", "autoSpaceDE", "autoSpaceDN", "bidi", "adjustRightInd",
             "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc",
             "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr",
             "sectPr", "pPrChange"]


TBLPR_ORDER = ["tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize", "tblStyleColBandSize",
               "tblW", "jc", "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook"]


def normalize_tblpr(root):
    for tp in root.iter(qn("w:tblPr")):
        kids = list(tp)
        kids.sort(key=lambda el: TBLPR_ORDER.index(el.tag.split("}")[1]) if el.tag.split("}")[1] in TBLPR_ORDER else 99)
        for k in kids:
            tp.remove(k)
        for k in kids:
            tp.append(k)


def normalize_ppr(root):
    """Put pPr children in schema order (Word is strict about it)."""
    for ppr in root.iter(qn("w:pPr")):
        kids = list(ppr)
        def key(el):
            name = el.tag.split("}")[1]
            return PPR_ORDER.index(name) if name in PPR_ORDER else len(PPR_ORDER)
        kids.sort(key=key)
        for k in kids:
            ppr.remove(k)
        for k in kids:
            ppr.append(k)


# ---------------------------------------------------------------- cover
def prepare_cover(doc):
    paras = doc.paragraphs
    # keep the cover (paragraphs 0..14: title, logo, 课程名称…开课时间); drop the
    # template's 正文 instruction block. Drop two blank lines above 课程名称 so the
    # cover fits on one page.
    idx_course = next(i for i, p in enumerate(paras) if p.text.startswith("课程名称"))
    idx_time = next(i for i, p in enumerate(paras) if p.text.replace(" ", "").startswith("开课时间"))
    drop = [p for p in paras[idx_time + 1:]]
    blanks_before = [p for p in paras[:idx_course] if not p.text.strip() and not p._element.xpath(".//w:drawing")]
    drop += blanks_before[-4:]
    for p in drop:
        p._element.getparent().remove(p._element)


UNDERLINE_WIDTH = 25  # half-width units, matches the template's 课程名称 line


def fill_cover(doc, fields):
    """Write 学院/专业/姓名/学号 into the template's underlined blanks, keeping its run formatting."""
    for p in doc.paragraphs:
        label = p.text.replace(" ", "").replace("\t", "")
        key = next((k for k in fields if label.startswith(k)), None)
        if key is None:
            continue
        ul = [r for r in p.runs if r.underline]
        if not ul:
            continue
        val = fields[key]
        pad = max(UNDERLINE_WIDTH - text_width(val), 2)
        left = pad // 2
        ul[0].text = " " * left + val + " " * (pad - left)
        ul[0].font.size = Pt(16)
        for r in ul[1:]:
            r._element.getparent().remove(r._element)


def main():
    fill = {}
    if os.path.exists(FILL):
        fill = json.load(open(FILL, encoding="utf-8"))
    src = open(SRC, encoding="utf-8").read()
    for k, v in fill.items():
        if isinstance(v, str):
            src = src.replace("{{" + k + "}}", v)
    left = re.findall(r"\{\{[A-Z0-9_]+\}\}", src)

    doc = Document(COVER)
    prepare_cover(doc)
    fill_cover(doc, fill.get("COVER", {}))
    make_styles(doc)

    # new section for the body, page numbers from 1
    sec = doc.add_section(WD_SECTION.NEW_PAGE)
    sec.footer.is_linked_to_previous = False
    fp = sec.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_field(fp, "PAGE", "1")
    for r in fp.runs:
        set_run_fonts(r, BODY_FONT_EA, size=10.5)
    pg = OxmlElement("w:pgNumType")
    pg.set(qn("w:start"), "1")
    sec._sectPr.append(pg)

    missing = []
    lines = src.split("\n")
    i = 0
    seen_h1 = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line:
            i += 1
            continue
        if line.startswith("@title "):
            doc.add_paragraph(line[7:], style="报告题目")
        elif line.startswith("@subtitle "):
            doc.add_paragraph(line[10:], style="报告副题")
        elif line.startswith("# "):
            text = line[2:].strip()
            unnumbered = not re.match(r"^\d", text)
            if text == "摘要":
                doc.add_paragraph("摘　要", style="报告无编号标题")
            else:
                seen_h1 += 1
                if seen_h1 == 1 or text in ("参考文献", "附录"):
                    pass
                page_break(doc)
                if seen_h1 == 1:
                    # table of contents before chapter 1
                    doc.add_paragraph("目　录", style="目录标题")
                    add_toc(doc)
                    page_break(doc)
                doc.add_paragraph(text, style="报告无编号标题" if unnumbered else "报告标题1")
        elif line.startswith("## "):
            doc.add_paragraph(line[3:].strip(), style="报告标题2")
        elif line.startswith("### "):
            doc.add_paragraph(line[4:].strip(), style="报告标题3")
        elif line.startswith("@table "):
            caption = line[7:].strip()
            rows = []
            i += 1
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                rows.append(cells)
                i += 1
            add_table(doc, caption, rows)
            continue
        elif line.startswith("@figure "):
            path, caption = [x.strip() for x in line[8:].split("|", 1)]
            add_figure(doc, path, caption, missing)
        elif line.startswith("@ref "):
            p = doc.add_paragraph(style="参考文献")
            add_inline(p, line[5:].strip(), size=10.5)
        elif line.startswith("- "):
            p = doc.add_paragraph(style="报告列表")
            ind = p.paragraph_format
            ind.left_indent = Pt(24)
            ind.first_line_indent = Pt(-12)
            add_inline(p, "• " + line[2:].strip())
        elif line.startswith("关键词："):
            p = doc.add_paragraph(style="报告列表")
            r = p.add_run("关键词：")
            set_run_fonts(r, HEAD_FONT_EA, bold=True)
            add_inline(p, line[4:])
        else:
            p = doc.add_paragraph(style="报告正文")
            if line.startswith("【待填"):
                p.paragraph_format.first_line_indent = Pt(0)
            add_inline(p, line)
        i += 1

    # ask Word to refresh the TOC field on open
    settings = doc.settings.element
    uf = OxmlElement("w:updateFields")
    uf.set(qn("w:val"), "true")
    settings.append(uf)

    normalize_ppr(doc.styles.element)
    normalize_ppr(doc.element.body)
    normalize_tblpr(doc.element.body)
    doc.core_properties.title = "言外：面向跨语言工作沟通的上下文感知 AI 协调者"
    doc.core_properties.subject = "社会计算引论期末项目报告"
    doc.core_properties.author = fill.get("COVER", {}).get("姓名", "")
    doc.save(OUT)
    print(json.dumps({"out": OUT, "missing_figures": missing, "unfilled_tokens": left}, ensure_ascii=False))


if __name__ == "__main__":
    main()
