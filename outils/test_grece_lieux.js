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
const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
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
const scene = $("scene"), avant = $("avant"), apres = $("apres"), fantome = $("fantome");
const curseur = $("curseur"), dosage = $("dosage");
const boutons = () => Array.from(racine.querySelectorAll(".gra__vue"));
const enfonces = () => boutons().filter((b) => b.getAttribute("aria-pressed") === "true");
const position = () => scene.style.getPropertyValue("--gra-pos");
const nom = (img) => path.basename(img.getAttribute("src"));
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
const NOMS = "L'Acropole | L'Agora | La Pnyx | Athènes et Le Pirée | Le cap Sounion | Delphes | Olympie | Rhodes | Alexandrie";

console.log("MISE EN PLACE");
verifier("composant initialisé une seule fois", racine.dataset.pret === "1" && boutons().length === 9, boutons().length);
verifier("neuf lieux nommés, dans l'ordre", boutons().map((b) => b.textContent).join(" | ") === NOMS, boutons().map((b) => b.textContent).join(" | "));
verifier("trois groupes : Athènes, Grèce, Monde grec",
  Array.from(racine.querySelectorAll(".gra__groupe-nom")).map((n) => n.textContent).join("|") === "Athènes|Grèce|Monde grec");
verifier("le premier lieu est choisi", enfonces().length === 1 && enfonces()[0] === boutons()[0]);
verifier("images de l'Acropole", nom(avant) === "grece-acropole-antiquite.jpg" && nom(apres) === "grece-acropole-aujourdhui.jpg" && nom(fantome) === "grece-acropole-fantome.svg");
verifier("séparation au milieu", position() === "50%" && curseur.value === "50", position());
verifier("Antiquité à gauche, aujourd'hui à droite", $("repere-avant").textContent === "Vers -400" && avant.classList.contains("gra__image--avant"));
verifier("crédit de chaque image tiré du registre",
  composant.includes("{{credit:grece-acropole-antiquite.jpg}}") && composant.includes("{{credit:grece-acropole-aujourdhui.jpg}}"));
verifier("légende remplie", /Parthénon/.test($("legende").textContent));
verifier("images chargées à la demande", [avant, apres, fantome].every((i) => i.getAttribute("loading") === "lazy"));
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

console.log("MODE SUPERPOSER");
clic($("mode-superposer"));
verifier("le mode Superposer est enfoncé, Comparer relâché",
  $("mode-superposer").getAttribute("aria-pressed") === "true" && $("mode-glisser").getAttribute("aria-pressed") === "false");
verifier("la scène passe en superposition", scene.classList.contains("est-superpose") && racine.classList.contains("est-superpose"));
verifier("le curseur de séparation est désactivé", curseur.disabled === true);
regler(dosage, 25);
verifier("le dosage règle la transparence", scene.style.getPropertyValue("--gra-opacite") === "0.25", scene.style.getPropertyValue("--gra-opacite"));
verifier("la transparence est dite au lecteur d'écran", dosage.getAttribute("aria-valuetext") === "Reconstitution visible à 25 %");
const avantPos = position();
pointeur("pointerdown", 150);
pointeur("pointerup", 150);
verifier("le pointeur ne déplace rien en superposition", position() === avantPos, position());
clic(boutons()[2]);
verifier("changer de lieu garde le mode", scene.classList.contains("est-superpose") && nom(fantome) === "grece-pnyx-fantome.svg");
clic($("mode-glisser"));
verifier("retour au mode Comparer", !scene.classList.contains("est-superpose") && curseur.disabled === false);

console.log("LIEUX");
clic(boutons()[7]);
verifier("changer de lieu change les trois images", nom(avant) === "grece-rhodes-antiquite.jpg" && nom(apres) === "grece-rhodes-aujourdhui.jpg" && nom(fantome) === "grece-rhodes-fantome.svg");
verifier("un seul bouton enfoncé", enfonces().length === 1 && enfonces()[0] === boutons()[7]);
verifier("l'époque suit le lieu", $("repere-avant").textContent === "Vers -250", $("repere-avant").textContent);
verifier("la note sur le Colosse est là", /hypothèses/.test($("note").textContent));
verifier("la séparation revient au milieu", position() === "50%" && curseur.value === "50");
verifier("textes de remplacement à jour",
  avant.alt === "Plan reconstitué de la ville de Rhodes dans l'Antiquité, vu du dessus"
  && apres.alt === "Vue satellite actuelle de la ville de Rhodes, même cadrage", avant.alt + " / " + apres.alt);
const manquantes = [];
boutons().forEach((b) => {
  clic(b);
  [avant, apres, fantome].forEach((img) => {
    if (!fs.existsSync(path.join(RACINE, "medias", "03-premiere-democratie", nom(img)))) manquantes.push(nom(img));
  });
  if (!$("legende").textContent || /undefined/.test(avant.alt + apres.alt)) manquantes.push("texte de " + b.textContent);
});
verifier("les 27 images sont dans medias/03-premiere-democratie", manquantes.length === 0, manquantes.join(", "));
const registre = fs.readFileSync(path.join(RACINE, "medias", "sources.yml"), "utf8");
const nonCredites = [];
boutons().forEach((b) => {
  clic(b);
  [avant, apres].forEach((img) => { if (!registre.includes(nom(img) + ":")) nonCredites.push(nom(img)); });
});
verifier("chaque image est au registre des crédits", nonCredites.length === 0, nonCredites.join(", "));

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
clic(boutons()[5]);
clic($("mode-superposer"));
regler(dosage, 10);
if (reinit) clic(reinit);
verifier("Réinitialiser revient au premier lieu, en mode Comparer, transparence par défaut",
  enfonces()[0] === boutons()[0] && !scene.classList.contains("est-superpose") && dosage.value === "70" && position() === "50%",
  nom(avant) + " " + dosage.value);

console.log("DONNÉES");
verifier("aucun tiret cadratin ni demi-cadratin", !/[–—]/.test(composant));
verifier("aucun titre de niveau 2 ou 3", !/<h[23][ >]/.test(composant));
verifier("aucune liste à puces", !/<[uo]l[ >]/.test(composant));
verifier("variante pour le thème sombre", composant.includes('html[data-sombre="on"] .gra .gra__entete'));
const svg = fs.readdirSync(path.join(RACINE, "medias", "03-premiere-democratie")).filter((f) => /^grece-.*\.svg$/.test(f));
verifier("les reconstitutions transparentes sont des SVG autonomes",
  svg.length === 9 && svg.every((f) => { const t = fs.readFileSync(path.join(RACINE, "medias", "03-premiere-democratie", f), "utf8"); return t.startsWith("<svg") && !/<script|href="http/.test(t); }));

console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est vert.");
process.exit(echecs ? 1 : 0);
