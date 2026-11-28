"""Build page images and positioned text for the six PDF catalogs.

Usage (from front/):  python scripts/catalogs/build_catalogs.py [slug ...]
  CATALOG_PDF_DIR  folder with the six source PDFs (default: scripts/catalogs/pdf, not in git)
  CATALOG_OUT_DIR  where the pages go (default: public/catalogs output, front/public/catalogos)

Writes, per catalog: p-NNN.webp (full page), t-NNN.webp (thumbnail), b-NNN.webp (background without the text that
was turned into HTML), text.json (only the lines a web font reproduces faithfully), search.json (all the text) and
manifest.json. Then run verify.py, and scripts/catalog-logo-slots.py for the sellos catalog.
"""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import re
import tempfile
import unicodedata

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
import pymupdf


ROOT = Path(__file__).resolve().parent
PDF_DIR = Path(os.environ.get("CATALOG_PDF_DIR", ROOT / "pdf"))
OUT_DIR = Path(os.environ.get("CATALOG_OUT_DIR", ROOT.parent.parent / "public" / "catalogos"))
CATALOGS = {
    "material-didactico": (
        "Material didáctico, ayudas y herramientas pedagógicas",
        "Catalogo-1-Material-Didactico-2023-24.pdf",
    ),
    "sellos-didacticos": (
        "Sellos didácticos y timbres educativos",
        "Catalogo-2-Sellos-Didacticos-o-Timbres-Educativos-2023-24.pdf",
    ),
    "laminas-y-mapas": (
        "Láminas educativas y mapas",
        "Catalogo-3-Laminas-y-Mapas-Educativos-en-Gran-formato-2023-24.pdf",
    ),
    "laboratorios-de-ciencias": (
        "Laboratorios de ciencias, equipos y materiales",
        "Catalogo-4-Materiales-de-Ciencias-naturales-y-Laboratorios-Modulares-2023-24.pdf",
    ),
    "ludotecas": (
        "Ludotecas y rincones temáticos",
        "Catalogo-5-Ludotecas-y-Rincones-Pedagogicos-2023-24.pdf",
    ),
    "economia-circular": (
        "Educación y servicios en economía circular",
        "Catalogo-6-Portafolio-de-servicios-en-Economia-Circular.pdf",
    ),
}
ASSETS = {"p": (1000, 76), "t": (200, 60), "b": (1800, 70)}
SUBSET_PREFIX = re.compile(r"^[a-z]{6}\+", re.IGNORECASE | re.ASCII)
PAGE_ASSET = re.compile(r"[ptb]-(\d{3,})\.webp")
FAMILIES = (
    "arial", "arialmt", "helvetica", "helveticaneue", "helveticaneueltcom", "helveticaneueltstd",
    "centurygothic", "myriadpro", "opensans", "montserrat", "poppins", "tahoma", "calibri",
    "verdana", "roboto", "folks", "swiss721bt", "humanist521bt", "franklingothic", "newsgothicbt",
    "cerebrisanspro", "gautami", "shruti", "avalon", "times", "timesnewroman", "timesnewromanps",
    "georgia", "cambria",
)
STYLE = (
    r"(?:regular|normal|roman|book|thin|light|medium|semi|demi|extra|ultra|bold|black|heavy|"
    r"narrow|condensed?|extended|compressed|mt|psmt|bd|cn|lt|md|rg|std)*"
)
PLAIN_FONT = re.compile(r"(?:" + "|".join(FAMILIES) + ")" + STYLE)
ITALIC = re.compile(r"italic|obli|it$", re.IGNORECASE)
MOJIBAKE = re.compile(r"[ÃÂ][\u0080-\u00bf]|[ÃÂ][€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]")
LIGATURES = str.maketrans({chr(code): unicodedata.normalize("NFKC", chr(code)) for code in range(0xFB00, 0xFB07)})
MAX_SPAN_ERROR = 0.31
MAX_REGION_ERROR = 0.50
MAX_INK_CHANGE = 0.15
PROMINENT_SIZE = 0.025  # Font size as a fraction of the page width.
MAX_PROMINENT_ERROR = 0.24
MAX_PROMINENT_INK_CHANGE = 0.10
SELLOS_EXTENDED_CIDS = {
    101: "É", 102: "Ñ", 105: "á", 112: "é", 116: "í", 120: "ñ",
    121: "ó", 126: "ú", 129: "Ü", 135: "•", 158: "°", 163: "¡",
    172: "\u200b", 178: "–", 180: "“", 181: "”", 182: "’", 192: "fi",
    193: "fl", 200: "Á", 201: "Á", 203: "Í", 204: "Í", 208: "Ó", 262: " ",
}


def write_atomic(path, write):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            write(file)
            file.close()
            temporary.replace(path)
        finally:
            file.close()
            temporary.unlink(missing_ok=True)


def write_json(path, data):
    encoded = (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    write_atomic(path, lambda file: file.write(encoded))


def search_text(lines):
    return " ".join(" ".join(lines).split())


def font_name(name):
    return SUBSET_PREFIX.sub("", name)


def plain_font(name):
    return not ITALIC.search(name) and PLAIN_FONT.fullmatch(re.sub(r"[\s_.-]", "", font_name(name).lower()))


def clean_text(text):
    def decode(match):
        pair = match[0]
        for encoding in ("cp1252", "latin1"):
            try:
                return pair.encode(encoding).decode("utf-8")
            except UnicodeError:
                continue
        return pair

    text = unicodedata.normalize("NFC", MOJIBAKE.sub(decode, text)).translate(LIGATURES)
    return "".join(" " if char.isspace() else char for char in text if char.isspace() or char not in "\x00\u200b\u00ad")


@lru_cache(maxsize=1)
def web_fonts():
    for folder in (ROOT / "front", ROOT / "fonts", ROOT):
        if not folder.is_dir():
            continue
        files = {path.stem.lower(): path for path in sorted(folder.rglob("Poppins*"))
                 if path.suffix.lower() in {".ttf", ".woff", ".woff2"}}
        if "poppins-regular" in files and "poppins-bold" in files:
            pair = (files["poppins-regular"], files["poppins-bold"])
            try:
                for path in pair:
                    ImageFont.truetype(str(path), 32)
                return pair
            except OSError:
                continue
    windows = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    return windows / "arial.ttf", windows / "arialbd.ttf"


@lru_cache(maxsize=384)
def web_font(size, bold):
    return ImageFont.truetype(str(web_fonts()[bold]), size)


def restore_sellos_unicode(document, start, stop):
    """Install maps for the catalog's fonts that only expose CIDs."""
    fonts = {
        (xref, SUBSET_PREFIX.sub("", name))
        for index in range(start, stop)
        for xref, _, kind, name, _, encoding in document.get_page_fonts(index)
        if kind == "Type0" and encoding == "Identity-H"
    }
    maps = {}
    for xref, name in sorted(fonts):
        if document.xref_get_key(xref, "ToUnicode")[0] != "null":
            continue
        family = name if name in {"Harabara", "WalkwayBlack"} else "Latin"
        if family not in maps:
            # The embedded glyphs follow ASCII offset by 29, with exceptions
            # confirmed by rendering the used CIDs from each font program.
            chars = {cid: chr(cid + 29) for cid in range(3, 98)}
            chars.update(SELLOS_EXTENDED_CIDS)
            if family == "Harabara":
                chars.update({144 + digit: str(digit) for digit in range(10)})
            if family == "WalkwayBlack":
                chars[139] = "Í"
            entries = [f"<{cid:04X}> <{char.encode('utf-16-be').hex().upper()}>" for cid, char in sorted(chars.items())]
            segments = [
                f"{len(chunk)} beginbfchar\n" + "\n".join(chunk) + "\nendbfchar"
                for start_at in range(0, len(entries), 100)
                for chunk in [entries[start_at:start_at + 100]]
            ]
            stream = "\n".join([
                "/CIDInit /ProcSet findresource begin", "12 dict begin", "begincmap",
                "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
                "/CMapName /CatalogUnicode def", "/CMapType 2 def",
                "1 begincodespacerange", "<0000> <FFFF>", "endcodespacerange",
                *segments, "endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end",
            ])
            cmap = document.get_new_xref()
            document.update_object(cmap, "<<>>")
            document.update_stream(cmap, stream.encode("ascii"))
            maps[family] = cmap
        document.xref_set_key(xref, "ToUnicode", f"{maps[family]} 0 R")


def merge_spans(spans, direction):
    parts = [spans[0]["text"]]
    for previous, span in zip(spans, spans[1:]):
        before, after = previous["text"], span["text"]
        # Preserve real spacing. Add a space for separate spans with a visible gap.
        if before and after and not (before[-1].isspace() or after[0].isspace()):
            ux, uy = direction
            prior = pymupdf.Rect(previous["bbox"])
            current = pymupdf.Rect(span["bbox"])
            prior_end = (prior.x1 if ux >= 0 else prior.x0) * ux + (prior.y1 if uy >= 0 else prior.y0) * uy
            new_start = (current.x0 if ux >= 0 else current.x1) * ux + (current.y0 if uy >= 0 else current.y1) * uy
            if new_start - prior_end > 0.22 * min(previous["size"], span["size"]):
                parts.append(" ")
        parts.append(after)
    return clean_text("".join(parts)).strip()


RAW_FLAGS = pymupdf.TEXTFLAGS_RAWDICT & ~pymupdf.TEXT_PRESERVE_IMAGES


def raw_lines(page):
    for block in page.get_text("rawdict", flags=RAW_FLAGS, sort=True)["blocks"]:
        for line in block.get("lines", []):
            yield line


def glyph_key(char):
    return (char["c"], *(round(value, 2) for value in char["origin"]))


def glyphs(span):
    return [char for char in span["chars"] if not char.get("synthetic") and clean_text(char["c"]).strip()]


def repeated_or_symbols(text):
    chars = [char.casefold() for char in text if not char.isspace()]
    return (not chars or sum(char.isalnum() for char in chars) * 2 <= len(chars)
            or len(chars) >= 4 and max(Counter(chars).values()) / len(chars) >= 0.75)


def painted_origins(page):
    fills, effects = set(), set()
    repeated = defaultdict(list)
    for run in page.get_texttrace():
        font = font_name(run["font"])
        chars = run["chars"]
        origins = {(font, round(x, 2), round(y, 2)) for _, _, (x, y), _ in chars}
        if run["type"] in (1, 2):
            effects.update(origins)
        if run["type"] == 0 and run["opacity"] >= 0.999:
            fills.update(origins)
        if not chars or run["type"] not in (0, 1, 2):
            continue
        box = pymupdf.Rect(run["bbox"])
        key = tuple(code for code, _, _, _ in chars)
        for prior_box, prior_origins, prior_color in repeated[key]:
            overlap = (box & prior_box).get_area()
            if not overlap or overlap < 0.70 * min(box.get_area(), prior_box.get_area()):
                continue
            if origins != prior_origins or run["color"] != prior_color:
                effects.update(origins | prior_origins)
        repeated[key].append((box, origins, run["color"]))
    return fills, effects


@dataclass(eq=False)
class Span:
    raw: dict
    chars: list
    text: str
    box: pymupdf.Rect
    font: str
    entry: dict | None = None
    redaction: pymupdf.Rect | None = None
    reason: str = "font family"

    @property
    def visible(self):
        return self.raw.get("alpha", 255) > 0


def text_mask(text, size, bold):
    font = web_font(size, bold)
    x0, y0, x1, y1 = font.getbbox(text, anchor="ls")
    mask = Image.new("L", (max(1, x1 - x0), max(1, y1 - y0)))
    ImageDraw.Draw(mask).text((-x0, -y0), text, font=font, fill=255, anchor="ls")
    ink = mask.getbbox()
    if ink is None:
        return mask, x0, y0, font.getlength(text)
    return mask.crop(ink), x0 + ink[0], y0 + ink[1], font.getlength(text)


def draw_line(canvas, line, offset=(0, 0), page_size=None):
    width, height = page_size or canvas.size
    size = max(1, round(line["s"] * width))
    mask, bearing, _, advance = text_mask(line["t"], size, line["b"])
    scale = line["w"] * width / max(1, advance)
    mask = mask.resize((max(1, round(mask.width * scale)), max(1, round(line["h"] * height))),
                       Image.Resampling.LANCZOS)
    x = round(line["x"] * width + bearing * scale) - offset[0]
    y = round(line["y"] * height) - offset[1]
    canvas.paste(line["c"], (x, y, x + mask.width, y + mask.height), mask)


def propose_span(span, page_rect, horizontal, fills, effects):
    raw, box, text = span.raw, span.box, span.text
    if ITALIC.search(span.font) or raw["flags"] & pymupdf.TEXT_FONT_ITALIC:
        return "italic"
    if not plain_font(span.font):
        return "font family"
    if not horizontal:
        return "rotation"
    if raw.get("alpha", 255) != 255 or raw.get("char_flags", 16) & 32:
        return "opacity or stroke"
    origins = {(span.font, *glyph_key(char)[1:]) for char in span.chars}
    if origins & effects or not origins <= fills:
        return "stroke, shadow or unmatched paint"
    if repeated_or_symbols(text):
        return "repetition or symbols"
    if not page_rect.contains(box) or any(unicodedata.category(char) in {"Cc", "Co", "Cf"} or char == "\ufffd" for char in text):
        return "clipping or encoding"

    size = raw["size"]
    bold = int(bool(raw["flags"] & pymupdf.TEXT_FONT_BOLD or re.search(r"bold|black|demi|heavy", span.font, re.I)))
    natural = web_font(128, bold).getlength(text) * size / 128
    if natural <= 0 or not 0.62 <= box.width / natural <= 1.55:
        return "width"
    baseline = span.chars[0]["origin"][1]
    common_top = max(char["bbox"][1] for char in span.chars)
    common_bottom = min(char["bbox"][3] for char in span.chars)
    if common_top >= common_bottom or any(abs(char["origin"][1] - baseline) > 0.04 * size for char in span.chars):
        return "baseline"

    # A narrow strip through the characters removes the span without catching adjacent lines.
    mid = (common_top + common_bottom) / 2
    edge = min(0.02, box.width / 8, (common_bottom - common_top) / 8)
    span.redaction = pymupdf.Rect(box.x0 + edge, mid - edge, box.x1 - edge, mid + edge)
    width, height = page_rect.width, page_rect.height
    scale = ASSETS["b"][0] / width
    font_size = round(size / width, 4)
    mask, _, ink_top, _ = text_mask(text, max(1, round(font_size * ASSETS["b"][0])), bold)
    span.entry = {
        "t": text,
        "x": round(box.x0 / width, 4),
        "y": round((baseline + ink_top / scale) / height, 4),
        "w": round(box.width / width, 4),
        "h": round(mask.height / scale / height, 4),
        "s": font_size,
        "b": bold,
        "c": f"#{raw['color']:06x}",
        "f": span.font,
    }
    return "eligible"


def prepare_page(page):
    groups, all_spans, search_lines = [], [], []
    seen = set()
    for line in raw_lines(page):
        group, search_spans = [], []
        for raw in line["spans"]:
            text = "".join(char["c"] for char in raw["chars"])
            chars = glyphs(raw)
            box = pymupdf.Rect()
            for char in chars:
                box |= pymupdf.Rect(char["bbox"])
            if box.is_empty or not (box * page.rotation_matrix).intersects(page.rect):
                continue
            name = font_name(raw["font"])
            identity = (name, raw["color"], raw.get("alpha"), raw.get("char_flags"), text,
                        tuple(glyph_key(char) for char in chars))
            if identity in seen:
                continue
            seen.add(identity)
            span = Span(raw, chars, clean_text(text).strip(), box, name)
            group.append(span)
            search_spans.append({**raw, "text": text})
        if group:
            groups.append(group)
            horizontal = (not page.rotation and line["wmode"] == 0
                          and math.isclose(line["dir"][0], 1, abs_tol=1e-5) and abs(line["dir"][1]) <= 1e-5)
            merged = merge_spans(search_spans, line["dir"])
            search_lines.append(merged)
            all_spans.extend((span, horizontal, repeated_or_symbols(merged)) for span in group)

    has_candidates = any(horizontal and plain_font(span.font) and span.visible for span, horizontal, _ in all_spans)
    fills, effects = painted_origins(page) if has_candidates else (set(), set())
    candidates = []
    for span, horizontal, repeated in all_spans:
        if repeated:
            span.reason = "repetition or symbols"
            continue
        span.reason = propose_span(span, page.rect, horizontal, fills, effects)
        if span.entry is None:
            continue
        for other, _, _ in all_spans:
            if other is span or not span.box.intersects(other.box):
                continue
            overlap = (span.box & other.box).get_area()
            if (overlap >= 0.70 * min(span.box.get_area(), other.box.get_area())
                    or (span.redaction.intersects(other.box)
                        and any(span.redaction.intersects(pymupdf.Rect(char["bbox"])) for char in other.chars))):
                span.reason = "overlap"
                span.entry = None
                break
        if span.entry is not None:
            candidates.append(span)
    return groups, candidates, search_text(search_lines)


def count_raster_lines(groups, selected):
    count = 0
    for group in groups:
        in_raster_run = False
        for span in group:
            if not span.visible:
                continue
            raster = span not in selected
            count += raster and not in_raster_run
            in_raster_run = raster
    return count


def render(page, width):
    scale = width / page.rect.width
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
    image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    size = (width, max(1, round(width * page.rect.height / page.rect.width)))
    return image if image.size == size else image.resize(size, Image.Resampling.LANCZOS)


def save_asset(image, folder, prefix, number):
    _, quality = ASSETS[prefix]
    path = folder / f"{prefix}-{number:03d}.webp"
    write_atomic(path, lambda file: image.save(file, "WEBP", quality=quality, method=6))


def span_patch(span, page, image):
    scale = image.width / page.rect.width
    pad = max(3, span.raw["size"] * scale * 0.24)
    return (max(0, math.floor(span.box.x0 * scale - pad)),
            max(0, math.floor(span.box.y0 * scale - pad)),
            min(image.width, math.ceil(span.box.x1 * scale + pad)),
            min(image.height, math.ceil(span.box.y1 * scale + pad)))


def render_redacted(page, source_bytes, spans, original, repair_unicode):
    index = page.number
    with pymupdf.open(stream=source_bytes) as copy:
        if repair_unicode:
            restore_sellos_unicode(copy, index, index + 1)
        background_page = copy[index]
        # Normalize the content streams while retaining document-level resources.
        background_page.clean_contents(sanitize=True)
        before = Counter(glyph_key(char) for line in raw_lines(background_page)
                         for raw in line["spans"] for char in glyphs(raw))
        target = {glyph_key(char) for span in spans for char in span.chars}
        if not target <= before.keys():
            return None
        for span in spans:
            background_page.add_redact_annot(span.redaction, fill=False, cross_out=False)
        background_page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                                         graphics=pymupdf.PDF_REDACT_LINE_ART_NONE,
                                         text=pymupdf.PDF_REDACT_TEXT_REMOVE)
        after = Counter(glyph_key(char) for line in raw_lines(background_page)
                        for raw in line["spans"] for char in glyphs(raw))
        if after != Counter({key: count for key, count in before.items() if key not in target}):
            return None
        background = render(background_page, original.width)

    difference = ImageChops.difference(original, background)
    clear = ImageDraw.Draw(difference)
    for span in spans:
        x0, y0, x1, y1 = span_patch(span, page, original)
        clear.rectangle((x0, y0, x1 - 1, y1 - 1), fill=(0, 0, 0))
    return background if difference.getbbox() is None else None


def faithful_span(span, page, original, background):
    box = span_patch(span, page, original)
    source = original.crop(box)
    raster = background.crop(box)
    overlay = raster.copy()
    draw_line(overlay, span.entry, box[:2], original.size)
    blur = ImageFilter.GaussianBlur(min(2, max(0.65, 0.065 * span.entry["s"] * original.width)))
    source, raster, overlay = (image.filter(blur) for image in (source, raster, overlay))
    missing = np.asarray(ImageChops.difference(source, raster), dtype=np.float32).sum(axis=(0, 2))
    error = np.asarray(ImageChops.difference(source, overlay), dtype=np.float32).sum(axis=(0, 2))
    total = missing.sum()
    prominent = span.entry["s"] >= PROMINENT_SIZE
    limit = MAX_PROMINENT_ERROR if prominent else MAX_SPAN_ERROR
    if total == 0 or error.sum() > limit * total:
        return False
    ink = np.asarray(ImageChops.difference(raster, overlay), dtype=np.float32).sum()
    ink_limit = MAX_PROMINENT_INK_CHANGE if prominent else MAX_INK_CHANGE
    if abs(ink / total - 1) > ink_limit:
        return False
    # A long line can otherwise hide an incorrect letter or displaced word in its average.
    region = max(12, round(3 * span.entry["s"] * original.width))
    floor = 0.04 * total
    return all(error[start:start + region].sum() <= MAX_REGION_ERROR * missing[start:start + region].sum() + floor
               for start in range(0, len(missing), region))


def choose_background(page, source_bytes, candidates, repair_unicode):
    original = render(page, ASSETS["b"][0])
    if not candidates:
        return original, []
    background = render_redacted(page, source_bytes, candidates, original, repair_unicode)
    if background is None:
        return original, []
    selected = [span for span in candidates if faithful_span(span, page, original, background)]
    while selected:
        if len(selected) == len(candidates):
            return background, selected
        candidates = selected
        background = render_redacted(page, source_bytes, candidates, original, repair_unicode)
        if background is None:
            break
        selected = [span for span in candidates if faithful_span(span, page, original, background)]
    return original, []


def build_page(document, source_bytes, page_index, folder, repair_unicode):
    page = document[page_index]
    number = page_index + 1
    groups, candidates, search = prepare_page(page)
    full = render(page, ASSETS["p"][0])
    save_asset(full, folder, "p", number)
    thumb_width = ASSETS["t"][0]
    thumb_height = max(1, round(thumb_width * page.rect.height / page.rect.width))
    thumb = full.resize((thumb_width, thumb_height), Image.Resampling.LANCZOS)
    save_asset(thumb, folder, "t", number)

    background, selected = choose_background(page, source_bytes, candidates, repair_unicode)
    save_asset(background, folder, "b", number)
    return {"n": number, "lines": [span.entry for span in selected]}, search, count_raster_lines(groups, set(selected))


@lru_cache(maxsize=1)
def read_source(source):
    return source.read_bytes()


def build_batch(source, folder, start, stop):
    source_bytes = read_source(source)
    repair_unicode = folder.name == "sellos-didacticos"
    with pymupdf.open(stream=source_bytes) as document:
        if repair_unicode:
            restore_sellos_unicode(document, start, stop)
        pages = []
        for index in range(start, stop):
            try:
                pages.append(build_page(document, source_bytes, index, folder, repair_unicode))
            except Exception as error:
                raise RuntimeError(f"{folder.name}, page {index + 1}: {error}") from error
        return pages


def finish_catalog(folder, manifest, results):
    results.sort(key=lambda result: result[0]["n"])
    pages, searches, raster_counts = zip(*results)
    slug = manifest["slug"]
    manifest["textPages"] = sum(bool(page["lines"]) for page in pages)
    manifest["htmlLines"] = sum(len(page["lines"]) for page in pages)
    manifest["rasterLines"] = sum(raster_counts)
    write_json(folder / "text.json", {"slug": slug, "pages": pages})
    write_json(folder / "search.json", {"slug": slug, "pages": searches})
    write_json(folder / "manifest.json", manifest)
    for path in folder.iterdir():
        match = PAGE_ASSET.fullmatch(path.name)
        if match and int(match[1]) > len(pages):
            path.unlink()
    print(f"{slug}: {len(pages)} pages, {manifest['htmlLines']} HTML lines, {manifest['rasterLines']} raster lines", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slugs", nargs="*", metavar="slug", help=", ".join(CATALOGS))
    args = parser.parse_args()
    selected = set(args.slugs)
    unknown = selected.difference(CATALOGS)
    if unknown:
        parser.error(f"unknown catalog: {', '.join(sorted(unknown))}")

    with ProcessPoolExecutor(max_workers=min(8, os.cpu_count() or 1)) as pool:
        jobs, catalogs = {}, {}
        for slug, (title, filename) in CATALOGS.items():
            if selected and slug not in selected:
                continue
            source = PDF_DIR / filename
            folder = OUT_DIR / slug
            folder.mkdir(parents=True, exist_ok=True)
            with pymupdf.open(source) as document:
                count = len(document)
                first = document[0].rect
            manifest = {
                "slug": slug,
                "title": title,
                "pages": count,
                "ratio": round(first.height / first.width, 4),
                "pdfBytes": source.stat().st_size,
                "pdfUrl": None,
            }
            catalogs[slug] = (folder, manifest, [])
            for start in range(0, count, 4):
                job = pool.submit(build_batch, source, folder, start, min(start + 4, count))
                jobs[job] = slug

        for job in as_completed(jobs):
            folder, manifest, pages = catalogs[jobs[job]]
            pages.extend(job.result())
            if len(pages) == manifest["pages"]:
                finish_catalog(folder, manifest, pages)


if __name__ == "__main__":
    main()
