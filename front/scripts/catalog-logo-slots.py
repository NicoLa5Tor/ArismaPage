"""Finds, on every page of a catalog, a free stretch of the red side band where the Arisma Didácticos logo fits upright.

Usage (from front/):  python scripts/catalog-logo-slots.py sellos-didacticos [--sheet out.png]

The sellos catalog has a red band on the side of every page (a vertical title on top, white chevrons and a grey arc
below). Page 3 already shows the logo there: a white capsule with the logo turned upright. This script looks for the
longest run of plain red rows in the band (no title, no chevrons) and, if the capsule fits, places it in the middle of
that run. Pages that already carry the logo in the band, or have no room, get nothing.

Writes public/catalogos/<slug>/logo.json: { "pages": { "<n>": { "x", "y", "w", "h" } } } with the capsule box as
shares of the page width (x, w) and height (y, h).
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "public" / "catalogos"
CAPSULE_HEIGHT = 0.14  # share of the page height, as the capsule on page 3
CAPSULE_WIDTH = 0.74  # share of the band width
MIN_HEIGHT = 0.085  # below this the logo would be too small to read


def is_red(pixel):
    r, g, b = pixel
    return r > 170 and g < 120 and b < 110 and r - g > 90


def band_columns(image):
    """The red band runs along the outer edge of the page: the columns, touching that edge, that are red on many rows
    (the white vertical title takes part of each column, so the bar is low)."""
    width, height = image.size
    px = image.load()
    rows = range(int(height * 0.07), int(height * 0.6), 3)
    red = [sum(is_red(px[x, y]) for y in rows) / len(rows) for x in range(width)]
    for side in ("left", "right"):
        xs = list(range(0, int(width * 0.2))) if side == "left" else list(range(width - 1, int(width * 0.8), -1))
        # walk inwards from the edge, skipping a thin white margin, while the columns stay red enough
        inside = [x for x in xs[:20] if red[x] > 0.25]
        if not inside:
            continue
        band = []
        gap = 0
        for x in xs[xs.index(inside[0]):]:
            if red[x] > 0.25:
                band.append(x); gap = 0
            else:
                gap += 1
                if gap > 6:
                    break
        if len(band) >= width * 0.05:
            return (min(band), max(band))
    return None


def has_logo(image, band):
    """Page 3 already carries the logo in the band. Its multicoloured letters (blue, green, yellow) never appear in the
    band otherwise: the title and the chevrons are only red and white, the arc only grey."""
    width, height = image.size
    px = image.load()
    a, b = band
    colourful = 0
    for y in range(0, height, 2):
        for x in range(a, b + 1, 2):
            r, g, bl = px[x, y]
            if (bl > r + 40 and bl > 110) or (g > r + 30 and g > bl + 20) or (r > 200 and g > 170 and bl < 90):
                colourful += 1
    return colourful > 40


def free_runs(image, band):
    width, height = image.size
    px = image.load()
    a, b = band
    inner = range(a + int((b - a) * 0.12), b - int((b - a) * 0.12) + 1)
    runs, start = [], None
    for y in range(int(height * 0.06), int(height * 0.98)):
        red = sum(is_red(px[x, y]) for x in inner) / len(inner) > 0.97
        if red:
            start = y if start is None else start
        elif start is not None:
            runs.append((start, y - 1)); start = None
    if start is not None:
        runs.append((start, int(height * 0.98)))
    return runs


def main():
    slug = sys.argv[1]
    sheet_path = sys.argv[sys.argv.index("--sheet") + 1] if "--sheet" in sys.argv else None
    folder = ROOT / slug
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    slots, previews = {}, []
    for n in range(1, manifest["pages"] + 1):
        image = Image.open(folder / f"p-{n:03d}.webp").convert("RGB")
        width, height = image.size
        band = band_columns(image)
        if not band or has_logo(image, band):
            continue
        runs = free_runs(image, band)
        if not runs:
            continue
        top, bottom = max(runs, key=lambda r: r[1] - r[0])
        # the capsule of page 3 when there is room, a little smaller when the title leaves less
        need = min(height * CAPSULE_HEIGHT, (bottom - top) * 0.8)
        if need < height * MIN_HEIGHT:
            continue
        a, b = band
        w = (b - a) * CAPSULE_WIDTH
        x = (a + b) / 2 - w / 2
        y = (top + bottom) / 2 - need / 2
        slots[str(n)] = {"x": round(x / width, 4), "y": round(y / height, 4), "w": round(w / width, 4), "h": round(need / height, 4)}
        if sheet_path and len(previews) < 24:
            shot = image.copy()
            from PIL import ImageDraw
            draw = ImageDraw.Draw(shot)
            draw.rounded_rectangle((x, y, x + w, y + need), radius=w / 2, fill="white", outline="black", width=3)
            previews.append((n, shot.resize((250, int(250 * height / width)))))
    (folder / "logo.json").write_text(json.dumps({"slug": slug, "pages": slots}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{slug}: logo on {len(slots)} of {manifest['pages']} pages")
    if sheet_path and previews:
        cell_h = previews[0][1].size[1]
        sheet = Image.new("RGB", (250 * 8, cell_h * ((len(previews) + 7) // 8)), "white")
        for i, (_, shot) in enumerate(previews):
            sheet.paste(shot, ((i % 8) * 250, (i // 8) * cell_h))
        sheet.save(sheet_path)


if __name__ == "__main__":
    main()
