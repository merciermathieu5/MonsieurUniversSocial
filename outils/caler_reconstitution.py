"""Cale une reconstitution (ex. Ancient Athens 3D) sur la vue actuelle d'un lieu.

    python outils/caler_reconstitution.py CLE reconstitution.jpg points.json

CLE           : clé du lieu dans le composant grece-lieux (agora, pnyx, ...).
points.json   : liste de paires [[x, y] dans la reconstitution, [x, y] dans la
                vue actuelle], au moins 4 (6 à 10 conseillées), prises sur des
                repères stables : fondations, angles de murs, colonnes debout.
                outils/pointage_grece.html permet de les cliquer.
Options       : --mode homo (perspective, défaut) ou tps (homographie puis
                ajustement local lisse, si la reconstitution est un peu déformée).

Écrit medias/03-premiere-democratie/grece-CLE-antiquite.jpg au cadre exact de
grece-CLE-aujourdhui.jpg et affiche l'écart résiduel de chaque point. Un écart
moyen sous 5 px donne un curseur sans saut visible.
"""
import argparse, json, sys
from pathlib import Path
import cv2
import numpy as np

RACINE = Path(__file__).resolve().parents[1]
DOSSIER = RACINE / "medias" / "03-premiere-democratie"


def caler(cle, source, points, mode="homo", qualite=86):
    actuelle = cv2.imread(str(DOSSIER / f"grece-{cle}-aujourdhui.jpg"))
    if actuelle is None:
        sys.exit(f"Vue actuelle introuvable : grece-{cle}-aujourdhui.jpg")
    recon = cv2.imread(str(source))
    if recon is None:
        sys.exit(f"Reconstitution illisible : {source}")
    if len(points) < 4:
        sys.exit("Il faut au moins 4 paires de points.")
    H, W = actuelle.shape[:2]
    a = np.float32([p[0] for p in points])
    b = np.float32([p[1] for p in points])
    Hm, _ = cv2.findHomography(a, b, 0)
    sortie = cv2.warpPerspective(recon, Hm, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    a2 = cv2.perspectiveTransform(a.reshape(-1, 1, 2), Hm).reshape(-1, 2)
    if mode == "tps":
        bord = [(x, y) for x in np.linspace(0, W, 7) for y in (0, H)] + \
               [(x, y) for y in np.linspace(0, H, 5)[1:-1] for x in (0, W)]
        A = np.vstack([b, bord]).astype(np.float32)
        B = np.vstack([a2, bord]).astype(np.float32)
        tps = cv2.createThinPlateSplineShapeTransformer()
        tps.estimateTransformation(A.reshape(1, -1, 2), B.reshape(1, -1, 2), [cv2.DMatch(i, i, 0) for i in range(len(A))])
        sortie = tps.warpImage(sortie, borderMode=cv2.BORDER_REFLECT)
        a2 = b
    ecarts = np.linalg.norm(a2 - b, axis=1)
    cible = DOSSIER / f"grece-{cle}-antiquite.jpg"
    cv2.imwrite(str(cible), sortie, [cv2.IMWRITE_JPEG_QUALITY, qualite, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    controle = cv2.addWeighted(sortie, .5, actuelle, .5, 0)
    for p in b:
        cv2.circle(controle, (int(p[0]), int(p[1])), 7, (0, 0, 255), 2)
    cv2.imwrite(str(RACINE / "extraction" / f"controle-{cle}.jpg"), controle)
    return cible, ecarts


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cle")
    ap.add_argument("reconstitution")
    ap.add_argument("points")
    ap.add_argument("--mode", choices=["homo", "tps"], default="homo")
    arg = ap.parse_args()
    (RACINE / "extraction").mkdir(exist_ok=True)
    points = json.loads(Path(arg.points).read_text(encoding="utf-8"))
    cible, ecarts = caler(arg.cle, arg.reconstitution, points, arg.mode)
    print(f"Écrit : {cible.relative_to(RACINE)}")
    print("Écart par point (px) :", " ".join(f"{e:.1f}" for e in ecarts))
    print(f"Écart moyen : {ecarts.mean():.1f} px  (contrôle : extraction/controle-{arg.cle}.jpg)")


if __name__ == "__main__":
    main()
