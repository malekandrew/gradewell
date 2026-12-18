"""Draws the DMG window background: src-tauri/dmg/background.png.

Run from the repo root after `npm install` (it uses the bundled fonts):
    python3 scripts/make-dmg-background.py

The icon positions must match bundle.macOS.dmg in src-tauri/tauri.conf.json.
"""
from PIL import Image, ImageDraw, ImageFont

W, H = 660, 440          # window size in points
S = 2                    # draw at 2x, then scale down for smooth edges
APP, APPS, ICON_Y = 170, 490, 190

PAPER = (244, 241, 236)
INK = (20, 23, 28)
COPPER = (200, 116, 63)
STEEL = (47, 95, 130)
FOG = (94, 100, 109)
GRID = (232, 228, 221)

FONTS = "node_modules/@fontsource"
title = ImageFont.truetype(f"{FONTS}/space-grotesk/files/space-grotesk-latin-700-normal.woff2", 22 * S)
body = ImageFont.truetype(f"{FONTS}/inter/files/inter-latin-400-normal.woff", 12 * S)
bold = ImageFont.truetype(f"{FONTS}/inter/files/inter-latin-500-normal.woff", 12 * S)

img = Image.new("RGB", (W * S, H * S), PAPER)
d = ImageDraw.Draw(img)

# A faint grid, like a curves panel.
for x in range(0, W * S, 40 * S):
    d.line([(x, 0), (x, H * S)], fill=GRID, width=S)
for y in range(0, H * S, 40 * S):
    d.line([(0, y), (W * S, y)], fill=GRID, width=S)


def centered(text, y, font, fill):
    w = d.textlength(text, font=font)
    d.text(((W * S - w) / 2, y * S), text, font=font, fill=fill)


centered("Drag Gradewell into Applications", 44, title, INK)

# Copper arrow from the app icon to the Applications folder.
y = ICON_Y * S
x0, x1 = (APP + 82) * S, (APPS - 82) * S
d.line([(x0, y), (x1 - 14 * S, y)], fill=COPPER, width=5 * S)
d.polygon([(x1, y), (x1 - 18 * S, y - 11 * S), (x1 - 18 * S, y + 11 * S)], fill=COPPER)
d.ellipse([(x0 - 6 * S, y - 6 * S), (x0 + 6 * S, y + 6 * S)], fill=PAPER, outline=COPPER, width=3 * S)

# First-launch hint: the app is not notarized.
top, bottom = 306, 412
d.rounded_rectangle([(40 * S, top * S), ((W - 40) * S, bottom * S)], radius=10 * S,
                    fill=(236, 232, 225), outline=(222, 216, 206), width=S)
centered("First launch", top + 14, bold, STEEL)
centered("macOS will say Apple could not verify Gradewell. To open it, go to", top + 34, body, INK)
centered("System Settings › Privacy & Security and click Open Anyway.", top + 52, body, INK)
centered("Or use the Terminal command in the README.", top + 76, body, FOG)

img.resize((W, H), Image.LANCZOS).save("src-tauri/dmg/background.png", dpi=(72, 72))
print("wrote src-tauri/dmg/background.png")
