"""Baut das ZIP fuer die Unterwelt-Spielhalle (finsterkaff.de/spielhalle).

    python tools/build-spielhalle.py

Ergebnis: dist/neon-strike-spielhalle.zip mit index.html, css/, js/, assets/ und einem Titelbild
cover.jpg (1200 x 630). Nicht ins Paket kommen api/ (PHP wird von der Spielhalle ohnehin abgelehnt), data/,
tools/ und die README. Installieren im Unterwelt-Backend:

    php artisan spielhalle:install neon-strike <pfad>/dist/neon-strike-spielhalle.zip --title="Neon Strike" --activate

oder im Admin unter /admin/spielhalle hochladen.
"""

import os
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
ZIP_PATH = DIST / 'neon-strike-spielhalle.zip'
INCLUDE = ['index.html', 'css', 'js', 'assets']
# Nur Dateiarten, die die Spielhalle auch entpackt (config unterwelt.web_arcade.extensions, Auszug)
ALLOWED = {'.html', '.js', '.css', '.json', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.mp3', '.ogg', '.wav'}
FONT_DIR = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts'


def font(name, size):
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.load_default()


def glow_text(base, xy, text, fnt, color, glow, radius=14, anchor='mm'):
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).text(xy, text, font=fnt, fill=glow, anchor=anchor)
    layer = layer.filter(ImageFilter.GaussianBlur(radius))
    base.alpha_composite(layer)
    base.alpha_composite(layer)
    ImageDraw.Draw(base).text(xy, text, font=fnt, fill=color, anchor=anchor)


def paste_sprite(base, path, center, width, glow=None):
    sprite = Image.open(path).convert('RGBA')
    height = round(sprite.height * width / sprite.width)
    sprite = sprite.resize((width, height), Image.LANCZOS)
    x, y = center[0] - width // 2, center[1] - height // 2
    if glow:
        halo = Image.new('RGBA', base.size, (0, 0, 0, 0))
        ImageDraw.Draw(halo).ellipse((x - 20, y - 10, x + width + 20, y + height + 10), fill=glow)
        base.alpha_composite(halo.filter(ImageFilter.GaussianBlur(28)))
    base.alpha_composite(sprite, (x, y))


def build_cover():
    w, h = 1200, 630
    bg = Image.open(ROOT / 'assets/backgrounds/bg_city_01.jpg').convert('RGB')
    scale = max(w / bg.width, h / bg.height)
    bg = bg.resize((round(bg.width * scale), round(bg.height * scale)), Image.LANCZOS)
    left, top = (bg.width - w) // 2, (bg.height - h) // 2
    bg = bg.crop((left, top, left + w, top + h))
    bg = ImageEnhance.Brightness(bg).enhance(0.45)
    cover = bg.convert('RGBA')

    # Dunkler Verlauf links fuer den Titel
    shade = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(shade)
    for x in range(w):
        alpha = int(190 * max(0, 1 - x / (w * 0.75)))
        d.line([(x, 0), (x, h)], fill=(2, 6, 23, alpha))
    cover.alpha_composite(shade)

    # Laser-Spur und Schiffe
    beams = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(beams)
    for i in range(7):
        x0 = 830 + i * 55
        bd.rounded_rectangle((x0, 496, x0 + 32, 504), radius=4, fill=(250, 170, 40, 255))
    cover.alpha_composite(beams.filter(ImageFilter.GaussianBlur(6)))
    cover.alpha_composite(beams)

    paste_sprite(cover, ROOT / 'assets/sprites/player/player_ship.png', (700, 500), 210, glow=(56, 189, 248, 120))
    paste_sprite(cover, ROOT / 'assets/sprites/enemies/enemy_heavy.png', (1060, 300), 190, glow=(249, 115, 22, 110))
    paste_sprite(cover, ROOT / 'assets/sprites/enemies/enemy_drone.png', (930, 160), 120, glow=(244, 63, 94, 80))
    paste_sprite(cover, ROOT / 'assets/sprites/enemies/enemy_drone.png', (1110, 520), 110, glow=(244, 63, 94, 80))

    glow_text(cover, (64, 210), 'NEON', font('ariblk.ttf', 128), (248, 250, 252, 255), (56, 189, 248, 255), anchor='lm')
    glow_text(cover, (64, 330), 'STRIKE', font('ariblk.ttf', 128), (248, 250, 252, 255), (217, 70, 239, 255), anchor='lm')
    glow_text(cover, (70, 420), 'RETRO-SHOOTER · 99 LEVEL · BOSSE', font('arialbd.ttf', 30),
              (250, 204, 21, 255), (249, 115, 22, 200), radius=8, anchor='lm')

    out = DIST / 'cover.jpg'
    cover.convert('RGB').save(out, 'JPEG', quality=88, optimize=True)
    return out


def build_zip(cover):
    files = 0
    with zipfile.ZipFile(ZIP_PATH, 'w', zipfile.ZIP_DEFLATED) as z:
        for entry in INCLUDE:
            path = ROOT / entry
            items = [path] if path.is_file() else sorted(p for p in path.rglob('*') if p.is_file())
            for item in items:
                if item.suffix.lower() not in ALLOWED or item.name.startswith('.'):
                    continue
                z.write(item, item.relative_to(ROOT).as_posix())
                files += 1
        z.write(cover, 'cover.jpg')
        files += 1
    return files


def main():
    DIST.mkdir(exist_ok=True)
    cover = build_cover()
    files = build_zip(cover)
    size = ZIP_PATH.stat().st_size / 1048576
    print(f'{ZIP_PATH} ({files} Dateien, {size:.1f} MB)')
    print(f'Titelbild: {cover}')


if __name__ == '__main__':
    main()
