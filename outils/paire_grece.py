"""Prépare une paire d'images du comparateur grece-lieux, sans déformation.

    python outils/paire_grece.py CLE reconstitution.jpg capture-earth.png RAPPORT [--haut N --bas N]

Les deux images sont recadrées au centre au même rapport (16/9 ou 2/1, par
exemple), puis mises à l'échelle à 1568 px de large. Aucune n'est étirée ni
redressée : les vues se correspondent parce que la caméra de Google Earth a
été placée sous l'angle de la reconstitution (outils/vues_grece.yml).
--haut et --bas retirent des bandes noires d'une image tirée d'une vidéo.
La mention « Google Earth » est ajoutée en bas à droite de la vue actuelle.
Écrit medias/03-premiere-democratie/grece-CLE-antiquite.jpg et -aujourdhui.jpg.
"""
import argparse
from fractions import Fraction
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

LARGEUR = 1568
DOSSIER = Path(__file__).resolve().parent.parent / "medias" / "03-premiere-democratie"
POLICE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def recadrer(im, rapport):
    l, h = im.size
    if l / h > rapport:
        nl = round(h * rapport)
        return im.crop(((l - nl) // 2, 0, (l - nl) // 2 + nl, h))
    nh = round(l / rapport)
    return im.crop((0, (h - nh) // 2, l, (h - nh) // 2 + nh))


def marquer(im):
    try:
        police = ImageFont.truetype(POLICE, 26)
    except OSError:
        police = ImageFont.load_default()
    texte = "Google Earth"
    x0, y0, x1, y1 = ImageDraw.Draw(im).textbbox((0, 0), texte, font=police)
    x, y = im.width - (x1 - x0) - 18, im.height - (y1 - y0) - 18
    ombre = Image.new("L", im.size, 0)
    ImageDraw.Draw(ombre).text((x, y), texte, font=police, fill=255, stroke_width=3, stroke_fill=255)
    ombre = ombre.filter(ImageFilter.GaussianBlur(2)).point(lambda v: int(v * .75))
    im.paste((30, 30, 30), (0, 0), ombre)
    ImageDraw.Draw(im).text((x, y), texte, font=police, fill=(255, 255, 255))
    return im


def main():
    p = argparse.ArgumentParser()
    p.add_argument("cle")
    p.add_argument("reconstitution")
    p.add_argument("earth")
    p.add_argument("rapport", help="16/9, 2/1...")
    p.add_argument("--haut", type=int, default=0)
    p.add_argument("--bas", type=int, default=0)
    a = p.parse_args()
    rapport = float(Fraction(a.rapport))
    hauteur = round(LARGEUR / rapport)
    rec = Image.open(a.reconstitution).convert("RGB")
    rec = rec.crop((0, a.haut, rec.width, rec.height - a.bas))
    rec = recadrer(rec, rapport).resize((LARGEUR, hauteur), Image.LANCZOS)
    vue = recadrer(Image.open(a.earth).convert("RGB"), rapport).resize((LARGEUR, hauteur), Image.LANCZOS)
    rec.save(DOSSIER / f"grece-{a.cle}-antiquite.jpg", quality=86, progressive=True)
    marquer(vue).save(DOSSIER / f"grece-{a.cle}-aujourdhui.jpg", quality=86, progressive=True)
    print(f"grece-{a.cle} : {LARGEUR} x {hauteur}")


if __name__ == "__main__":
    main()
