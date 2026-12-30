"""Make the Windows icon, the splash and the app's logo files from the artwork in assets/brand.
After changing the artwork, run:
uv run --no-sync --with pillow python deploy/desktop/logo.py
"""

import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "assets" / "brand"
OUT = ROOT / "backend" / "station" / "client" / "uptime_hmi.ico"
SPLASH = ROOT / "deploy" / "desktop" / "splash.png"
APP = ROOT / "frontend" / "apps" / "hmi" / "src" / "brand"
CARD = (10, 12, 15, 255)  # the start window's background
GREEN = (163, 230, 53, 255)
SIZES = (16, 24, 32, 48, 64, 128, 256)
# Up to this size the icon with the thicker lines is easier to read.
SMALL = 32


def draw_icon(size: int) -> Image.Image:
    name = "uptimehmi-icon-small.png" if size <= SMALL else "uptimehmi-icon.png"
    with Image.open(BRAND / name) as artwork:
        return artwork.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)


def draw_splash(width: int = 560, height: int = 360) -> Image.Image:
    """Shown by the one-file exe while it unpacks; transparent corners give the card rounded edges."""
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (0, 0, width - 1, height - 1), radius=28, fill=CARD, outline=GREEN, width=2
    )
    logo = draw_icon(160)
    image.alpha_composite(logo, ((width - logo.width) // 2, 60))
    try:
        font = ImageFont.truetype("segoeui.ttf", 16)
    except OSError:
        font = ImageFont.load_default()
    text = "Starting UptimeHMI…"
    left, _, right, _ = draw.textbbox((0, 0), text, font=font)
    draw.text(((width - (right - left)) // 2, 250), text, font=font, fill=(200, 210, 225, 255))
    return image


if __name__ == "__main__":
    images = [draw_icon(size) for size in SIZES]
    images[-1].save(
        OUT, format="ICO", sizes=[(size, size) for size in SIZES], append_images=images[:-1]
    )
    draw_splash().save(SPLASH)
    APP.mkdir(exist_ok=True)
    for name in ("uptimehmi-icon.svg", "uptimehmi-icon-small.svg"):
        shutil.copyfile(BRAND / name, APP / name)
    print(f"Wrote {OUT}, {SPLASH} and the logos in {APP}")
