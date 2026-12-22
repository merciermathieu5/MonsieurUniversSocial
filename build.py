#!/usr/bin/env python3
"""
Construit le site Monsieur Univers social à partir des fiches Markdown.

    python3 build.py            construit dans public/
    python3 build.py --servir   construit puis démarre un serveur local
    python3 build.py --hors-ligne   liens relatifs en .html, docs/ lisible sans serveur

Chaque fiche du dossier contenu/ devient une page. Rien d'autre à configurer :
l'ordre, les menus, la frise et les tables des matières sont déduits des
en-têtes YAML des fiches.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import re
import shutil
import sys
import unicodedata
from pathlib import Path

try:
    import yaml
    import markdown
    from jinja2 import Environment, FileSystemLoader, select_autoescape
except ImportError:
    sys.exit("Dépendances manquantes. Lance : pip install -r requirements.txt")

RACINE = Path(__file__).resolve().parent
CONTENU = RACINE / "contenu"
PAGES = CONTENU / "pages"
THEME = RACINE / "theme"
MEDIAS = RACINE / "medias"
SCHEMAS = MEDIAS / "schemas"

BROUILLON = False
# Extension des liens internes. Vide pour le site publie : les liens visent
# directement l'adresse propre (/histoire/01-sedentarisation), celle de la
# canonique et du sitemap, sans passer par la redirection 308 de Cloudflare.
# « .html » avec --hors-ligne, pour ouvrir docs/ sans serveur (file://).
EXT = ""
manquantes: list[str] = []

EXTENSIONS_MD = ["extra", "toc", "sane_lists", "md_in_html"]

# ::: questions ... :::  ::: note ... :::  ::: video IDENTIFIANT ... :::
BLOC = re.compile(r"^::: *(questions|note|savais-tu|activite) *$(.*?)^::: *$",
                  re.MULTILINE | re.DOTALL)
VIDEO = re.compile(r"^::: *video +([\w-]+) *$(.*?)^::: *$",
                   re.MULTILINE | re.DOTALL)
SCHEMA = re.compile(r"^::: *schema +([\w-]+) *$(.*?)^::: *$",
                    re.MULTILINE | re.DOTALL)
COMPOSANT = re.compile(r"^::: *composant +([\w-]+) *$", re.MULTILINE)
INTEGRATION = re.compile(r"^::: *integration +(\S+) *$(.*?)^::: *$",
                         re.MULTILINE | re.DOTALL)
CARTES = re.compile(r"^::: *cartes *$(.*?)^::: *$",
                    re.MULTILINE | re.DOTALL)
COLONNES = re.compile(r"^::: *colonnes(2|3)? *$(.*?)^::: *$",
                      re.MULTILINE | re.DOTALL)
GALERIE = re.compile(r"^::: *galerie *$(.*?)^::: *$",
                     re.MULTILINE | re.DOTALL)
CONCEPTS = re.compile(r"^::: *concepts *(.*?) *$(.*?)^::: *$",
                      re.MULTILINE | re.DOTALL)
PANNEAUX = re.compile(r"^::: *panneaux *$(.*?)^::: *$",
                      re.MULTILINE | re.DOTALL)
# Un concept de la liste : - **Terme** : définition, sur une ou plusieurs lignes.
ENTREE_CONCEPT = re.compile(r"^-\s+\*\*(.+?)\*\*\s*:\s*(.+)$", re.DOTALL)
TITRES_BLOC = {
    "questions": "Questions",
    "note": "À retenir",
    "savais-tu": "Savais-tu que",
    "activite": "Activité",
}


def glisser(texte: str) -> str:
    """Transforme un titre en identifiant d'URL sans accents."""
    texte = unicodedata.normalize("NFKD", texte)
    texte = "".join(c for c in texte if not unicodedata.combining(c))
    texte = re.sub(r"[^\w\s-]", "", texte.lower())
    return re.sub(r"[\s_]+", "-", texte).strip("-")


def convertir_blocs(texte: str, credits: dict) -> str:
    """Remplace les blocs ::: par du HTML que Markdown saura traiter."""
    def video(m):
        identifiant, legende = m.group(1), m.group(2).strip()
        return (
            '<figure class="video">\n'
            f'<iframe src="https://www.youtube-nocookie.com/embed/{identifiant}"\n'
            f'  title="{legende or "Vidéo"}" loading="lazy" allowfullscreen\n'
            '  allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"\n'
            '  referrerpolicy="strict-origin-when-cross-origin"></iframe>\n'
            + (f'<figcaption>{legende}</figcaption>\n' if legende else "")
            + '</figure>\n'
        )

    def encadre(m):
        genre, corps = m.group(1), m.group(2)
        titre = TITRES_BLOC[genre]
        return (
            f'<aside class="encadre encadre--{genre}" markdown="1">\n'
            f'<p class="encadre__titre">{titre}</p>\n'
            f'{corps.strip()}\n'
            f'</aside>\n'
        )

    def schema(m):
        nom, legende = m.group(1), m.group(2).strip()
        fichier = SCHEMAS / f"{nom}.svg"
        if not fichier.exists():
            return f'<p class="avis">Schéma introuvable : {nom}.svg</p>\n'
        # Le SVG est inséré tel quel : il hérite des couleurs de la page et
        # se recolore donc tout seul en mode projection.
        dessin = fichier.read_text(encoding="utf-8")
        return (f'<figure class="schema">{dessin}'
                + (f'<figcaption>{legende}</figcaption>' if legende else "")
                + '</figure>\n')

    def colonnes(m):
        nombre = m.group(1) or "2"
        return (f'<div class="colonnage colonnage--{nombre}" markdown="1">\n'
                f'{m.group(2).strip()}\n</div>\n')

    def composant(m):
        """Insère telle quelle une interface autonome de theme/composants/.

        Le fichier contient son propre style et son propre script, à la manière
        des schémas SVG. Les lignes vides sont retirées pour que Markdown ne
        découpe pas le bloc en morceaux.
        """
        nom = m.group(1)
        fichier = THEME / "composants" / f"{nom}.html"
        if not fichier.exists():
            return f'<p class="avis">Composant introuvable : {nom}.html</p>\n'
        lignes = fichier.read_text(encoding="utf-8").splitlines()
        corps = "\n".join(l for l in lignes if l.strip()) + "\n"
        # {{credit:nom-de-fichier.jpg}} devient le crédit composé depuis le
        # registre, comme sous les figures du fil du texte.
        return re.sub(r"\{\{credit:([\w.-]+)\}\}",
                      lambda c: composer_credit(credits.get(c.group(1), {})),
                      corps)

    def concepts(m):
        """::: concepts Titre facultatif + une liste - **Terme** : définition.

        Chaque entrée devient une carte qui montre le concept et se retourne
        pour dévoiler sa définition. Le style vit dans theme/style.css et le
        comportement dans theme/page.js : une page peut donc en compter
        plusieurs, et la liste reste lisible telle quelle dans le Markdown.
        """
        entrees = re.split(r"\n(?=-\s)", m.group(2).strip())
        cartes = []
        for rang, entree in enumerate(entrees, 1):
            trouve = ENTREE_CONCEPT.match(entree.strip())
            if not trouve:
                return (f'<p class="avis">Concept illisible : {html.escape(entree[:60])}'
                        '. Forme attendue : - **Terme** : définition</p>\n')
            terme = html.escape(trouve.group(1).strip())
            texte_def = " ".join(trouve.group(2).split())
            texte_def = texte_def[:1].upper() + texte_def[1:]
            definition = markdown.markdown(texte_def)
            definition = re.sub(r"^<p>|</p>$", "", definition.strip())
            cartes.append(
                '<button type="button" class="cp__carte" aria-pressed="false">'
                '<span class="cp__interieur">'
                '<span class="cp__face cp__face--avant"><span>'
                f'<span class="cp__numero">{rang:02d}</span>'
                f'<span class="cp__concept">{terme}</span></span>'
                '<span class="cp__indice">Retourne la carte</span></span>'
                '<span class="cp__face cp__face--arriere" aria-hidden="true">'
                f'<span class="cp__rappel">{terme}</span>'
                f'<span class="cp__definition">{definition}</span></span>'
                '</span></button>')
        titre = html.escape(m.group(1).strip() or f"{len(cartes)} concepts à découvrir")
        return ('<section class="cp" aria-label="' + titre + '">\n'
                '<div class="cp__entete">'
                f'<p class="cp__titre" role="heading" aria-level="3">{titre}</p>'
                '<button type="button" class="cp__tout" aria-pressed="false">'
                'Tout retourner</button></div>\n'
                '<div class="cp__grille">\n' + "\n".join(cartes) + '\n</div>\n'
                '</section>\n')

    def panneaux(m):
        """::: panneaux : une colonne par sous-titre ###, côte à côte.

        Contrairement à ::: colonnes, où le texte coule d'une colonne à l'autre,
        chaque ### ouvre ici sa propre colonne. On peut y placer une image : elle
        prend la largeur de la colonne et toutes les images ont la même hauteur.
        """
        morceaux = [p.strip() for p in re.split(r"^(?=### )", m.group(1).strip(),
                                                 flags=re.MULTILINE) if p.strip()]
        colonnes = "\n\n".join(f'<div class="panneau" markdown="1">\n\n{p}\n\n</div>'
                               for p in morceaux)
        return (f'<div class="panneaux panneaux--{len(morceaux)}" markdown="1">\n\n'
                f'{colonnes}\n\n</div>\n')

    texte = CONCEPTS.sub(concepts, texte)
    texte = PANNEAUX.sub(panneaux, texte)
    texte = COMPOSANT.sub(composant, texte)
    texte = SCHEMA.sub(schema, texte)
    texte = VIDEO.sub(video, texte)
    def integration(m):
        """Intègre une ressource interactive (Padlet, Genially, LearningApps).

        Un cadre redimensionnable, doublé d'un lien : si le service est
        inaccessible ou si la page est consultée hors ligne, l'élève garde
        l'adresse sous les yeux.
        """
        url = m.group(1)
        legende = " ".join(m.group(2).split()) or "Ressource interactive"
        return (f'<figure class="integration">\n'
                f'<iframe src="{url}" title="{legende}" loading="lazy"\n'
                f'        allow="fullscreen" referrerpolicy="no-referrer"></iframe>\n'
                f'<figcaption class="figure-legende">{legende} '
                f'<a href="{url}" target="_blank" rel="noopener noreferrer">'
                f'Ouvrir dans un nouvel onglet</a></figcaption>\n'
                f'</figure>\n')

    texte = INTEGRATION.sub(integration, texte)
    texte = CARTES.sub(
        lambda m: f'<div class="cartes" markdown="1">\n{m.group(1).strip()}\n</div>\n',
        texte)
    texte = COLONNES.sub(colonnes, texte)
    # ::: galerie ... ::: pose une galerie à l'endroit exact où elle est écrite.
    # Le repère de fin permet à ranger_figures de la reconnaître et de la
    # laisser en place au lieu de la déplacer avant les questions.
    texte = GALERIE.sub(
        lambda m: (f'<div class="galerie galerie--fixe" markdown="1">\n{m.group(1).strip()}\n'
                   f'</div>\n<!-- /galerie -->\n'),
        texte)
    return BLOC.sub(encadre, texte)


IMAGE = re.compile(r'<p>\s*(<img[^>]*>)\s*</p>')
ATTRIBUT = re.compile(r'(\w+)="([^"]*)"')


def charger_credits() -> dict:
    """Réunit le registre des images et leurs crédits.

    medias/sources.yml décrit les images : nom, fiche, cadrage, source. Il est
    livré avec le site et peut être remplacé à chaque mise à jour.
    medias/credits.yml est rempli par outils/images.py sur ta machine : il
    survit aux mises à jour, si bien qu'une image téléchargée une fois ne se
    retélécharge jamais.
    """
    fichier = MEDIAS / "sources.yml"
    if not fichier.exists():
        return {}
    registre = yaml.safe_load(fichier.read_text(encoding="utf-8")) or {}
    extra = MEDIAS / "credits.yml"
    if extra.exists():
        for nom, credit in (yaml.safe_load(extra.read_text(encoding="utf-8")) or {}).items():
            if nom in registre and isinstance(credit, dict):
                registre[nom].update({c: v for c, v in credit.items() if v})
    return registre


def composer_credit(source: dict) -> str:
    """Compose le crédit repliable d'une image, de la forme demandée :
    Auteur, Titre, Wikimedia Commons. Licence : Creative Commons BY-SA 3.0."""
    if not source.get("licence"):
        return ""
    auteur = source.get("auteur", "").strip()
    titre = source.get("titre", "").strip()
    lien = source.get("lien", "")
    nom_depot = source.get("depot") or "Wikimedia Commons"
    depot = (f'<a href="{lien}" rel="noopener" target="_blank">{nom_depot}</a>'
             if lien else nom_depot)
    debut = ", ".join(p for p in (auteur, titre) if p)
    return ('<details class="credit"><summary>Source</summary>'
            f'<span>{debut}, {depot}. '
            f'Licence&nbsp;: {source["licence"]}.</span></details>')


def proportion_image(src: str):
    """Largeur divisée par hauteur, ou None si l'image ne peut être lue.

    Pillow est obligatoire : sans ces proportions, les galeries et les images
    à côté du texte perdent leur mise en page. Mieux vaut arrêter ici."""
    try:
        from PIL import Image
    except ImportError:
        raise SystemExit("Pillow manque : pip install -r requirements.txt")
    try:
        with Image.open(MEDIAS / src.split("medias/")[-1]) as image:
            return round(image.width / image.height, 3)
    except OSError:
        return None


def habiller_images(html: str, credits: dict) -> str:
    """Transforme chaque image isolée en figure légendée et créditée.

    Le crédit suit la forme demandée :
      Auteur, Titre, Wikimedia Commons. Licence : Creative Commons BY-SA 3.0.

    Si le fichier n'est pas encore dans medias/, on affiche un espace réservé
    plutôt que de casser la page. Lance outils/images.py pour les récupérer.
    """
    def remplacer(m):
        balise = m.group(1)
        attrs = dict(ATTRIBUT.findall(balise))
        src = attrs.get("src", "")
        legende = attrs.get("alt", "")
        nom = src.split("/")[-1]
        source = credits.get(nom, {})
        cadrage = source.get("cadrage", "flottant")

        # Le navigateur ne télécharge une image qu'au moment où le lecteur
        # s'en approche. Sur une fiche qui en compte vingt, un élève qui lit
        # le tiers du texte n'en charge que le tiers.
        if "loading=" not in balise:
            balise = balise.replace("<img ", '<img loading="lazy" decoding="async" ', 1)

        credit = composer_credit(source)

        existe = (MEDIAS / src.split("medias/")[-1]).exists() if "medias/" in src else False
        if not existe:
            manquantes.append(nom)
            if not BROUILLON:
                return ""      # rien plutôt qu'un trou visible en classe
        corps = balise if existe else (
            '<div class="attente-image">'
            f'<span>Image à récupérer</span><em>{legende}</em>'
            '<code>python outils\\images.py</code></div>'
        )
        # La proportion de l'image, connue d'avance : la page réserve la bonne
        # place avant même le téléchargement, et les galeries s'ajustent.
        proportion = proportion_image(src) if existe else None
        style = f' style="--r:{proportion}"' if proportion else ""
        if proportion and proportion > 3.2:
            cadrage += " illustration--panorama"
        return (f'<figure class="illustration illustration--{cadrage}"{style}>{corps}'
                f'<figcaption><span class="figure-legende">{legende}</span>'
                f'{credit}</figcaption></figure>')

    return IMAGE.sub(remplacer, html)


FIGURE = re.compile(r'<figure class="illustration[^"]*"[^>]*>.*?</figure>', re.DOTALL)
ANCRAGE_QUESTIONS = re.compile(r'<aside class="encadre encadre--questions')
GALERIE_FIXE = re.compile(r'<div class="galerie galerie--fixe">.*?</div>\s*<!-- /galerie -->', re.DOTALL)


# Une vidéo exactement : le contenu ne peut pas franchir sa balise fermante,
# ce qui interdit à la paire d'engloutir du texte entre deux vidéos éloignées.
UNE_VIDEO = r'<figure class="video">(?:(?!</figure>).)*</figure>'
SUITE_VIDEOS = re.compile(UNE_VIDEO + r'(?:\s*' + UNE_VIDEO + ')+', re.DOTALL)


def jumeler_videos(html: str) -> str:
    """Les vidéos consécutives se placent côte à côte, par deux ou par trois.

    Dès que des figures vidéo se suivent sans texte entre elles, elles sont
    enveloppées dans une grille qui se replie sur mobile. Quatre vidéos font
    deux paires; au-delà, on forme des rangées de trois sans laisser de vidéo
    seule.
    """
    def ranger(m):
        videos = re.findall(UNE_VIDEO, m.group(0), re.DOTALL)
        rangees = []
        while videos:
            n = 3 if len(videos) == 3 or len(videos) > 4 else 2
            rangees.append(videos[:n])
            videos = videos[n:]
        return "\n".join(
            f'<div class="videos-duo{" videos-duo--trois" if len(r) == 3 else ""}">'
            + "".join(r) + "</div>" for r in rangees)

    return SUITE_VIDEOS.sub(ranger, html)


def marquer_sources(html: str) -> str:
    """Différencie visuellement les mentions de sources du fil du texte.

    Un paragraphe entier de la forme (Source ...) reçoit la classe
    source-texte; une mention en fin de paragraphe est enveloppée dans un
    span de la même classe. Le style vit dans theme/style.css.
    """
    html = re.sub(r"([^>])(\(Source[^<]*\))</p>",
                  r'\1<span class="source-texte">\2</span></p>', html)
    html = re.sub(r"<p>(\(Source[^<]*\))</p>",
                  r'<p class="source-texte">\1</p>', html)
    return html


def ranger_figures(html: str) -> str:
    """Une seule image flottante par section ou sous-section.

    Dès qu'une section (un h2) ou une sous-section (un h3) contient deux
    figures ou plus, elles sont retirées du fil du texte et regroupées en
    galerie uniforme à la fin du bloc, juste avant les questions s'il y en a.
    C'est ce qui empêche les collisions de flottants qui rendaient les pages
    chaotiques. Le découpage au h3 garde chaque galerie au plus près des
    paragraphes qu'elle illustre : les images de l'éducation restent dans la
    sous-section des enfants au lieu de glisser à la fin des classes sociales.
    """
    # Les galeries posées à la main avec ::: galerie restent où elles sont :
    # on les met de côté le temps du rangement, puis on les remet en place.
    fixes = GALERIE_FIXE.findall(html)
    for i, bloc in enumerate(fixes):
        html = html.replace(bloc, f"\x00galerie{i}\x00", 1)
    morceaux = re.split(r"(?=<h2|<h3)", html)
    resultat = []
    for morceau in morceaux:
        figures = FIGURE.findall(morceau)
        if len(figures) >= 2:
            morceau = FIGURE.sub("", morceau)
            galerie = '<div class="galerie">' + "".join(figures) + "</div>\n"
            ancre = ANCRAGE_QUESTIONS.search(morceau)
            if ancre:
                i = ancre.start()
                morceau = morceau[:i] + galerie + morceau[i:]
            else:
                morceau = morceau + galerie
        resultat.append(morceau)
    html = "".join(resultat)
    for i, bloc in enumerate(fixes):
        html = html.replace(f"\x00galerie{i}\x00", bloc, 1)
    return html


def ouvrir(chemin: Path) -> tuple[dict, str]:
    """Sépare l'en-tête YAML du corps Markdown."""
    brut = chemin.read_text(encoding="utf-8")
    if not brut.startswith("---"):
        raise ValueError(f"{chemin.name} n'a pas d'en-tête YAML.")
    _, entete, corps = brut.split("---", 2)
    return (yaml.safe_load(entete) or {}), corps.strip()


# Un nombre écrit avec des espaces de milliers (« 2 106 », « 1 762 949 »), même
# coupé par un saut de ligne dans la source. Un groupe de quatre chiffres
# (« 1977 150 ») n'est pas un nombre de ce genre.
NOMBRE_MILLIERS = re.compile(r"(?<![\d.,])\d{1,3}(?:[ \n\u00a0]\d{3})+(?!\d)")
BALISE_OU_SCRIPT = re.compile(r"(<script\b.*?</script>|<style\b.*?</style>|<[^>]+>)",
                              re.DOTALL | re.IGNORECASE)


def lier_nombres(html: str) -> str:
    """Rend insécables les espaces de milliers, dans le texte seulement.

    Sans cela, « 2 106 mégawatts » peut se couper en fin de ligne et laisser
    « 2 » seul d'un côté. Les balises, les scripts et les styles ne sont pas
    touchés.
    """
    morceaux = BALISE_OU_SCRIPT.split(html)
    for i in range(0, len(morceaux), 2):
        morceaux[i] = NOMBRE_MILLIERS.sub(
            lambda m: re.sub(r"[ \n]", "\u00a0", m.group(0)), morceaux[i])
    return "".join(morceaux)


PONCTUATION_LIEE = re.compile(
    r"(?<=\S)[ \n]+(?=[:;»%·](?:[\s.,)<]|$))|(?<=«)[ \n]+|(?<=\bav\.)[ \n](?=J)"
    r"|(?<=\d)[ \n](?=(?:km|m|cm|ha|MW|kV|TWh|MWh|ans|millions?|milliards?)(?![\w'’]))")


def lier_ponctuation(html: str) -> str:
    """Rend insécables les espaces de la ponctuation et des unités.

    « nouveauté : escalade » ou « 71 000 km² » ne se coupent plus en fin de
    ligne. S'applique à la page finale, donc aussi aux interfaces, mais pas
    aux Ressources ni à l'Actualité, que l'administration réécrit; les balises,
    les scripts et les styles ne sont pas touchés.
    """
    morceaux = BALISE_OU_SCRIPT.split(lier_nombres(html))
    for i in range(0, len(morceaux), 2):
        morceaux[i] = PONCTUATION_LIEE.sub("\u00a0", morceaux[i])
    return "".join(morceaux)


def mettre_en_forme(corps: str, credits: dict) -> tuple[str, list]:
    """Fait passer un corps Markdown dans toute la chaîne de mise en forme.

    Fiches et pages hors matière partagent exactement le même traitement :
    blocs :::, figures créditées, galeries, duos de vidéos et sources. C'est
    ce qui garantit qu'un composant se comporte pareil des deux côtés.
    """
    md = markdown.Markdown(extensions=EXTENSIONS_MD,
                           extension_configs={"toc": {"slugify":
                                                      lambda v, s: glisser(v)}})
    html = lier_nombres(marquer_sources(jumeler_videos(ranger_figures(
        habiller_images(md.convert(convertir_blocs(corps, credits)), credits)))))
    return html, [t for t in md.toc_tokens]


def lire_page(chemin: Path, credits: dict) -> dict:
    """Lit une page hors matière, déposée dans contenu/pages/.

    Ces pages sortent à la racine du site et n'appartiennent à aucune des deux
    matières : ni frise, ni parcours, ni concepts, ni voisin précédent ou
    suivant. Elles servent à ce qui vaut pour les deux, comme la page des
    ressources pédagogiques. La palette reste neutre, faute de section.
    """
    donnees, corps = ouvrir(chemin)
    donnees["html"], donnees["sommaire"] = mettre_en_forme(corps, credits)
    donnees["nom"] = chemin.stem
    donnees["url"] = f"{chemin.stem}{EXT}"
    return donnees


TITRE_CONCEPTS = re.compile(r"^## Concepts à l'étude\s*$", re.MULTILINE)


def ajouter_concepts(corps: str, concepts: list) -> str:
    """Pose la liste des concepts du programme à la fin de la fiche, avant les sources.

    Les fiches qui ont déjà une section « Concepts à l'étude », avec les
    définitions, ne changent pas.
    """
    if not concepts or TITRE_CONCEPTS.search(corps):
        return corps
    liste = "".join(f"<li>{html.escape(str(c))}</li>" for c in concepts)
    bloc = f'## Concepts à l\'étude\n\n<ul class="concepts">{liste}</ul>\n\n'
    avant, titre, sources = corps.partition("\n## Sources")
    return f"{avant}\n\n{bloc}{titre.lstrip()}{sources}"


def lire_fiche(chemin: Path, credits: dict) -> dict:
    donnees, corps = ouvrir(chemin)
    corps = ajouter_concepts(corps, donnees.get("concepts"))
    donnees["html"], donnees["sommaire"] = mettre_en_forme(corps, credits)
    donnees["nom"] = chemin.stem
    donnees["url"] = f"{donnees['section']}/{chemin.stem}{EXT}"

    # Le résumé sert sur la page d'index et dans les métadonnées.
    # On saute les paragraphes du gabarit, qui portent tous une classe.
    premier = re.search(r"<p>(.*?)</p>", donnees["html"], re.DOTALL)
    resume = re.sub(r"<[^>]+>", "", premier.group(1)) if premier else ""
    donnees["resume"] = " ".join(resume.split())

    donnees["vide"] = "À REMPLIR" in corps

    # Photo d'entête, facultative : outils/vignettes.py en tire les formats
    # légers. Sans elle, la fiche garde son bandeau uni.
    photo = donnees.get("image_entete") or ""
    donnees["photo"] = bool(photo) and (MEDIAS / "vignettes" / f"{chemin.stem}.jpg").exists()
    donnees["photo_credit"] = (composer_credit(credits.get(photo.split("/")[-1], {}))
                               if donnees["photo"] else "")
    return donnees


def charger_tout(config: dict) -> dict:
    sections = {}
    credits = charger_credits()
    for cle, meta in config["sections"].items():
        dossier = CONTENU / cle
        fiches = sorted((lire_fiche(p, credits) for p in dossier.glob("*.md")),
                        key=lambda f: f.get("ordre", 999))
        # Le parcours est la suite des réalités sociales ou des territoires.
        # Les pages de méthode et de repères n'en font pas partie : elles ne
        # figurent ni sur la frise ni dans la navigation précédent-suivant.
        parcours = [f for f in fiches if not f.get("hors_parcours")]
        for f in fiches:
            f["precedent"] = f["suivant"] = None
            f["position"] = None
        for i, f in enumerate(parcours):
            f["precedent"] = parcours[i - 1] if i > 0 else None
            f["suivant"] = parcours[i + 1] if i < len(parcours) - 1 else None
            f["position"] = i + 1
        # Les crans de la frise gardent la même largeur d'une rangée à l'autre :
        # la grille compte autant de colonnes que la rangée la plus fournie.
        rangees = meta.get("parcours_rangees") or []
        debut, crans_max = 0, len(parcours)
        if rangees:
            crans_max = 1
            for rangee in rangees:
                crans_max = max(crans_max, rangee["fin"] - debut)
                debut = rangee["fin"]
        sections[cle] = dict(meta, cle=cle, fiches=fiches, parcours=parcours,
                             crans_max=crans_max)
    return sections


def abreger(texte: str, limite: int = 150) -> str:
    """Raccourcit un résumé sans jamais couper un mot en deux."""
    if len(texte) <= limite:
        return texte
    return texte[:limite].rsplit(" ", 1)[0].rstrip(" ,;:.") + "…"


def grouper(section: dict) -> list:
    """Range les fiches d'une section selon les groupes de site.yml."""
    resultat = []
    for groupe in section.get("groupes", []):
        membres = [f for f in section["fiches"] if f.get("groupe") == groupe["cle"]]
        if membres:
            resultat.append(dict(groupe, fiches=membres))
    orphelines = [f for f in section["fiches"]
                  if f.get("groupe") not in {g["cle"] for g in section.get("groupes", [])}]
    if orphelines:
        resultat.append({"cle": "autres", "titre": "Autres", "fiches": orphelines})
    return resultat


def synchroniser_medias(source: Path, cible: Path) -> tuple:
    """Recopie uniquement les médias nouveaux ou modifiés.

    Comparer la taille et la date de modification suffit ici : les images ne
    sont jamais réécrites sur place, elles sont remplacées. On évite ainsi de
    recopier des dizaines de mégaoctets à chaque construction.
    """
    copies = retires = 0
    attendus = set()
    for fichier in source.rglob("*"):
        if fichier.is_dir() or fichier.name == "sources.yml":
            continue
        relatif = fichier.relative_to(source)
        attendus.add(relatif)
        destination = cible / relatif
        if destination.exists():
            avant, apres = fichier.stat(), destination.stat()
            if (avant.st_size == apres.st_size
                    and int(avant.st_mtime) <= int(apres.st_mtime)):
                continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(fichier, destination)
        copies += 1
    if cible.exists():
        for fichier in list(cible.rglob("*")):
            if fichier.is_dir():
                continue
            if fichier.relative_to(cible) not in attendus:
                fichier.unlink()
                retires += 1
    return copies, retires


def construire(servir: bool = False, brouillon: bool = False,
               hors_ligne: bool = False) -> None:
    global BROUILLON, EXT
    BROUILLON = brouillon
    EXT = ".html" if hors_ligne else ""
    # Racine des liens internes : absolue en ligne, relative hors ligne.
    racine, parent = (".", "..") if hors_ligne else ("", "")
    manquantes.clear()
    config = yaml.safe_load((RACINE / "site.yml").read_text(encoding="utf-8"))
    sortie = RACINE / config.get("sortie", "public")
    # On efface les pages construites, mais on garde sortie/medias : recopier
    # 75 Mo d'images à chaque construction prend des minutes sur un disque
    # ordinaire, alors que presque rien n'a changé.
    if sortie.exists():
        for element in sortie.iterdir():
            if element.name == "medias":
                continue
            shutil.rmtree(element) if element.is_dir() else element.unlink()
    sortie.mkdir(parents=True, exist_ok=True)

    sections = charger_tout(config)

    env = Environment(loader=FileSystemLoader(THEME),
                      autoescape=select_autoescape(["html"]),
                      trim_blocks=True, lstrip_blocks=True)
    env.filters["glisser"] = glisser
    env.filters["abreger"] = abreger

    contexte = {"site": config, "sections": sections}

    # L'empreinte force le navigateur à recharger les styles à chaque build.
    empreinte = hashlib.md5((THEME / "style.css").read_bytes()).hexdigest()[:8]
    env.globals["v"] = empreinte
    env.globals["ext"] = EXT

    # Les adresses canoniques des pages construites, dans l'ordre de
    # construction. Elles servent au sitemap et, une par une, a la balise
    # <link rel="canonical"> posee par theme/base.html. Toujours absolues,
    # toujours sans index.html et sans extension .html : Cloudflare Pages
    # redirige (308) chaque adresse en .html vers sa forme sans extension.
    # Une canonique en .html designait donc une adresse qui redirige vers la
    # page meme qui la declare. Google ecartait la page servie comme simple
    # « autre page » et ne gardait pas l'autre, qui redirige (decembre 2026).
    # Les liens internes visent cette meme adresse, absolue et sans .html
    # (decembre 2026). Quand ils gardaient .html, chaque lien passait par une
    # redirection et contredisait la canonique : Google retenait parfois
    # l'adresse en .html et classait la bonne parmi les « autres pages avec
    # balise canonique ». Relatifs, ils s'empilaient aussi en chemins
    # inventes. --hors-ligne retrouve les liens relatifs en .html pour
    # consulter docs/ sans serveur; --servir sert les adresses propres.
    adresses: list[str] = []

    # Toutes les ecritures ci-dessous passent newline="\n". Sans ca, Python
    # traduit \n en \r\n sous Windows : le meme build.py produirait des octets
    # differents sur un poste Windows et sur le robot GitHub, et docs/
    # basculerait sans fin d'un format de fin de ligne a l'autre.
    # Accueil
    (sortie / "index.html").write_text(
        lier_ponctuation(env.get_template("accueil.html").render(**contexte, base=racine,
                                                canonique="/")),
        encoding="utf-8", newline="\n")
    adresses.append("/")

    # Index de section et fiches
    gabarit_index = env.get_template("index_section.html")
    gabarit_fiche = env.get_template("fiche.html")
    total = 0
    for cle, section in sections.items():
        dossier = sortie / cle
        dossier.mkdir(parents=True, exist_ok=True)
        (dossier / "index.html").write_text(
            lier_ponctuation(gabarit_index.render(**contexte, section=section,
                                 groupes=grouper(section), base=parent,
                                 canonique=f"/{cle}/")),
            encoding="utf-8", newline="\n")
        adresses.append(f"/{cle}/")
        for fiche in section["fiches"]:
            (dossier / f"{fiche['nom']}.html").write_text(
                lier_ponctuation(gabarit_fiche.render(**contexte, section=section,
                                     fiche=fiche, base=parent,
                                     canonique=f"/{cle}/{fiche['nom']}")),
                encoding="utf-8", newline="\n")
            adresses.append(f"/{cle}/{fiche['nom']}")
            total += 1

    # Pages hors matière. Elles sortent à la racine, à côté de l'accueil, et
    # n'entrent dans aucun index de section : leur seul accès est le lien
    # posé sur la page d'accueil.
    credits = charger_credits()
    gabarit_page = env.get_template("page.html")
    pages = 0
    for chemin in sorted(PAGES.glob("*.md")) if PAGES.exists() else []:
        page = lire_page(chemin, credits)
        (sortie / f"{page['nom']}.html").write_text(
            gabarit_page.render(**contexte, page=page, base=racine,
                                canonique=f"/{page['nom']}"),
            encoding="utf-8", newline="\n")
        adresses.append(f"/{page['nom']}")
        pages += 1

    shutil.copy2(THEME / "style.css", sortie / "style.css")
    shutil.copy2(THEME / "page.js", sortie / "page.js")
    shutil.copy2(THEME / "habillage.css", sortie / "habillage.css")
    # Les interfaces d'administration. Elles vivent dans theme/ pour survivre
    # au grand ménage du début de construction, et se publient telles
    # quelles : sans jeton GitHub, elles ne donnent accès à rien.
    shutil.copy2(THEME / "admin-ressources.html", sortie / "admin-ressources.html")
    shutil.copy2(THEME / "admin-actualite.html", sortie / "admin-actualite.html")
    shutil.copy2(THEME / "admin-fiches.html", sortie / "admin-fiches.html")
    if MEDIAS.exists():
        copies, retires = synchroniser_medias(MEDIAS, sortie / "medias")
        if copies or retires:
            print(f"  medias : {copies} copiée(s), {retires} retirée(s)")
    (sortie / ".nojekyll").write_text("", encoding="utf-8", newline="\n")

    # Page 404. Sans 404.html a la racine, Cloudflare Pages traite le site
    # comme une application d'une seule page : toute adresse inconnue recoit
    # l'accueil avec un code 200. Comme l'accueil n'a que des liens relatifs
    # (./histoire/), chaque adresse inventee en engendrait d'autres, plus
    # profondes, et Google explorait des chemins comme
    # /medias/03-ville-patrimoniale/histoire/geographie/actualite.html.
    # Avec ce fichier, une adresse inconnue repond 404. Ses liens sont
    # absolus (base vide), puisqu'elle peut s'afficher a n'importe quelle
    # profondeur, et elle porte noindex sans canonique. Hors sitemap.
    (sortie / "404.html").write_text(
        env.get_template("404.html").render(**contexte, base="",
                                            introuvable=True),
        encoding="utf-8", newline="\n")

    # Sitemap et robots.txt. Ils sont regeneres comme le reste : le sitemap ne
    # peut donc pas se desynchroniser des pages reellement construites.
    # Les trois interfaces d'administration n'y figurent pas : elles sont
    # copiees telles quelles, jamais rendues, donc absentes d'adresses. Elles
    # portent deja <meta name="robots" content="noindex, nofollow"> et on ne
    # les bloque pas dans robots.txt, sinon les moteurs ne liraient jamais ce
    # noindex.
    from datetime import date
    racine_url = config.get("url", "").rstrip("/")
    jour = date.today().isoformat()
    lignes = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for adresse in adresses:
        loc = (racine_url + adresse).replace("&", "&amp;")
        lignes.append(f"  <url>\n    <loc>{loc}</loc>\n"
                      f"    <lastmod>{jour}</lastmod>\n  </url>")
    lignes.append("</urlset>")
    (sortie / "sitemap.xml").write_text("\n".join(lignes) + "\n",
                                        encoding="utf-8", newline="\n")
    (sortie / "robots.txt").write_text(
        "User-agent: *\n"
        "Allow: /\n"
        f"\nSitemap: {racine_url}/sitemap.xml\n",
        encoding="utf-8", newline="\n")
    print(f"  sitemap.xml : {len(adresses)} adresses")

    if manquantes:
        uniques = sorted(set(manquantes))
        print(f"  {len(uniques)} images absentes, omises du site : {', '.join(uniques[:5])}"
              + (" ..." if len(uniques) > 5 else ""))
        print("  python outils/images.py pour les récupérer, "
              "python build.py --brouillon pour voir leur emplacement")
    a_faire = sum(1 for s in sections.values() for f in s["fiches"] if f["vide"])
    from datetime import datetime
    marque = datetime.now().strftime("%Y-%m-%d %H:%M")
    (sortie / "version.txt").write_text(marque, encoding="utf-8", newline="\n")
    print(f"  {total} fiches et {pages} page(s) construites dans "
          f"{sortie.relative_to(RACINE)}/ ({marque})")
    if a_faire:
        print(f"  {a_faire} fiches contiennent encore des sections à remplir.")

    if servir:
        import http.server, socketserver, os
        os.chdir(sortie)

        class Propre(http.server.SimpleHTTPRequestHandler):
            """Sert les adresses sans .html comme Cloudflare Pages."""
            def translate_path(self, path):
                chemin = super().translate_path(path)
                if not os.path.exists(chemin) and os.path.exists(chemin + ".html"):
                    return chemin + ".html"
                return chemin

        with socketserver.TCPServer(("", 8000), Propre) as srv:
            print("  Aperçu sur http://localhost:8000  (Ctrl+C pour arrêter)")
            srv.serve_forever()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Construit le site.")
    ap.add_argument("--servir", action="store_true",
                    help="démarre un serveur local après la construction")
    ap.add_argument("--hors-ligne", action="store_true",
                    help="liens relatifs en .html, pour ouvrir docs/ sans serveur")
    ap.add_argument("--brouillon", action="store_true",
                    help="affiche l'emplacement des images encore absentes")
    construire(**vars(ap.parse_args()))
