/*
 * Test du comparateur des lieux du monde grec (Antiquité / aujourd'hui) dans un DOM simulé.
 *     node outils/test_grece_lieux.js
 *
 * Le composant est inséré dans une fiche minimale, avec page.js quand il est
 * présent, pour vérifier aussi qu'il ne gêne pas les raccourcis de la page.
 */
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const RACINE = path.join(__dirname, "..");
const composant = fs.readFileSync(path.join(RACINE, "theme", "composants", "grece-lieux.html"), "utf8");
const html = `<!DOCTYPE html><html lang="fr-CA" data-couleur="histoire"><head><meta charset="utf-8"></head>
<body><main><article class="fiche"><section class="texte"><h2>Le 5e siècle</h2>
${composant}
<h2>La démocratie athénienne</h2><p>Suite.</p>
</section></article></main></body></html>`;
const ADRESSE = "https://muniverssocial.ca/histoire/03-premiere-democratie.html";
const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: ADRESSE });
const { window } = dom;
const { document } = window;
window.scrollTo = () => {};
const pageJs = path.join(RACINE, "theme", "page.js");
if (fs.existsSync(pageJs)) window.eval(fs.readFileSync(pageJs, "utf8"));
const script = composant.slice(composant.indexOf("<script>") + 8, composant.lastIndexOf("</script>"));
window.eval(script);
window.eval(script);

let echecs = 0;
function verifier(nom, ok, detail) {
  console.log(`    ${ok ? "ok     " : "ECHEC  "}${nom}${!ok && detail !== undefined ? "  (" + detail + ")" : ""}`);
  if (!ok) echecs++;
}
const racine = document.getElementById("grece-lieux");
const $ = (cle) => racine.querySelector(`[data-gra="${cle}"]`);
const scene = $("scene"), avant = $("avant"), apres = $("apres");
const curseur = $("curseur");
const boutons = () => Array.from(racine.querySelectorAll(".gra__vue"));
const enfonces = () => boutons().filter((b) => b.getAttribute("aria-pressed") === "true");
const position = () => scene.style.getPropertyValue("--gra-pos");
const nom = (img) => path.basename(img.getAttribute("src"));
const creditsVisibles = () => Array.from(racine.querySelectorAll(".gra__credit[data-lieu]")).filter((c) => !c.hidden).map((c) => c.getAttribute("data-lieu"));
function clic(el) { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); }
function regler(el, v) {
  el.value = String(v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
}
function pointeur(type, x, genre) {
  const e = new window.MouseEvent(type, { bubbles: true, clientX: x, button: 0 });
  Object.defineProperty(e, "pointerType", { value: genre || "mouse" });
  Object.defineProperty(e, "pointerId", { value: 1 });
  scene.dispatchEvent(e);
}
scene.getBoundingClientRect = () => ({ left: 100, top: 0, width: 400, height: 200, right: 500, bottom: 200 });
const NOMS = "L'Acropole | Le Parthénon et l'Érechthéion | Les Propylées | Le théâtre de Dionysos | L'Agora | La Pnyx | Le Céramique (Kerameikos) | L'Olympiéion | Les Longs Murs et Le Pirée | Le cap Sounion";

console.log("MISE EN PLACE");
verifier("composant initialisé une seule fois", racine.dataset.pret === "1" && boutons().length === 10, boutons().length);
verifier("dix lieux nommés, dans l'ordre", boutons().map((b) => b.textContent.replace(/^\d+/, "")).join(" | ") === NOMS, boutons().map((b) => b.textContent.replace(/^\d+/, "")).join(" | "));
verifier("deux groupes : Athènes, Attique",
  Array.from(racine.querySelectorAll(".gra__groupe-nom")).map((n) => n.textContent).join("|") === "Athènes|Attique");
verifier("le premier lieu est choisi", enfonces().length === 1 && enfonces()[0] === boutons()[0]);
verifier("images de l'Acropole", nom(avant) === "grece-acropole-antiquite.jpg" && nom(apres) === "grece-acropole-aujourdhui.jpg");
verifier("séparation au milieu", position() === "50%" && curseur.value === "50", position());
verifier("Antiquité à gauche, aujourd'hui à droite", $("repere-avant").textContent === "Antiquité" && avant.classList.contains("gra__image--avant"));
verifier("crédit de chaque image tiré du registre",
  ["acropole", "parthenon", "propylees", "pente-sud", "agora", "pnyx", "ceramique", "olympieion", "athenes-piree", "sounion"].every((c) => composant.includes(`{{credit:grece-${c}-antiquite.jpg}}`)) && composant.includes("{{credit:grece-acropole-aujourdhui.jpg}}"));
verifier("seul le crédit de la reconstitution affichée est visible", creditsVisibles().join() === "acropole", creditsVisibles().join());
verifier("légende remplie", /Athéna/.test($("legende").textContent));
verifier("images chargées à la demande", [avant, apres].every((i) => i.getAttribute("loading") === "lazy"));
const ids = Array.from(document.querySelectorAll("[id]")).map((n) => n.id);
verifier("aucun identifiant en double", new Set(ids).size === ids.length);

console.log("CURSEUR");
regler(curseur, 30);
verifier("la valeur du curseur déplace la séparation", position() === "30%", position());
verifier("le partage est dit au lecteur d'écran", curseur.getAttribute("aria-valuetext") === "Antiquité sur 30 % de l'image, aujourd'hui sur 70 %", curseur.getAttribute("aria-valuetext"));
regler(curseur, 5);
verifier("l'étiquette de l'Antiquité s'efface quand il n'en reste presque rien", scene.classList.contains("est-a-gauche"));
regler(curseur, 95);
verifier("l'étiquette d'aujourd'hui s'efface de même", scene.classList.contains("est-a-droite") && !scene.classList.contains("est-a-gauche"));
regler(curseur, 50);
pointeur("pointerdown", 200);
verifier("un clic place la séparation sous le pointeur", position() === "25%", position());
pointeur("pointermove", 9999);
verifier("elle reste dans le cadre", position() === "100%", position());
pointeur("pointerup", 9999);
pointeur("pointermove", 150);
verifier("relâcher arrête le glissement", position() === "100%", position());
pointeur("pointerdown", 400, "touch");
verifier("au doigt, un simple contact ne déplace rien tout de suite", position() === "100%", position());
pointeur("pointermove", 380, "touch");
pointeur("pointerup", 380, "touch");
verifier("au doigt, glisser déplace la séparation", position() === "70%", position());

console.log("LIEUX");
clic(boutons()[8]);
verifier("changer de lieu change les deux images", nom(avant) === "grece-athenes-piree-antiquite.jpg" && nom(apres) === "grece-athenes-piree-aujourdhui.jpg");
verifier("un seul bouton enfoncé", enfonces().length === 1 && enfonces()[0] === boutons()[8]);
verifier("le cadre prend les proportions du lieu", scene.style.getPropertyValue("--gra-ratio") === "1568 / 784", scene.style.getPropertyValue("--gra-ratio"));
verifier("le crédit suit le lieu", creditsVisibles().join() === "athenes-piree", creditsVisibles().join());
verifier("la note parle de la ville moderne", /ville moderne/.test($("note").textContent));
clic(boutons()[5]);
verifier("la Pnyx : reconstitution d'Ancient Athens 3D", nom(avant) === "grece-pnyx-antiquite.jpg" && avant.alt === "Reconstitution de la Pnyx dans l'Antiquité", avant.alt);
verifier("la Pnyx : son crédit seul", creditsVisibles().join() === "pnyx", creditsVisibles().join());
verifier("la Pnyx : cadre 2:1", scene.style.getPropertyValue("--gra-ratio") === "1568 / 784");
clic(boutons()[8]);
verifier("la séparation revient au milieu", position() === "50%" && curseur.value === "50");
verifier("textes de remplacement à jour",
  avant.alt === "Reconstitution d'Athènes et du Pirée dans l'Antiquité"
  && apres.alt === "Vue aérienne actuelle d'Athènes et du Pirée, sous le même angle", avant.alt + " / " + apres.alt);
const manquantes = [];
boutons().forEach((b) => {
  clic(b);
  [avant, apres].forEach((img) => {
    if (!fs.existsSync(path.join(RACINE, "medias", "03-premiere-democratie", nom(img)))) manquantes.push(nom(img));
  });
  if (!$("legende").textContent || /undefined/.test(avant.alt + apres.alt)) manquantes.push("texte de " + b.textContent);
});
verifier("les 20 images sont dans medias/03-premiere-democratie", manquantes.length === 0, manquantes.join(", "));
const registre = fs.readFileSync(path.join(RACINE, "medias", "sources.yml"), "utf8");
const nonCredites = [];
boutons().forEach((b) => {
  clic(b);
  [avant, apres].forEach((img) => { if (!registre.includes(nom(img) + ":")) nonCredites.push(nom(img)); });
});
verifier("chaque image est au registre des crédits", nonCredites.length === 0, nonCredites.join(", "));

console.log("CARTE");
const points = () => Array.from(racine.querySelectorAll(".gra__point"));
verifier("neuf points sur la carte (Sounion est hors carte)", points().length === 9, points().length);
verifier("chaque point est numéroté comme son bouton", points().every((p, i) => p.firstChild.textContent === String(i + 1)));
verifier("les points sont cachés aux lecteurs d'écran et hors de la tabulation", points().every((p) => p.getAttribute("aria-hidden") === "true" && p.tabIndex === -1));
verifier("chaque point est placé sur la carte", points().every((p) => /%$/.test(p.style.left) && /%$/.test(p.style.top)));
clic(points()[4]);
verifier("cliquer un point montre le lieu", nom(avant) === "grece-agora-antiquite.jpg" && enfonces()[0] === boutons()[4]);
verifier("le point choisi est mis en évidence", points()[4].getAttribute("aria-pressed") === "true" && points().filter((p) => p.getAttribute("aria-pressed") === "true").length === 1);
verifier("la carte existe dans les médias", fs.existsSync(path.join(RACINE, "medias", "03-premiere-democratie", "grece-carte-athenes.jpg")));
verifier("la carte est créditée", composant.includes("{{credit:grece-carte-athenes.jpg}}") && registre.includes("grece-carte-athenes.jpg:"));
clic(boutons()[0]);

console.log("DEUX VUES");
racine.dispatchEvent(new window.CustomEvent("reinitialiser"));
verifier("au départ, la carte est affichée", racine.dataset.vue === "carte");
clic(boutons()[5]);
verifier("choisir un lieu ouvre sa comparaison", racine.dataset.vue === "lieu" && nom(avant) === "grece-pnyx-antiquite.jpg");
verifier("la barre nomme le lieu", /La Pnyx/.test($("titre-lieu").textContent));
clic($("suiv"));
verifier("Suivant passe au lieu suivant", nom(avant) === "grece-ceramique-antiquite.jpg" && /Céramique/.test($("titre-lieu").textContent));
clic($("prec")); clic($("prec"));
verifier("Précédent recule", nom(avant) === "grece-agora-antiquite.jpg");
clic($("retour"));
verifier("le bouton de retour ramène à la carte", racine.dataset.vue === "carte");

console.log("IMAGE ABSENTE");
clic(boutons()[1]);
avant.dispatchEvent(new window.Event("error"));
verifier("une image manquante affiche le repli", scene.classList.contains("est-absent"));
pointeur("pointerdown", 150);
verifier("le repli ne réagit pas au pointeur", position() === "50%", position());
pointeur("pointerup", 150);
clic(boutons()[0]);
verifier("changer de lieu retire le repli", !scene.classList.contains("est-absent"));

console.log("CLAVIER ET PAGE");
let vu = false;
document.addEventListener("keydown", () => { vu = true; });
boutons()[1].dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
verifier("Espace sur un bouton ne remonte pas au diaporama", vu === false);
boutons()[1].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
verifier("les flèches restent au diaporama", vu === true);

console.log("RÉINITIALISATION");
const reinit = racine.querySelector(".gra__entete .reinitialiser");
verifier("bouton Réinitialiser ajouté par page.js", racine.hasAttribute("data-reinitialiser") && !!reinit);
clic(boutons()[1]);
regler(curseur, 12);
if (reinit) clic(reinit);
verifier("Réinitialiser revient au premier lieu, séparation au milieu",
  enfonces()[0] === boutons()[0] && position() === "50%" && nom(avant) === "grece-acropole-antiquite.jpg", nom(avant) + " " + position());

console.log("DONNÉES");
verifier("aucun tiret cadratin ni demi-cadratin", !/[–—]/.test(composant));
verifier("aucun titre de niveau 2 ou 3", !/<h[23][ >]/.test(composant));
verifier("aucune liste à puces", !/<[uo]l[ >]/.test(composant));
verifier("variante pour le thème sombre", composant.includes('html[data-sombre="on"] .gra .gra__entete'));
verifier("plus de lieu en attente ni d'aperçu", !/attente|apercu/i.test(composant));
verifier("plus de maquette de musée", !/maquette|delphes|olympie(?!i)/i.test(composant));
verifier("plus de mode Superposer ni de fichiers schématiques",
  !/superpos|fantome/i.test(composant) && !fs.readdirSync(path.join(RACINE, "medias", "03-premiere-democratie")).some((f) => /^grece-.*(fantome|\.svg)/.test(f)));

console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est vert.");
process.exit(echecs ? 1 : 0);
