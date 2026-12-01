"""Inventory and make contact sheets for the Trinity drawing archive."""
import json
import re
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(r"K:\PROJECT DOCUMENTS\Trinity Phase 01\Drawings")
OUT = Path(__file__).resolve().parents[1] / "docs" / "drawing-audit"
OUT.mkdir(parents=True, exist_ok=True)
records = []
by_discipline = {}

for path in sorted(ROOT.rglob("*")):
    if not path.is_file():
        continue
    relative = path.relative_to(ROOT)
    discipline = relative.parts[0] if len(relative.parts) > 1 else "Root"
    record = {
        "relative_path": str(relative),
        "discipline": discipline,
        "extension": path.suffix.lower(),
        "bytes": path.stat().st_size,
    }
    if path.suffix.lower() == ".pdf":
        try:
            with pymupdf.open(path) as pdf:
                record["pages"] = len(pdf)
                record["page_size_pt"] = [round(pdf[0].rect.width), round(pdf[0].rect.height)]
                text = "\n".join(page.get_text() for page in pdf)
                record["text_chars"] = len(text)
                record["text_excerpt"] = re.sub(r"\s+", " ", text)[:1200]
                page = pdf[0]
                pix = page.get_pixmap(matrix=pymupdf.Matrix(0.7, 0.7), alpha=False)
                image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                image.thumbnail((380, 270))
                by_discipline.setdefault(discipline, []).append((path.name, image))
        except Exception as error:
            record["error"] = str(error)
    elif path.suffix.lower() == ".dwg":
        record["dwg_header"] = path.read_bytes()[:6].decode("ascii", errors="replace")
    records.append(record)

(OUT / "inventory.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
font = ImageFont.truetype("arial.ttf", 17)
for discipline, items in by_discipline.items():
    columns = 4
    rows = (len(items) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * 420, rows * 335), "#f1f4f5")
    draw = ImageDraw.Draw(sheet)
    for index, (name, image) in enumerate(items):
        x = index % columns * 420 + 20
        y = index // columns * 335 + 12
        sheet.paste(image, (x + (380 - image.width) // 2, y))
        short = name.replace("20261015 TRINITY Block 1 - Floors plans-", "")
        short = short.replace("UCONPT_251836_SD_", "PT ")
        for line_no, line in enumerate([short[i:i + 42] for i in range(0, min(len(short), 84), 42)]):
            draw.text((x, y + 275 + line_no * 19), line, font=font, fill="#152d3c")
    sheet.save(OUT / f"contact-{discipline.lower()}.jpg", quality=88)

print(f"Audited {len(records)} files, {sum(r['extension']=='.pdf' for r in records)} PDFs, {sum(r['extension']=='.dwg' for r in records)} DWGs")
print(OUT)
