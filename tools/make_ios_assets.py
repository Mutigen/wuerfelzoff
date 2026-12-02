# Legt App-Symbol und Startbild in das Xcode-Projekt (aus den eigenen Symbolen in public/icons).
from PIL import Image, ImageDraw
icon = Image.open("public/icons/icon-1024.png").convert("RGB")
icon.save("ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
S = 2732
bg = Image.new("RGB", (S, S), "#141230")
small = icon.resize((640, 640), Image.LANCZOS)
mask = Image.new("L", (640, 640), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, 639, 639], radius=140, fill=255)
bg.paste(small, ((S - 640) // 2, (S - 640) // 2), mask)
for n in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]:
    bg.save(f"ios/App/App/Assets.xcassets/Splash.imageset/{n}", optimize=True)
print("iOS-Symbol und Startbild geschrieben")
