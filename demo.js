/* ============================================================================
   demo.js — nur für die Demo-Seite (Landingpage).
   ----------------------------------------------------------------------------
   Die Seite steht zuerst für sich: Niemand muss vor dem Lesen einen Namen
   eingeben. Das Namens-Modal öffnet sich erst, wenn jemand die Demo starten
   will — über „Demo ausprobieren“, „Demo starten“ oder indem er schon einmal
   einen Satz im Beispieltext markiert. Im letzten Fall bleibt die Markierung
   erhalten: Nach „Übernehmen“ öffnet sich das Kommentarfeld genau dafür.

   Danach läuft das Werkzeug auf dem Beispieltext: rechts die ziehbare
   Notizspalte, alle Funktionen hinter dem Knopf unten rechts (☰).

   In einer echten Einbindung genügt der init-Aufruf — siehe Abschnitt
   „Einbinden“ auf der Seite oder TUTORIAL.md.
   ========================================================================== */
(function () {
  "use strict";

  var gate = document.getElementById("gate");
  var nameInput = document.getElementById("gate-name");
  var goBtn = document.getElementById("gate-go");
  var inhalt = document.getElementById("content");
  var startleiste = document.getElementById("demo-startleiste");
  var themeKnoepfe = document.querySelectorAll("[data-theme-umschalter]");

  var gestartet = false;
  var oeffner = null;          // wer das Modal geöffnet hat (Fokus zurück)
  var gemerkteAuswahl = null;  // Markierung von vor dem Start, als Zeichenpositionen

  /* ---- Hell / Dunkel ---------------------------------------------------- */

  // Theme-Zustand ("auto" | "light" | "dark")
  var currentTheme = document.documentElement.getAttribute("data-theme") || "auto";

  function systemIstDunkel() {
    return !!(window.matchMedia &&
              window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  // "auto" heißt: was das System gerade vorgibt.
  function effektivesTheme() {
    if (currentTheme === "light" || currentTheme === "dark") return currentTheme;
    return systemIstDunkel() ? "dark" : "light";
  }

  // Die Knöpfe zeigen, wohin es geht (Hausregel 19): im Hellen der Mond,
  // im Dunkeln die Sonne.
  function themeKnopfAuffrischen() {
    var dunkel = effektivesTheme() === "dark";
    Array.prototype.forEach.call(themeKnoepfe, function (k) {
      k.textContent = dunkel ? "☀" : "☾";
      k.setAttribute("aria-pressed", dunkel ? "true" : "false");
    });
  }

  function applyPageTheme(theme) {
    currentTheme = theme;
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    themeKnopfAuffrischen();
  }

  // Ein Umschalter für Seite und Werkzeug: Läuft das Werkzeug schon, geht
  // die Wahl dorthin (und über onThemeChange zurück an die Seite).
  Array.prototype.forEach.call(themeKnoepfe, function (k) {
    k.addEventListener("click", function () {
      var ziel = effektivesTheme() === "dark" ? "light" : "dark";
      if (window.instanz && window.instanz.setTheme) window.instanz.setTheme(ziel);
      else applyPageTheme(ziel);
    });
  });
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    var folgen = function () { if (currentTheme === "auto") themeKnopfAuffrischen(); };
    if (mq.addEventListener) mq.addEventListener("change", folgen);
    else if (mq.addListener) mq.addListener(folgen);
  }
  themeKnopfAuffrischen();

  /* ---- Werkzeug starten ------------------------------------------------- */

  function start(name) {
    window.instanz = window.Kommentare.init({
      container: "[data-kommentierbar]",
      autor: name,
      toolbarMode: "floating",   // Funktionen hinter dem Button unten rechts
      resizable: true,           // Notizspalte am Griff breiter ziehbar
      help: true,                // „?“ mit Kurzanleitung (im Menü)
      themeToggle: true,         // ☾/☀ im Menü
      theme: currentTheme,
      email: "kontakt@nozilla.de", // „Per E-Mail senden“ öffnet Entwurf an diese Adresse
      // Zentrale Sammelstelle (optional, hier bewusst aus): mit einer Adresse
      // landen neue Kommentare automatisch in einer Tabelle, z. B. einem Google
      // Sheet hinter einem Apps-Script-Web-App. Siehe TUTORIAL.md, Abschnitt 8.
      //   webhook: "https://script.google.com/macros/s/…/exec",
      onThemeChange: applyPageTheme // Demo-Seite mitfärben
    });
  }

  /* ---- Namens-Modal ------------------------------------------------------ */

  // Das Modal ist aria-modal — dann darf Tab es nicht verlassen.
  function fokusHalten(e) {
    if (e.key === "Escape") { e.preventDefault(); schliesseGate(true); return; }
    if (e.key !== "Tab" || !gate) return;
    var ziele = Array.prototype.filter.call(
      gate.querySelectorAll("button, input, a[href], [tabindex]:not([tabindex='-1'])"),
      function (z) { return !z.disabled && z.offsetParent !== null; });
    if (!ziele.length) return;
    var erstes = ziele[0], letztes = ziele[ziele.length - 1];
    if (e.shiftKey && document.activeElement === erstes) { e.preventDefault(); letztes.focus(); }
    else if (!e.shiftKey && document.activeElement === letztes) { e.preventDefault(); erstes.focus(); }
  }

  function oeffneGate(ausloeser) {
    if (!gate) return;
    oeffner = ausloeser || null;
    gate.hidden = false;
    gate.style.display = "";
    gate.addEventListener("keydown", fokusHalten);
    if (nameInput) { nameInput.focus(); nameInput.select(); }
  }

  // Ein Modal, das man selbst geöffnet hat, muss sich auch ohne Start
  // wieder schließen lassen (Esc).
  function schliesseGate(fokusZurueck) {
    if (!gate) return;
    gate.hidden = true;
    gate.style.display = "none";
    gate.removeEventListener("keydown", fokusHalten);
    gemerkteAuswahl = null;
    if (fokusZurueck && oeffner && oeffner.focus) { try { oeffner.focus(); } catch (_) {} }
  }

  function enter() {
    var name = (nameInput && nameInput.value.trim()) || "Gast";
    var auswahl = gemerkteAuswahl;
    schliesseGate(false);
    gestartet = true;
    if (inhalt) inhalt.removeEventListener("mouseup", vorDemStart);
    if (inhalt) inhalt.removeEventListener("touchend", vorDemStart);
    if (startleiste) startleiste.hidden = true;
    start(name);

    // Wer vor dem Start schon markiert hatte, landet direkt im Kommentarfeld
    // für genau diese Stelle — die Markierung ging sonst mit dem Modal verloren.
    var bereich = auswahl && bereichAus(auswahl);
    if (bereich) {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(bereich);
      inhalt.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      return;
    }
    // Sonst geht der Fokus an den Text, um den es geht — Vorlesehilfen
    // beginnen dort.
    if (inhalt) {
      if (!inhalt.hasAttribute("tabindex")) inhalt.setAttribute("tabindex", "-1");
      try { inhalt.focus({ preventScroll: true }); } catch (_) { inhalt.focus(); }
    }
  }

  function zurDemo() {
    var ziel = document.getElementById("demo");
    if (!ziel) return;
    var ruhig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try { ziel.scrollIntoView({ behavior: ruhig ? "auto" : "smooth", block: "start" }); }
    catch (_) { ziel.scrollIntoView(); }
  }

  // Alle „Demo starten“-Knöpfe: vor dem Start Modal, danach nur hinscrollen.
  Array.prototype.forEach.call(document.querySelectorAll("[data-demo-start]"), function (k) {
    k.addEventListener("click", function (e) {
      if (k.tagName === "A") { e.preventDefault(); zurDemo(); }
      if (gestartet) {
        if (inhalt) { try { inhalt.focus({ preventScroll: true }); } catch (_) {} }
        return;
      }
      oeffneGate(k);
    });
  });

  /* Eine Markierung als Zeichenpositionen im Text merken — nicht als Range:
     Ein Range ist lebendig, und wenn das Werkzeug beim Start den Text in
     sein Layout umhängt, fällt er laut DOM-Spezifikation auf einen leeren
     Punkt zusammen. Die Positionen im Text bleiben dagegen gültig. */
  function positionenVon(r) {
    var w = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT), n, pos = 0, a = -1, e = -1;
    while ((n = w.nextNode())) {
      if (n === r.startContainer) a = pos + r.startOffset;
      if (n === r.endContainer) e = pos + r.endOffset;
      pos += n.nodeValue.length;
    }
    return a >= 0 && e > a ? { a: a, e: e } : null;
  }
  function bereichAus(p) {
    var w = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT), n, pos = 0;
    var r = document.createRange(), anfang = false;
    while ((n = w.nextNode())) {
      var ende = pos + n.nodeValue.length;
      if (!anfang && p.a < ende) { r.setStart(n, p.a - pos); anfang = true; }
      if (anfang && p.e <= ende) { r.setEnd(n, p.e - pos); return r; }
      pos = ende;
    }
    return null;
  }

  // Markiert jemand vor dem Start schon einen Satz, ist das die deutlichste
  // Absicht überhaupt: Modal öffnen und die Markierung für danach merken.
  function vorDemStart() {
    if (gestartet) return;
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    var r = sel.getRangeAt(0);
    if (!inhalt.contains(r.commonAncestorContainer)) return;
    if (!r.toString().trim()) return;
    var gemerkt = positionenVon(r);
    oeffneGate(null);
    gemerkteAuswahl = gemerkt;
  }
  if (inhalt) {
    inhalt.addEventListener("mouseup", vorDemStart);
    inhalt.addEventListener("touchend", vorDemStart);
  }

  if (goBtn) goBtn.addEventListener("click", enter);
  if (nameInput) nameInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") enter();
  });
})();
