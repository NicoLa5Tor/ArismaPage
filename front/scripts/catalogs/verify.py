"""Validate all catalog assets and save PDF-versus-reconstruction comparisons."""

from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
import json
import os
import math
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
import pymupdf

from build_catalogs import (
    ASSETS, CATALOGS, OUT_DIR, PDF_DIR, count_raster_lines, draw_line, plain_font,
    prepare_page, render, restore_sellos_unicode, web_fonts, write_json,
)


CHECK_DIR = Path(os.environ.get("CATALOG_CHECK_DIR", Path(__file__).resolve().parent / "_check"))  # review images stay out of public/
CHECK_WIDTH = 900
MIN_SAMPLES = 40
WORST_COUNT = 25
MANDATORY = {
    "sellos-didacticos": {2, 3, 8, 9, 11, 12, 13, 50, 100},
    "material-didactico": {14, 20, 41, 63},
    "laboratorios-de-ciencias": {10, 48, 95},
    "laminas-y-mapas": {2, 27},
    "ludotecas": {5, 9},
    "economia-circular": {1, 4},
}
ENCODING_ANOMALY = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd]|Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]|â€")
LINE_KEYS = {"t", "x", "y", "w", "h", "s", "b", "c", "f"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def sample_pages(slug, count):
    samples = MANDATORY[slug].copy()
    samples.update((1, count))
    # Fill the largest gaps first to cover each section of a long catalog.
    while len(samples) < min(count, MIN_SAMPLES):
        ordered = sorted(samples)
        left, right = max(zip(ordered, ordered[1:]), key=lambda pair: pair[1] - pair[0])
        samples.add((left + right) // 2)
    return samples


def absolute_difference(first, second):
    return sum(ImageStat.Stat(ImageChops.difference(first, second)).mean) / 3


def open_asset(folder, prefix, number, ratio):
    path = folder / f"{prefix}-{number:03d}.webp"
    width, _ = ASSETS[prefix]
    with Image.open(path) as source:
        require(source.format == "WEBP" and source.mode == "RGB", f"{path}: expected RGB WebP")
        require(source.size == (width, max(1, round(width * ratio))), f"{path}: size={source.size}")
        return source.copy()


def compare_page(folder, page, ratio, save):
    number = page["n"]
    original = open_asset(folder, "p", number, ratio)
    background = open_asset(folder, "b", number, ratio)
    size = (CHECK_WIDTH, max(1, round(CHECK_WIDTH * ratio)))
    original = original.resize(size, Image.Resampling.LANCZOS)
    overlay = background.copy()
    for line in page["lines"]:
        draw_line(overlay, line)
    overlay = overlay.resize(size, Image.Resampling.LANCZOS)
    if save:
        check = Image.new("RGB", (size[0] * 2, size[1]))
        check.paste(original, (0, 0))
        check.paste(overlay, (size[0], 0))
        check.save(CHECK_DIR / f"{folder.name}-{number:03d}.png")
    return {
        "slug": folder.name, "page": number, "html": len(page["lines"]),
        "mae": round(absolute_difference(original, overlay), 6),
    }


def validate_line(line, label):
    require(set(line) == LINE_KEYS, f"{label}: unexpected HTML keys")
    require(line["t"] and line["t"].strip() == line["t"] and "\xa0" not in line["t"], label)
    require(not ENCODING_ANOMALY.search(line["t"]), f"{label}: encoding anomaly")
    require(line["b"] in (0, 1) and re.fullmatch(r"#[0-9a-f]{6}", line["c"]) and plain_font(line["f"]), label)
    for key in ("x", "y", "w", "h", "s"):
        value = line[key]
        require(math.isfinite(value) and value == round(value, 4), label)
    require(0 <= line["x"] < 1 and 0 <= line["y"] < 1, label)
    require(line["w"] > 0 and line["h"] > 0 and line["s"] > 0, label)


def verify_sellos_search(pages, search):
    heading = "Estándares de Comunicación y Lengua Castellana"
    process = "Procesos de Construcción"
    for number, phrase in ((8, heading), (9, heading), (9, process)):
        require(phrase in search[number - 1], f"Sellos PDF page {number}: missing search phrase {phrase!r}")
        overlay_text = " ".join(line["t"] for line in pages[number - 1]["lines"])
        require(phrase not in overlay_text, f"Sellos PDF page {number}: expected baked text {phrase!r}")


def verify_catalog(slug, title, filename):
    folder = OUT_DIR / slug
    source = PDF_DIR / filename
    manifest = load_json(folder / "manifest.json")
    positioned = load_json(folder / "text.json")
    searchable = load_json(folder / "search.json")
    pages, searches = positioned["pages"], searchable["pages"]
    require(positioned["slug"] == searchable["slug"] == slug, f"{slug}: incorrect JSON slug")
    fonts_html, fonts_raster, denials = Counter(), Counter(), Counter()
    scores = []
    with pymupdf.open(source) as document:
        count = len(document)
        if slug == "sellos-didacticos":
            restore_sellos_unicode(document, 0, count)
            verify_sellos_search(pages, searches)
        require([page["n"] for page in pages] == list(range(1, count + 1)), f"{slug}: incorrect text page sequence")
        require(len(searches) == count, f"{slug}: search count differs from PDF")
        assets = {}
        for prefix in ASSETS:
            actual = {path.name for path in folder.glob(f"{prefix}-*.webp")}
            expected = {f"{prefix}-{number:03d}.webp" for number in range(1, count + 1)}
            require(actual == expected, f"{slug}: {prefix} missing {sorted(expected - actual)}, extra {sorted(actual - expected)}")
            assets[prefix] = len(actual)

        samples = sample_pages(slug, count)
        raster_lines = 0
        for index, (page, search) in enumerate(zip(pages, searches)):
            pdf_page = document[index]
            ratio = pdf_page.rect.height / pdf_page.rect.width
            groups, candidates, expected_search = prepare_page(pdf_page)
            label = f"{slug}, PDF page {index + 1}"
            require(search == expected_search, f"{label}: search differs from extracted PDF text")
            require(not ENCODING_ANOMALY.search(search), f"{label}: search encoding anomaly")
            entries = {frozenset(span.entry.items()): span for span in candidates}
            selected = set()
            for line in page["lines"]:
                validate_line(line, label)
                span = entries.get(frozenset(line.items()))
                require(span is not None and span not in selected, f"{label}: ineligible or duplicate HTML entry {line['t']!r}")
                selected.add(span)
                fonts_html[line["f"]] += 1
            for group in groups:
                for span in group:
                    if span.visible and span not in selected:
                        fonts_raster[span.font] += 1
                        denials["visual or redaction check" if span.entry is not None else span.reason] += 1
            raster_lines += count_raster_lines(groups, selected)
            open_asset(folder, "t", index + 1, ratio)
            scores.append(compare_page(folder, page, ratio, page["n"] in samples))

        first = document[0].rect
        expected = {
            "slug": slug, "title": title, "pages": count,
            "ratio": round(first.height / first.width, 4), "pdfBytes": source.stat().st_size,
            "pdfUrl": None, "textPages": sum(bool(page["lines"]) for page in pages),
            "htmlLines": sum(fonts_html.values()), "rasterLines": raster_lines,
        }
        require(manifest == expected, f"{slug}: manifest differs from verified content")
    print(
        f"{slug}: PDF={count} p={assets['p']} t={assets['t']} b={assets['b']} "
        f"text={len(pages)} search={len(searches)} HTML={manifest['htmlLines']} raster={raster_lines}",
        flush=True,
    )
    return {
        **manifest, "assets": assets, "searchPages": sum(bool(search) for search in searches),
        "samplePages": sorted(samples), "scores": scores, "fontsHtml": fonts_html,
        "fontsRaster": fonts_raster, "denials": denials,
        "webpBytes": sum(path.stat().st_size for path in folder.glob("*.webp")),
    }


def finish_worst(score, results):
    slug, number = score["slug"], score["page"]
    folder = OUT_DIR / slug
    _, filename = CATALOGS[slug]
    with pymupdf.open(PDF_DIR / filename) as doc, BytesIO() as encoded:
        page = doc[number - 1]
        ratio = page.rect.height / page.rect.width
        if number not in results[slug]["samplePages"]:
            positioned = load_json(folder / "text.json")["pages"][number - 1]
            compare_page(folder, positioned, ratio, True)
        # Establish the expected difference if the original had been baked at b- quality.
        width, quality = ASSETS["b"]
        render(page, width).save(encoded, "WEBP", quality=quality, method=6)
        encoded.seek(0)
        size = (CHECK_WIDTH, max(1, round(CHECK_WIDTH * ratio)))
        original = open_asset(folder, "p", number, ratio).resize(size, Image.Resampling.LANCZOS)
        with Image.open(encoded) as baked:
            score["fullRasterMae"] = round(absolute_difference(original, baked.resize(size, Image.Resampling.LANCZOS)), 6)
    return score


def main():
    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=len(CATALOGS)) as pool:
        jobs = {slug: pool.submit(verify_catalog, slug, *catalog) for slug, catalog in CATALOGS.items()}
        results = {slug: job.result() for slug, job in jobs.items()}
        ranked = sorted(
            (score for result in results.values() for score in result["scores"]),
            key=lambda score: (-score["mae"], score["slug"], score["page"]),
        )
        worst = list(pool.map(finish_worst, ranked[:WORST_COUNT], [results] * WORST_COUNT))
    for score in worst:
        samples = results[score["slug"]]["samplePages"]
        if score["page"] not in samples:
            samples.append(score["page"])
    for slug, result in results.items():
        result["samplePages"].sort()
        expected = {f"{slug}-{number:03d}.png" for number in result["samplePages"]}
        for path in CHECK_DIR.glob(f"{slug}-*.png"):
            if path.name not in expected and path.stem.rsplit("-", 1)[-1].isdigit():
                path.unlink()
    write_json(CHECK_DIR / "_audit.json", {
        "fonts": [path.name for path in web_fonts()], "catalogs": results, "worst": worst,
    })
    print("\nWorst pages by mean absolute RGB difference (0–255 levels)")
    for score in worst:
        print(f"  {score['slug']:26s} {score['page']:03d} {score['mae']:.4f} (full raster {score['fullRasterMae']:.4f})")


if __name__ == "__main__":
    main()
