/*
 * Comportements de la page : frise repliable, mode classe, thème sombre,
 * plein écran des interfaces.
 *
 * Volontairement minimal. Il n'y a qu'un seul moteur de mise en page, celui
 * du CSS de la page. Ce fichier ne fait que poser des attributs.
 */
(function () {
  "use strict";

  var racine = document.documentElement;
  var corps = document.body;

  function bascule(bouton, cible, attribut, libelles) {
    if (!bouton) return;
    bouton.addEventListener("click", function () {
      var actif = cible.dataset[attribut] === "on";
      if (actif) { delete cible.dataset[attribut]; } else { cible.dataset[attribut] = "on"; }
      bouton.setAttribute("aria-pressed", String(!actif));
      if (libelles) bouton.lastChild.textContent = actif ? libelles[0] : libelles[1];
    });
  }

  // Le parcours (les autres réalités sociales ou territoires) est caché
  // d'emblée. Le bouton de l'en-tête l'ouvre et le referme, Échap le referme.
  var parcours = document.getElementById("parcours");
  var boutonParcours = document.querySelector(".declencheur--parcours");
  if (parcours && boutonParcours) {
    var poserParcours = function (ouvrir) {
      parcours.hidden = !ouvrir;
      boutonParcours.setAttribute("aria-expanded", String(ouvrir));
    };
    boutonParcours.addEventListener("click", function () { poserParcours(parcours.hidden); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || parcours.hidden || corps.dataset.classe === "on" || !parcours.contains(document.activeElement) && document.activeElement !== boutonParcours) return;
      poserParcours(false); boutonParcours.focus();
    });
  }

  // Hauteur du bandeau collant, pour que les sauts vers une section
  // s'arrêtent sous lui (voir scroll-padding-top dans style.css).
  var bandeau = document.querySelector(".bandeau");
  function mesurerBandeau() {
    if (bandeau) racine.style.setProperty("--bandeau", bandeau.offsetHeight + "px");
  }
  mesurerBandeau();
  window.addEventListener("resize", mesurerBandeau);

  // Le sommaire est un tiroir : il glisse par-dessus la page sans rien
  // déplacer. Il se referme sur Échap, sur un clic hors du tiroir et dès
  // qu'une section est choisie. Fermé, son contenu est inerte, donc hors
  // de la tabulation. Rien n'est retenu d'une page à l'autre.
  var sommaire = document.querySelector('[data-bascule="sommaire"]');
  var tiroir = sommaire && sommaire.closest(".sommaire");
  var contenuSommaire = tiroir && tiroir.querySelector(".sommaire__contenu");
  function tiroirOuvert() { return corps.dataset.sommaire === "ouvert"; }
  function poserTiroir(ouvrir) {
    if (ouvrir) { corps.dataset.sommaire = "ouvert"; } else { delete corps.dataset.sommaire; }
    sommaire.setAttribute("aria-expanded", String(ouvrir));
    var libelle = (ouvrir ? "Fermer" : "Ouvrir") + " le sommaire";
    sommaire.title = libelle + " (touche S)";
    sommaire.querySelector(".visuellement-cache").textContent = libelle;
    if (contenuSommaire) {
      if (ouvrir) contenuSommaire.removeAttribute("inert");
      else contenuSommaire.setAttribute("inert", "");
    }
  }
  if (sommaire && tiroir) {
    sommaire.addEventListener("click", function () { poserTiroir(!tiroirOuvert()); });
    tiroir.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".sommaire__contenu a")) poserTiroir(false);
    });
    document.addEventListener("click", function (e) {
      if (tiroirOuvert() && !tiroir.contains(e.target)) poserTiroir(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && tiroirOuvert()) { poserTiroir(false); sommaire.focus(); }
    });
  }

  // La section en cours de lecture se marque dans le sommaire.
  var reperes = {};
  Array.prototype.forEach.call(document.querySelectorAll(".sommaire ol a"), function (a) {
    var id = decodeURIComponent(a.getAttribute("href").slice(1));
    (reperes[id] = reperes[id] || []).push(a);
  });
  if ("IntersectionObserver" in window) {
    var veille = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (en) {
        if (!en.isIntersecting) return;
        Object.keys(reperes).forEach(function (id) {
          reperes[id].forEach(function (a) {
            if (id !== en.target.id) a.removeAttribute("aria-current");
            else a.setAttribute("aria-current", "true");
          });
        });
      });
    }, { rootMargin: "-12% 0px -72% 0px" });
    Object.keys(reperes).forEach(function (id) {
      var t = document.getElementById(id);
      if (t) veille.observe(t);
    });
  }

  bascule(document.querySelector('[data-bascule="classe"]'), corps, "classe",
          [" Mode classe", " Quitter le mode classe"]);
  bascule(document.querySelector('[data-bascule="sombre"]'), racine, "sombre",
          [" Thème sombre", " Thème clair"]);

  /* ---------------------------------------------------- cartes à retourner
     Les blocs ::: concepts des fiches. Un clic retourne une carte; le bouton
     de l'en-tête les retourne toutes, puis les remet à l'endroit. */

  Array.prototype.forEach.call(document.querySelectorAll(".cp"), function (bloc) {
    var cartes = Array.prototype.slice.call(bloc.querySelectorAll(".cp__carte"));
    var tout = bloc.querySelector(".cp__tout");

    function retourner(carte, etat) {
      carte.classList.toggle("est-retournee", etat);
      carte.setAttribute("aria-pressed", etat ? "true" : "false");
      carte.querySelector(".cp__face--avant").setAttribute("aria-hidden", etat ? "true" : "false");
      carte.querySelector(".cp__face--arriere").setAttribute("aria-hidden", etat ? "false" : "true");
    }

    function majTout() {
      if (!tout) return;
      var toutes = cartes.every(function (c) { return c.classList.contains("est-retournee"); });
      tout.textContent = toutes ? "Tout remettre" : "Tout retourner";
      tout.setAttribute("aria-pressed", toutes ? "true" : "false");
    }

    cartes.forEach(function (carte) {
      carte.addEventListener("click", function () {
        retourner(carte, !carte.classList.contains("est-retournee"));
        majTout();
      });
    });

    if (tout) {
      tout.addEventListener("click", function () {
        var etat = tout.getAttribute("aria-pressed") !== "true";
        cartes.forEach(function (c) { retourner(c, etat); });
        majTout();
      });
    }
  });

  /* ------------------------------------------------------------ diaporama
     Une surcouche du mode classe, pas un second moteur : la page reste la
     page, on ne fait que montrer une section à la fois. Les sections sont
     les H2 existants, découpés par le CSS grâce à un attribut posé ici. */

  var texte = document.querySelector(".fiche .texte");
  var sections = [];
  var courante = -1;
  var barre = null;
  var echelle = 1;
  var position = null;
  var etiquette = null;

  function decouperSections() {
    if (sections.length || !texte) return;
    var groupe = null;
    Array.prototype.forEach.call(texte.children, function (el) {
      if (el.tagName === "H2") {
        groupe = { titre: el, membres: [] };
        sections.push(groupe);
      } else if (groupe) {
        groupe.membres.push(el);
      }
    });
  }

  function montrer(index) {
    if (index < 0 || index >= sections.length) return;
    courante = index;
    sections.forEach(function (s, i) {
      var visible = i === index;
      s.titre.style.display = visible ? "" : "none";
      s.membres.forEach(function (m) { m.style.display = visible ? "" : "none"; });
    });
    // Les titres cachés ne comptent plus : on repart du bon numéro de section.
    sections[index].titre.parentNode.style.counterReset = "chapitre " + index;
    if (position) position.textContent = (index + 1) + " / " + sections.length;
    if (etiquette) etiquette.textContent = sections[index].titre.textContent;
    window.scrollTo({ top: 0 });
  }

  function toutMontrer() {
    if (sections.length) sections[0].titre.parentNode.style.counterReset = "";
    sections.forEach(function (s) {
      s.titre.style.display = "";
      s.membres.forEach(function (m) { m.style.display = ""; });
    });
  }

  function zoomer(pas) {
    echelle = Math.min(1.8, Math.max(0.7, Math.round((echelle + pas) * 10) / 10));
    racine.style.setProperty("--echelle", echelle);
  }

  function libelleTheme() {
    return racine.dataset.sombre === "on" ? "Clair" : "Sombre";
  }

  function creerBarre() {
    barre = document.createElement("div");
    barre.className = "diapo-barre";
    barre.innerHTML =
      '<button type="button" data-d="prec" aria-label="Section précédente">&#8592;</button>' +
      '<span class="diapo-position"></span>' +
      '<button type="button" data-d="suiv" aria-label="Section suivante">&#8594;</button>' +
      '<span class="diapo-titre"></span>' +
      '<button type="button" data-d="reduire" aria-label="Réduire le texte">A&#8722;</button>' +
      '<button type="button" data-d="agrandir" aria-label="Agrandir le texte">A+</button>' +
      '<button type="button" data-d="theme"></button>' +
      '<button type="button" data-d="quitter">Quitter</button>';
    document.body.appendChild(barre);
    position = barre.querySelector(".diapo-position");
    etiquette = barre.querySelector(".diapo-titre");
    barre.querySelector('[data-d="theme"]').textContent = libelleTheme();

    barre.addEventListener("click", function (ev) {
      var bouton = ev.target.closest("button");
      if (!bouton) return;
      var action = bouton.dataset.d;
      if (action === "prec") montrer(courante - 1);
      if (action === "suiv") montrer(courante + 1);
      if (action === "quitter") sortirDiapo();
      if (action === "reduire") zoomer(-0.1);
      if (action === "agrandir") zoomer(0.1);
      if (action === "theme") {
        var s = document.querySelector('[data-bascule="sombre"]');
        if (s) s.click(); else {
          if (racine.dataset.sombre === "on") { delete racine.dataset.sombre; }
          else { racine.dataset.sombre = "on"; }
        }
        bouton.textContent = libelleTheme();
      }
    });
  }

  function entrerDiapo() {
    decouperSections();
    if (!sections.length) return;
    corps.dataset.classe = "on";
    corps.dataset.diapo = "on";
    if (!barre) creerBarre();
    barre.style.display = "";
    barre.querySelector('[data-d="theme"]').textContent = libelleTheme();
    montrer(0);
  }

  function sortirDiapo() {
    delete corps.dataset.diapo;
    toutMontrer();
    if (barre) barre.style.display = "none";
    courante = -1;
  }

  var boutonDiapo = document.querySelector('[data-bascule="diapo"]');
  if (boutonDiapo) boutonDiapo.addEventListener("click", function () {
    if (corps.dataset.diapo === "on") { sortirDiapo(); } else { entrerDiapo(); }
  });

  /* ---------------------------------------------------------- plein écran
     Chaque interface insérée par ::: composant reçoit, dans son en-tête, un
     bouton Plein écran. L'interface entière passe en plein écran, textes
     compris : on les fait défiler, ou l'interface les range dans un panneau
     qu'on replie (classe est-plein-ecran). Sans l'API du navigateur (iPhone),
     l'interface couvre simplement la fenêtre. */

  var pleinApi = (function () {
    var el = document.documentElement;
    if (el.requestFullscreen && document.exitFullscreen) {
      return { entrer: function (b) { return b.requestFullscreen(); }, sortir: function () { return document.exitFullscreen(); },
        actif: function () { return document.fullscreenElement; }, evenement: "fullscreenchange" };
    }
    if (el.webkitRequestFullscreen && document.webkitExitFullscreen) {
      return { entrer: function (b) { return b.webkitRequestFullscreen(); }, sortir: function () { return document.webkitExitFullscreen(); },
        actif: function () { return document.webkitFullscreenElement; }, evenement: "webkitfullscreenchange" };
    }
    return null;
  })();
  var pleinSimule = null;

  function marquerPlein(bloc, actif) {
    bloc.classList.toggle("est-plein-ecran", actif);
    var bouton = bloc.querySelector(".plein-ecran");
    if (bouton) {
      bouton.setAttribute("aria-pressed", String(actif));
      bouton.querySelector(".plein-ecran__texte").textContent = actif ? "Quitter le plein écran" : "Plein écran";
    }
    if (actif) { bloc.classList.remove("est-ajuste"); } else { window.setTimeout(ajusterInterfaces, 0); }
    if (actif) { corps.dataset.pleinEcran = "on"; } else { delete corps.dataset.pleinEcran; }
    window.setTimeout(suivrePanneaux, 60);
  }
  function simulerPlein(bloc) {
    pleinSimule = bloc;
    bloc.classList.add("est-plein-ecran--simule");
    marquerPlein(bloc, true);
  }
  function basculerPlein(bloc) {
    if (pleinSimule === bloc) {
      pleinSimule = null;
      bloc.classList.remove("est-plein-ecran--simule");
      marquerPlein(bloc, false);
      return;
    }
    if (pleinApi && pleinApi.actif() === bloc) { pleinApi.sortir(); return; }
    if (pleinApi && document.fullscreenEnabled !== false) {
      try {
        var promesse = pleinApi.entrer(bloc);
        if (promesse && promesse.catch) promesse.catch(function () { simulerPlein(bloc); });
      } catch (err) { simulerPlein(bloc); }
      return;
    }
    simulerPlein(bloc);
  }
  /* ----------------------------------------------- interfaces ajustées
     Une interface plus haute que l'écran prend, dans la page même, la
     disposition qu'elle a déjà en plein écran : la carte d'un côté, ses textes
     de l'autre, le tout visible d'un coup. Les petits écrans gardent la
     disposition d'origine. */
  function ajusterInterfaces() {
    var haut = window.innerHeight - (bandeau ? bandeau.offsetHeight : 0) - 24;
    var large = window.innerWidth >= 1100 && haut >= 560;
    racine.style.setProperty("--cadre", haut + "px");
    Array.prototype.forEach.call(document.querySelectorAll(".texte section[id]"), function (bloc) {
      if (!bloc.querySelector(".plein-ecran")) return;
      if (bloc === pleinSimule || (pleinApi && pleinApi.actif() === bloc)) return;
      bloc.classList.remove("est-ajuste", "est-plein-ecran");
      if (!large || bloc.offsetHeight <= haut) return;
      bloc.classList.add("est-ajuste", "est-plein-ecran");
      // Celles qui n'ont pas de disposition propre au plein écran resteraient
      // coupées : elles reprennent leur hauteur naturelle.
      if (bloc.scrollHeight > bloc.clientHeight + 4) bloc.classList.remove("est-ajuste", "est-plein-ecran");
    });
    suivrePanneaux();
  }

  /* Panneaux qui défilent : la classe a-suivre estompe le bas tant qu'il reste
     du texte à lire. Les panneaux sont trouvés par leur défilement réel. */
  function marquerSuite(el) {
    el.classList.toggle("a-suivre", el.scrollHeight - el.clientHeight - el.scrollTop > 12);
  }
  function suivrePanneaux() {
    Array.prototype.forEach.call(document.querySelectorAll(".texte section.est-plein-ecran div, .texte section.est-plein-ecran aside"), function (el) {
      if (el.dataset.suivi) { marquerSuite(el); return; }
      if (el.clientHeight < 120 || !/auto|scroll/.test(window.getComputedStyle(el).overflowY)) return;
      // Un panneau dont le bas porte des boutons fixes reste net.
      if (Array.prototype.some.call(el.children, function (e) { return window.getComputedStyle(e).position === "sticky" && window.getComputedStyle(e).bottom !== "auto"; })) return;
      el.dataset.suivi = "on";
      el.addEventListener("scroll", function () { marquerSuite(el); }, { passive: true });
      if (window.MutationObserver) {
        new MutationObserver(function () { window.requestAnimationFrame(function () { marquerSuite(el); }); })
          .observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "aria-expanded"] });
      }
      marquerSuite(el);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".a-suivre"), function (el) {
      if (!el.closest(".est-plein-ecran")) el.classList.remove("a-suivre");
    });
  }

  if (pleinApi) {
    document.addEventListener(pleinApi.evenement, function () {
      var actif = pleinApi.actif();
      Array.prototype.forEach.call(document.querySelectorAll(".est-plein-ecran"), function (b) {
        if (b !== actif && b !== pleinSimule && b.querySelector(".plein-ecran[aria-pressed=\"true\"]")) marquerPlein(b, false);
      });
      if (actif && actif.querySelector(".plein-ecran")) marquerPlein(actif, true);
    });
  }
  /* Les cartes interactives qui portent l'attribut data-reinitialiser reçoivent
     aussi un bouton Réinitialiser, juste avant Plein écran. Il envoie l'événement
     « reinitialiser » à l'interface, qui revient alors à son état de départ. */
  function evenementReinitialiser() {
    try { return new CustomEvent("reinitialiser"); } catch (err) {
      var ev = document.createEvent("CustomEvent");
      ev.initCustomEvent("reinitialiser", false, false, null);
      return ev;
    }
  }
  Array.prototype.forEach.call(document.querySelectorAll(".texte section[id]"), function (bloc) {
    var entete = null;
    Array.prototype.some.call(bloc.children, function (enfant) {
      if (/__entete$/.test(enfant.className)) { entete = enfant; return true; }
      return false;
    });
    if (!entete || entete.querySelector(".plein-ecran")) return;
    var parent = entete;
    if (bloc.hasAttribute("data-reinitialiser") && !entete.querySelector(".reinitialiser")) {
      // Les deux boutons vont dans un même groupe : ils passent ensemble à la ligne.
      parent = document.createElement("span");
      parent.className = "entete-actions";
      entete.appendChild(parent);
      var reinit = document.createElement("button");
      reinit.type = "button";
      reinit.className = "reinitialiser";
      reinit.title = "Revenir à l'état de départ de la carte";
      reinit.innerHTML = '<svg class="reinitialiser__icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M1 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/></svg>' +
        '<span class="reinitialiser__texte">Réinitialiser</span>';
      parent.appendChild(reinit);
      reinit.addEventListener("click", function () { bloc.dispatchEvent(evenementReinitialiser()); });
    }
    var bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "plein-ecran";
    bouton.setAttribute("aria-pressed", "false");
    bouton.innerHTML = '<svg class="plein-ecran__icone" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
      '<path d="M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4"/></svg>' +
      '<span class="plein-ecran__texte">Plein écran</span>';
    parent.appendChild(bouton);
    bouton.addEventListener("click", function () { basculerPlein(bloc); });
  });

  /* --------------------------------------------------- vides à côté des images
     Une image plus haute que son texte laisse un trou sous le paragraphe. Dans
     l'ordre : l'encadré suivant remonte à côté si cela réduit le vide, sinon la
     légende passe à côté de l'image, puis l'image rapetisse un peu. */
  function equilibrerImages() {
    var texte = document.querySelector(".texte");
    if (!texte) return;
    texte.querySelectorAll(".a-cote").forEach(function (e) { e.classList.remove("a-cote"); });
    var figures = Array.prototype.filter.call(texte.children, function (e) { return e.matches("figure.illustration"); });
    figures.forEach(function (f) { f.classList.remove("legende-cote"); f.style.removeProperty("--h"); });
    if (window.innerWidth < 1000 || corps.dataset.classe === "on") return;
    var rem = parseFloat(getComputedStyle(racine).fontSize);
    function flotte(e) { return getComputedStyle(e).float !== "none"; }
    // Le bas du texte qui accompagne l'image, et le premier élément qui passe dessous.
    function mesurer(f) {
      var b = f.getBoundingClientRect(), bas = b.top, largeur = 0, e = f.nextElementSibling;
      while (e) {
        var s = getComputedStyle(e);
        if (s.float === "none" && e.offsetHeight) {
          if (s.clear !== "none") break;
          var c = e.getBoundingClientRect();
          bas = Math.max(bas, c.bottom);
        }
        e = e.nextElementSibling;
      }
      largeur = texte.clientWidth - b.width;
      return { suivant: e, vide: b.bottom - bas, largeur: largeur, figure: b.width };
    }
    function perte(m) { return m.vide > 0 ? m.vide * m.largeur : -m.vide * m.figure; }
    figures.forEach(function (f) {
      if (!flotte(f)) return;
      var m = mesurer(f), n = m.suivant;
      if (m.vide < 45) return;
      var remonte = n && n.matches(".encadre, .cartes, .colonnage, h3");
      if (remonte && n.tagName === "H3") {
        // Un sous-titre ne remonte que s'il n'amène ni image ni interface.
        for (var e = n.nextElementSibling; e && !/^H[23]$/.test(e.tagName); e = e.nextElementSibling) {
          if (!e.matches("p, ul, ol, .encadre")) { remonte = false; break; }
        }
      }
      if (remonte) {
        var avant = perte(m);
        n.classList.add("a-cote");
        var apres = mesurer(f);
        if (perte(apres) > avant * .6) n.classList.remove("a-cote"); else { m = apres; }
      }
      if (m.vide < 45) return;
      f.classList.add("legende-cote");
      var d = mesurer(f);
      if (d.vide >= m.vide - 20 || d.largeur < 34 * rem) f.classList.remove("legende-cote"); else m = d;
      if (m.vide < 30) return;
      var h = f.querySelector("img").offsetHeight;
      f.style.setProperty("--h", Math.round(Math.max(h * .72, h - m.vide)) + "px");
    });
  }
  /* Les schémas dessinés avec une marge vide en haut ou en bas sont recadrés
     sur leur contenu. La largeur ne bouge pas, donc le texte garde sa taille. */
  document.querySelectorAll(".texte .schema svg[viewBox]").forEach(function (svg) {
    if (!svg.getBBox) return;
    var v = svg.getAttribute("viewBox").trim().split(/[\s,]+/).map(Number), b = svg.getBBox();
    if (v.length !== 4 || !b.height) return;
    var haut = Math.max(v[1], b.y - 14), bas = Math.min(v[1] + v[3], b.y + b.height + 14);
    if (v[3] - (bas - haut) > 12) svg.setAttribute("viewBox", [v[0], haut, v[2], bas - haut].join(" "));
  });
  equilibrerImages();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(equilibrerImages);
  if (window.MutationObserver) {
    new MutationObserver(equilibrerImages).observe(corps, { attributes: true, attributeFilter: ["data-classe"] });
  }

  /* Dans la page, la molette fait toujours défiler la page. Pour zoomer sur une
     carte ajustée : Ctrl + molette, les boutons, ou le vrai plein écran. */
  document.addEventListener("wheel", function (e) {
    var bloc = e.target.closest && e.target.closest(".est-ajuste");
    if (bloc && !e.ctrlKey && !e.metaKey) e.stopPropagation();
  }, { capture: true, passive: true });
  ajusterInterfaces();
  var attente = null;
  window.addEventListener("resize", function () {
    window.clearTimeout(attente);
    attente = window.setTimeout(function () { ajusterInterfaces(); equilibrerImages(); }, 180);
  });

  /* ---------------------------------------------------------- visionneuse */

  function ouvrirVisionneuse(img) {
    var figure = img.closest("figure");
    var legende = "";
    if (figure) {
      var noeud = figure.querySelector(".figure-legende");
      legende = noeud ? noeud.textContent : "";
    }
    var voile = document.createElement("div");
    voile.className = "visionneuse";
    voile.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure>' +
      '<button type="button" class="visionneuse__fermer" aria-label="Fermer">&#10005;</button>';
    voile.querySelector("img").src = img.currentSrc || img.src;
    voile.querySelector("img").alt = img.alt || "";
    voile.querySelector("figcaption").textContent = legende || img.alt || "";
    document.body.appendChild(voile);
    corps.dataset.visionneuse = "on";
    voile.addEventListener("click", fermerVisionneuse);
  }

  function fermerVisionneuse() {
    var voile = document.querySelector(".visionneuse");
    if (voile) voile.remove();
    delete corps.dataset.visionneuse;
  }

  document.addEventListener("click", function (e) {
    var img = e.target.closest(".illustration img");
    if (img && !e.target.closest(".visionneuse")) ouvrirVisionneuse(img);
  });

  // Raccourcis : C pour le mode classe, N pour le thème sombre.
  document.addEventListener("keydown", function (e) {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (pleinSimule && e.key === "Escape") { basculerPlein(pleinSimule); return; }
    if (corps.dataset.visionneuse === "on") {
      if (e.key === "Escape") fermerVisionneuse();
      return;
    }
    if (e.key === "c") { var b = document.querySelector('[data-bascule="classe"]'); if (b) b.click(); }
    if (e.key === "s") { var so = document.querySelector('[data-bascule="sommaire"]'); if (so) so.click(); }
    if (e.key === "n") { var s = document.querySelector('[data-bascule="sombre"]'); if (s) s.click(); }
    if (corps.dataset.diapo === "on") {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        e.preventDefault(); montrer(courante + 1); return;
      }
      if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault(); montrer(courante - 1); return;
      }
      if (e.key === "Escape") { sortirDiapo(); return; }
      if (e.key === "+" || e.key === "=") { zoomer(0.1); return; }
      if (e.key === "-") { zoomer(-0.1); return; }
    }
    if (e.key === "p") { var d = document.querySelector('[data-bascule="diapo"]'); if (d) d.click(); }
    if (e.key === "Escape") { delete corps.dataset.classe;
      var b2 = document.querySelector('[data-bascule="classe"]');
      if (b2) { b2.setAttribute("aria-pressed", "false"); b2.lastChild.textContent = " Mode classe"; } }
  });

  // Les interfaces écrivent leurs textes elles-mêmes : build.py ne peut pas y lier la ponctuation
  // et les unités. On le fait ici, au chargement puis après chaque geste, pour qu'un « : », un
  // « % » ou « km » ne se retrouve pas seul au début d'une ligne.
  var ESPACE_LIEE = /(\S) +(?=[:;»%](?:[\s.,)]|$))|(«) +|(av\.) (?=J)|(\d) (?=(?:\d{3}(?!\d)|(?:km|m|cm|ha|MW|kV|TWh|MWh|ans|millions?|milliards?)(?![\wà-ÿ'’])))/g;
  function lierEspaces(racine) {
    if (!racine || !document.createTreeWalker) return;
    var marche = document.createTreeWalker(racine, 4, null), n;
    while ((n = marche.nextNode())) {
      var v = n.nodeValue, p = n.parentNode;
      if (v.indexOf(" ") < 0 || !p || /^(script|style|textarea|option|text|tspan|title)$/i.test(p.nodeName)) continue;
      var w = v.replace(ESPACE_LIEE, function (m, a, b, c, d) { return (a || b || c || d) + "\u00a0"; });
      if (w !== v) n.nodeValue = w;
    }
  }
  function interfaces() { return document.querySelectorAll(".texte section[id]"); }
  window.setTimeout(function () { Array.prototype.forEach.call(interfaces(), lierEspaces); }, 0);
  ["click", "change"].forEach(function (geste) {
    document.addEventListener(geste, function (e) {
      var s = e.target && e.target.closest && e.target.closest(".texte section[id]");
      if (s) window.setTimeout(function () { lierEspaces(s); }, 30);
    });
  });
})();
