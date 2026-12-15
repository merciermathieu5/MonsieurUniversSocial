/*
 * Lieux en attente du comparateur grece-lieux (Ancient Athens 3D).
 *     node outils/test_grece_lieux_apercu.js
 *
 * Vérifie que les lieux en attente d'autorisation restent invisibles pour les
 * élèves et n'apparaissent qu'avec ?apercu=grece, avec le bon affichage.
 */
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const RACINE = path.join(__dirname, "..");
const composant = fs.readFileSync(path.join(RACINE, "theme", "composants", "grece-lieux.html"), "utf8");
const script = composant.slice(composant.indexOf("<script>") + 8, composant.lastIndexOf("</script>"));
let echecs = 0;
function verifier(nom, ok, detail) {
  console.log(`    ${ok ? "ok     " : "ECHEC  "}${nom}${!ok && detail !== undefined ? "  (" + detail + ")" : ""}`);
  if (!ok) echecs++;
}
function ouvrir(requete) {
  const html = `<!DOCTYPE html><html lang="fr-CA"><body><main>${composant}</main></body></html>`;
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "https://muniverssocial.ca/histoire/03-premiere-democratie.html" + requete });
  dom.window.eval(script);
  const r = dom.window.document.getElementById("grece-lieux");
  return { w: dom.window, r, $: (c) => r.querySelector(`[data-gra="${c}"]`), boutons: () => Array.from(r.querySelectorAll(".gra__vue")) };
}
const clic = (w, el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));

console.log("VUE DES ÉLÈVES (sans paramètre)");
let p = ouvrir("");
verifier("seuls les trois lieux publiés", p.boutons().map((b) => b.textContent).join("|") === "L'Acropole|Delphes|Olympie", p.boutons().map((b) => b.textContent).join("|"));
verifier("aucun bouton en attente", !p.r.querySelector(".gra__vue.est-en-attente"));
verifier("bandeau d'aperçu caché", p.$("apercu").hidden === true);
verifier("crédit Ancient Athens 3D caché", p.r.querySelector('.gra__credit[data-source="aa3d"]').hidden === true);
p = ouvrir("?apercu=autre");
verifier("un autre paramètre ne révèle rien", p.boutons().length === 3);

console.log("APERÇU DE L'ENSEIGNANT (?apercu=grece)");
p = ouvrir("?apercu=grece");
const noms = p.boutons().map((b) => b.textContent).join("|");
verifier("six lieux, Athènes d'abord", noms === "L'Acropole|L'Agora|La Pnyx|Athènes et Le Pirée|Delphes|Olympie", noms);
verifier("bandeau d'aperçu visible", p.$("apercu").hidden === false);
verifier("trois boutons en pointillé", p.r.querySelectorAll(".gra__vue.est-en-attente").length === 3);
clic(p.w, p.boutons()[1]);
const scene = p.$("scene");
verifier("l'Agora s'affiche en attente", scene.classList.contains("est-en-attente"));
verifier("aucune image antique chargée pour un lieu en attente", !p.$("avant").getAttribute("src"));
verifier("la vue actuelle de l'Agora est chargée", path.basename(p.$("apres").getAttribute("src")) === "grece-agora-aujourdhui.jpg");
verifier("le crédit Ancient Athens 3D reste caché tant que l'image manque", p.r.querySelector('.gra__credit[data-source="aa3d"]').hidden === true);
verifier("aucun crédit de maquette affiché", Array.from(p.r.querySelectorAll(".gra__credit[data-lieu]")).every((c) => c.hidden));
verifier("la légende de l'Agora est là", /Bouleutérion/.test(p.$("legende").textContent));
p.$("avant").dispatchEvent(new p.w.Event("error"));
verifier("l'image antique absente n'affiche pas le message d'erreur", !scene.classList.contains("est-absent"));
clic(p.w, p.boutons()[0]);
verifier("retour à l'Acropole : plus en attente", !scene.classList.contains("est-en-attente") && path.basename(p.$("avant").getAttribute("src")) === "grece-acropole-antiquite.jpg");

console.log("FICHIERS");
const dossier = path.join(RACINE, "medias", "03-premiere-democratie");
verifier("vues actuelles de l'Agora et de la Pnyx présentes", ["agora", "pnyx"].every((c) => fs.existsSync(path.join(dossier, `grece-${c}-aujourdhui.jpg`))));
const registre = fs.readFileSync(path.join(RACINE, "medias", "sources.yml"), "utf8");
verifier("vues actuelles inscrites au registre", ["agora", "pnyx"].every((c) => registre.includes(`grece-${c}-aujourdhui.jpg:`)));
verifier("aucune image d'Ancient Athens 3D déposée avant l'autorisation", !["agora", "pnyx", "athenes-piree"].some((c) => fs.existsSync(path.join(dossier, `grece-${c}-antiquite.jpg`))));

console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est vert.");
process.exit(echecs ? 1 : 0);
