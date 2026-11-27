"""Draws the Sk-Life app icons (run: python3 scripts/make-icons.py). Needs Pillow and a bold sans font.

Icons are full-bleed squares with no transparency: iOS rounds the corners itself and fills any
transparent area with black. The maskable icon keeps the monogram inside the central safe zone.
"""
from PIL import Image, ImageDraw, ImageFont

ACCENT = (47, 93, 80)       # #2f5d50, the app's single accent colour
WHITE = (255, 255, 255)
FONT = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"


def draw(size: int, scale: float) -> Image.Image:
    img = Image.new("RGB", (size, size), ACCENT)
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, int(size * scale))
    box = d.textbbox((0, 0), "SK", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((size - w) / 2 - box[0], (size - h) / 2 - box[1]), "SK", font=font, fill=WHITE)
    # a short underline, like the sidebar's accent notch
    bar_w, bar_h = int(w * 0.38), max(2, int(size * 0.018))
    y = (size + h) / 2 + int(size * 0.07)
    d.rounded_rectangle([(size - bar_w) / 2, y, (size + bar_w) / 2, y + bar_h], radius=bar_h // 2, fill=WHITE)
    return img


for name, size, scale in [
    ("apple-touch-icon.png", 180, 0.46),
    ("icon-192.png", 192, 0.46),
    ("icon-512.png", 512, 0.46),
    ("icon-maskable-512.png", 512, 0.34),  # inside the safe zone so no platform crop cuts the letters
    ("favicon-32.png", 32, 0.5),
]:
    draw(size, scale).save(f"public/icons/{name}", optimize=True)
    print("wrote", name)
