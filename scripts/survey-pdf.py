"""Typeset the dated survey from the same numbered text used by the static page."""
import json
import os
import re
import sys
from datetime import datetime, timezone
from xml.sax.saxutils import escape, quoteattr

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_JUSTIFY
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, SimpleDocTemplate, Table, Preformatted, KeepTogether

article = json.load(sys.stdin)
date = datetime.fromisoformat(article["date"]).replace(hour=12, tzinfo=timezone.utc)
os.environ["SOURCE_DATE_EPOCH"] = str(int(date.timestamp()))
editors = ", ".join(e["given"] + " " + e["family"] for e in article["editors"])
byline = ("Editor" if len(article["editors"]) == 1 else "Editors") + "  ·  " + editors
ink = HexColor("#18293c")
muted = HexColor("#435568")
rule = HexColor("#b5bec6")
paper = HexColor("#f1f3f5")
width, height = letter
margin = 80
measure = width - 2 * margin

def style(name, font, size, leading, **args):
    return ParagraphStyle(name, fontName=font, fontSize=size, leading=leading,
                          allowOrphans=0, allowWidows=0, **args)

title = style("Title", "Times-Bold", 21.5, 25, textColor=ink, spaceAfter=12)
editor = style("Credits", "Helvetica", 10, 14, textColor=muted, spaceAfter=4)
abstract = style("Abstract", "Times-Roman", 10.6, 13.7, alignment=TA_JUSTIFY,
                 spaceBefore=12, spaceAfter=8)
small = style("Note", "Times-Roman", 10, 13, textColor=muted, spaceAfter=4)
section = style("Section", "Times-Bold", 15, 18, spaceBefore=11, spaceAfter=6,
                textColor=ink, keepWithNext=True)
subsection = style("Subsection", "Times-Bold", 12, 15, spaceBefore=6, spaceAfter=4,
                   textColor=ink, keepWithNext=True)
body = style("Body", "Times-Roman", 11.3, 14.8, alignment=TA_JUSTIFY, spaceAfter=6)
listing = style("Listing", "Courier", 9.2, 12.5, textColor=ink)
caption = style("Caption", "Helvetica", 9, 12, textColor=ink, spaceAfter=5, spaceBefore=6)
colhead = style("Column", "Helvetica-Bold", 8.6, 11, textColor=ink)
cell = style("Cell", "Times-Roman", 10, 12)
reference = style("Reference", "Times-Roman", 9.8, 12.3, leftIndent=23,
                  firstLineIndent=-23, spaceAfter=5, splitLongWords=False)

def page_chrome(canvas, doc):
    canvas.saveState()
    canvas.setTitle(article["title"])
    canvas.setAuthor("")
    canvas.setCreator("sqpe.dev")
    canvas.setProducer("sqpe.dev")
    canvas.setSubject(byline + " | Last updated " + article["label"])
    canvas.setKeywords(", ".join(article["keywords"]))
    canvas.setFillColor(muted)
    canvas.setStrokeColor(rule)
    canvas.setLineWidth(0.5)
    canvas.setFont("Helvetica-Bold", 8.5)
    canvas.drawString(margin, height-43, "sqpe.dev")
    canvas.setFont("Helvetica", 8.5)
    canvas.drawRightString(width-margin, height-43, "Semantic Query Processing Engines")
    canvas.line(margin, height-51, width-margin, height-51)
    canvas.line(margin, 52, width-margin, 52)
    canvas.drawString(margin, 37, "Survey   /   " + article["label"])
    canvas.drawRightString(width-margin, 37, str(doc.page))
    canvas.linkURL("https://sqpe.dev/survey/", (margin, height-48, margin+47, height-32))
    canvas.restoreState()

class Survey(SimpleDocTemplate):
    def afterFlowable(self, item):
        if hasattr(item, "anchor"):
            self.canv.bookmarkHorizontal(item.anchor, 0, item.height)
            if item.style == section:
                self.canv.addOutlineEntry(item.getPlainText(), item.anchor)

def heading(label, anchor):
    p = Paragraph(escape(label), section)
    p.anchor = anchor
    return p

def paragraph(text):
    text = re.sub(r'\^([a-z])\b', r'<super>\1</super>', escape(text))
    text = re.sub(r'\[(\d+)\]', r'<link href="#ref-\1" color="#344f6e">[\1]</link>', text)
    return Paragraph(text, body)

def table(block):
    rows = [[Paragraph(escape(col), colhead) for col in block["columns"]]]
    rows += [[Paragraph(escape(col), cell) for col in row] for row in block["rows"]]
    box = Table(rows, colWidths=[0.23*measure, 0.33*measure, 0.44*measure],
                repeatRows=1, spaceAfter=9, style=[
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LINEABOVE", (0, 0), (-1, 0), 0.8, ink),
                    ("BACKGROUND", (0, 0), (-1, 0), paper),
                    ("LINEBELOW", (0, 0), (-1, -1), 0.4, rule),
                    ("LINEBELOW", (0, -1), (-1, -1), 0.8, ink),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ])
    label = "<b>Table %d.</b>  %s" % (block["number"], escape(block["caption"]))
    return KeepTogether([Paragraph(label, caption), box])

updated = "Last updated " + article["label"]
if article["revised"] != article["label"]:
    updated += "  ·  Text last revised " + article["revised"]
story = [
    Paragraph(escape(article["title"]), title),
    Paragraph(escape(byline), editor),
    Paragraph(updated, editor),
    Paragraph("<b>Abstract.</b>  " + escape(article["abstract"]), abstract),
    Paragraph("<b>Keywords.</b>  " + escape(", ".join(article["keywords"])), small),
    Paragraph('<b>Edition.</b>  <link href=%s>%s</link>' %
              (quoteattr(article["url"]), escape(article["url"])), small),
]
for n, part in enumerate(article["sections"], 1):
    story.append(heading("%d.  %s" % (n, part["title"]), "section-" + str(n)))
    for block in part["blocks"]:
        if isinstance(block, str):
            story.append(paragraph(block))
        elif "heading" in block:
            story.append(Paragraph("%d.%d  %s" % (n, block["number"], escape(block["heading"])),
                                   subsection))
        elif "code" in block:
            code = Preformatted("\n".join(block["code"]), listing)
            story.append(Table([[code]], colWidths=[measure], spaceBefore=3, spaceAfter=9,
                               style=[("BACKGROUND", (0, 0), (-1, -1), paper),
                                      ("LEFTPADDING", (0, 0), (-1, -1), 12),
                                      ("TOPPADDING", (0, 0), (-1, -1), 8),
                                      ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
        else:
            story.append(table(block))

story.append(Paragraph("<b>Disclosure.</b>  " + escape(article["disclosure"]), small))
story.append(heading("References", "references"))
for n, ref in enumerate(article["references"], 1):
    label = ref["url"].replace("https://arxiv.org/abs/", "arXiv:")
    text = ('[%d]  %s. %s. <i>%s.</i> <link color="#344f6e" href=%s>%s</link>' %
            (n, escape(ref["authors"]), escape(ref["year"]), escape(ref["title"]),
             quoteattr(ref["url"]), escape(label)))
    entry = Paragraph(text, reference)
    entry.anchor = "ref-" + str(n)
    story.append(KeepTogether([entry]))

doc = Survey(sys.stdout.buffer, pagesize=letter, pageCompression=1, invariant=1,
             leftMargin=margin-6, rightMargin=margin-6, topMargin=60, bottomMargin=60)
doc.build(story, onFirstPage=page_chrome, onLaterPages=page_chrome)
