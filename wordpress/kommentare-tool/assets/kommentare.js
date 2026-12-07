/* ============================================================================
   kommentare.js — einbindbares Kommentar-Werkzeug (Vanilla-JS, kein Build)
   ----------------------------------------------------------------------------
   Textstellen markieren, kommentieren, als JSON exportieren und mehrere
   Exporte wieder zusammenführen. Keine externen Abhängigkeiten, kein
   localStorage. Der Zustand lebt im Speicher der Sitzung.

   Öffentliche API:
     Kommentare.init(options) -> Instanz
       options: {
         container : Selektor | Element   (Pflicht, der kommentierbare Bereich)
         autor     : String               (Name für neue Kommentare)
         margin    : Selektor | Element    (optionaler Mount für die Randspalte)
         toolbar   : Selektor | Element    (optionaler Mount für die Aktionsleiste)
         readOnly  : Boolean               (nur ansehen, keine neuen Kommentare)
         texte     : Object                (überschreibt einzelne UI-Texte, i18n)
         webhook   : String                (optionale https-Adresse, an die neue
                                            Kommentare gemeldet werden, z. B. ein
                                            Google-Apps-Script-Web-App. Leer = aus)
         webhookAuto: Boolean              (automatisch bei jeder Änderung senden;
                                            Standard: an, sobald webhook gesetzt ist)
         webhookToken: String              (optionales Geheimwort; wird als
                                            'token' mitgeschickt, damit die
                                            Gegenstelle Fremdeinträge abweist)
         onCreate  : (anno) => void        (Callback nach dem Anlegen)
         onUpdate  : (anno) => void        (Callback nach dem Bearbeiten)
         onDelete  : (id)   => void        (Callback nach dem Löschen)
         onChange  : (annos) => void       (Callback nach jeder Änderung; z. B.
                                            um extern zu speichern – ohne Backend)
       }
     instanz.export()          -> JSON-String (nur eigene Kommentare)
     instanz.send()            -> sendet alle eigenen Kommentare an den webhook
     instanz.import(jsonOrArr) -> führt Annotationen zusammen (dedupliziert nach id)
     instanz.getAnnotations()  -> Array (W3C-nahe Annotationen)
     instanz.destroy()         -> entfernt Markierungen, stellt DOM wieder her
   ========================================================================== */
(function (global) {
  "use strict";

  /* Zentral gebündelte, leicht anpassbare deutsche UI-Texte (Standard).
     Pro Instanz über options.texte überschreibbar (mehrsprachige Einbindung). */
  var TEXTE = {
    notizenKopf:        "Notizen",
    filterPlatzhalter:  "Notizen filtern…",
    filterAria:         "Notizen nach Text, Zitat oder Name filtern",
    leer:               "Noch keine Kommentare. Markiere eine Textstelle, um zu beginnen.",
    kommentarPlatzhalter:"Kommentar…",
    abbrechen:          "Abbrechen",
    speichern:          "Speichern",
    bearbeiten:         "bearbeiten",
    loeschen:           "löschen",
    ladenBtn:           "Kommentare laden",
    ladenTitel:         "Exportierte Kommentar-Dateien einlesen und zusammenführen",
    herunterladenJson:  "Kommentare (JSON)",
    herunterladenMd:    "Notizen (Markdown)",
    druckenBtn:         "Als PDF / drucken",
    emailBtn:           "Per E-Mail senden",
    emailBetreff:       "Kommentare",
    emailIntro:         "Anbei meine Kommentare",
    emailAnhangHinweis: "(Bitte die soeben heruntergeladene Datei anhängen.)",
    downloadKopf:       "Herunterladen",
    keineNotizen:       "Keine eigenen Kommentare.",
    quelleLabel:        "Quelle:",
    exportiertLabel:    "Exportiert:",
    titel:              "Kommentar-Tool",
    autorLabel:         "Autor:in:",
    platzhalterName:    "—",
    // Vorgabename ohne Anmeldung. Wer so heißt, ist niemand Bestimmtes:
    // Notizen anderer „Gast“-Dateien gelten deshalb nie als eigene.
    gast:               "Gast",
    einKommentar:       " Kommentar",
    mehrereKommentare:  " Kommentare",
    leseFehler:         "Datei konnte nicht gelesen werden: ",
    // Kurze Rückmeldungen (sichtbar und für Vorlesehilfen über role=status).
    // {n} wird durch eine Zahl ersetzt.
    meldungGespeichert: "Kommentar gespeichert",
    meldungGeaendert:   "Kommentar geändert",
    meldungGeloescht:   "Kommentar gelöscht",
    meldungGeladenEins: "1 neuer Kommentar geladen",
    meldungGeladenMehr: "{n} neue Kommentare geladen",
    meldungVorhanden:   "{n} schon vorhanden",
    meldungAktualisiert:"{n} aktualisiert",
    meldungNichtsNeu:   "Nichts Neues — alle Kommentare waren schon geladen",
    meldungLeer:        "Keine Kommentare in der Datei gefunden",
    meldungHeruntergeladen: "Datei heruntergeladen",
    meldungEntwurf:     "Erst den offenen Kommentar speichern oder verwerfen",
    meldungEscNochmal:  "Noch einmal Esc verwirft den Entwurf",
    meldungWiederhergestellt: "Kommentar wiederhergestellt",
    rueckgaengig:       "rückgängig",
    // Auf dem Telefon öffnet das Feld nicht schon beim ersten Loslassen —
    // sonst ließe sich die Auswahl nie über ein Wort hinaus ziehen.
    auswahlKommentieren:"Kommentieren",
    hinweisElement:     "Element wählen: anklicken – oder mit ↓/↑ ansteuern und Enter drücken. Esc beendet.",
    hinweisPunkt:       "Punkt anheften: an die Stelle klicken – oder mit ↓/↑ ein Element ansteuern und Enter drücken. Esc beendet.",
    markierungAria:     "Kommentar",        // Präfix für aria-label der Markierung
    notizSpringt:       "zur Markierung springen",
    stelleFehlt:        "Stelle nicht gefunden — der Text hat sich wohl geändert",
    von:                "von",
    hilfeBtn:           "?",
    hilfeAria:          "Hilfe anzeigen",
    hilfeTitel:         "So funktioniert’s",
    hilfeSchliessen:    "Schließen",
    themeAria:          "Hell-/Dunkelmodus umschalten",
    hilfeSchritte: [
      ["Markieren", "Textstelle mit der Maus markieren, um sie zu kommentieren. Auf dem Telefon die Auswahl ziehen und dann „Kommentieren“ antippen. Mit der Tastatur: Umschalt + Pfeiltasten (Caret-Browsing, F7), dann Umschalt loslassen."],
      ["Verbinden", "Klick auf eine Markierung oder eine Notiz hebt beide gemeinsam hervor."],
      ["Bearbeiten", "Eigene Notizen lassen sich über „bearbeiten“ und „löschen“ ändern."],
      ["Herunterladen", "„Kommentare (JSON)“ speichert die eigenen Kommentare als Datei."],
      ["Zusammenführen", "„Kommentare laden“ liest exportierte Dateien ein und führt sie zusammen (ohne Duplikate)."]
    ],
    hilfeSenden: ["Senden", "Neue Kommentare gehen automatisch an die zentrale Tabelle; „Alle senden“ schickt sie noch einmal komplett."],
    hilfeHinweisSenden: "Diese Seite meldet neue Kommentare an eine zentrale Tabelle: Kommentar, markierte Stelle, Name, Seiten-URL, Zeitpunkt sowie Browser, Sprache und Bildschirmgröße. Keine IP-Adresse — nur eine anonyme Sitzungskennung, die mit dem Schließen des Tabs verfällt.",
    hilfeHinweis: "Das Namensfeld ordnet Kommentare nur einer Person zu — es ist kein Zugriffsschutz. Beim Export werden die Seiten-URL und der Seitentitel mitgespeichert, damit erkennbar bleibt, zu welcher Seite die Kommentare gehören.",
    menuAria:           "Kommentar-Menü öffnen",
    menuTitel:          "Kommentator",
    groesseAria:        "Randspalte breiter oder schmaler ziehen",
    elementBtn:         "Element kommentieren",
    elementBtnAktiv:    "Element-Auswahl beenden",
    elementLabel:       "Element",
    punktBtn:           "Punkt anheften",
    punktBtnAktiv:      "Anheften beenden",
    punktLabel:         "Punkt",
    sendenBtn:          "Alle senden",
    sendenTitel:        "Alle eigenen Kommentare an die zentrale Tabelle senden",
    // „Abgeschickt" statt „Gesendet": eine Empfangsbestätigung gibt es
    // technisch nicht (siehe _webhookPost), das soll der Text nicht behaupten.
    sendenOk:           "Abgeschickt",
    sendenLeer:         "Nichts zu senden",
    sendenFehler:       "Senden nicht möglich",
    artText:            "Text",
    artElement:         "Element",
    artPunkt:           "Punkt",
    aktionNeu:          "neu",
    aktionGeaendert:    "geändert",
    aktionGeloescht:    "gelöscht",
    aktionWiederhergestellt: "wiederhergestellt"
  };

  // Ab so vielen Notizen erscheint das Filterfeld in der Randspalte.
  var FILTER_AB = 6;

  var idSeed = 0; // fortlaufend, damit gleichzeitig erzeugte Ids eindeutig bleiben

  /* Größte Nutzlast einer Sendung an die Sammelstelle. sendBeacon und
     fetch({keepalive:true}) begrenzen den Rumpf auf 64 KiB; darüber scheitert
     der Versand still. Etwas Luft lassen (Header, Mehrbyte-Zeichen). */
  var WEBHOOK_MAX = 56 * 1024;

  /* Länge in BYTES, nicht in Zeichen: Umlaute und Emoji brauchen mehrere
     Bytes, und die Grenze des Browsers zählt Bytes. */
  function byteLen(s) {
    try { return new Blob([s]).size; }
    catch (_) { return s.length * 3; } // Worst-Case-Schätzung
  }

  /* -------------------------------------------------------------------- */
  /* Hilfsfunktionen                                                       */
  /* -------------------------------------------------------------------- */
  // Ein ungültiger Selektor darf nicht werfen: bei zusammengefasstem JS
  // (Optimierungs-Plugins) risse ein Throw das ganze Bündel mit.
  function resolve(elOrSel) {
    if (!elOrSel) return null;
    if (typeof elOrSel !== "string") return elOrSel.nodeType === 1 ? elOrSel : null;
    try { return document.querySelector(elOrSel); }
    catch (_) { return null; }
  }
  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }
  /* Leerraum zwischen Blöcken gehört nicht markiert.
     Eine Auswahl über zwei Absätze enthält den Zeilenumbruch dazwischen als
     eigenen Textknoten — direkt in <div>, <ul> oder <tr>. Ein <mark> dort ist
     ungültiges HTML, bekommt das Polster der Markierung und schiebt den
     folgenden Inhalt sichtbar nach unten. */
  var BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BODY|CAPTION|DD|DETAILS|DIALOG|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HGROUP|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|SUMMARY|TABLE|TBODY|TD|TFOOT|TH|THEAD|TR|UL)$/;
  var KEIN_FLIESSTEXT = /^(UL|OL|DL|MENU|TABLE|TBODY|THEAD|TFOOT|TR|COLGROUP|SELECT|DATALIST|OPTGROUP)$/;
  function leerraumZwischenBloecken(node) {
    if (/\S/.test(node.nodeValue)) return false;
    var p = node.parentNode;
    if (p && KEIN_FLIESSTEXT.test(p.nodeName)) return true;
    var block = function (n) { return !n || (n.nodeType === 1 && BLOCK.test(n.nodeName)); };
    return block(node.previousSibling) && block(node.nextSibling);
  }

  /* Zitat für die Anzeige: Zeilenumbrüche und Einrückung aus dem Quelltext
     zu einem Leerzeichen glätten. Gespeichert wird das Zitat unverändert —
     die Verankerung braucht den exakten Wortlaut. */
  function zitatAnzeige(q) {
    return String(q == null ? "" : q).replace(/\s+/g, " ").trim();
  }

  // Zufällige UUID (v4), mit crypto wenn vorhanden.
  function uuid() {
    var b = [], i;
    var c = global.crypto || global.msCrypto;
    if (c && c.getRandomValues) {
      var a = new Uint8Array(16); c.getRandomValues(a);
      for (i = 0; i < 16; i++) b.push(a[i]);
    } else {
      for (i = 0; i < 16; i++) b.push(Math.floor(Math.random() * 256));
    }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = b.map(function (x) { return (x + 0x100).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  function newId() {
    idSeed += 1;
    return "a" + Date.now().toString(36) + idSeed.toString(36) +
           Math.random().toString(36).slice(2, 6);
  }
  // Sicheres Einbetten einer (ggf. importierten, fremden) id in einen CSS-Selektor.
  function cssEscape(s) {
    s = String(s);
    if (global.CSS && typeof global.CSS.escape === "function") return global.CSS.escape(s);
    return s.replace(/[^\w-]/g, function (ch) {
      return "\\" + ch;
    });
  }
  /* Anonyme Sitzungskennung: gruppiert die Meldungen einer Person, ohne sie zu
     identifizieren (keine IP, kein Tracking über die Sitzung hinaus). Liegt in
     sessionStorage, damit sie beim Blättern innerhalb eines Tabs stabil bleibt
     und mit dem Schließen des Tabs verschwindet — kein localStorage. Ist der
     Speicher gesperrt, gilt sie nur für diesen Seitenaufruf. */
  /* Seiten-URL für die Meldung: ohne Abfrageteil und ohne Fragment. In
     wp-admin stehen dort sonst _wpnonce, action, post-IDs und Schlüssel —
     die haben in einer fremden Tabelle und deren Protokollen nichts zu
     suchen. Herkunft und Pfad genügen, um die Seite zu erkennen. */
  function sichereUrl() {
    if (!global.location) return "";
    var l = global.location;
    // file:// liefert die Herkunft als Zeichenkette "null"
    if (l.origin && l.origin !== "null" && l.pathname) return l.origin + l.pathname;
    return String(l.href || "").split("?")[0].split("#")[0];
  }

  /* Adresse für Exporte, Markdown und E-Mail.
     Anders als beim Webhook (sichereUrl: nur Herkunft + Pfad) bleibt der
     Abfrageteil erhalten — bei WordPress ohne sprechende Adressen ist
     `?page_id=42` die einzige Angabe, zu welcher Seite die Datei gehört.
     Entfernt werden nur Parameter, die nach Sitzung, Schlüssel oder
     Berechtigung aussehen (in wp-admin z. B. `_wpnonce`), und der Anker.
     Eine Export-Datei wandert per Mail weiter; was darin steht, ist weg. */
  var HEIKLER_PARAMETER = /^(_wpnonce|_wp_http_referer|_ajax_nonce|nonce|token|access_token|refresh_token|id_token|auth|authorization|key|apikey|api_key|password|pass|pwd|secret|session|sessionid|sid|code|state|sig|signature|otp)$|nonce|token|secret|passw/i;
  function exportUrl() {
    if (!global.location) return "";
    var l = global.location;
    var basis = (l.origin && l.origin !== "null" && l.pathname) ? l.origin + l.pathname
      : String(l.href || "").split("?")[0].split("#")[0];
    var abfrage = String(l.search || "").replace(/^\?/, "");
    if (!abfrage) return basis;
    var behalten = abfrage.split("&").filter(function (teil) {
      if (!teil) return false;
      var name = teil.split("=")[0];
      try { name = decodeURIComponent(name.replace(/\+/g, " ")); } catch (_) {}
      return !HEIKLER_PARAMETER.test(name);
    });
    return behalten.length ? basis + "?" + behalten.join("&") : basis;
  }

  var sitzungsFallback = null;
  function sitzungsId() {
    var neu = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try {
      var s = global.sessionStorage;
      var v = s.getItem("kommentare-sitzung");
      if (!v) { v = neu; s.setItem("kommentare-sitzung", v); }
      return v;
    } catch (_) {
      if (!sitzungsFallback) sitzungsFallback = neu;
      return sitzungsFallback;
    }
  }

  function commonPrefixLen(a, b) {
    var n = Math.min(a.length, b.length), i = 0;
    while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    return i;
  }
  function commonSuffixLen(a, b) {
    var n = Math.min(a.length, b.length), i = 0;
    while (i < n && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i++;
    return i;
  }

  /* -------------------------------------------------------------------- */
  /* Instanz                                                               */
  /* -------------------------------------------------------------------- */
  function Instanz(options) {
    options = options || {};
    var container = resolve(options.container);
    if (!container) {
      throw new Error("Kommentare.init: container nicht gefunden (" + options.container + ")");
    }
    // Zweimal auf denselben Container würde zwei überlagerte Werkzeuge
    // erzeugen (doppelter Knopf, doppeltes Popover bei jeder Auswahl).
    if (container.hasAttribute("data-kommentare-aktiv")) {
      throw new Error("Kommentare.init: für diesen Container läuft bereits eine Instanz " +
                      "(erst destroy() aufrufen).");
    }
    container.setAttribute("data-kommentare-aktiv", "1");

    this.container = container;
    this.autor = options.autor || "";
    // Wem eine Notiz gehört, entscheidet zuerst diese Kennung — nicht der
    // Name. Lud man die Datei eines anderen „Gast“, galten dessen Notizen
    // sonst als eigene: löschbar und im eigenen Export. Sie lebt nur im
    // Speicher dieser Sitzung (kein localStorage).
    this._autorId = "urn:uuid:" + uuid();
    // Eigene Markierungen tragen diese Kennung. Liegt eine Instanz in der
    // anderen (verschachtelte Container), räumte die äußere sonst die
    // Markierungen der inneren mit ab.
    this._instanzId = newId();
    this._markSel = 'mark.kommentare-mark[data-kommentare-instanz="' + this._instanzId + '"]';
    this.readOnly = !!options.readOnly;
    this.onCreate = typeof options.onCreate === "function" ? options.onCreate : null;
    this.onUpdate = typeof options.onUpdate === "function" ? options.onUpdate : null;
    this.onDelete = typeof options.onDelete === "function" ? options.onDelete : null;
    this.onChange = typeof options.onChange === "function" ? options.onChange : null;
    this.onThemeChange = typeof options.onThemeChange === "function" ? options.onThemeChange : null;

    // Optionale UI-Erweiterungen
    this.help = options.help !== false;          // Hilfe-Button (standardmäßig an)
    this.themeToggle = !!options.themeToggle;     // Hell-/Dunkel-Umschalter (opt-in)
    this._theme = options.theme || "auto";        // "auto" | "light" | "dark"
    this._scopeEls = [];                          // Elemente, die die Theme-Klasse tragen
    // Aktionsleiste als Balken oben ("bar", Standard) oder als Floating-Button
    // unten rechts ("floating"), der ein Menü öffnet.
    this.toolbarMode = options.toolbarMode === "floating" ? "floating" : "bar";
    // Notizen als in-flow Randspalte ("inline", Standard) oder schwebend im
    // Floating-Panel ("floating"). Bei "floating" wird die Seite NICHT umgebaut,
    // sodass sich der ganze Bereich (auch Header/Footer) kommentieren lässt.
    this.notesMode = options.notes === "floating" ? "floating" : "inline";
    // Randspalte im Auto-Layout per Ziehgriff breiter/schmaler ziehbar
    this.resizable = options.resizable !== false;
    this._notesWidth = options.notesWidth || null; // z. B. "22rem" oder "320px"
    // E-Mail-Empfänger (leer = kein „Per E-Mail senden“-Knopf) + optionaler Betreff
    this.email = options.email || "";
    this.emailSubject = options.emailSubject || "";
    // Beliebige Web-Elemente (Boxen/Container/Bilder) kommentierbar machen
    this.elements = options.elements !== false;
    // Punkt an eine bestimmte Stelle „anheften" (Element-relativer Anker)
    this.points = options.points !== false;
    // Optionaler CSS-Selektor: passende Bereiche (inkl. Nachfahren) sind von
    // Text-/Element-/Punkt-Kommentaren ausgenommen (z. B. '#wpadminbar').
    this.exclude = "";
    if (options.exclude) {
      try { document.querySelector(options.exclude); this.exclude = String(options.exclude); }
      catch (_) { /* ungueltiger Selektor -> ignorieren statt spaeter zu werfen */ }
    }
    // Optionale Meldestelle: jede Änderung wird zusätzlich an diese Adresse
    // geschickt (z. B. ein Google-Apps-Script-Web-App vor einem Google Sheet).
    // Leer = aus; das Werkzeug bleibt dann vollständig offline-fähig.
    this.webhook = "";
    if (options.webhook && /^https?:\/\//i.test(String(options.webhook))) {
      this.webhook = String(options.webhook);
    }
    this.webhookAuto = options.webhookAuto !== false;
    // Gemeinsames Geheimwort: die Gegenstelle kann damit fremde Einträge
    // abweisen. Ohne das kann jede:r schreiben, der die Adresse kennt — und
    // die steht zwangsläufig im Seitenquelltext.
    this.webhookToken = options.webhookToken ? String(options.webhookToken) : "";
    // Anonyme Sitzungskennung (keine IP) — nur anlegen, wenn tatsächlich
    // gemeldet wird. Ohne Sammelstelle wird nichts gespeichert.
    this._sitzung = this.webhook ? sitzungsId() : "";
    this._sendTimer = null;

    this._mode = null;              // null | "element" | "point"
    this.pendingEl = null;          // {el, css, tag, fingerprint} für neue Element-Anno
    this.pendingPoint = null;       // {el, css, tag, fingerprint, rx, ry} für neuen Punkt

    // UI-Texte: Standard + per-Instanz-Overrides (i18n), ohne globalen Zustand zu berühren
    this.texte = {};
    var k;
    for (k in TEXTE) if (Object.prototype.hasOwnProperty.call(TEXTE, k)) this.texte[k] = TEXTE[k];
    if (options.texte) for (k in options.texte) {
      if (Object.prototype.hasOwnProperty.call(options.texte, k)) this.texte[k] = options.texte[k];
    }

    this.annos = new Map();   // id -> interne Annotation
    this.pending = null;      // {start,end,quote,prefix,suffix} für neue Markierung
    this._editing = null;     // id der gerade bearbeiteten Annotation

    this._marginHost = resolve(options.margin);
    this._toolbarHost = resolve(options.toolbar);
    this._insertedNodes = []; // von uns eingefügte Knoten (für destroy)
    this._wrapper = null;     // erzeugtes Layout (falls vorhanden)
    this._containerHome = null; // {parent, next} zum Zurücksetzen bei destroy

    this._buildLayout();
    this._bindEvents();
    this._render();
  }

  Instanz.prototype = {

    /* ---- Layout aufbauen -------------------------------------------- */
    // Baut die Oberfläche aus sechs Teilen. Jeder Teil merkt sich seine
    // Elemente selbst (this._…); hier wird nur zusammengesetzt.
    _buildLayout: function () {
      var c = this.container;
      // Das in-flow-Layout umschließt den Container mit einem Wrapper. Bei
      // <body> (oder <html>) hieße das, <body> aus dem Dokument auszuhängen —
      // document.body wäre danach null und JEDES weitere Skript der Seite
      // stürbe mit. Für solche Container gibt es nur schwebende Notizen.
      if (this.notesMode !== "floating" && !this._marginHost &&
          (c === document.body || c === document.documentElement)) {
        this.notesMode = "floating";
      }
      var floatingNotes = this.notesMode === "floating" && !this._toolbarHost && !this._marginHost;
      // Scope (CSS-Variablen) immer; die Dokument-Typo nur im in-flow Layout,
      // damit ein großer Container (z. B. <body>) nicht komplett umgestylt wird.
      c.classList.add("kommentare-scope");
      if (!floatingNotes) c.classList.add("kommentare-doc");

      this._baueLeiste();
      this._baueRandspalte();
      this._baueEingabe();
      this._baueHilfe();
      this._platzieren(floatingNotes);
      this._baueAmRand();

      // Elemente sammeln, die die Theme-Klasse tragen, und Anfangs-Theme setzen
      var self = this;
      this._scopeEls = [this.container, this._toolbarEl, this._marginEl, this._composeEl];
      [this._helpEl, this._fabEl, this._panelEl, this._overlayEl, this._hoverEl, this._statusEl, this._wrapper]
        .forEach(function (e) { if (e) self._scopeEls.push(e); });
      this._applyTheme(this._theme);
    },

    // Aktionsleiste: Titel, Name, Hilfe, Theme, Laden, Downloads, Zähler.
    _baueLeiste: function () {
      var T = this.texte;
      var toolbar = el("div", "kommentare-toolbar kommentare-scope");
      var titleEl = el("span", "kommentare-title"); titleEl.textContent = T.titel;
      var whoEl = el("span", "kommentare-who");
      whoEl.appendChild(document.createTextNode(T.autorLabel + " "));
      this._whoName = el("b");
      this._whoName.textContent = this.autor || T.platzhalterName;
      whoEl.appendChild(this._whoName);
      var actions = el("span", "kommentare-actions");

      // Hilfe-Button (immer sichtbar, auch im readOnly-Modus)
      var helpBtn = null;
      if (this.help) {
        helpBtn = el("button", "kommentare-btn kommentare-icon");
        helpBtn.type = "button";
        helpBtn.textContent = T.hilfeBtn;
        helpBtn.setAttribute("aria-label", T.hilfeAria);
        helpBtn.title = T.hilfeAria;
        actions.appendChild(helpBtn);
      }
      // Theme-Umschalter (opt-in, immer sichtbar)
      var themeBtn = null;
      if (this.themeToggle) {
        themeBtn = el("button", "kommentare-btn kommentare-icon");
        themeBtn.type = "button";
        actions.appendChild(themeBtn);
      }

      var importBtn = el("button", "kommentare-btn");
      importBtn.type = "button";
      importBtn.textContent = T.ladenBtn;
      importBtn.title = T.ladenTitel;
      actions.appendChild(importBtn);

      // Download-Gruppe: JSON (Primär), Markdown, Drucken/PDF, optional E-Mail
      var dl = el("span", "kommentare-downloads");
      var dlHead = el("span", "kommentare-downloads-head"); dlHead.textContent = T.downloadKopf;
      var exportBtn = el("button", "kommentare-btn kommentare-btn-primary");
      exportBtn.type = "button"; exportBtn.textContent = T.herunterladenJson;
      var mdBtn = el("button", "kommentare-btn");
      mdBtn.type = "button"; mdBtn.textContent = T.herunterladenMd;
      var printBtn = el("button", "kommentare-btn");
      printBtn.type = "button"; printBtn.textContent = T.druckenBtn;
      dl.appendChild(dlHead);
      dl.appendChild(exportBtn);
      dl.appendChild(mdBtn);
      dl.appendChild(printBtn);
      var emailBtn = null;
      if (this.email) {
        emailBtn = el("button", "kommentare-btn");
        emailBtn.type = "button"; emailBtn.textContent = T.emailBtn;
        dl.appendChild(emailBtn);
      }
      // „Alle senden“ als Netz für den automatischen Versand (nur mit webhook)
      var sendBtn = null;
      if (this.webhook) {
        sendBtn = el("button", "kommentare-btn kommentare-send");
        sendBtn.type = "button";
        sendBtn.textContent = T.sendenBtn;
        sendBtn.title = T.sendenTitel;
        dl.appendChild(sendBtn);
      }
      actions.appendChild(dl);

      var countEl = el("span", "kommentare-count");
      toolbar.appendChild(titleEl);
      toolbar.appendChild(whoEl);
      toolbar.appendChild(actions);
      toolbar.appendChild(countEl);
      // readOnly: eigene Downloads (JSON/MD/E-Mail) ausblenden — Laden/Drucken bleiben
      if (this.readOnly) {
        exportBtn.classList.add("kommentare-hidden");
        mdBtn.classList.add("kommentare-hidden");
        if (emailBtn) emailBtn.classList.add("kommentare-hidden");
        if (sendBtn) sendBtn.classList.add("kommentare-hidden");
      }
      this._toolbarEl = toolbar;
      this._titleEl = titleEl;
      this._countEl = countEl;
      this._helpBtn = helpBtn;
      this._themeBtn = themeBtn;
      this._importBtn = importBtn;
      this._exportBtn = exportBtn;
      this._mdBtn = mdBtn;
      this._printBtn = printBtn;
      this._emailBtn = emailBtn;
      this._sendBtn = sendBtn;
    },

    // Randspalte: Modus-Knöpfe, Kopf (mit Zähler), Filter, Notizliste.
    _baueRandspalte: function () {
      var T = this.texte;
      var margin = el("aside", "kommentare-margin kommentare-scope");
      // Auswahl-Modi (opt-in) — über den Notizen, nicht in der Aktionsleiste.
      var elementBtn = null;
      if (this.elements && !this.readOnly) {
        elementBtn = el("button", "kommentare-btn kommentare-mode-toggle kommentare-el-toggle");
        elementBtn.type = "button";
        elementBtn.textContent = T.elementBtn;
        // Kein abweichendes aria-label: Der vorgelesene Name muss den
        // sichtbaren enthalten (WCAG 2.5.3), sonst greift Sprachsteuerung
        // („klicke Element kommentieren") ins Leere. Den Zustand trägt
        // aria-pressed.
        elementBtn.setAttribute("aria-pressed", "false");
        margin.appendChild(elementBtn);
      }
      var pointBtn = null;
      if (this.points && !this.readOnly) {
        pointBtn = el("button", "kommentare-btn kommentare-mode-toggle kommentare-point-toggle");
        pointBtn.type = "button";
        pointBtn.textContent = T.punktBtn;
        pointBtn.setAttribute("aria-pressed", "false");
        margin.appendChild(pointBtn);
      }
      var head = el("div", "kommentare-margin-head"); head.textContent = T.notizenKopf;
      // Bei vielen Notizen: nach Text, Zitat oder Name filtern (erscheint
      // erst ab FILTER_AB Notizen — vorher stört es nur).
      var filter = el("input", "kommentare-filter kommentare-hidden");
      filter.type = "search";
      filter.placeholder = T.filterPlatzhalter;
      filter.setAttribute("aria-label", T.filterAria);
      var notes = el("div", "kommentare-notes");
      notes.setAttribute("role", "list");
      var empty = el("div", "kommentare-empty"); empty.textContent = T.leer;
      margin.appendChild(head);
      margin.appendChild(filter);
      margin.appendChild(notes);
      margin.appendChild(empty);
      this._marginEl = margin;
      this._marginHeadEl = head;
      this._filterEl = filter;
      this._notesEl = notes;
      this._emptyEl = empty;
      this._elementBtn = elementBtn;
      this._pointBtn = pointBtn;
    },

    // Kommentar-Eingabe (Popover, später an <body> gehängt) und das
    // versteckte Datei-Feld für den Import.
    _baueEingabe: function () {
      var T = this.texte;
      var compose = el("div", "kommentare-compose kommentare-scope kommentare-hidden");
      compose.setAttribute("role", "dialog");
      compose.setAttribute("aria-label", T.titel);
      // Welche Stelle gerade kommentiert wird — sichtbar über dem Feld und
      // für Vorlesehilfen als Beschreibung des Feldes. Vorher verschwand die
      // Auswahl beim Öffnen, und man schrieb ins Blaue.
      var zitat = el("p", "kommentare-compose-zitat");
      zitat.id = "kommentare-zitat-" + newId();
      var textarea = el("textarea");
      textarea.placeholder = T.kommentarPlatzhalter;
      textarea.setAttribute("aria-describedby", zitat.id);
      var row = el("div", "kommentare-compose-row");
      var cancelBtn = el("button", "kommentare-btn"); cancelBtn.type = "button"; cancelBtn.textContent = T.abbrechen;
      var saveBtn = el("button", "kommentare-btn"); saveBtn.type = "button"; saveBtn.textContent = T.speichern;
      row.appendChild(cancelBtn);
      row.appendChild(saveBtn);
      compose.appendChild(zitat);
      compose.appendChild(textarea);
      compose.appendChild(row);

      var fileIn = el("input");
      fileIn.type = "file";
      fileIn.accept = "application/json,.json";
      fileIn.multiple = true;
      fileIn.className = "kommentare-hidden";

      this._composeEl = compose;
      this._composeText = textarea;
      this._composeZitat = zitat;
      this._cancelBtn = cancelBtn;
      this._saveBtn = saveBtn;
      this._fileIn = fileIn;
    },

    // Hilfe-Panel (modal) – erklärt die Bedienung.
    _baueHilfe: function () {
      var T = this.texte;
      this._helpEl = null;
      this._helpClose = null;
      if (!this.help) return;
      var help = el("div", "kommentare-help kommentare-scope kommentare-hidden");
      help.setAttribute("role", "dialog");
      help.setAttribute("aria-modal", "true");
      help.setAttribute("aria-label", T.hilfeTitel);
      var box = el("div", "kommentare-help-box");
      var helpClose = el("button", "kommentare-help-close");
      helpClose.type = "button";
      helpClose.textContent = "×";
      helpClose.setAttribute("aria-label", T.hilfeSchliessen);
      var helpH = el("h2", "kommentare-help-title"); helpH.textContent = T.hilfeTitel;
      var helpList = el("ol", "kommentare-help-list");
      var schritte = (T.hilfeSchritte || []).slice();
      if (this.webhook && T.hilfeSenden) schritte.push(T.hilfeSenden);
      schritte.forEach(function (s) {
        var li = el("li");
        var b = el("b"); b.textContent = s[0];
        li.appendChild(b);
        li.appendChild(document.createTextNode(" — " + s[1]));
        helpList.appendChild(li);
      });
      var helpNote = el("p", "kommentare-help-note");
      // Bei aktiver Meldestelle transparent machen, was die Seite verschickt.
      helpNote.textContent = (this.webhook && T.hilfeHinweisSenden)
        ? T.hilfeHinweisSenden + " " + T.hilfeHinweis
        : T.hilfeHinweis;
      box.appendChild(helpClose);
      box.appendChild(helpH);
      box.appendChild(helpList);
      box.appendChild(helpNote);
      help.appendChild(box);
      help.setAttribute("data-kommentare-ui", "1");
      this._helpEl = help;
      this._helpClose = helpClose;
    },

    // Leiste und Randspalte platzieren: in-flow um den Container, an
    // vorgegebene Mount-Elemente, oder hinter dem Knopf unten rechts.
    _platzieren: function (floatingNotes) {
      var T = this.texte, c = this.container;
      var toolbar = this._toolbarEl, margin = this._marginEl;
      var autoToolbar = !this._toolbarHost;
      var autoMargin = !this._marginHost;
      // Floating-Menü, sobald toolbarMode floating ODER Notizen schwebend sind
      var floating = (this.toolbarMode === "floating" || floatingNotes) && autoToolbar;
      if (floating) this._titleEl.textContent = T.menuTitel;

      // Ziehgriff zwischen Dokument und Randspalte (nur in-flow Auto-Layout)
      var gutter = null;
      if (autoMargin && this.resizable && !floatingNotes) {
        gutter = el("div", "kommentare-gutter");
        gutter.setAttribute("role", "separator");
        gutter.setAttribute("aria-orientation", "vertical");
        gutter.setAttribute("aria-label", T.groesseAria);
        gutter.setAttribute("tabindex", "0");
      }
      this._gutterEl = gutter;

      if (floatingNotes) {
        // Kein in-flow Layout: Container bleibt unverändert an Ort und Stelle;
        // Aktionsleiste UND Notizen wandern ins Floating-Panel (siehe unten).
        this._wrapper = null;
        this._bodyEl = null;
      } else if (autoToolbar && autoMargin) {
        // vollständiges Layout selbst erzeugen und den Container umschließen
        var parent = c.parentNode;
        this._containerHome = { parent: parent, next: c.nextSibling };
        var wrapper = el("div", "kommentare kommentare-scope");
        var body = el("div", "kommentare-body");
        if (gutter) body.classList.add("kommentare-body-resizable");
        parent.insertBefore(wrapper, c);
        if (!floating) wrapper.appendChild(toolbar); // im Balken-Modus oben
        wrapper.appendChild(body);
        body.appendChild(c);              // Container wird zur Dokumentspalte
        if (gutter) body.appendChild(gutter);
        body.appendChild(margin);         // Randspalte daneben
        if (this._notesWidth) body.style.setProperty("--k-notes-w", this._notesWidth);
        this._wrapper = wrapper;
        this._bodyEl = body;
      } else {
        // Mount-Elemente nutzen; fehlende Teile neben dem Container platzieren
        if (this._toolbarHost) {
          this._toolbarHost.appendChild(toolbar);
        } else {
          c.parentNode.insertBefore(toolbar, c);
        }
        this._insertedNodes.push(toolbar);

        if (this._marginHost) {
          this._marginHost.appendChild(margin);
        } else {
          c.parentNode.insertBefore(margin, c.nextSibling);
        }
        this._insertedNodes.push(margin);
      }

      // Floating-Modus: Aktionsleiste (und ggf. Notizen) hinter einem Button unten rechts
      var fab = null, panel = null;
      if (floating) {
        panel = el("div", "kommentare-panel kommentare-scope kommentare-hidden");
        // kein role="menu": das Panel enthält gemischte Bedienelemente
        // (Buttons, Notizliste), keine menuitem-Struktur.
        panel.setAttribute("role", "region");
        panel.setAttribute("aria-label", T.menuTitel);
        panel.setAttribute("data-kommentare-ui", "1");
        panel.id = newId();
        panel.appendChild(toolbar);
        if (floatingNotes) { panel.classList.add("kommentare-panel-notes"); panel.appendChild(margin); }
        fab = el("button", "kommentare-fab kommentare-scope");
        fab.type = "button";
        fab.setAttribute("aria-label", T.menuAria);
        fab.setAttribute("aria-expanded", "false");
        fab.setAttribute("aria-controls", panel.id);
        fab.setAttribute("data-kommentare-ui", "1");
        fab.textContent = "☰";
        // Zweite schwebende Instanz auf der Seite: Knopf und Menü eine Stufe
        // höher setzen — vorher lagen beide Knöpfe pixelgenau übereinander.
        var stufe = document.querySelectorAll(".kommentare-fab").length;
        if (stufe) {
          fab.style.bottom = "calc(1.2rem + " + (stufe * 4.2) + "rem)";
          panel.style.bottom = "calc(5.1rem + " + (stufe * 4.2) + "rem)";
          panel.style.maxHeight = "calc(100vh - 6.3rem - " + (stufe * 4.2) + "rem)";
        }
        // Knopf VOR dem Panel einhängen: Tab führt dann vom Knopf direkt ins
        // geöffnete Menü. Umgekehrt landete man nach dem Öffnen auf <body>
        // und erreichte das Menü nur rückwärts mit Umschalt+Tab.
        document.body.appendChild(fab);
        document.body.appendChild(panel);
        this._insertedNodes.push(fab, panel);
      }
      this._fabEl = fab;
      this._panelEl = panel;
    },

    // Was frei über der Seite liegt und an <body> hängt: Eingabe, Datei-Feld,
    // „Kommentieren“-Knopf (Telefon), Statuszeile, Hilfe, Overlay-Ebene.
    _baueAmRand: function () {
      var T = this.texte;
      var compose = this._composeEl, help = this._helpEl;
      compose.setAttribute("data-kommentare-ui", "1");
      document.body.appendChild(compose);
      document.body.appendChild(this._fileIn);
      this._insertedNodes.push(compose, this._fileIn);

      // Telefon: Knopf an der Auswahl. Das Feld öffnet erst auf Antippen —
      // vorher öffnete es beim ersten Loslassen mit einem einzigen Wort, und
      // die Ziehgriffe zum Erweitern waren weg.
      this._auswahlEl = null;
      this._auswahlKnopf = null;
      if (!this.readOnly) {
        var auswahl = el("div", "kommentare-auswahl kommentare-scope kommentare-hidden");
        auswahl.setAttribute("data-kommentare-ui", "1");
        var auswahlKnopf = el("button", "kommentare-btn kommentare-btn-primary kommentare-auswahl-knopf");
        auswahlKnopf.type = "button";
        auswahlKnopf.textContent = T.auswahlKommentieren;
        auswahl.appendChild(auswahlKnopf);
        document.body.appendChild(auswahl);
        this._insertedNodes.push(auswahl);
        this._auswahlEl = auswahl;
        this._auswahlKnopf = auswahlKnopf;
      }

      // Statuszeile: kurze Rückmeldung nach Speichern, Löschen, Laden.
      // role=status liest Vorlesehilfen den Text vor, ohne den Fokus zu
      // verschieben — vorher gab es nur Stille oder ein blockierendes alert().
      var status = el("div", "kommentare-status kommentare-scope");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.setAttribute("aria-atomic", "true");
      status.setAttribute("data-kommentare-ui", "1");
      document.body.appendChild(status);
      this._insertedNodes.push(status);
      this._statusEl = status;
      if (help) { document.body.appendChild(help); this._insertedNodes.push(help); }

      // Overlay-Ebene für Element-/Punkt-Markierungen + Hover (Seiten-Koordinaten)
      var overlay = null, hover = null;
      if (this.elements || this.points) {
        overlay = el("div", "kommentare-overlay kommentare-scope");
        overlay.setAttribute("data-kommentare-ui", "1");
        hover = el("div", "kommentare-hover kommentare-scope kommentare-hidden");
        hover.setAttribute("data-kommentare-ui", "1");
        document.body.appendChild(overlay);
        document.body.appendChild(hover);
        this._insertedNodes.push(overlay, hover);
      }
      this._overlayEl = overlay;
      this._hoverEl = hover;
    },

    /* ---- Ereignisse verdrahten (instanz-lokal gebunden) -------------- */
    _bindEvents: function () {
      var self = this;

      this._onMouseUp = function () { self._handleSelection(); };
      // Wer beim Markieren über den Rand des Containers hinauszieht, lässt
      // außerhalb los — das mouseup am Container kommt dann nie an.
      this._onMouseDown = function () { self._mausGedrueckt = true; self._touch = false; };
      this._onDocMouseUp = function (e) {
        if (!self._mausGedrueckt) return;
        self._mausGedrueckt = false;
        if (self.container.contains(e.target)) return; // erledigt _onMouseUp
        self._handleSelection();
      };
      // Tastatur: Umschalt + Pfeiltasten markieren (Caret-Browsing, F7);
      // Loslassen von Umschalt beendet die Auswahl wie das Loslassen der Maus.
      this._onKeyUp = function (e) {
        if (e.key !== "Shift" || self._mode) return;
        self._handleSelection();
      };
      // Telefon: Auswahl erst festhalten, wenn sie fertig gezogen ist. Statt
      // das Feld sofort zu öffnen, erscheint ein Knopf an der Auswahl.
      this._onTouchStart = function () { self._touch = true; };
      this._onTouchEnd = function () {
        global.setTimeout(function () { self._auswahlKnopfPruefen(); }, 0);
      };
      this._onSelChange = function () {
        if (!self._touch) return;
        if (self._selTimer) global.clearTimeout(self._selTimer);
        self._selTimer = global.setTimeout(function () { self._auswahlKnopfPruefen(); }, 120);
      };
      if (this._auswahlKnopf) {
        // Mit der Maus darf der Druck auf den Knopf die Auswahl nicht
        // aufheben. Für Touch NICHT: preventDefault auf touchstart
        // unterdrückt den Klick ganz — dort gilt die gemerkte Auswahl.
        this._onKnopfDown = function (e) { e.preventDefault(); };
        this._onKnopfClick = function () {
          var a = self._auswahlLesen() || self._touchAuswahl;
          self._auswahlKnopfWeg();
          if (a) self._auswahlUebernehmen(a);
        };
        this._auswahlKnopf.addEventListener("mousedown", this._onKnopfDown);
        this._auswahlKnopf.addEventListener("click", this._onKnopfClick);
      }
      this._onContainerClick = function (e) {
        var m = e.target.closest(self._markSel);
        if (m && self.container.contains(m)) self._focusAnno(m.dataset.annoId);
      };
      this._onContainerKey = function (e) {
        if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
        var m = e.target.closest && e.target.closest(self._markSel);
        if (m && self.container.contains(m)) { e.preventDefault(); self._focusAnno(m.dataset.annoId); }
      };
      if (!this.readOnly) {
        this.container.addEventListener("mouseup", this._onMouseUp);
        this.container.addEventListener("mousedown", this._onMouseDown);
        document.addEventListener("mouseup", this._onDocMouseUp);
        document.addEventListener("keyup", this._onKeyUp);
        this.container.addEventListener("touchstart", this._onTouchStart);
        this.container.addEventListener("touchend", this._onTouchEnd);
        document.addEventListener("selectionchange", this._onSelChange);
      }
      this.container.addEventListener("click", this._onContainerClick);
      this.container.addEventListener("keydown", this._onContainerKey);

      this._onFilter = function () { self._filterAnwenden(); };
      this._filterEl.addEventListener("input", this._onFilter);

      this._onSave = function () { self._saveComment(); };
      this._onCancel = function () { self._closeCompose(); };
      this._onComposeKey = function (e) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) self._saveComment();
        if (e.key === "Escape") {
          // Getippter Text verschwindet nicht durch einen einzelnen Tastendruck:
          // das erste Esc warnt, erst ein zweites innerhalb von 3 s verwirft.
          if (self._hatEntwurf() && Date.now() - (self._escBereit || 0) > 3000) {
            self._escBereit = Date.now();
            self._melde(self.texte.meldungEscNochmal);
            e.preventDefault();
            return;
          }
          self._closeCompose();
        }
      };
      this._onComposeInput = function () { self._saveBtnPruefen(); };
      this._saveBtn.addEventListener("click", this._onSave);
      this._cancelBtn.addEventListener("click", this._onCancel);
      this._composeText.addEventListener("keydown", this._onComposeKey);
      this._composeText.addEventListener("input", this._onComposeInput);

      this._onImportClick = function () { self._fileIn.click(); };
      this._onExportClick = function () { self._downloadJSON(); };
      this._onMdClick = function () { self._downloadMarkdown(); };
      this._onPrintClick = function () { self._print(); };
      this._onEmailClick = function () { self._email(); };
      this._onSendClick = function () { self.send(); };
      this._onFileChange = function (e) { self._readFiles(e); };
      this._importBtn.addEventListener("click", this._onImportClick);
      this._exportBtn.addEventListener("click", this._onExportClick);
      this._mdBtn.addEventListener("click", this._onMdClick);
      this._printBtn.addEventListener("click", this._onPrintClick);
      if (this._emailBtn) this._emailBtn.addEventListener("click", this._onEmailClick);
      if (this._sendBtn) this._sendBtn.addEventListener("click", this._onSendClick);
      this._fileIn.addEventListener("change", this._onFileChange);

      // Hilfe-Panel
      if (this._helpBtn && this._helpEl) {
        this._onHelpOpen = function () { self._openHelp(); };
        this._onHelpClose = function () { self._closeHelp(); };
        this._onHelpBackdrop = function (e) { if (e.target === self._helpEl) self._closeHelp(); };
        // Escape schließt; Tab bleibt im Dialog (aria-modal="true" allein
        // hindert die Tastatur nicht daran, dahinter weiterzuwandern).
        this._onHelpKey = function (e) {
          if (e.key === "Escape") { self._closeHelp(); return; }
          if (e.key === "Tab") self._trapFocus(e, self._helpEl);
        };
        this._helpBtn.addEventListener("click", this._onHelpOpen);
        this._helpClose.addEventListener("click", this._onHelpClose);
        this._helpEl.addEventListener("click", this._onHelpBackdrop);
        this._helpEl.addEventListener("keydown", this._onHelpKey);
      }

      // Theme-Umschalter
      if (this._themeBtn) {
        this._onThemeToggle = function () {
          self.setTheme(self._effectiveTheme() === "dark" ? "light" : "dark");
        };
        this._themeBtn.addEventListener("click", this._onThemeToggle);
        // Im Auto-Modus dem Systemwechsel live folgen (Knopf-Symbol aktuell halten)
        if (global.matchMedia) {
          this._mq = global.matchMedia("(prefers-color-scheme: dark)");
          this._onMqChange = function () {
            if (self._theme === "auto") self._updateThemeBtn();
          };
          if (this._mq.addEventListener) this._mq.addEventListener("change", this._onMqChange);
          else if (this._mq.addListener) this._mq.addListener(this._onMqChange); // ältere Browser
        }
      }

      // Floating-Menü (Button unten rechts)
      if (this._fabEl && this._panelEl) {
        this._onFabToggle = function (e) { e.stopPropagation(); self._toggleMenu(); };
        this._onDocClick = function (e) {
          if (self._panelEl.classList.contains("kommentare-hidden")) return;
          if (self._panelEl.contains(e.target) || self._fabEl.contains(e.target)) return;
          self._toggleMenu(false);
        };
        this._onMenuKey = function (e) {
          if (e.key !== "Escape") return;
          self._toggleMenu(false);
          // Der Fokus stand auf einem jetzt versteckten Menüknopf — zurück
          // auf den Knopf, der das Menü geöffnet hat.
          if (self._fabEl) { try { self._fabEl.focus(); } catch (_) {} }
        };
        this._fabEl.addEventListener("click", this._onFabToggle);
        document.addEventListener("click", this._onDocClick);
        this._panelEl.addEventListener("keydown", this._onMenuKey);
      }

      // Ziehgriff der Randspalte
      if (this._gutterEl) {
        this._onGutterDown = function (e) { self._startResize(e); };
        this._onGutterKey = function (e) {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          // Die Pfeiltaste zur Notizspalte hin macht sie breiter: links bei
          // links-nach-rechts, rechts bei rechts-nach-links (Spalte links).
          var breiter = self._rtl() ? "ArrowRight" : "ArrowLeft";
          self._resizeBy(e.key === breiter ? 24 : -24);
        };
        this._gutterEl.addEventListener("pointerdown", this._onGutterDown);
        this._gutterEl.addEventListener("keydown", this._onGutterKey);
      }

      // Element-/Punkt-Kommentare
      if (this.elements || this.points) {
        if (this._elementBtn) {
          this._onElToggle = function () { self._setMode(self._mode === "element" ? null : "element"); };
          this._elementBtn.addEventListener("click", this._onElToggle);
        }
        if (this._pointBtn) {
          this._onPointToggle = function () { self._setMode(self._mode === "point" ? null : "point"); };
          this._pointBtn.addEventListener("click", this._onPointToggle);
        }
        // Hover-Rückmeldung im aktiven Modus
        this._onElMove = function (e) {
          if (!self._mode) return;
          var t = self._elementTargetFrom(e.target);
          if (!t) { self._hideHover(); return; }
          if (self._mode === "element") self._showHover(t);
          else self._showHoverPoint(e.clientX, e.clientY);
        };
        // Klick in Capture-Phase: Ziel wählen und Host-Handler/Links abfangen
        this._onElClick = function (e) {
          if (!self._mode) return;
          var t = self._elementTargetFrom(e.target);
          if (!t) return;
          e.preventDefault(); e.stopPropagation();
          if (self._mode === "element") self._selectElement(t);
          else self._placePoint(t, e.clientX, e.clientY);
        };
        // Ohne Maus: ↓/↑ steuern Elemente an, Enter wählt, Esc beendet.
        this._onElKey = function (e) {
          if (!self._mode) return;
          if (e.key === "Escape") {
            var knopf = self._mode === "element" ? self._elementBtn : self._pointBtn;
            self._setMode(null);
            // Zurück zum Ausgangspunkt — liegt der Modus-Knopf im jetzt
            // geschlossenen Menü, zum Menü-Knopf.
            var sichtbar = knopf && knopf.getClientRects().length > 0;
            var ziel = sichtbar ? knopf : self._fabEl;
            if (ziel) { try { ziel.focus(); } catch (_) {} }
            return;
          }
          if (e.altKey || e.ctrlKey || e.metaKey || self._inEditable(e.target)) return;
          if (e.key === "ArrowDown" || e.key === "ArrowRight") {
            e.preventDefault(); self._tastaturZiel(1);
          } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
            e.preventDefault(); self._tastaturZiel(-1);
          } else if (e.key === "Enter" && self._kbZiel && self.container.contains(self._kbZiel)) {
            // preventDefault verhindert zugleich, dass Enter den noch
            // fokussierten Modus-Knopf auslöst und den Modus beendet.
            e.preventDefault();
            var t = self._kbZiel;
            self._kbZiel = null;
            if (self._mode === "element") self._selectElement(t);
            else {
              var b = t.getBoundingClientRect();
              self._placePoint(t, b.left + b.width / 2, b.top + b.height / 2);
            }
          }
        };
        this.container.addEventListener("mousemove", this._onElMove);
        this.container.addEventListener("click", this._onElClick, true);
        document.addEventListener("keydown", this._onElKey);

        // Overlay-Neuposition bei Scroll/Resize/Layoutänderung (rAF-gedrosselt)
        this._reposScheduled = false;
        this._onRepos = function () {
          if (self._reposScheduled) return;
          self._reposScheduled = true;
          (global.requestAnimationFrame || function (f) { global.setTimeout(f, 16); })(function () {
            self._reposScheduled = false;
            self._positionOverlays();
          });
        };
        global.addEventListener("scroll", this._onRepos, true);
        global.addEventListener("resize", this._onRepos);
        if (global.ResizeObserver) {
          this._ro = new global.ResizeObserver(this._onRepos);
          this._ro.observe(this.container);
          // Wächst Inhalt OBERHALB des Containers (Banner, nachladendes Bild),
          // rutscht alles nach unten, ohne dass sich der Container ändert —
          // die Marker blieben stehen. Das Dokument selbst wird dabei höher.
          if (document.documentElement !== this.container) this._ro.observe(document.documentElement);
        }
      }
    },

    /* ---- Element- & Punkt-Kommentare --------------------------------- */
    _elementTargetFrom: function (t) {
      if (!t || t.nodeType !== 1) return null;
      // Die eigene Textmarkierung ist kein Element der Seite: Ein Kommentar
      // auf ihr hinge an einem <mark>, das mit dem Löschen der Text-Notiz
      // verschwindet. Also das Element darum wählen.
      while (t && t.matches && t.matches("mark.kommentare-mark")) t = t.parentElement;
      if (!t) return null;
      if (t === this.container) return null;
      if (!this.container.contains(t)) return null;
      // werkzeugeigene UI (Panel/Overlay/Hover/…) nie als Ziel wählen
      if (t.closest && t.closest("[data-kommentare-ui]")) return null;
      // ausgeschlossene Bereiche (Option exclude, z. B. '#wpadminbar')
      if (this.exclude && t.closest && t.closest(this.exclude)) return null;
      return t;
    },
    _setMode: function (mode) {
      var T = this.texte;
      this._mode = mode || null;
      this.container.classList.toggle("kommentare-picking", !!this._mode);
      if (this._elementBtn) {
        var onE = this._mode === "element";
        this._elementBtn.classList.toggle("is-active", onE);
        this._elementBtn.setAttribute("aria-pressed", onE ? "true" : "false");
        this._elementBtn.textContent = onE ? T.elementBtnAktiv : T.elementBtn;
      }
      if (this._pointBtn) {
        var onP = this._mode === "point";
        this._pointBtn.classList.toggle("is-active", onP);
        this._pointBtn.setAttribute("aria-pressed", onP ? "true" : "false");
        this._pointBtn.textContent = onP ? T.punktBtnAktiv : T.punktBtn;
      }
      this._kbZiel = null;
      if (!this._mode) {
        this._hideHover();
        if (this._statusBleibt) this._meldungWeg();
      } else {
        if (this._panelEl) this._toggleMenu(false); // Menü schließen, Sicht frei
        // Was jetzt geht — sichtbar und für Vorlesehilfen, solange der Modus läuft.
        this._melde(this._mode === "element" ? T.hinweisElement : T.hinweisPunkt, 0);
      }
    },
    // Elemente, die sich per Tastatur ansteuern lassen: Inhalt, nicht jede
    // Hülle. Reihenfolge = Dokumentreihenfolge.
    _kandidaten: function () {
      var self = this;
      var liste = this.container.querySelectorAll(
        "h1,h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,pre,figure,img,picture,video,audio," +
        "iframe,canvas,svg,table,th,td,a,button,input,select,textarea,label");
      return Array.prototype.filter.call(liste, function (e) {
        if (self._elementTargetFrom(e) !== e) return false;
        var b = e.getBoundingClientRect();
        return b.width > 0 && b.height > 0;
      });
    },
    _tastaturZiel: function (richtung) {
      var liste = this._kandidaten();
      if (!liste.length) return;
      var i = liste.indexOf(this._kbZiel);
      if (i === -1) {
        // Beim ersten Druck dort anfangen, wo man gerade ist: beim ersten
        // Element, das im Bild liegt.
        i = 0;
        for (var k = 0; k < liste.length; k++) {
          if (liste[k].getBoundingClientRect().bottom > 0) { i = k; break; }
        }
      } else {
        i = Math.min(liste.length - 1, Math.max(0, i + richtung));
      }
      var t = this._kbZiel = liste[i];
      try { t.scrollIntoView({ block: "nearest" }); } catch (_) {}
      if (this._mode === "element") this._showHover(t);
      else {
        var b = t.getBoundingClientRect();
        this._showHoverPoint(b.left + b.width / 2, b.top + b.height / 2);
      }
      var fp = this._fingerprint(t);
      this._melde(this.texte.elementLabel + " " + (i + 1) + "/" + liste.length + ": " +
        t.tagName.toLowerCase() + (fp ? " „" + fp + "“" : ""), 0);
    },
    // Ursprung des Bezugssystems der absolut positionierten Overlays.
    // Die Overlay-Ebene liegt bei top:0/left:0 ihres containing blocks; ihre
    // Viewport-Position ist daher der korrekte Nullpunkt — auch wenn <body>
    // selbst positioniert/verschoben ist (position:relative, margin, …).
    _overlayBase: function () {
      // Nur die Overlay-Ebene bleibt fest bei 0/0 (der Hover-Kasten wird bewegt).
      if (!this._overlayEl) return { x: -window.scrollX, y: -window.scrollY };
      var r = this._overlayEl.getBoundingClientRect();
      return { x: r.left, y: r.top };
    },
    _showHover: function (elm) {
      if (!this._hoverEl) return;
      var r = elm.getBoundingClientRect();
      var base = this._overlayBase();
      var h = this._hoverEl;
      h.classList.remove("kommentare-hidden", "kommentare-hover-point");
      h.style.left = (r.left - base.x) + "px";
      h.style.top = (r.top - base.y) + "px";
      h.style.width = r.width + "px";
      h.style.height = r.height + "px";
    },
    _showHoverPoint: function (x, y) {
      if (!this._hoverEl) return;
      var base = this._overlayBase();
      var h = this._hoverEl;
      h.classList.remove("kommentare-hidden");
      h.classList.add("kommentare-hover-point");
      h.style.width = ""; h.style.height = "";
      h.style.left = (x - base.x) + "px";
      h.style.top = (y - base.y) + "px";
    },
    _hideHover: function () {
      if (this._hoverEl) this._hoverEl.classList.add("kommentare-hidden");
    },
    _fingerprint: function (elm) {
      var t = (elm.textContent || "").replace(/\s+/g, " ").trim();
      // Textlose Elemente (Bilder, Icons): src/alt als Kennung, sonst findet
      // der Fallback nur das ERSTE gleichartige Element.
      if (!t && elm.getAttribute) {
        t = elm.getAttribute("src") || elm.getAttribute("alt") || "";
        t = t.slice(-60); // Dateiname/Ende der URL ist der aussagekräftige Teil
      }
      return t.slice(0, 60);
    },
    // Container-relativer, robuster CSS-Pfad (id als Abkürzung, sonst nth-of-type).
    _cssPathOf: function (elm) {
      var parts = [], node = elm, usedId = false;
      while (node && node !== this.container && node.nodeType === 1) {
        if (node.id) { parts.unshift("#" + cssEscape(node.id)); usedId = true; break; }
        var tag = node.tagName.toLowerCase();
        var parent = node.parentNode, idx = 0, k = 0, i;
        if (parent) {
          for (i = 0; i < parent.children.length; i++) {
            if (parent.children[i].tagName === node.tagName) { k++; if (parent.children[i] === node) idx = k; }
          }
          parts.unshift(tag + ":nth-of-type(" + idx + ")");
        } else { parts.unshift(tag); }
        node = node.parentNode;
      }
      if (usedId) return parts.join(" > ");
      return ":scope > " + parts.join(" > ");
    },
    _resolveElement: function (a) {
      var elx = null;
      try { elx = this.container.querySelector(a.css); } catch (_) {}
      // Der CSS-Pfad zählt Geschwister (nth-of-type). Kommt davor ein Element
      // hinzu — ein Cookie-Banner, ein eingeschobener Absatz —, trifft er still
      // das Nachbarelement. Deshalb gilt ein Treffer nur, wenn auch der
      // Fingerprint passt; sonst sucht der Fallback das richtige.
      if (elx && this.container.contains(elx) && this._fingerprintPasst(elx, a.fingerprint)) return elx;
      // Fallback: unter allen gleichartigen Elementen per Fingerprint suchen
      if (a.tag && a.fingerprint) {
        // a.tag stammt aus importierter Fremd-JSON -> Selektor absichern
        var cands = [];
        try { cands = this.container.querySelectorAll(a.tag); } catch (_) { return null; }
        var best = null, i;
        for (i = 0; i < cands.length; i++) {
          if (this._fingerprint(cands[i]) === a.fingerprint) { best = cands[i]; break; }
        }
        if (!best) {
          for (i = 0; i < cands.length; i++) {
            if (this._fingerprintPasst(cands[i], a.fingerprint)) { best = cands[i]; break; }
          }
        }
        if (best) return best;
      }
      // Lieber keine Stelle als die falsche: Die Notiz zeigt dann „Stelle
      // nicht gefunden“, statt still auf ein Nachbarelement zu zeigen.
      return null;
    },
    // Passt ein Element noch zum gespeicherten Fingerprint? Gleich, oder die
    // ersten 20 Zeichen stimmen (kleine Textänderungen am Ende vertragen).
    // Ohne Fingerprint (textloses Element ohne src/alt) lässt sich nichts
    // prüfen — dann gilt der CSS-Pfad allein.
    _fingerprintPasst: function (elx, fp) {
      if (!fp) return true;
      var jetzt = this._fingerprint(elx);
      return jetzt === fp || jetzt.indexOf(fp.slice(0, 20)) === 0;
    },
    _selectElement: function (elm) {
      if (this._entwurfSchuetzen()) { this._setMode(null); return; }
      this.pending = null;
      this._editing = null;
      this.pendingPoint = null;
      this.pendingEl = {
        el: elm, css: this._cssPathOf(elm),
        tag: elm.tagName.toLowerCase(), fingerprint: this._fingerprint(elm)
      };
      this._setMode(null);
      this._showHover(elm);   // die Stelle bleibt sichtbar, solange man schreibt
      this._openCompose(elm.getBoundingClientRect());
    },
    // Punkt an eine Stelle heften: Element + relative Position (rx,ry) darin.
    _placePoint: function (elm, clientX, clientY) {
      var r = elm.getBoundingClientRect();
      var rx = r.width ? (clientX - r.left) / r.width : 0.5;
      var ry = r.height ? (clientY - r.top) / r.height : 0.5;
      rx = Math.min(1, Math.max(0, rx));
      ry = Math.min(1, Math.max(0, ry));
      if (this._entwurfSchuetzen()) { this._setMode(null); return; }
      this.pending = null;
      this._editing = null;
      this.pendingEl = null;
      this.pendingPoint = {
        el: elm, css: this._cssPathOf(elm),
        tag: elm.tagName.toLowerCase(), fingerprint: this._fingerprint(elm), rx: rx, ry: ry
      };
      this._setMode(null);
      this._showHoverPoint(clientX, clientY);
      this._openCompose({ left: clientX, right: clientX, top: clientY, bottom: clientY });
    },
    _renderOverlays: function () {
      if (!this._overlayEl) return;
      var self = this, T = this.texte;
      this._overlayEl.innerHTML = "";
      var items = this._sortByTop(Array.from(this.annos.values()).filter(function (a) {
        return a.kind === "element" || a.kind === "point";
      }));
      items.forEach(function (a, i) {
        var ziel = self._resolveElement(a);
        if (!ziel) return;
        var marker, badge, label = (a.kind === "point" ? T.punktLabel : T.elementLabel) + " " + (i + 1);
        if (a.kind === "element") {
          marker = el("div", "kommentare-el-mark");
          badge = el("span", "kommentare-el-badge");
          badge.textContent = String(i + 1);
          marker.appendChild(badge);
        } else {
          marker = el("div", "kommentare-point-mark");
          marker.textContent = String(i + 1);
          badge = marker; // der Pin selbst ist klickbar
        }
        marker.dataset.annoId = a.id;
        marker.dataset.kind = a.kind;
        // Aufgelöst wird beim Zeichnen, nicht bei jedem Scroll-Bild: Die
        // Fingerprint-Prüfung liest textContent, und _positionOverlays läuft
        // bei jedem Scrollen und jeder Größenänderung.
        marker._ziel = ziel;
        badge.setAttribute("role", "button");
        badge.setAttribute("tabindex", "0");
        badge.setAttribute("aria-label", label + ": " + (a.body || ""));
        badge.addEventListener("click", function (e) { e.stopPropagation(); self._focusAnno(a.id); });
        badge.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); self._focusAnno(a.id); }
        });
        self._overlayEl.appendChild(marker);
      });
      this._positionOverlays();
    },
    _positionOverlays: function () {
      if (!this._overlayEl) return;
      var self = this;
      var base = this._overlayBase();
      this._overlayEl.querySelectorAll(".kommentare-el-mark,.kommentare-point-mark").forEach(function (marker) {
        var a = self.annos.get(marker.dataset.annoId);
        var elx = marker._ziel;
        // Hängt das gemerkte Element nicht mehr im Container (DOM umgebaut),
        // einmal neu auflösen.
        if (a && (!elx || !elx.isConnected || !self.container.contains(elx))) {
          elx = marker._ziel = self._resolveElement(a);
        }
        if (!a || !elx || !self.container.contains(elx)) { marker.style.display = "none"; return; }
        var r = elx.getBoundingClientRect();
        marker.style.display = "";
        if (marker.dataset.kind === "point") {
          marker.style.left = (r.left + (a.rx || 0) * r.width - base.x) + "px";
          marker.style.top = (r.top + (a.ry || 0) * r.height - base.y) + "px";
        } else {
          marker.style.left = (r.left - base.x) + "px";
          marker.style.top = (r.top - base.y) + "px";
          marker.style.width = r.width + "px";
          marker.style.height = r.height + "px";
        }
      });
    },
    _annoTop: function (a) {
      var node = null;
      if (a.kind === "element" || a.kind === "point") node = this._resolveElement(a);
      else node = this.container.querySelector(this._markSel + '[data-anno-id="' + cssEscape(a.id) + '"]');
      if (!node) return Number.POSITIVE_INFINITY;
      var r = node.getBoundingClientRect();
      var top = r.top + window.scrollY;
      if (a.kind === "point") top += (a.ry || 0) * r.height;
      return top;
    },
    // Nach visueller Position sortieren; _annoTop (DOM-Abfragen) wird dabei
    // einmal pro Annotation berechnet, nicht einmal pro Vergleich.
    _sortByTop: function (annos) {
      var self = this;
      return annos
        .map(function (a) { return { a: a, top: self._annoTop(a) }; })
        .sort(function (x, y) { return x.top - y.top; })
        .map(function (x) { return x.a; });
    },

    /* ---- Floating-Menü ----------------------------------------------- */
    _toggleMenu: function (force) {
      if (!this._panelEl) return;
      var hidden = this._panelEl.classList.contains("kommentare-hidden");
      var open = typeof force === "boolean" ? force : hidden;
      this._panelEl.classList.toggle("kommentare-hidden", !open);
      if (this._fabEl) this._fabEl.setAttribute("aria-expanded", open ? "true" : "false");
    },

    /* ---- Randspalte in der Breite ziehen ----------------------------- */
    _clampNotes: function (px) {
      if (!this._bodyEl) return px;
      var total = this._bodyEl.clientWidth || 1000;
      var min = 160, max = Math.max(min, total * 0.7);
      return Math.round(Math.min(max, Math.max(min, px)));
    },
    _currentNotes: function () {
      return this._marginEl ? this._marginEl.getBoundingClientRect().width : 320;
    },
    _rtl: function () {
      var e = this._bodyEl || this.container;
      return !!(e && global.getComputedStyle && global.getComputedStyle(e).direction === "rtl");
    },
    _resizeBy: function (delta) {
      if (!this._bodyEl) return;
      this._bodyEl.style.setProperty("--k-notes-w", this._clampNotes(this._currentNotes() + delta) + "px");
    },
    _startResize: function (e) {
      if (!this._bodyEl) return;
      var self = this;
      var bodyRect = this._bodyEl.getBoundingClientRect();
      try { this._gutterEl.setPointerCapture(e.pointerId); } catch (_) {}
      this._gutterEl.classList.add("is-dragging");
      var rtl = this._rtl();
      var move = function (ev) {
        // Notiz-Breite = Abstand vom Zeiger zum Rand mit der Notizspalte:
        // rechts bei links-nach-rechts, links bei rechts-nach-links.
        var w = self._clampNotes(rtl ? ev.clientX - bodyRect.left : bodyRect.right - ev.clientX);
        self._bodyEl.style.setProperty("--k-notes-w", w + "px");
      };
      var up = function () {
        self._gutterEl.classList.remove("is-dragging");
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        try { self._gutterEl.releasePointerCapture(e.pointerId); } catch (_) {}
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    },

    // Ist das eine eigene Notiz (bearbeiten, löschen, exportieren, senden)?
    // Erst die Kennung dieser Sitzung; sonst der Name — aber nie der
    // Vorgabename „Gast“, der niemanden bestimmt.
    _istMeins: function (a) {
      if (!a) return false;
      if (a.authorId && a.authorId === this._autorId) return true;
      if (this._anonym()) return false;
      return a.author === this.autor;
    },
    _anonym: function () {
      var n = String(this.autor || "").trim().toLowerCase();
      return !n || n === String(this.texte.gast || "").toLowerCase() ||
        n === String(this.texte.platzhalterName || "").toLowerCase();
    },

    // Rückruf der einbindenden Seite. Wirft er, darf das den Rest nicht
    // abbrechen — vorher unterdrückte ein Fehler in onCreate den Versand an
    // die Sammelstelle. Der Fehler wird trotzdem sichtbar (asynchron neu
    // geworfen, landet in der Konsole und bei window.onerror).
    _rufe: function (fn, arg) {
      if (typeof fn !== "function") return;
      try { fn(arg); }
      catch (e) { global.setTimeout(function () { throw e; }, 0); }
    },
    _emitChange: function () {
      if (this.onChange) this._rufe(this.onChange, this.getAnnotations());
    },

    /* ---- Hilfe-Panel ------------------------------------------------- */
    // Tastaturfokus im Dialog halten: am Ende zurück an den Anfang und
    // umgekehrt. Ohne das führt Tab aus einem "modalen" Dialog heraus.
    _trapFocus: function (e, wurzel) {
      if (!wurzel) return;
      var ziele = wurzel.querySelectorAll(
        'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
      var sichtbar = Array.prototype.filter.call(ziele, function (n) {
        return !n.disabled && n.offsetParent !== null;
      });
      if (!sichtbar.length) return;
      var erste = sichtbar[0], letzte = sichtbar[sichtbar.length - 1];
      var aktiv = document.activeElement;
      if (e.shiftKey && (aktiv === erste || !wurzel.contains(aktiv))) {
        e.preventDefault(); letzte.focus();
      } else if (!e.shiftKey && (aktiv === letzte || !wurzel.contains(aktiv))) {
        e.preventDefault(); erste.focus();
      }
    },
    _openHelp: function () {
      if (!this._helpEl) return;
      this._helpEl.classList.remove("kommentare-hidden");
      if (this._helpClose) this._helpClose.focus();
    },
    _closeHelp: function () {
      if (!this._helpEl) return;
      this._helpEl.classList.add("kommentare-hidden");
      if (this._helpBtn) this._helpBtn.focus();
    },

    /* ---- Theme ------------------------------------------------------- */
    _effectiveTheme: function () {
      if (this._theme === "light" || this._theme === "dark") return this._theme;
      return (global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)").matches)
        ? "dark" : "light";
    },
    _applyTheme: function (theme) {
      this._theme = theme;
      var cls = theme === "dark" ? "kommentare-dark" : (theme === "light" ? "kommentare-light" : null);
      this._scopeEls.forEach(function (elx) {
        if (!elx) return;
        elx.classList.remove("kommentare-dark", "kommentare-light");
        if (cls) elx.classList.add(cls);
      });
      this._updateThemeBtn();
    },
    _updateThemeBtn: function () {
      if (!this._themeBtn) return;
      var eff = this._effectiveTheme();
      this._themeBtn.textContent = eff === "dark" ? "☀" : "☾";
      this._themeBtn.setAttribute("aria-label", this.texte.themeAria);
      this._themeBtn.title = this.texte.themeAria;
      this._themeBtn.setAttribute("aria-pressed", eff === "dark" ? "true" : "false");
    },
    setTheme: function (theme) {
      this._applyTheme(theme);
      if (this.onThemeChange) this._rufe(this.onThemeChange, theme);
      return this;
    },

    /* ---- Textoffsets im Container ----------------------------------- */
    _textNodes: function (root) {
      var out = [];
      var exclude = this.exclude;
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          var p = node.parentNode;
          if (!p) return NodeFilter.FILTER_REJECT;
          var tag = p.nodeName;
          // Skript-/Stil-Text und werkzeugeigene UI ignorieren (wichtig, wenn
          // der Container die ganze Seite/<body> umfasst).
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE") {
            return NodeFilter.FILTER_REJECT;
          }
          if (p.closest && p.closest("[data-kommentare-ui]")) return NodeFilter.FILTER_REJECT;
          if (exclude && p.closest && p.closest(exclude)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      var n; while ((n = w.nextNode())) out.push(n);
      return out;
    },
    // Zeichenposition eines Auswahl-Grenzpunktes im Volltext des Containers.
    // Der Grenzpunkt kann auch ein ELEMENT-Knoten sein (Dreifachklick, Auswahl
    // über mehrere Absätze) — dann per Dokumentreihenfolge einordnen, statt
    // (wie früher) auf die Gesamtlänge zu verfallen.
    // nodes: optional schon gesammelte Textknoten — eine Auswahl braucht
    // Anfang, Ende und Volltext; vorher lief das dreimal über den ganzen Baum.
    _globalOffset: function (node, off, nodes) {
      nodes = nodes || this._textNodes(this.container);
      var i, sum = 0;
      // Schnellpfad: Grenzpunkt liegt in einem gezählten Textknoten
      if (node.nodeType === 3) {
        for (i = 0; i < nodes.length; i++) {
          if (nodes[i] === node) return sum + off;
          sum += nodes[i].nodeValue.length;
        }
      }
      // Allgemeiner Fall: Grenzpunkt mit jedem Textknoten vergleichen
      var bp = document.createRange();
      try { bp.setStart(node, off); bp.collapse(true); }
      catch (_) { return 0; }
      sum = 0;
      for (i = 0; i < nodes.length; i++) {
        var t = nodes[i], len = t.nodeValue.length;
        var r = document.createRange();
        r.selectNodeContents(t);
        // Grenzpunkt vor (oder am) Anfang dieses Knotens -> Position erreicht
        if (bp.compareBoundaryPoints(Range.START_TO_START, r) <= 0) return sum;
        // Grenzpunkt hinter (oder am) Ende -> Knoten vollständig davor
        if (bp.compareBoundaryPoints(Range.END_TO_START, r) >= 0) { sum += len; continue; }
        // Grenzpunkt liegt innerhalb dieses Knotens
        return sum + Math.min(off, len);
      }
      return sum;
    },
    _plainText: function (nodes) {
      return (nodes || this._textNodes(this.container)).map(function (t) { return t.nodeValue; }).join("");
    },

    /* ---- Bereich [start,end) mit <mark> umschließen (knotenübergreifend) */
    // Textknoten mit ihren kumulierten Start-/Endpositionen im Volltext.
    _knotenMitOffsets: function () {
      var nodes = this._textNodes(this.container), out = [], pos = 0, i;
      for (i = 0; i < nodes.length; i++) {
        var len = nodes[i].nodeValue.length;
        out.push({ node: nodes[i], start: pos, end: pos + len });
        pos += len;
      }
      return out;
    },
    _wrapRange: function (start, end, id, vorab, vorlaeufig) {
      var anno = this.annos.get(id);
      var label = anno
        ? (this.texte.markierungAria + " " + this.texte.von + " " +
           (anno.author || this.texte.platzhalterName) + ": „" + zitatAnzeige(anno.quote) + "“")
        : this.texte.markierungAria;

      // Optional vorberechnete Knotenliste (siehe _relayout) — spart bei
      // vielen Annotationen den wiederholten Baumdurchlauf.
      var liste = vorab || this._knotenMitOffsets();
      var hits = [], i;
      for (i = 0; i < liste.length; i++) {
        var k = liste[i];
        if (k.start >= end) break;        // alles Weitere liegt dahinter
        if (k.end <= start) continue;     // liegt noch davor
        if (leerraumZwischenBloecken(k.node)) continue;
        hits.push({ node: k.node, from: Math.max(start, k.start) - k.start,
                    to: Math.min(end, k.end) - k.start });
      }
      // rückwärts, damit Split-Operationen frühere Knoten nicht verschieben
      for (var j = hits.length - 1; j >= 0; j--) {
        var h = hits[j];
        if (h.to <= h.from) continue;     // leere Markierung wäre ein leerer Tab-Halt
        var range = document.createRange();
        range.setStart(h.node, h.from);
        range.setEnd(h.node, h.to);
        var m;
        if (vorlaeufig) {
          // Nur Anzeige, solange das Feld offen ist: kein Tab-Halt, keine
          // Rolle, nicht als Kommentar zählbar (eigene Klasse).
          m = el("mark", "kommentare-vorlaeufig");
          m.setAttribute("data-kommentare-instanz", this._instanzId);
        } else {
          m = el("mark", "kommentare-mark");
          m.setAttribute("data-kommentare-instanz", this._instanzId);
          m.dataset.annoId = id;
          m.setAttribute("role", "button");
          m.setAttribute("tabindex", "0");
          m.setAttribute("aria-label", label);
        }
        // Range liegt innerhalb eines einzelnen Textknotens -> surroundContents ist
        // sicher; overlappende Annotationen ergeben verschachtelte <mark>. Zur
        // Sicherheit dennoch abgefangen.
        try {
          range.surroundContents(m);
        } catch (_) { /* Bereich nicht umschließbar – überspringen */ }
      }
    },

    // ALLE Markierungs-Teile einer Annotation. Eine Auswahl über mehrere
    // Knoten (z. B. über ein <b> oder eine Absatzgrenze hinweg) erzeugt
    // mehrere <mark>-Elemente mit derselben id — wer nur das erste anfasst,
    // lässt den Rest verwaist zurück.
    _marksOf: function (id) {
      return this.container.querySelectorAll(
        this._markSel + '[data-anno-id="' + cssEscape(id) + '"]');
    },
    // <mark>-Elemente auflösen, Inhalt an Ort und Stelle lassen.
    // normalize() NUR auf den betroffenen Elternknoten — dokumentweit würde
    // es fremd verwaltetes DOM (Block-Editor/React) unter den Füßen
    // wegziehen, wenn der Container die ganze Seite umfasst.
    _auspacken: function (marks) {
      var eltern = [];
      Array.prototype.forEach.call(marks, function (m) {
        var p = m.parentNode;
        if (!p) return;
        while (m.firstChild) p.insertBefore(m.firstChild, m);
        p.removeChild(m);
        if (eltern.indexOf(p) === -1) eltern.push(p);
      });
      eltern.forEach(function (p) { if (p.isConnected !== false) p.normalize(); });
    },
    _unwrapMarks: function () {
      this._auspacken(this.container.querySelectorAll(this._markSel));
    },
    _vorlaeufigWeg: function () {
      this._auspacken(this.container.querySelectorAll(
        'mark.kommentare-vorlaeufig[data-kommentare-instanz="' + this._instanzId + '"]'));
    },

    // Beste Verankerung finden: exakte Position, sonst per Wortlaut mit
    // prefix/suffix-Disambiguierung bei mehrfachem Vorkommen.
    _findAnchor: function (full, a) {
      if (a.quote && full.slice(a.pos.start, a.pos.end) === a.quote) {
        return { start: a.pos.start, end: a.pos.end };
      }
      if (!a.quote) return null;
      var occ = [], idx = full.indexOf(a.quote);
      while (idx !== -1) { occ.push(idx); idx = full.indexOf(a.quote, idx + 1); }
      if (!occ.length) return null;
      if (occ.length === 1) return { start: occ[0], end: occ[0] + a.quote.length };

      var pre = a.prefix || "", suf = a.suffix || "";
      var best = null, bestScore = -Infinity;
      for (var k = 0; k < occ.length; k++) {
        var s = occ[k], e = s + a.quote.length;
        var gotPre = full.slice(Math.max(0, s - pre.length), s);
        var gotSuf = full.slice(e, e + suf.length);
        var score = commonSuffixLen(gotPre, pre) + commonPrefixLen(gotSuf, suf);
        // Gleichstand: Nähe zur ursprünglichen Position bevorzugen
        var prox = -Math.abs(s - (a.pos ? a.pos.start : 0)) / 1e9;
        var total = score + prox;
        if (total > bestScore) { bestScore = total; best = { start: s, end: e }; }
      }
      return best;
    },

    // Alle Markierungen neu aufbauen (nach Import).
    //
    // Der Baumdurchlauf ist der teure Teil: einmal pro Annotation gerechnet
    // wird das Einlesen quadratisch (gemessen: 1500 Absätze × 100 Kommentare
    // ≈ 1 s Blockade). Deshalb EINMAL vorberechnen und die Liste durchreichen.
    //
    // Das ist nur zulässig, solange sich die Annotationen nicht überlappen:
    // Umschließen spaltet Textknoten, was Einträge NACH der Fundstelle
    // ungültig macht. Wir arbeiten deshalb von hinten nach vorne — bereits
    // verarbeitete (spätere) Knoten fassen wir nie wieder an. Bei echten
    // Überlappungen (verschachtelte <mark>) fällt die Berechnung pro
    // Annotation zurück, weil dort dieselbe Stelle mehrfach angefasst wird.
    _relayout: function () {
      this._unwrapMarks();
      var full = this._plainText();
      var anker = [];
      this.annos.forEach(function (a) {
        var anchor = this._findAnchor(full, a);
        if (!anchor) return;
        a.pos = { start: anchor.start, end: anchor.end };
        anker.push({ id: a.id, start: anchor.start, end: anchor.end });
      }, this);
      if (!anker.length) return;

      // absteigend nach Startposition: von hinten nach vorne umschließen
      anker.sort(function (x, y) { return y.start - x.start; });
      var ueberlappt = false, i;
      for (i = 1; i < anker.length; i++) {
        if (anker[i].end > anker[i - 1].start) { ueberlappt = true; break; }
      }
      var vorab = ueberlappt ? null : this._knotenMitOffsets();
      for (i = 0; i < anker.length; i++) {
        this._wrapRange(anker[i].start, anker[i].end, anker[i].id, vorab);
      }
    },

    /* ---- Auswahl -> Kommentar --------------------------------------- */
    // Liegt der Knoten in werkzeugeigener UI oder einem ausgeschlossenen Bereich?
    _inToolUi: function (node) {
      var e = node && (node.nodeType === 1 ? node : node.parentNode);
      if (!e || !e.closest) return false;
      if (e.closest("[data-kommentare-ui]")) return true;
      return !!(this.exclude && e.closest(this.exclude));
    },
    // Text in Eingabefeldern/Editoren markiert man zum Bearbeiten, nicht zum
    // Kommentieren — sonst poppt das Kommentarfeld beim Schreiben auf (z. B. im
    // WordPress-Editor). Solche Bereiche lassen sich weiter als Element oder
    // per Punkt kommentieren.
    _inEditable: function (node) {
      var e = node && (node.nodeType === 1 ? node : node.parentNode);
      if (!e || !e.closest) return false;
      return !!e.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]');
    },
    // Die aktuelle Auswahl als Textstelle lesen — oder null, wenn sie nicht
    // kommentierbar ist. Ändert nichts.
    _auswahlLesen: function () {
      if (this.readOnly || this._mode) return null;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
      var r = sel.getRangeAt(0);
      var c = this.container;
      if (!c.contains(r.commonAncestorContainer)) {
        // Über den Rand hinausgezogen: auf den Container zuschneiden statt
        // verwerfen. Beginnt und endet die Auswahl draußen, ist sie nicht
        // gemeint.
        var startDrin = c.contains(r.startContainer), endeDrin = c.contains(r.endContainer);
        if (!startDrin && !endeDrin) return null;
        r = r.cloneRange();
        if (!startDrin) r.setStart(c, 0);
        if (!endeDrin) r.setEnd(c, c.childNodes.length);
      }
      // Liegt die Auswahl ganz in einem anderen, eingebetteten Container mit
      // eigener Instanz, ist das deren Sache — sonst öffneten beide ein Feld.
      var anc = r.commonAncestorContainer;
      anc = anc.nodeType === 1 ? anc : anc.parentNode;
      var besitzer = anc && anc.closest && anc.closest("[data-kommentare-aktiv]");
      if (besitzer && besitzer !== c) return null;
      // Auswahl, die in der Werkzeug-UI beginnt/endet (z. B. Notiz-Panel bei
      // container=body), würde stille Offset-Fehler erzeugen -> abbrechen.
      if (this._inToolUi(r.startContainer) || this._inToolUi(r.endContainer)) return null;
      // Auswahl in Eingabefeldern/Editoren gehört dem Bearbeiten, nicht uns.
      if (this._inEditable(r.startContainer) || this._inEditable(r.endContainer)) return null;
      var knoten = this._textNodes(c);
      var start = this._globalOffset(r.startContainer, r.startOffset, knoten);
      var end = this._globalOffset(r.endContainer, r.endOffset, knoten);
      if (start > end) { var tmp = start; start = end; end = tmp; }
      var full = this._plainText(knoten);
      var raw = full.slice(start, end);
      var quote = raw.trim();
      if (!quote) return null;
      // Trim-Korrektur der Offsets
      var lead = raw.length - raw.trimStart().length;
      start += lead; end = start + quote.length;
      return {
        start: start, end: end, quote: quote,
        prefix: full.slice(Math.max(0, start - 32), start),
        suffix: full.slice(end, end + 32),
        rect: r.getBoundingClientRect()
      };
    },
    _auswahlUebernehmen: function (a) {
      if (this._entwurfSchuetzen()) return;
      this._editing = null;
      this.pendingEl = null;     // sonst speicherte „Speichern" einen
      this.pendingPoint = null;  // vorher gewählten Element-Kommentar
      this._hideHover();
      this._vorlaeufigWeg();
      this.pending = { start: a.start, end: a.end, quote: a.quote, prefix: a.prefix, suffix: a.suffix };
      var sel = window.getSelection();
      if (sel) sel.removeAllRanges();
      this._auswahlKnopfWeg();
      // Die Stelle bleibt sichtbar, solange man schreibt.
      this._wrapRange(a.start, a.end, "", null, true);
      this._openCompose(a.rect);
    },
    _handleSelection: function () {
      var a = this._auswahlLesen();
      if (a) this._auswahlUebernehmen(a);
    },
    // Telefon: Knopf „Kommentieren" unter die fertige Auswahl setzen. Unter,
    // nicht über — darüber legen iOS und Android ihr eigenes Menü.
    _auswahlKnopfPruefen: function () {
      var k = this._auswahlEl;
      if (!k) return;
      var a = this._auswahlLesen();
      // Ohne Auswahl ausblenden, die gemerkte aber behalten: Das Antippen
      // des Knopfes selbst hebt die Auswahl auf, kurz bevor der Klick kommt.
      if (!a) { k.classList.add("kommentare-hidden"); return; }
      this._touchAuswahl = a;
      k.classList.remove("kommentare-hidden");
      var vw = document.documentElement.clientWidth;
      var vh = document.documentElement.clientHeight;
      var kw = k.offsetWidth, kh = k.offsetHeight;
      var x = Math.min(Math.max(8, a.rect.left), vw - kw - 8);
      var y = a.rect.bottom + 12;
      if (y + kh > vh - 8) y = Math.max(8, a.rect.top - kh - 12);
      k.style.left = Math.max(8, x) + "px";
      k.style.top = y + "px";
    },
    _auswahlKnopfWeg: function () {
      if (this._auswahlEl) this._auswahlEl.classList.add("kommentare-hidden");
      this._touchAuswahl = null;
    },
    // Wie die Notiz ihre Stelle zitiert — auch im Eingabefeld verwendet.
    _zitatVon: function (a) {
      var T = this.texte;
      if (a.kind === "element") {
        return "⬚ " + (a.tag || T.elementLabel) + (a.fingerprint ? ": „" + a.fingerprint + "“" : "");
      }
      if (a.kind === "point") return "◆ " + T.punktLabel + (a.tag ? " · " + a.tag : "");
      return "„" + zitatAnzeige(a.quote) + "“";
    },

    _openCompose: function (rect) {
      var c = this._composeEl;
      var bearbeitet = this._editing && this.annos.get(this._editing);
      var stelle = bearbeitet ? bearbeitet
        : this.pending ? { kind: "text", quote: this.pending.quote }
        : this.pendingEl ? { kind: "element", tag: this.pendingEl.tag, fingerprint: this.pendingEl.fingerprint }
        : this.pendingPoint ? { kind: "point", tag: this.pendingPoint.tag }
        : null;
      // Zitat VOR dem Vermessen setzen: es ändert die Höhe des Feldes.
      if (this._composeZitat) {
        this._composeZitat.textContent = stelle ? this._zitatVon(stelle) : "";
        this._composeZitat.classList.toggle("kommentare-hidden", !stelle);
      }
      c.classList.remove("kommentare-hidden");
      var cw = c.offsetWidth, ch = c.offsetHeight;
      var vw = document.documentElement.clientWidth;
      var vh = document.documentElement.clientHeight;
      // position:fixed -> Viewport-Koordinaten (KEINE scrollX/scrollY-Offsets)
      var x = rect.left, y = rect.bottom + 6;
      x = Math.min(x, vw - cw - 8);
      if (y + ch > vh) y = rect.top - ch - 6;
      c.style.left = Math.max(8, x) + "px";
      c.style.top = Math.max(8, y) + "px";
      var current = bearbeitet ? bearbeitet.body : "";
      this._composeText.value = current;
      this._composeStart = current;
      this._escBereit = 0;
      this._saveBtnPruefen();
      this._composeText.focus();
    },
    // Ein Entwurf ist offen, wenn das Feld sichtbar ist und Text enthält, der
    // vom Ausgangsstand abweicht (beim Bearbeiten: vom alten Kommentar).
    _hatEntwurf: function () {
      if (!this._composeEl || this._composeEl.classList.contains("kommentare-hidden")) return false;
      var v = this._composeText.value;
      return v.trim() !== "" && v !== this._composeStart;
    },
    // Vorher wischte eine neue Auswahl den getippten Text kommentarlos weg.
    _entwurfSchuetzen: function () {
      if (!this._hatEntwurf()) return false;
      this._melde(this.texte.meldungEntwurf);
      try { this._composeText.focus(); } catch (_) {}
      return true;
    },
    // Leer speichern schloss das Feld bisher still — und beim Bearbeiten blieb
    // dabei unbemerkt der alte Text stehen. Jetzt ist der Knopf gesperrt.
    _saveBtnPruefen: function () {
      if (this._saveBtn) this._saveBtn.disabled = !this._composeText.value.trim();
    },
    _closeCompose: function (fokusAuf) {
      // Der Fokus darf nicht im ausgeblendeten Popover zurückbleiben — sonst
      // beginnt die Tastaturbedienung danach im Nichts.
      if (this._composeEl.contains(document.activeElement)) {
        try { document.activeElement.blur(); } catch (_) {}
      }
      this._composeEl.classList.add("kommentare-hidden");
      this.pending = null;
      this.pendingEl = null;
      this.pendingPoint = null;
      this._editing = null;
      this._vorlaeufigWeg();
      if (!this._mode) this._hideHover();
      if (fokusAuf) this._fokusAufAnno(fokusAuf);
    },
    // Nach dem Speichern dorthin springen, worum es ging: erst die Markierung,
    // sonst die Notiz.
    _fokusAufAnno: function (id) {
      var teile = this._marksOf(id);
      var ziel = teile.length ? teile[0]
        : this._marginEl.querySelector('.kommentare-note[data-anno-id="' + cssEscape(id) + '"]');
      if (ziel && ziel.focus) { try { ziel.focus(); } catch (_) {} }
    },

    _saveComment: function () {
      var val = this._composeText.value.trim();
      if (!val) { this._saveBtnPruefen(); return; }

      // Bearbeiten einer bestehenden Annotation
      if (this._editing) {
        var a = this.annos.get(this._editing);
        if (!val || !a) { this._closeCompose(); return; }
        a.body = val;
        // Mit Zeitstempel: Beim Zusammenführen gewinnt so die neuere Fassung.
        a.modified = new Date().toISOString();
        this._closeCompose(a.id);
        this._melde(this.texte.meldungGeaendert);
        this._render();
        this._rufe(this.onUpdate, toW3C(a));
        this._webhookAuto(a, this.texte.aktionGeaendert);
        this._emitChange();
        return;
      }

      // Neuer Element-Kommentar
      if (this.pendingEl) {
        if (!val) { this._closeCompose(); return; }
        var pe = this.pendingEl;
        var eid = newId();
        var eanno = {
          id: eid, kind: "element", css: pe.css, tag: pe.tag, fingerprint: pe.fingerprint,
          body: val, author: this.autor, authorId: this._autorId, created: new Date().toISOString()
        };
        this.annos.set(eid, eanno);
        this._closeCompose(eid);
        this._melde(this.texte.meldungGespeichert);
        this._render();
        this._rufe(this.onCreate, toW3C(eanno));
        this._webhookAuto(eanno);
        this._emitChange();
        return;
      }

      // Neuer Punkt-Kommentar
      if (this.pendingPoint) {
        if (!val) { this._closeCompose(); return; }
        var pp = this.pendingPoint;
        var pid = newId();
        var panno = {
          id: pid, kind: "point", css: pp.css, tag: pp.tag, fingerprint: pp.fingerprint,
          rx: pp.rx, ry: pp.ry, body: val, author: this.autor, authorId: this._autorId,
          created: new Date().toISOString()
        };
        this.annos.set(pid, panno);
        this._closeCompose(pid);
        this._melde(this.texte.meldungGespeichert);
        this._render();
        this._rufe(this.onCreate, toW3C(panno));
        this._webhookAuto(panno);
        this._emitChange();
        return;
      }

      // Neue Text-Annotation
      if (!val || !this.pending) { this._closeCompose(); return; }
      var p = this.pending;
      var id = newId();
      var anno = {
        id: id, kind: "text", quote: p.quote, prefix: p.prefix, suffix: p.suffix,
        pos: { start: p.start, end: p.end }, body: val, author: this.autor,
        authorId: this._autorId, created: new Date().toISOString()
      };
      this.annos.set(id, anno);
      this._vorlaeufigWeg();   // vorläufige Anzeige weg, echte Markierung her
      this._wrapRange(p.start, p.end, id);
      this._closeCompose(id);
      this._melde(this.texte.meldungGespeichert);
      this._render();
      this._rufe(this.onCreate, toW3C(anno));
      this._webhookAuto(anno);
      this._emitChange();
    },

    _startEdit: function (id) {
      if (this.readOnly || !this._istMeins(this.annos.get(id))) return;
      if (this._editing !== id && this._entwurfSchuetzen()) return;
      this.pending = null;
      this.pendingEl = null;
      this.pendingPoint = null;
      this._editing = id;
      var a = this.annos.get(id);
      var target = a && (a.kind === "element" || a.kind === "point")
        ? this._resolveElement(a)
        : this.container.querySelector(this._markSel + '[data-anno-id="' + cssEscape(id) + '"]');
      var rect = target ? target.getBoundingClientRect() : { left: 40, right: 40, top: 80, bottom: 80 };
      this._openCompose(rect);
    },

    /* ---- Randspalte ------------------------------------------------- */
    _render: function () {
      var self = this, T = this.texte;
      var notes = this._notesEl;
      notes.innerHTML = "";
      // nach visueller Position (oben->unten) sortieren; mischt alle Anno-Arten
      var list = this._sortByTop(Array.from(this.annos.values()));
      this._emptyEl.classList.toggle("kommentare-hidden", list.length > 0);

      list.forEach(function (a) {
        var note = el("div", "kommentare-note");
        note.dataset.annoId = a.id;
        note.setAttribute("role", "listitem");
        note.setAttribute("tabindex", "0");
        // Ohne Namen kündigt eine Vorlesehilfe nur „Listenelement" an, obwohl
        // die Notiz anklickbar ist und zur Markierung springt.
        note.setAttribute("aria-label",
          (a.author || T.platzhalterName) + ": " +
          String(a.body || "").slice(0, 80) + " — " + T.notizSpringt);
        var mine = self._istMeins(a);
        var quoteEl = el("blockquote");
        if (a.kind === "element") note.classList.add("kommentare-note-element");
        else if (a.kind === "point") note.classList.add("kommentare-note-point");
        quoteEl.textContent = self._zitatVon(a);
        var bodyEl = el("div", "kommentare-note-body");
        bodyEl.textContent = a.body;
        // Findet sich die Stelle nicht mehr (Text geändert, Element weg),
        // sagt die Notiz das — vorher hing sie ohne Hinweis im Leeren, und ein
        // Klick darauf tat scheinbar nichts.
        var gefunden = a.kind === "element" || a.kind === "point"
          ? !!self._resolveElement(a)
          : self._marksOf(a.id).length > 0;
        var hinweisEl = null;
        if (!gefunden) {
          note.classList.add("kommentare-note-verwaist");
          hinweisEl = el("p", "kommentare-note-hinweis");
          hinweisEl.textContent = T.stelleFehlt;
          note.setAttribute("aria-label", note.getAttribute("aria-label") + " — " + T.stelleFehlt);
        }
        var metaEl = el("div", "kommentare-note-meta");
        var nameEl = el("span");
        nameEl.textContent = a.author || T.platzhalterName;
        metaEl.appendChild(nameEl);
        if (mine && !self.readOnly) {
          var btnWrap = el("span", "kommentare-note-actions");
          // Jede Notiz hat diese beiden Knöpfe. Ohne Zusatz hört man in der
          // Knopfliste nur zehnmal „löschen“. Der Name beginnt mit dem
          // sichtbaren Wort (WCAG 2.5.3), danach der Anfang des Kommentars.
          var auszug = zitatAnzeige(a.body);
          if (auszug.length > 40) auszug = auszug.slice(0, 40) + "…";
          var editBtn = el("button", "kommentare-btn");
          editBtn.type = "button";
          editBtn.textContent = T.bearbeiten;
          editBtn.setAttribute("aria-label", T.bearbeiten + ": " + auszug);
          editBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            self._startEdit(a.id);
          });
          var delBtn = el("button", "kommentare-btn");
          delBtn.type = "button";
          delBtn.textContent = T.loeschen;
          delBtn.setAttribute("aria-label", T.loeschen + ": " + auszug);
          delBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            self._removeAnno(a.id);
          });
          btnWrap.appendChild(editBtn);
          btnWrap.appendChild(delBtn);
          metaEl.appendChild(btnWrap);
        }
        note.appendChild(quoteEl);
        if (hinweisEl) note.appendChild(hinweisEl);
        note.appendChild(bodyEl);
        note.appendChild(metaEl);
        note.addEventListener("click", function () { self._focusAnno(a.id); });
        note.addEventListener("keydown", function (e) {
          // Nur die Notiz selbst — Enter/Leertaste auf „bearbeiten"/„löschen"
          // steigen hierher auf; ein preventDefault() würde deren Klick
          // verschlucken und die Knöpfe per Tastatur lahmlegen.
          if (e.target !== note) return;
          if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
            e.preventDefault(); self._focusAnno(a.id);
          }
        });
        notes.appendChild(note);
      });

      var n = this.annos.size;
      this._countEl.textContent = n + (n === 1 ? T.einKommentar : T.mehrereKommentare);
      this._filterAnwenden();
      var mineCount = list.filter(function (a) { return self._istMeins(a); }).length;
      // Downloads eigener Kommentare nur bei vorhandenen eigenen Kommentaren
      var noneMine = mineCount === 0;
      this._exportBtn.disabled = noneMine;
      if (this._mdBtn) this._mdBtn.disabled = noneMine;
      if (this._emailBtn) this._emailBtn.disabled = noneMine;

      this._renderOverlays();
    },

    // Filter der Randspalte anwenden; der Kopf zählt mit („Notizen (3/12)“).
    _filterAnwenden: function () {
      var self = this, T = this.texte, f = this._filterEl;
      if (!f) return;
      var n = this.annos.size;
      var zeigen = n >= FILTER_AB;
      f.classList.toggle("kommentare-hidden", !zeigen);
      if (!zeigen && f.value) f.value = "";
      var q = zitatAnzeige(f.value).toLowerCase(), sichtbar = 0;
      this._notesEl.querySelectorAll(".kommentare-note[data-anno-id]").forEach(function (note) {
        var a = self.annos.get(note.dataset.annoId);
        var text = a ? (self._zitatVon(a) + " " + a.body + " " + (a.author || "")).toLowerCase() : "";
        var passt = !q || text.indexOf(q) !== -1;
        note.classList.toggle("kommentare-hidden", !passt);
        if (passt) sichtbar++;
      });
      this._marginHeadEl.textContent = T.notizenKopf +
        (n ? " (" + (q ? sichtbar + "/" : "") + n + ")" : "");
    },

    _focusAnno: function (id) {
      var sel = cssEscape(id);
      this.container.querySelectorAll(this._markSel + ".is-active")
        .forEach(function (e) { e.classList.remove("is-active"); });
      this._marginEl.querySelectorAll(".kommentare-note.is-active")
        .forEach(function (e) { e.classList.remove("is-active"); });
      if (this._overlayEl) this._overlayEl.querySelectorAll(".kommentare-el-mark.is-active,.kommentare-point-mark.is-active")
        .forEach(function (e) { e.classList.remove("is-active"); });

      // alle Teile der Markierung hervorheben, zum ersten scrollen
      var teile = this._marksOf(id);
      var note = this._marginEl.querySelector('.kommentare-note[data-anno-id="' + sel + '"]');
      var a = this.annos.get(id);
      teile.forEach(function (t) { t.classList.add("is-active"); });
      if (teile.length) teile[0].scrollIntoView({ block: "center" });
      if (a && (a.kind === "element" || a.kind === "point")) {
        var box = this._overlayEl && this._overlayEl.querySelector('[data-anno-id="' + sel + '"]');
        var elx = this._resolveElement(a);
        if (elx) elx.scrollIntoView({ block: "center" });
        this._positionOverlays();
        if (box) box.classList.add("is-active");
      }
      if (note) note.classList.add("is-active");
    },

    _removeAnno: function (id) {
      var weg = this.annos.get(id); // vor dem Löschen merken (für die Meldung)
      // Wird gerade genau diese Notiz bearbeitet, muss das Popover mit weg —
      // sonst tippt man in ein Feld, dessen Notiz es nicht mehr gibt, und der
      // Text verschwindet beim Speichern kommentarlos.
      if (this._editing === id) this._closeCompose();
      // Platz der Notiz merken: Dort erscheint gleich „rückgängig“.
      var alteNotiz = this._notesEl.querySelector('.kommentare-note[data-anno-id="' + cssEscape(id) + '"]');
      var platz = alteNotiz ? Array.prototype.indexOf.call(this._notesEl.children, alteNotiz) : -1;
      this.annos.delete(id);
      // jedes Teilstück auflösen — sonst bleiben sichtbare Markierungen ohne
      // zugehörige Notiz stehen
      this._auspacken(this._marksOf(id));
      this._render();
      if (weg) {
        this._melde(this.texte.meldungGeloescht);
        this._rueckgaengigAnbieten(weg, platz);
      }
      this._rufe(this.onDelete, id);
      this._webhookAuto(weg, this.texte.aktionGeloescht);
      this._emitChange();
    },

    // Löschen war endgültig, und der Fokus fiel danach auf <body>. Jetzt
    // steht an der Stelle der Notiz eine Zeile „Kommentar gelöscht —
    // rückgängig“, und der Fokus liegt auf diesem Knopf.
    _rueckgaengigAnbieten: function (a, platz) {
      var self = this, T = this.texte;
      var zeile = el("div", "kommentare-note kommentare-note-geloescht");
      zeile.setAttribute("role", "listitem");
      var text = el("span");
      text.textContent = T.meldungGeloescht;
      var knopf = el("button", "kommentare-btn");
      knopf.type = "button";
      knopf.textContent = T.rueckgaengig;
      var auszug = zitatAnzeige(a.body);
      if (auszug.length > 40) auszug = auszug.slice(0, 40) + "…";
      knopf.setAttribute("aria-label", T.rueckgaengig + ": " + auszug);
      knopf.addEventListener("click", function (e) {
        e.stopPropagation();
        self._wiederherstellen(a);
      });
      zeile.appendChild(text);
      zeile.appendChild(knopf);
      var vor = platz >= 0 ? this._notesEl.children[platz] : null;
      this._notesEl.insertBefore(zeile, vor || null);
      this._emptyEl.classList.add("kommentare-hidden");
      try { knopf.focus(); } catch (_) {}
      // Nach 10 s verschwindet die Zeile — aber nie unter dem Fokus weg,
      // sonst landete er wieder auf <body>.
      var aufraeumen = function () {
        if (!zeile.parentNode) return;
        if (zeile.contains(document.activeElement)) {
          zeile.addEventListener("focusout", function nachher() {
            zeile.removeEventListener("focusout", nachher);
            global.setTimeout(aufraeumen, 0);
          });
          return;
        }
        zeile.parentNode.removeChild(zeile);
        if (self._emptyEl) self._emptyEl.classList.toggle("kommentare-hidden", self.annos.size > 0);
      };
      global.setTimeout(aufraeumen, 10000);
    },
    _wiederherstellen: function (a) {
      if (!a || this.annos.has(a.id)) return;
      this.annos.set(a.id, a);
      if (a.kind !== "element" && a.kind !== "point") {
        var anker = this._findAnchor(this._plainText(), a);
        if (anker) {
          a.pos = { start: anker.start, end: anker.end };
          this._wrapRange(anker.start, anker.end, a.id);
        }
      }
      this._render();
      this._melde(this.texte.meldungWiederhergestellt);
      var note = this._notesEl.querySelector('.kommentare-note[data-anno-id="' + cssEscape(a.id) + '"]');
      if (note) { try { note.focus(); } catch (_) {} }
      this._rufe(this.onCreate, toW3C(a));
      this._webhookAuto(a, this.texte.aktionWiederhergestellt);
      this._emitChange();
    },

    /* ---- Export / Import (W3C-nah) ---------------------------------- */
    _fileBase: function () {
      var safe = (this.autor || "kommentare").replace(/[^\w\-]+/g, "_").toLowerCase();
      return "kommentare_" + safe + "_" + new Date().toISOString().slice(0, 10);
    },
    _saveBlob: function (filename, text, mime) {
      var blob = new Blob([text], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = el("a");
      a.href = url;
      a.download = filename;
      // Anker muss fuer manche Browser (aelteres Firefox) im Dokument haengen
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this._melde(this.texte.meldungHeruntergeladen);
    },
    _downloadJSON: function () {
      this._saveBlob(this._fileBase() + ".json", this.export(), "application/json");
    },
    _downloadMarkdown: function () {
      this._saveBlob(this._fileBase() + ".md", this.exportMarkdown(), "text/markdown;charset=utf-8");
    },
    // „Screenshot“ der Seite mit Notizen: Systemdruck -> „Als PDF speichern“.
    // Der Druck-Stil (@media print) blendet Bedienelemente aus.
    _print: function () {
      if (global.print) global.print();
    },
    _mailtoHref: function () {
      var T = this.texte;
      var subject = (this.emailSubject || T.emailBetreff);
      var title = (global.document && document.title) || "";
      if (title) subject += " – " + title;
      var src = exportUrl();
      var intro = T.emailIntro + (src ? " (" + src + ")" : "") + ".\n\n";
      var md = this.exportMarkdown();
      var body = (intro + md).length <= 1500 ? intro + md : intro + T.emailAnhangHinweis;
      return "mailto:" + this.email +
        "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(body);
    },
    // Lädt die Datei herunter (zum Anhängen) und öffnet einen E-Mail-Entwurf.
    // Ein echter Datei-Anhang ist per mailto nicht möglich (RFC 6068).
    _email: function () {
      if (!this.email) return;
      this._downloadJSON();
      if (global.location) global.location.href = this._mailtoHref();
    },

    /* ---- Meldestelle (webhook) --------------------------------------- */
    // Eine Annotation als flache Zeile — genau so, wie sie in einer Tabelle
    // (Google Sheet, Airtable, CSV) landen soll.
    _webhookEntry: function (a, aktion) {
      var T = this.texte;
      var art, stelle;
      if (a.kind === "element") {
        art = T.artElement;
        stelle = (a.tag || "") + (a.fingerprint ? ": " + a.fingerprint : "");
      } else if (a.kind === "point") {
        art = T.artPunkt;
        stelle = (a.tag || "") + " (" + Math.round((a.rx || 0) * 100) + "%, " +
                 Math.round((a.ry || 0) * 100) + "%)";
      } else {
        art = T.artText;
        stelle = a.quote || "";
      }
      var nav = global.navigator || {};
      var scr = global.screen || {};
      // Beim Löschen NICHT den vollen Wortlaut ein zweites Mal melden — die
      // Gegenstelle kennt ihn über die Kommentar-ID und soll die Zeile
      // räumen, nicht eine Kopie anlegen.
      var geloescht = aktion === T.aktionGeloescht;
      return {
        zeitpunkt:    new Date().toISOString(),
        erstellt:     a.created || "",
        seitenUrl:    sichereUrl(),
        seitenTitel:  (global.document && document.title) || "",
        autor:        a.author || "",
        art:          art,
        aktion:       aktion || T.aktionNeu,
        stelle:       geloescht ? "" : stelle,
        kommentar:    geloescht ? "" : (a.body || ""),
        kommentarId:  a.id,
        sitzung:      this._sitzung,
        userAgent:    nav.userAgent || "",
        sprache:      nav.language || "",
        bildschirm:   (scr.width || 0) + "×" + (scr.height || 0)
      };
    },
    // Eine Sendung verpacken (JSON-Text).
    _webhookPayload: function (entries) {
      var brief = {
        generator: "kommentar-tool",
        version: 1,
        gesendet: new Date().toISOString(),
        eintraege: entries
      };
      if (this.webhookToken) brief.token = this.webhookToken;
      return JSON.stringify(brief);
    },
    // Einträge so bündeln, dass jede Sendung unter der 64-KiB-Grenze bleibt,
    // die sowohl sendBeacon als auch fetch({keepalive:true}) setzen. Ein
    // einzelner überlanger Eintrag bleibt allein und geht ohne keepalive raus.
    _webhookBuendel: function (entries) {
      var buendel = [], aktuell = [], summe = 0, i, groesse;
      var huelle = byteLen(this._webhookPayload([])); // Grundgerüst der Sendung
      for (i = 0; i < entries.length; i++) {
        groesse = byteLen(JSON.stringify(entries[i])) + 1; // + Trennkomma
        if (aktuell.length && huelle + summe + groesse > WEBHOOK_MAX) {
          buendel.push(aktuell);
          aktuell = [];
          summe = 0;
        }
        aktuell.push(entries[i]);
        summe += groesse;
      }
      if (aktuell.length) buendel.push(aktuell);
      return buendel;
    },
    // Absenden ohne CORS-Vorabanfrage: 'text/plain' vermeidet den Preflight,
    // den ein Google-Apps-Script-Web-App nicht beantworten kann. Die Antwort
    // ist dadurch nicht lesbar — der Versand ist bewusst „abschicken und gut“.
    // Fehler, die der Browser DOCH meldet (z. B. Netz weg), landen am Knopf.
    _webhookSend: function (entries) {
      if (!this.webhook || !entries || !entries.length) return false;
      var self = this;
      var buendel = this._webhookBuendel(entries);
      // Das 64-KiB-Kontingent von sendBeacon/keepalive gilt für ALLE offenen
      // Anfragen zusammen — bei mehreren Bündeln scheiterten sonst alle bis
      // auf das erste. Dann lieber gewöhnliches fetch: kein Kontingent.
      var mitKeepalive = buendel.length === 1;
      var ok = true;
      buendel.forEach(function (teil) {
        if (!self._webhookPost(self._webhookPayload(teil), mitKeepalive)) ok = false;
      });
      return ok;
    },
    // erlaubeKeepalive: nur sinnvoll, wenn die Sendung einen Seitenwechsel
    // überleben soll (automatischer Einzelversand) — und nur unter 64 KiB.
    _webhookPost: function (payload, erlaubeKeepalive) {
      var self = this;
      var haltbar = !!erlaubeKeepalive && byteLen(payload) <= WEBHOOK_MAX;
      try {
        if (haltbar && global.navigator && global.navigator.sendBeacon) {
          var blob = new Blob([payload], { type: "text/plain;charset=UTF-8" });
          if (global.navigator.sendBeacon(this.webhook, blob)) return true;
          // Kontingent bereits ausgeschöpft -> ohne keepalive weiter,
          // sonst scheiterte auch der fetch-Versuch.
          haltbar = false;
        }
      } catch (_) { haltbar = false; }
      try {
        var opts = {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: payload
        };
        if (haltbar) opts.keepalive = true;
        global.fetch(this.webhook, opts)["catch"](function () {
          self._sendFeedback(self.texte.sendenFehler);
        });
        return true;
      } catch (_) { return false; }
    },
    // Automatischer Versand nach jeder eigenen Änderung (falls eingeschaltet).
    _webhookAuto: function (a, aktion) {
      if (!this.webhook || !this.webhookAuto || !a) return;
      this._webhookSend([this._webhookEntry(a, aktion)]);
    },
    // Kurze Rückmeldung am Knopf (eine Antwort vom Server gibt es nicht).
    _sendFeedback: function (text) {
      var btn = this._sendBtn;
      if (!btn) return;
      var self = this;
      if (this._sendTimer) global.clearTimeout(this._sendTimer);
      btn.textContent = text;
      this._melde(text);
      this._sendTimer = global.setTimeout(function () {
        btn.textContent = self.texte.sendenBtn;
        self._sendTimer = null;
      }, 2500);
    },

    /**
     * Kurze Rückmeldung in der Statuszeile — sichtbar für ein paar Sekunden
     * und über role=status für Vorlesehilfen. Gleicher Text zweimal
     * hintereinander wird erneut angesagt (erst leeren, dann setzen).
     */
    // dauer: Millisekunden bis zum Ausblenden (Standard 4,5 s); 0 = bleibt,
    // bis eine neue Meldung kommt oder _meldungWeg() sie nimmt (Hinweis im
    // Element-/Punkt-Modus).
    _melde: function (text, dauer) {
      var el = this._statusEl;
      if (!el || !text) return;
      var self = this;
      if (this._statusTimer) global.clearTimeout(this._statusTimer);
      this._statusTimer = null;
      this._statusBleibt = dauer === 0;
      var nr = this._meldungNr = (this._meldungNr || 0) + 1;
      el.textContent = "";
      global.setTimeout(function () {
        if (!self._statusEl || self._meldungNr !== nr) return;
        el.textContent = text;
        el.classList.add("is-sichtbar");
      }, 30);
      if (dauer === 0) return;
      var timer = this._statusTimer = global.setTimeout(function () {
        if (self._meldungNr !== nr) return;
        el.classList.remove("is-sichtbar");
        // Nach dem Ausblenden leeren, damit der Text nicht im virtuellen
        // Lesecursor hängen bleibt — es sei denn, inzwischen kam Neues.
        global.setTimeout(function () {
          if (self._meldungNr === nr) el.textContent = "";
        }, 250);
        if (self._statusTimer === timer) self._statusTimer = null;
      }, dauer || 4500);
    },
    _meldungWeg: function () {
      if (this._statusTimer) global.clearTimeout(this._statusTimer);
      this._statusTimer = null;
      this._statusBleibt = false;
      this._meldungNr = (this._meldungNr || 0) + 1;
      if (!this._statusEl) return;
      this._statusEl.classList.remove("is-sichtbar");
      this._statusEl.textContent = "";
    },

    _readFiles: function (e) {
      var self = this;
      var T = this.texte;
      var files = Array.prototype.slice.call(e.target.files);
      var neu = 0, vorhanden = 0, aktualisiert = 0, kaputt = [];
      var reads = files.map(function (file) {
        return file.text().then(function (text) {
          try {
            neu += self.import(text);
            vorhanden += self._letzterImportVorhanden || 0;
            aktualisiert += self._letzterImportAktualisiert || 0;
          } catch (_) { kaputt.push(file.name); }
        });
      });
      Promise.all(reads).then(function () {
        e.target.value = "";
        var teile = [];
        if (neu === 1) teile.push(T.meldungGeladenEins);
        else if (neu > 1) teile.push(T.meldungGeladenMehr.replace("{n}", neu));
        if (aktualisiert) teile.push(T.meldungAktualisiert.replace("{n}", aktualisiert));
        if ((neu || aktualisiert) && vorhanden) teile.push(T.meldungVorhanden.replace("{n}", vorhanden));
        if (!neu && !aktualisiert && vorhanden) teile.push(T.meldungNichtsNeu);
        if (!neu && !aktualisiert && !vorhanden && !kaputt.length) teile.push(T.meldungLeer);
        if (kaputt.length) teile.push(T.leseFehler + kaputt.join(", "));
        self._melde(teile.join(" · "));
      });
    },

    /* ---- Öffentliche API -------------------------------------------- */
    export: function () {
      var self = this;
      var mine = Array.from(this.annos.values()).filter(function (a) {
        return self._istMeins(a);
      });
      var doc = {
        generator: "kommentar-tool",
        source: exportUrl(),
        sourceTitle: (global.document && document.title) || "",
        author: this.autor,
        exported: new Date().toISOString(),
        annotations: mine.map(toW3C)
      };
      return JSON.stringify(doc, null, 2);
    },

    // Lesbare „Nur Notizen“-Fassung der eigenen Kommentare (Markdown) mit
    // Seiten-URL/-Titel und je Notiz Wortlaut, Kommentar, Autor:in und Datum.
    exportMarkdown: function () {
      var self = this, T = this.texte;
      // visuelle Reihenfolge; Element-/Punkt-Annos haben kein pos
      var mine = this._sortByTop(Array.from(this.annos.values())
        .filter(function (a) { return self._istMeins(a); }));
      var title = (global.document && document.title) || "";
      var out = [];
      out.push("# " + T.notizenKopf + (title ? " – " + title : ""));
      out.push("");
      if (global.location) out.push(T.quelleLabel + " " + exportUrl());
      out.push(T.autorLabel + " " + (this.autor || T.platzhalterName));
      out.push(T.exportiertLabel + " " + new Date().toISOString());
      out.push("");
      if (!mine.length) out.push("_" + T.keineNotizen + "_");
      mine.forEach(function (a, i) {
        out.push("## " + (i + 1) + ". " + self._zitatVon(a));
        out.push("");
        out.push(a.body);
        out.push("");
        out.push("— " + (a.author || T.platzhalterName) +
          (a.created ? ", " + a.created.slice(0, 10) : ""));
        out.push("");
      });
      return out.join("\n");
    },

    import: function (jsonOrArray) {
      var data = jsonOrArray;
      this._letzterImportVorhanden = 0;
      // Kaputtes JSON wirft weiterhin (die Aufrufer melden es der Nutzerin),
      // aber eine gültige Datei mit unerwartetem Inhalt darf nicht werfen.
      if (typeof data === "string") data = JSON.parse(data);
      if (!data || typeof data !== "object") return 0;
      // Eigene Export-Hülle, nackte Liste, einzelne Annotation oder eine
      // W3C AnnotationPage/-Collection (items bzw. first.items).
      var arr = Array.isArray(data) ? data
        : Array.isArray(data.annotations) ? data.annotations
        : Array.isArray(data.items) ? data.items
        : data.first && Array.isArray(data.first.items) ? data.first.items
        : data.type === "Annotation" ? [data]
        : [];
      var added = 0, vorhanden = 0, aktualisiert = 0;
      for (var i = 0; i < arr.length; i++) {
        var a = arr[i] && typeof arr[i] === "object" ? fromW3C(arr[i]) : null;
        if (!a || !a.id) continue;
        var alt = this.annos.get(a.id);
        if (!alt) {
          this.annos.set(a.id, a);
          added++;
        } else if (stand(a) > stand(alt) && a.body !== alt.body) {
          // Dieselbe Notiz in neuerer Fassung (bearbeitet): Text übernehmen.
          // Vorher blieb still die alte stehen.
          alt.body = a.body;
          alt.modified = a.modified;
          aktualisiert++;
        } else {
          vorhanden++;
        }
      }
      // Für die Rückmeldung beim Laden; der Rückgabewert bleibt die Zahl
      // der neuen Einträge (öffentliche API).
      this._letzterImportVorhanden = vorhanden;
      this._letzterImportAktualisiert = aktualisiert;
      this._relayout();
      this._render();
      if (added || aktualisiert) this._emitChange();
      return added;
    },

    // Alle eigenen Kommentare an die Meldestelle schicken. Netz für den
    // automatischen Versand: Doppelte fängt die Gegenstelle über die
    // Kommentar-ID ab (siehe Apps-Script-Beispiel in der Dokumentation).
    send: function () {
      var self = this, T = this.texte;
      if (!this.webhook) return 0;
      var mine = this._sortByTop(Array.from(this.annos.values())
        .filter(function (a) { return self._istMeins(a); }));
      if (!mine.length) { this._sendFeedback(T.sendenLeer); return 0; }
      var ok = this._webhookSend(mine.map(function (a) {
        return self._webhookEntry(a, T.aktionNeu);
      }));
      this._sendFeedback(ok ? T.sendenOk + " (" + mine.length + ")" : T.sendenFehler);
      return ok ? mine.length : 0;
    },

    getAnnotations: function () {
      return Array.from(this.annos.values()).map(toW3C);
    },

    destroy: function () {
      // Ereignisse lösen
      this.container.removeEventListener("mouseup", this._onMouseUp);
      this.container.removeEventListener("mousedown", this._onMouseDown);
      this.container.removeEventListener("touchstart", this._onTouchStart);
      this.container.removeEventListener("touchend", this._onTouchEnd);
      document.removeEventListener("mouseup", this._onDocMouseUp);
      document.removeEventListener("keyup", this._onKeyUp);
      document.removeEventListener("selectionchange", this._onSelChange);
      if (this._selTimer) { global.clearTimeout(this._selTimer); this._selTimer = null; }
      this.container.removeEventListener("click", this._onContainerClick);
      this.container.removeEventListener("keydown", this._onContainerKey);
      if (this._onDocClick) document.removeEventListener("click", this._onDocClick);
      // Element-Kommentare: Listener/Beobachter lösen
      if (this._onElMove) this.container.removeEventListener("mousemove", this._onElMove);
      if (this._onElClick) this.container.removeEventListener("click", this._onElClick, true);
      if (this._onElKey) document.removeEventListener("keydown", this._onElKey);
      if (this._onRepos) {
        global.removeEventListener("scroll", this._onRepos, true);
        global.removeEventListener("resize", this._onRepos);
      }
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
      if (this._sendTimer) { global.clearTimeout(this._sendTimer); this._sendTimer = null; }
      if (this._statusTimer) { global.clearTimeout(this._statusTimer); this._statusTimer = null; }
      if (this._mq && this._onMqChange) {
        if (this._mq.removeEventListener) this._mq.removeEventListener("change", this._onMqChange);
        else if (this._mq.removeListener) this._mq.removeListener(this._onMqChange);
        this._mq = null;
      }

      // Markierungen entfernen, Ausgangs-DOM wiederherstellen
      this._unwrapMarks();
      this._vorlaeufigWeg();
      this.container.classList.remove("kommentare-scope", "kommentare-doc",
        "kommentare-dark", "kommentare-light", "kommentare-picking");
      // Container wieder freigeben, damit init() erneut greifen kann
      this.container.removeAttribute("data-kommentare-aktiv");
      this._sendBtn = null; // späte Rückmeldungen laufen ins Leere
      this._statusEl = null;

      if (this._wrapper) {
        // Container an ursprüngliche Position zurücksetzen
        var home = this._containerHome;
        home.parent.insertBefore(this.container, home.next);
        if (this._wrapper.parentNode) this._wrapper.parentNode.removeChild(this._wrapper);
      }
      // von uns eingefügte Knoten entfernen
      this._insertedNodes.forEach(function (node) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
      });
      this._insertedNodes = [];
      this._wrapper = null;
      this.annos.clear();
    }
  };

  /* -------------------------------------------------------------------- */
  /* W3C-Konvertierung (Modul-Ebene, zustandslos)                          */
  /* -------------------------------------------------------------------- */
  function toW3C(a) {
    var creator = { name: a.author };
    if (a.authorId) creator.id = a.authorId;
    var base = {
      id: a.id, type: "Annotation", created: a.created,
      creator: creator,
      body: [{ type: "TextualBody", purpose: "commenting", value: a.body }]
    };
    if (a.modified) base.modified = a.modified;
    if (a.kind === "element") {
      // W3C CssSelector fürs Element; Fingerprint als TextQuoteSelector-Refinement
      var elSel = [{ type: "CssSelector", value: a.css }];
      if (a.fingerprint) elSel.push({ type: "TextQuoteSelector", exact: a.fingerprint });
      base.target = { selector: elSel };
    } else if (a.kind === "point") {
      // CssSelector fürs Element + Media-Fragment (Prozent-Position rx,ry)
      var pSel = [
        { type: "CssSelector", value: a.css },
        { type: "FragmentSelector", conformsTo: "http://www.w3.org/TR/media-frags/",
          value: "xywh=percent:" + (a.rx * 100) + "," + (a.ry * 100) + ",0,0" }
      ];
      if (a.fingerprint) pSel.push({ type: "TextQuoteSelector", exact: a.fingerprint });
      base.target = { selector: pSel };
    } else {
      base.target = { selector: [
        { type: "TextQuoteSelector", exact: a.quote, prefix: a.prefix, suffix: a.suffix },
        { type: "TextPositionSelector", start: a.pos.start, end: a.pos.end }
      ] };
    }
    return base;
  }
  // Zeitpunkt der letzten Fassung einer Notiz (ISO-Text, vergleichbar).
  function stand(a) { return String(a.modified || a.created || ""); }

  /* W3C Web Annotation lesen. Das Datenmodell erlaubt vieles, was andere
     Werkzeuge auch so schreiben — vorher wurde das still verworfen:
     target als Liste, selector als einzelnes Objekt oder mit refinedBy
     verschachtelt, bodyValue statt body, body als Objekt oder Text,
     creator als Text oder Liste, id als Zahl. */
  function alsListe(x) { return x == null ? [] : Array.isArray(x) ? x : [x]; }
  function fromW3C(o) {
    try {
      // Weder Ziel noch Text: keine Annotation, sondern irgendein Objekt.
      if (!o.target && o.body == null && o.bodyValue == null) return null;
      var target = alsListe(o.target).filter(function (t) { return t && typeof t === "object"; })[0] || {};
      var sel = [];
      (function sammeln(liste) {
        alsListe(liste).forEach(function (s) {
          if (!s || typeof s !== "object") return;
          sel.push(s);
          if (s.refinedBy) sammeln(s.refinedBy);
        });
      })(target.selector);
      var css = sel.find(function (s) { return s.type === "CssSelector"; });
      var frag = sel.find(function (s) { return s.type === "FragmentSelector"; });
      var q = sel.find(function (s) { return s.type === "TextQuoteSelector"; }) || {};
      var p = sel.find(function (s) { return s.type === "TextPositionSelector"; }) || {};
      var teile = [];
      if (typeof o.bodyValue === "string") teile.push(o.bodyValue);
      alsListe(o.body).forEach(function (b) {
        if (typeof b === "string") teile.push(b);
        else if (b && typeof b.value === "string") teile.push(b.value);
      });
      var body = teile.filter(Boolean).join("\n");
      var urheber = alsListe(o.creator)[0];
      var name = typeof urheber === "string" ? urheber
        : urheber && (urheber.name || urheber.nickname) || "?";
      // Ohne id ließe sich eine Notiz nie wiedererkennen — jede erneute
      // Datei legte sie doppelt an. Dann eine aus dem Inhalt ableiten.
      var id = o.id != null && o.id !== "" ? String(o.id) : "inhalt-" + kurzHash(JSON.stringify(o));
      var common = {
        id: id, body: body,
        author: String(name), created: o.created || "",
        modified: o.modified || ""
      };
      if (urheber && typeof urheber === "object" && typeof urheber.id === "string") common.authorId = urheber.id;
      function tagOf(value) {
        var segs = String(value || "").split(">");
        var last = segs[segs.length - 1].trim();
        var m = last.match(/^([a-zA-Z][\w-]*)/); // '' bei reinem #id-Selektor
        return m ? m[1].toLowerCase() : "";
      }
      if (css && frag && /xywh=percent:/i.test(frag.value || "")) {
        // Punkt-Annotation: rx,ry aus dem Media-Fragment
        var nums = String(frag.value).replace(/^.*percent:/i, "").split(",");
        common.kind = "point";
        common.css = css.value || "";
        common.tag = tagOf(css.value);
        common.fingerprint = q.exact || "";
        common.rx = Math.min(1, Math.max(0, (parseFloat(nums[0]) || 0) / 100));
        common.ry = Math.min(1, Math.max(0, (parseFloat(nums[1]) || 0) / 100));
        return common;
      }
      if (css) {
        // Element-Annotation
        common.kind = "element";
        common.css = css.value || "";
        common.tag = tagOf(css.value);
        common.fingerprint = q.exact || "";
        return common;
      }
      common.kind = "text";
      common.quote = q.exact || ""; common.prefix = q.prefix || ""; common.suffix = q.suffix || "";
      common.pos = { start: +p.start || 0, end: +p.end || 0 };
      return common;
    } catch (_) { return null; }
  }
  // Kurzer, stabiler Hash (FNV-1a) — nur zum Wiedererkennen, nicht geheim.
  function kurzHash(t) {
    var h = 0x811c9dc5;
    for (var i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  }

  /* -------------------------------------------------------------------- */
  /* Öffentliches Objekt                                                   */
  /* -------------------------------------------------------------------- */
  var Kommentare = {
    init: function (options) { return new Instanz(options); },
    TEXTE: TEXTE
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Kommentare;
  global.Kommentare = Kommentare;

})(typeof window !== "undefined" ? window : this);
