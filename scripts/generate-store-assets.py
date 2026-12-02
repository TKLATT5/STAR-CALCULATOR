#!/usr/bin/env python3
"""Draw the Star Calculator icon, splash, and Play listing graphics."""
import math
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG = (14, 17, 22, 255)
AMBER = (255, 176, 0, 255)
AMBER_DEEP = (214, 138, 0, 255)
BLUE = (68, 147, 248, 255)
INK = (230, 237, 243, 255)
DIM = (139, 152, 168, 255)

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def star_points(cx, cy, outer, inner, n=5):
    pts = []
    for i in range(n * 2):
        r = outer if i % 2 == 0 else inner
        a = -math.pi / 2 + i * math.pi / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def draw_star(base, cx, cy, outer, inner=None, highlight=True):
    if inner is None:
        inner = outer * 0.42
    pts = star_points(cx, cy, outer, inner)
    draw = ImageDraw.Draw(base, "RGBA")
    draw.polygon(pts, fill=AMBER)
    if highlight:
        # One kite panel: center, valley, tip, valley — the piece you cut.
        panel = [(cx, cy), pts[1], pts[2], pts[3]]
        draw.polygon(panel, fill=BLUE)
    draw.line(pts + [pts[0]], fill=INK, width=max(2, int(outer * 0.035)), joint="curve")
    r = max(2, int(outer * 0.06))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=AMBER_DEEP)


def rounded_bg(size, color):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle((0, 0, size, size), fill=color)
    return img


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG")
    print(path, img.size, img.mode)


def icon_foreground(size=1024):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    # Adaptive safe zone is the center ~66%. Keep the star well inside it.
    draw_star(img, size / 2, size / 2, size * 0.26)
    return img


def icon_background(size=1024):
    img = Image.new("RGBA", (size, size), BG)
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay, "RGBA")
    d.ellipse((size * 0.08, size * 0.02, size * 0.92, size * 0.86), fill=(28, 36, 48, 255))
    overlay = overlay.filter(ImageFilter.GaussianBlur(80))
    img = Image.alpha_composite(img, overlay)
    return img


def icon_only(size=1024):
    img = icon_background(size).convert("RGBA")
    star = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw_star(star, size / 2, size / 2 + size * 0.01, size * 0.34)
    return Image.alpha_composite(img, star)


def splash(size=2732):
    img = icon_background(size)
    star = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw_star(star, size / 2, size * 0.44, size * 0.16)
    img = Image.alpha_composite(img, star)
    draw = ImageDraw.Draw(img)
    title = ImageFont.truetype(FONT_BOLD, int(size * 0.045))
    sub = ImageFont.truetype(FONT_REG, int(size * 0.022))
    t = "STAR CALCULATOR"
    s = "1:1 cut templates for raised-center stars"
    tw = draw.textlength(t, font=title)
    sw = draw.textlength(s, font=sub)
    draw.text(((size - tw) / 2, size * 0.64), t, font=title, fill=INK)
    draw.text(((size - sw) / 2, size * 0.70), s, font=sub, fill=DIM)
    return img


def play_icon():
    img = icon_only(1024).resize((512, 512), Image.Resampling.LANCZOS)
    # Play's high-res icon is opaque.
    bg = Image.new("RGB", (512, 512), BG[:3])
    bg.paste(img, mask=img.split()[-1])
    return bg


def feature_graphic():
    w, h = 1024, 500
    img = Image.new("RGBA", (w, h), BG)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(glow, "RGBA")
    d.ellipse((40, -40, 520, 540), fill=(36, 48, 64, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(40))
    img = Image.alpha_composite(img, glow)
    star = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw_star(star, 250, 250, 168)
    img = Image.alpha_composite(img, star)
    draw = ImageDraw.Draw(img)
    title = ImageFont.truetype(FONT_BOLD, 64)
    sub = ImageFont.truetype(FONT_REG, 28)
    small = ImageFont.truetype(FONT_REG, 22)
    x = 470
    draw.text((x, 150), "STAR CALCULATOR", font=title, fill=INK)
    draw.text((x, 240), "Design raised-center stars.", font=sub, fill=AMBER)
    draw.text((x, 286), "Print 1:1 cut templates.", font=sub, fill=INK)
    draw.text((x, 360), "Kite panels and braces  ·  DXF for CNC", font=small, fill=DIM)
    return img.convert("RGB")


def main():
    assets = os.path.join(ROOT, "assets")
    store = os.path.join(ROOT, "store-assets")
    save(icon_foreground(), os.path.join(assets, "icon-foreground.png"))
    save(icon_background(), os.path.join(assets, "icon-background.png"))
    save(icon_only(), os.path.join(assets, "icon-only.png"))
    spl = splash()
    save(spl, os.path.join(assets, "splash.png"))
    save(spl, os.path.join(assets, "splash-dark.png"))
    save(play_icon(), os.path.join(store, "play-icon-512.png"))
    save(feature_graphic(), os.path.join(store, "feature-graphic-1024x500.png"))


if __name__ == "__main__":
    main()
