# Zeichnet das App-Symbol (eigene Grafik, keine fremden Vorlagen) und speichert die PNG-Groessen.
import math, sys
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
S = 1024
COLORS = ["#f0364f", "#2f7df6", "#1fbf68", "#f5c21b", "#8e5bf0", "#ff8a1f"]

def base(pad):
    img = Image.new("RGB", (S, S), "#141230")
    d = ImageDraw.Draw(img)
    # Verlauf
    for r in range(S, 0, -8):
        t = r / S
        c = (int(20 + 38 * (1 - t)), int(18 + 30 * (1 - t)), int(48 + 78 * (1 - t)))
        d.ellipse([S / 2 - r, S * 0.42 - r, S / 2 + r, S * 0.42 + r], fill=c)
    cx = cy = S / 2
    R = S * (0.40 - pad)
    # Stern aus sechs Armen mit Feldern
    for k in range(6):
        a = k * math.pi / 3 - math.pi / 2
        for j, rr in enumerate([0.52, 0.72, 0.92]):
            x, y = cx + math.cos(a) * R * rr, cy + math.sin(a) * R * rr
            rad = S * 0.036
            d.ellipse([x - rad, y - rad, x + rad, y + rad], fill="#f4f1e8" if j < 2 else COLORS[k])
        b = a + math.pi / 6
        x, y = cx + math.cos(b) * R * 0.95, cy + math.sin(b) * R * 0.95
        rad = S * 0.062
        d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=COLORS[k], outline="#ffffff", width=8)
    # Wuerfel in der Mitte, leicht gedreht
    die = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dd = ImageDraw.Draw(die)
    h = S * (0.17 - pad * 0.3)
    dd.rounded_rectangle([cx - h, cy - h, cx + h, cy + h], radius=h * 0.3, fill="#ffd978", outline="#ffffff", width=10)
    for px, py in [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)]:
        x, y = cx + px * h * 0.5, cy + py * h * 0.5
        r = h * 0.15
        dd.ellipse([x - r, y - r, x + r, y + r], fill="#2a1c00")
    die = die.rotate(-12, resample=Image.BICUBIC, center=(cx, cy))
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([cx - h, cy - h + 18, cx + h, cy + h + 18], radius=h * 0.3, fill=(0, 0, 0, 150))
    sh = sh.rotate(-12, resample=Image.BICUBIC, center=(cx, cy)).filter(ImageFilter.GaussianBlur(16))
    img = img.convert("RGBA")
    img.alpha_composite(sh)
    img.alpha_composite(die)
    return img.convert("RGB")

icon = base(0.0)
mask = base(0.07)
for name, size, src in [("icon-512.png", 512, icon), ("icon-192.png", 192, icon), ("apple-touch-icon.png", 180, icon), ("icon-maskable-512.png", 512, mask), ("icon-1024.png", 1024, icon)]:
    src.resize((size, size), Image.LANCZOS).save(f"{out}/{name}")
print("Symbole geschrieben")
