#!/usr/bin/env python3
"""Artwork for the bundled example pack (packs/cartridge): a game cartridge and a console
with a top-loading slot. Original drawings."""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "packs", "cartridge")
FUT = "/System/Library/Fonts/Supplemental/Futura.ttc"
f = lambda s, i=4: ImageFont.truetype(FUT, s, index=i)

# Cartridge 200x230 (drawn at 2x)
S = 2
c = Image.new("RGBA", (200 * S, 230 * S), (0, 0, 0, 0))
d = ImageDraw.Draw(c)
d.rounded_rectangle([0, 0, 200 * S - 1, 230 * S - 1], radius=14 * S, fill=(70, 74, 84, 255))
d.rounded_rectangle([0, 0, 200 * S - 1, 34 * S], radius=14 * S, fill=(88, 92, 104, 255))
for i in range(6):                                                  # grip ridges
    d.rounded_rectangle([(30 + i * 24) * S, 8 * S, (44 + i * 24) * S, 26 * S], radius=3 * S, fill=(62, 66, 76, 255))
d.rounded_rectangle([18 * S, 48 * S, 182 * S, 196 * S], radius=8 * S, fill=(18, 22, 40, 255))   # label
for k in range(5):
    d.line([(18 * S, (150 + k * 8) * S), (182 * S, (150 + k * 8) * S)], fill=(255, 95, 162, 140), width=2 * S)
d.text((32 * S, 70 * S), "PIXEL", font=f(34 * S), fill=(244, 241, 255, 255))
d.text((34 * S, 108 * S), "QUEST", font=f(26 * S, 0), fill=(255, 209, 102, 255))
d.rectangle([40 * S, 210 * S, 160 * S, 230 * S - 1], fill=(200, 170, 80, 255))                 # contacts
for i in range(14):
    d.line([((44 + i * 8.4) * S, 212 * S), ((44 + i * 8.4) * S, 229 * S)], fill=(150, 120, 50, 255), width=S)
c.resize((200, 230), Image.LANCZOS).save(os.path.join(OUT, "media.png"))

# Console 480x150 with a slot on top
W, H = 480, 150
k = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
d = ImageDraw.Draw(k)
d.rounded_rectangle([0, 10 * S, W * S - 1, H * S - 1], radius=18 * S, fill=(196, 200, 208, 255))
d.rounded_rectangle([0, 10 * S, W * S - 1, 60 * S], radius=18 * S, fill=(214, 218, 225, 255))
d.rounded_rectangle([130 * S, 0, 350 * S, 30 * S], radius=10 * S, fill=(170, 174, 182, 255))   # slot surround
d.rounded_rectangle([140 * S, 8 * S, 340 * S, 22 * S], radius=6 * S, fill=(20, 22, 26, 255))   # slot
d.text((26 * S, 96 * S), "SLOTLOAD  CART-8", font=f(16 * S, 0), fill=(70, 74, 84, 255))
d.ellipse([410 * S, 92 * S, 436 * S, 118 * S], fill=(150, 30, 40, 255))
d.ellipse([380 * S, 104 * S, 400 * S, 124 * S], fill=(90, 94, 104, 255))
k.resize((W, H), Image.LANCZOS).save(os.path.join(OUT, "device.png"))
print("pack art written")
