#!/usr/bin/env python3
"""App icon (assets/app-icon.png, 1024px) and tray template (src-tauri/icons/tray.png),
drawn from the design's floppy glyph: an outline with a shutter and a label."""
from PIL import Image, ImageDraw, ImageFilter
import os

ROOT = os.path.join(os.path.dirname(__file__), "..")

def glyph(draw, s, ox, oy, stroke, fill_body=None, fill_shutter=None, fill_label=None):
    # The 24x24 glyph: body M4 3h13l3 3v15H4z, shutter M8 3v5h7V3, label rect 7,13 10x8
    P = lambda x, y: (ox + x * s, oy + y * s)
    body = [P(4, 3), P(17, 3), P(20, 6), P(20, 21), P(4, 21)]
    draw.polygon(body, fill=fill_body, outline=None)
    if fill_shutter: draw.rectangle([P(8, 3), P(15, 8)], fill=fill_shutter)
    if fill_label: draw.rounded_rectangle([P(7, 13), P(17, 21)], radius=s * 0.9, fill=fill_label)
    w = max(1, int(stroke))
    draw.line(body + [body[0]], fill=(255, 255, 255, 255) if fill_body is None else (0, 0, 0, 0), width=w, joint="curve") if fill_body is None else None

# App icon
N = 1024
img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([40, 40, N - 40, N - 40], radius=220, fill=(23, 25, 29, 255))
for y in range(40, N - 40):          # soft top light
    a = max(0, 40 - (y - 40) // 8)
    if a: d.line([(60, y), (N - 60, y)], fill=(255, 255, 255, a))
s = 30
ox, oy = (N - 24 * s) / 2, (N - 24 * s) / 2 + 10
sh = Image.new("RGBA", (N, N), (0, 0, 0, 0))
ImageDraw.Draw(sh).polygon([(ox + x * s, oy + y * s + 26) for x, y in [(4, 3), (17, 3), (20, 6), (20, 21), (4, 21)]], fill=(0, 0, 0, 150))
img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(28)))
d = ImageDraw.Draw(img)
glyph(d, s, ox, oy, 0, fill_body=(45, 79, 179, 255), fill_shutter=(207, 211, 216, 255), fill_label=(251, 248, 239, 255))
d.rectangle([ox + 12.2 * s, oy + 4 * s, ox + 13.8 * s, oy + 7 * s], fill=(42, 44, 48, 255))        # shutter window
for i in range(3):                                                                                   # label lines
    y = oy + (15.2 + i * 1.8) * s
    d.line([(ox + 8.6 * s, y), (ox + 15.4 * s, y)], fill=(70, 100, 170, 120), width=6)
img.save(os.path.join(ROOT, "assets", "app-icon.png"))

# Tray template: black + alpha, 44px (22pt @2x); macOS tints it, others show it as is
T = 44
t = Image.new("RGBA", (T, T), (0, 0, 0, 0))
dt = ImageDraw.Draw(t)
s = T / 24
body = [(x * s, y * s) for x, y in [(4, 3), (17, 3), (20, 6), (20, 21), (4, 21)]]
dt.line(body + [body[0]], fill=(0, 0, 0, 255), width=3, joint="curve")
dt.line([(8 * s, 3 * s), (8 * s, 8 * s), (15 * s, 8 * s), (15 * s, 3 * s)], fill=(0, 0, 0, 255), width=3)
dt.rounded_rectangle([7 * s, 13 * s, 17 * s, 21 * s], radius=2, outline=(0, 0, 0, 255), width=3)
t.save(os.path.join(ROOT, "src-tauri", "icons", "tray.png"))
print("icons written")
