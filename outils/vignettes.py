#!/usr/bin/env python3
"""Prépare les photos d'entête des fiches.

Chaque fiche peut nommer une photo dans son champ image_entete, par exemple
"04-romanisation/pont-du-gard.jpg". Ce script en tire deux formats légers dans
medias/vignettes/ : une vignette pour les cartes, une mini pour le menu et
l'accueil. Les originaux ne sont jamais modifiés. Comme les autres
dérivés d'images, le résultat est versionné.

    python3 outils/vignettes.py
"""
import re
from pathlib import Path

import yaml
from PIL import Image

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "medias" / "vignettes"
FORMATS = {"": (720, 78), "-mini": (380, 76)}

SORTIE.mkdir(parents=True, exist_ok=True)
for chemin in sorted((RACINE / "contenu").glob("*/*.md")):
    m = re.match(r"---\n(.*?)\n---", chemin.read_text(encoding="utf-8"), re.S)
    photo = (yaml.safe_load(m.group(1)) or {}).get("image_entete") if m else None
    if not photo:
        continue
    source = RACINE / "medias" / photo
    for suffixe, (largeur, qualite) in FORMATS.items():
        image = Image.open(source).convert("RGB")
        image.thumbnail((largeur, largeur))
        image.save(SORTIE / f"{chemin.stem}{suffixe}.jpg", quality=qualite,
                   progressive=True)
    print(f"  {chemin.stem} : {photo}")
