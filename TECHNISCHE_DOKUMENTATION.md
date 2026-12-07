# Technische Dokumentation

Referenz für Entwickler:innen: API, Optionen, Datenmodell, Theming, Tests und
interne Funktionsweise des Kommentar-Werkzeugs.

- Einsteiger:innen → siehe [TUTORIAL.md](TUTORIAL.md)
- Überblick → siehe [README.md](README.md)

---

## Dateien

| Datei | Zweck |
|---|---|
| `kommentare.js` | Das Werkzeug: `Kommentare.init(...)` |
| `kommentare.css` | Gekapselte Stile (Präfix `kommentare-`, themebar über CSS-Variablen, Dark-Mode) |
| `demo.html` | Landingpage mit Demo; das Werkzeug läuft nur auf `#content` |
| `demo.js` | ausgelagerter Start-Code der Demo-Seite (nur für die Demo) |
| `demo.css` | Erscheinungsbild der Demo-Seite (nozilla-CI); themt das Werkzeug über dessen CSS-Variablen |
| `nozilla/` | Logo + zwei Schriftschnitte aus dem nozilla-CI (OFL), nur für die Demo |
| `index.html` | Wurzel-Weiterleitung auf `demo.html` (für GitHub Pages) |
| `deploy.php` | GitHub-Webhook: zieht einen Git-Klon im Webroot nach (eigener Server) |
| `.htaccess` | sperrt `.git/` und die Entwicklungsordner auf Apache (auf Pages wirkungslos) |
| `wordpress/kommentare-tool/` | installierbares WordPress-Plugin (bündelt die Assets) |
| `wordpress/kommentare-tool/updater.php` | Update-Anbindung an die GitHub-Releases |
| `test/acceptance.mjs` | Headless-Akzeptanztest des Werkzeugs (Playwright) |
| `test/plugin-einstellungen.php` | Test der Plugin-Logik (Einstellungen, Filter-Vorrang, Update-Anbindung) — ohne WordPress |
| `test/deploy.php` | Test des Auslieferungs-Endpunkts (Signatur, Ereignis, Zweig, Lage von Geheimwort und Protokoll) |
| `UEBERBLICK.md` | Was der Kommentator ist, wofür er taugt, für wen |

Grundprinzipien: **kein Build**, kein Bundler, **keine externen Abhängigkeiten**,
**kein `localStorage`**. Der Zustand lebt im Speicher der Sitzung.

---

## Öffentliche API

`Kommentare.init(options)` → Instanz

| Option | Typ | Bedeutung |
|---|---|---|
| `container` | Selektor \| Element | **Pflicht.** Der kommentierbare Bereich |
| `autor` | String | Name für neue Kommentare |
| `margin` | Selektor \| Element | optionaler Mount für die Randspalte |
| `toolbar` | Selektor \| Element | optionaler Mount für die Aktionsleiste |
| `readOnly` | Boolean | nur ansehen, keine neuen Kommentare |
| `toolbarMode` | String | `'bar'` (Balken oben, Standard) oder `'floating'` (Button unten rechts, der ein Menü öffnet) |
| `notes` | String | `'inline'` (Randspalte, Standard) oder `'floating'` (Notizen schweben im Panel, Seite bleibt unverändert) |
| `resizable` | Boolean | ziehbare Randspalte im Auto-Layout (Standard: `true`) |
| `notesWidth` | String | Startbreite der Randspalte, z. B. `'22rem'` |
| `elements` | Boolean | beliebige Web-Elemente (Boxen/Bilder) kommentierbar (Standard: `true`) |
| `points` | Boolean | Punkt an eine bestimmte Stelle „anheften" (Standard: `true`) |
| `exclude` | String | CSS-Selektor: passende Bereiche (inkl. Nachfahren) sind vom Kommentieren ausgenommen — Text, Element und Punkt (z. B. `'#wpadminbar'` oder `'.no-comments'`) |
| `email` | String | Empfänger für „Per E-Mail senden“; leer = Button aus |
| `emailSubject` | String | optionaler Betreff-Präfix (Standard: „Kommentare“ + Seitentitel) |
| `webhook` | String | `http(s)`-Adresse einer zentralen Sammelstelle; neue Kommentare werden dorthin gemeldet. Leer (Standard) = aus, es verlässt nichts den Browser |
| `webhookAuto` | Boolean | automatisch bei jeder Änderung melden (Standard: `true`); `false` = nur der Knopf „Alle senden“ |
| `webhookToken` | String | optionales Geheimwort; wird als `token` im Brief mitgeschickt, damit die Gegenstelle Fremdeinträge abweist |
| `help` | Boolean | „?“-Hilfe-Button mit Kurzanleitung (Standard: `true`) |
| `themeToggle` | Boolean | Hell-/Dunkel-Umschalter (Standard: `false`) |
| `theme` | String | Anfangs-Theme: `'auto'` (Standard), `'light'`, `'dark'` |
| `texte` | Object | überschreibt einzelne UI-Texte (i18n) |
| `onCreate(anno)` | Funktion | nach dem Anlegen (W3C-Annotation). Wirft ein Rückruf, läuft das Werkzeug weiter (auch die Meldung an die Sammelstelle); der Fehler wird asynchron neu geworfen und bleibt so in Konsole und `window.onerror` sichtbar |
| `onUpdate(anno)` | Funktion | nach dem Bearbeiten |
| `onDelete(id)` | Funktion | nach dem Löschen |
| `onChange(annos)` | Funktion | nach jeder Änderung (z. B. um extern zu speichern) |
| `onThemeChange(theme)` | Funktion | nach Umschalten des Themes (z. B. um die Seite mitzufärben) |

### Instanz-Methoden

| Methode | Ergebnis |
|---|---|
| `instanz.export()` | JSON-String (nur eigene Kommentare des aktuellen Autors) |
| `instanz.exportMarkdown()` | lesbare „Nur Notizen“-Fassung (Markdown) mit URL, Wortlaut, Kommentar, Autor:in, Datum |
| `instanz.import(jsonOrArray)` | führt Annotationen zusammen, **dedupliziert nach `id`**; gibt die Anzahl neu hinzugefügter zurück |
| `instanz.getAnnotations()` | Array (W3C-nahe Annotationen) |
| `instanz.send()` | schickt alle eigenen Kommentare an `webhook`; gibt die Anzahl zurück (`0` ohne `webhook`) |
| `instanz.setTheme('auto'\|'light'\|'dark')` | schaltet das Theme programmatisch |
| `instanz.destroy()` | entfernt Markierungen, stellt DOM-Ausgangszustand wieder her |

Mehrere Instanzen auf einer Seite stören sich nicht (instanz-lokaler Zustand,
gescopte DOM-Abfragen); zwei Instanzen auf **demselben** Container werden mit
einer Fehlermeldung abgelehnt. Auch **verschachtelt** (ein Container im
anderen) bleiben sie getrennt: Jede Markierung trägt
`data-kommentare-instanz`, und jede Instanz fasst nur ihre eigenen an. Eine
Auswahl ganz im inneren Container gehört der inneren Instanz. Ein zweiter
schwebender Menü-Knopf rückt eine Stufe höher, statt den ersten zu verdecken.

Die Element- und Punktmarker folgen auch Inhalt, der **oberhalb** des
Containers wächst (Banner, nachladende Bilder): Neben dem Container beobachtet
ein `ResizeObserver` das ganze Dokument.

Die Randspalte zählt die Notizen im Kopf („Notizen (12)“) und zeigt ab sechs
Notizen ein Filterfeld (`kommentare-filter`, Texte `filterPlatzhalter`,
`filterAria`); gefiltert wird nach Kommentar, Zitat und Name, der Kopf zählt
mit („Notizen (3/12)“). Bei Schrift von rechts nach links (`dir="rtl"`) steht
die Spalte links; Ziehgriff und Pfeiltasten richten sich danach.

**Fokusführung:** Das Eingabe-Popover gibt den Fokus beim Schließen wieder ab —
nach dem Speichern auf die erzeugte Markierung, sonst schlicht weg. Ein Fokus,
der im ausgeblendeten Popover zurückbleibt, lässt die Tastaturbedienung ins
Leere laufen.

### Beispiel mit allen gängigen Optionen

```html
<link rel="stylesheet" href="kommentare.css">
<div data-kommentierbar> … dein Fließtext … </div>
<script src="kommentare.js"></script>
<script>
  const inst = Kommentare.init({
    container: '[data-kommentierbar]',
    autor: 'Vorname Nachname',
    toolbarMode: 'floating',
    resizable: true,
    themeToggle: true,
    theme: 'auto',
    onChange: (annos) => console.log(annos.length + ' Kommentare'),
  });
</script>
```

---

## Datenmodell

Jede Annotation ist nah an **W3C Web Annotation**:

```json
{
  "id": "…",
  "type": "Annotation",
  "created": "ISO-8601",
  "creator": { "name": "…" },
  "body": [{ "type": "TextualBody", "purpose": "commenting", "value": "…" }],
  "target": { "selector": [
    { "type": "TextQuoteSelector", "exact": "…", "prefix": "…", "suffix": "…" },
    { "type": "TextPositionSelector", "start": 0, "end": 0 }
  ]}
}
```

### Verankerung beim Einlesen

1. Zuerst über `TextPositionSelector` (Zeichenposition).
2. Passt der Wortlaut dort nicht mehr, Fallback über `TextQuoteSelector.exact`.
3. Kommt der Wortlaut **mehrfach** vor, wählt `prefix`/`suffix` die richtige Stelle.

Markierungen funktionieren **knotenübergreifend** (über mehrere Absätze und
verschachtelte Elemente hinweg). Voraussetzung für exakte Wiederverankerung: der
Ausgangstext bleibt zwischen den Runden unverändert.

Überlappen sich zwei Kommentare, ist der gemeinsame Teil verschachtelt markiert
und sieht anders aus (`--k-mark-active`, Unterstrich in `--k-mark-edge`); ein
Klick trifft den innersten Kommentar.

### Einlesen: was erkannt wird

`import()` nimmt die eigene Export-Hülle (`annotations`), eine nackte Liste,
eine einzelne `Annotation`, eine W3C `AnnotationPage` (`items`) oder
`AnnotationCollection` (`first.items`). Je Annotation:

| Feld | gelesen als |
|---|---|
| `id` | Text — `7` und `"7"` sind dieselbe Notiz. Fehlt sie, wird eine aus dem Inhalt abgeleitet (`inhalt-…`), damit dieselbe Datei nicht doppelt lädt |
| `target` | Objekt oder Liste (das erste Objekt zählt) |
| `selector` | Objekt oder Liste; `refinedBy` wird mitgelesen (z. B. `CssSelector` → `TextQuoteSelector`) |
| `body` | Liste, Objekt oder Text; zusätzlich `bodyValue` |
| `creator` | Objekt (`name`/`nickname`, `id`), Text oder Liste |
| `modified` | Zeitpunkt der letzten Bearbeitung |

Ein Objekt ohne `target` und ohne Text wird übergangen.

**Bearbeitungen.** Wer eine Notiz ändert, setzt `modified`, und der Export trägt
es mit. Kommt beim Einlesen eine Notiz mit bekannter `id`, aber neuerer
Fassung (`modified`, sonst `created`), übernimmt sie den Text; die Meldung sagt
„{n} aktualisiert“ (`meldungAktualisiert`). Eine ältere Fassung überschreibt
nie eine neuere. Löschungen wandern so nicht mit — wer etwas löscht, exportiert
neu.

### Wem eine Notiz gehört

„bearbeiten“, „löschen“, Export, Markdown und „Alle senden“ betreffen nur
**eigene** Notizen. Eigen ist, was die Kennung dieser Sitzung trägt
(`creator.id`, eine zufällige `urn:uuid:…`, nur im Speicher) — oder, bei einem
echten Namen, denselben Namen (so erkennt man die eigene Datei von gestern
wieder). Der Vorgabename `gast` („Gast“, wie im Plugin ohne Anmeldung) zählt
nie als Zuordnung: Zwei Gäste sind zwei Personen.

### Element-Kommentare (Boxen/Bilder statt Text)

Mit `elements: true` (Standard) erscheint über den Notizen der Knopf **„Element
kommentieren"**. Im Element-Modus folgt ein Umriss dem Element unter dem Zeiger;
ein Klick wählt es (Host-Links/Buttons werden dabei abgefangen) und öffnet
dasselbe Kommentar-Popover. Gesetzte Element-Kommentare erscheinen als farbige
Rahmen mit nummeriertem Badge (eigene Overlay-Ebene, kein `<mark>`).

Datenmodell für Element-Annotationen (W3C `CssSelector`):

```json
{
  "id": "…", "type": "Annotation", "creator": { "name": "…" },
  "body": [{ "type": "TextualBody", "purpose": "commenting", "value": "…" }],
  "target": { "selector": [
    { "type": "CssSelector", "value": ":scope > div:nth-of-type(2) > p:nth-of-type(1)" },
    { "type": "TextQuoteSelector", "exact": "…Textausschnitt als Fallback…" }
  ]}
}
```

Verankerung: zuerst über den container-relativen CSS-Pfad (`:scope > …` bzw.
`#id > …`) — ein Treffer zählt aber nur, wenn auch der Text-Fingerprint
(`TextQuoteSelector.exact`) passt (gleich, oder die ersten 20 Zeichen). Der
Pfad zählt Geschwister; schiebt sich ein Element davor (Cookie-Banner,
eingeschobener Absatz), träfe er sonst still das Nachbarelement. Passt der
Fingerprint nicht, sucht der Fallback unter allen gleichartigen Elementen.
Findet sich keins, gibt es **keine** Stelle statt einer falschen.

Das aufgelöste Element wird beim Zeichnen am Overlay gemerkt; beim Scrollen
und bei Größenänderungen wird nur neu positioniert (ResizeObserver +
gedrosselte Listener), nicht neu gesucht. Erst wenn das gemerkte Element nicht
mehr im Container hängt, wird einmal neu aufgelöst.

Im Element-Modus ist die eigene Textmarkierung (`mark.kommentare-mark`) kein
Ziel; gewählt wird das Element darum.

**Stelle nicht gefunden.** Findet sich der Anker einer Notiz nicht mehr — Text
geändert, Element entfernt —, bekommt die Notiz die Klasse
`kommentare-note-verwaist` (gestrichelter Rahmen), den Hinweis
`kommentare-note-hinweis` mit dem Text `stelleFehlt` und einen Zusatz im
`aria-label`. Das gilt für Text-, Element- und Punkt-Notizen.

### Punkt-Kommentare (an eine bestimmte Stelle „anheften")

Mit `points: true` (Standard) erscheint über den Notizen der Knopf **„Punkt
anheften"**. Ein Klick heftet einen nummerierten **Pin** an genau die Stelle.
Verankert wird **Element-relativ**, nicht in absoluten Seiten-Pixeln: gespeichert
werden der CSS-Pfad des angeklickten Elements plus die relative Position darin
(`rx`, `ry` als Anteil 0–1). Beim Wiederladen wird das Element aufgelöst und der
Pixel als `rect.left + rx·Breite`, `rect.top + ry·Höhe` neu berechnet — so bleibt
der Punkt bei Reflow/Responsive am selben Ort des Elements.

W3C-Ablage: `CssSelector` + Media-`FragmentSelector` (`xywh=percent:rx,ry,0,0`):

```json
"target": { "selector": [
  { "type": "CssSelector", "value": ":scope > p:nth-of-type(1)" },
  { "type": "FragmentSelector",
    "conformsTo": "http://www.w3.org/TR/media-frags/",
    "value": "xywh=percent:62,50,0,0" },
  { "type": "TextQuoteSelector", "exact": "…Fingerprint…" }
]}
```

### Export-Hülle (Herkunft der Kommentare)

`instanz.export()` schreibt eine Hülle um die Annotationen:

```json
{
  "generator": "kommentar-tool",
  "source": "https://example.org/dokument",
  "sourceTitle": "Dokumenttitel",
  "author": "Vorname Nachname",
  "exported": "ISO-8601",
  "annotations": [ … ]
}
```

`source` ist die Seiten-URL, `sourceTitle` der Seitentitel zum
Export-Zeitpunkt — so ist beim Einsammeln erkennbar, zu welcher Seite eine
Datei gehört. Aus der URL fallen Anker und alle Parameter heraus, die nach
Sitzung, Schlüssel oder Berechtigung aussehen (`_wpnonce`, `token`,
`password`, `session` …); die Seitenkennung (`page_id`, `p` …) bleibt. Dasselbe
gilt für Markdown („Quelle:“) und den E-Mail-Text. Der Webhook meldet strenger
nur Herkunft und Pfad.

---

## Download-Optionen & Versand

Im Menü stehen unter „Herunterladen“:

| Option | Ergebnis |
|---|---|
| **Kommentare (JSON)** | vollständiger W3C-Export (`export()`) — zum Wieder-Einlesen/Zusammenführen |
| **Notizen (Markdown)** | lesbare `.md`-Datei (`exportMarkdown()`) mit URL, Wortlaut, Kommentar, Autor:in, Datum |
| **Als PDF / drucken** | `window.print()`; ein `@media print`-Stil blendet Bedienelemente aus und setzt Dokument + Notizen einspaltig — im Systemdialog „Als PDF speichern“ |
| **Per E-Mail senden** | nur wenn `email` gesetzt: lädt die JSON-Datei herunter und öffnet einen `mailto:`-Entwurf an die Adresse |

**Bewusste Grenzen (technisch unvermeidbar):**

- **`mailto:` kann keine Datei anhängen** (RFC 6068 kennt keinen Anhang-Parameter).
  Der Button lädt daher die Datei herunter und öffnet einen vorbefüllten
  Entwurf; kleine Notizmengen stehen inline im Text, sonst ein Hinweis zum
  manuellen Anhängen. Ein automatischer Anhang-Versand ginge nur über
  `navigator.share({files})` (v. a. mobil) oder ein Backend — Letzteres ist
  ausgeschlossen.
- **Der „Screenshot“ ist ein Druck-PDF**, kein Raster-PNG. Ein pixelgenaues PNG
  beliebiger Seiten ist clientseitig ohne externe Bibliothek nicht zuverlässig
  (Canvas-Tainting bei Cross-Origin-Bildern, fehlende externe Fonts). Der
  Druckweg ist dafür robust, vektoriell und erfasst die volle Seite.

---

## Zentrale Sammelstelle (`webhook`)

Standardmäßig verlässt **kein** Kommentar den Browser. Wird `webhook` auf eine
`http(s)`-Adresse gesetzt, meldet das Werkzeug jede eigene Änderung zusätzlich
dorthin — gedacht für ein **Google Sheet hinter einem Apps-Script-Web-App**, aber
absichtlich generisch: derselbe Aufruf bedient auch einen Cloudflare Worker,
Formspree oder einen eigenen Endpunkt. Schritt-für-Schritt-Anleitung samt
fertigem Apps-Script: **[TUTORIAL.md, Abschnitt 8 „Kommentare in einem Google Sheet sammeln"](TUTORIAL.md#8-kommentare-in-einem-google-sheet-sammeln)**.

Gemeldet wird:

- **automatisch** nach jedem Anlegen, Bearbeiten und Löschen (`webhookAuto`,
  Standard an),
- **auf Knopfdruck** über „Alle senden“ im Menü (bzw. `instanz.send()`) — das
  Netz für den Fall, dass ein automatischer Versand ins Leere lief.

### Nutzlast

Ein `POST` mit JSON-Text. `eintraege` ist bewusst **flach**, damit die
Gegenstelle jeden Eintrag direkt als Tabellenzeile anhängen kann:

```json
{
  "generator": "kommentar-tool",
  "version": 1,
  "gesendet": "2026-07-31T09:12:33.004Z",
  "eintraege": [{
    "zeitpunkt":   "2026-07-31T09:12:33.004Z",
    "erstellt":    "2026-07-31T09:12:30.881Z",
    "seitenUrl":   "https://example.org/entwurf",
    "seitenTitel": "Entwurf Startseite",
    "autor":       "Vorname Nachname",
    "art":         "Text",
    "aktion":      "neu",
    "stelle":      "der markierte Wortlaut",
    "kommentar":   "Bitte kürzen.",
    "kommentarId": "amc1x2k3abcd",
    "sitzung":     "sm9k2lqx7f",
    "userAgent":   "Mozilla/5.0 …",
    "sprache":     "de-DE",
    "bildschirm":  "1440×900"
  }]
}
```

| Feld | Bedeutung |
|---|---|
| `art` | `Text`, `Element` oder `Punkt` |
| `aktion` | `neu`, `geändert` oder `gelöscht` — die Gegenstelle kann die Zeile entsprechend anlegen, aktualisieren oder markieren |
| `stelle` | markierter Wortlaut bzw. Element-Beschreibung („`section`: Über uns“) oder Punktposition („`img` (42%, 61%)“) |
| `kommentarId` | stabile Annotations-`id` — **der Schlüssel zum Entdoppeln** |
| `sitzung` | anonyme Sitzungskennung (siehe unten) |

### Geheimwort

Die Adresse der Sammelstelle steht bei einer statischen Einbindung
zwangsläufig im Seitenquelltext — wer sie kennt, kann schreiben. Mit
`webhookToken` geht bei jeder Meldung ein `token`-Feld mit, das die Gegenstelle
prüfen kann:

```json
{ "generator": "kommentar-tool", "version": 1, "token": "…", "eintraege": [ … ] }
```

Das Apps-Script-Beispiel im Tutorial weist Briefe ohne passenden Wert ab. Kein
Ersatz für Zugriffsschutz, aber es macht die offene Adresse wertlos.

### Keine IP-Adresse

Browser-JS kennt die eigene IP nicht, und ein Apps-Script-Web-App bekommt sie
ebenfalls nicht zu sehen — sie wäre nur über einen vorgeschalteten Proxy
(z. B. Cloudflare Worker) zu bekommen und ist als personenbezogenes Datum
DSGVO-relevant. Stattdessen trägt jeder Eintrag eine **anonyme Sitzungskennung**
(`sitzung`): eine Zufallszeichenkette, die die Meldungen eines Tabs gruppiert
und mit dem Schließen des Tabs verfällt (`sessionStorage`, kein `localStorage`,
kein Cookie, keine seitenübergreifende Wiedererkennung).

Ist die Sammelstelle aktiv, benennt der „?“-Hilfetext das ausdrücklich — er
listet auf, was verschickt wird, und dass keine IP dabei ist.

### Bündelung und die 64-KiB-Grenze

`sendBeacon()` und `fetch({keepalive:true})` teilen sich ein **gemeinsames
Kontingent von 64 KiB für alle offenen Anfragen**. Wird es überschritten, gibt
`sendBeacon` `false` zurück und `fetch` scheitert mit `TypeError` — beides
lautlos, wenn man nicht hinsieht.

Deshalb:

- Einträge werden vor dem Versand in **Bündel unter 56 KiB** aufgeteilt
  (byte-genau gemessen, Umlaute zählen doppelt).
- `keepalive` setzt nur der **automatische Einzelversand** — dort ist es
  sinnvoll, weil die Sendung einen Seitenwechsel überleben soll.
- Mehrere Bündel („Alle senden“) gehen als **gewöhnliches `fetch`** raus, das
  kein Kontingent kennt. Auch ein einzelner überlanger Eintrag (sehr langer
  Kommentar) nimmt diesen Weg, statt still zu scheitern.
- Lehnt `sendBeacon` ab, weil das Kontingent schon aufgebraucht ist, folgt der
  Versuch **ohne** `keepalive` — sonst scheiterte auch er.

Meldet der Browser doch einen Fehler (Netz weg, Adresse tot), landet er als
Hinweis am Knopf „Alle senden“.

### Was gemeldet wird — und was nicht

Die Seiten-Adresse geht **ohne Abfrageteil und ohne Fragment** raus
(`origin + pathname`). In wp-admin stünden dort sonst `_wpnonce`, `action` und
Beitrags-IDs — die haben in einer fremden Tabelle nichts verloren.

Beim **Löschen** werden `kommentar` und `stelle` leer übertragen: die
Gegenstelle kennt die Zeile über die `kommentarId` und soll sie räumen, nicht
eine Kopie des Wortlauts anlegen.

Die **Sitzungskennung entsteht nur**, wenn eine Sammelstelle konfiguriert ist —
ohne `webhook` wird nichts in `sessionStorage` geschrieben.

### Warum „abschicken und gut“

Der Versand nutzt `navigator.sendBeacon()`, ersatzweise `fetch(…, {mode:
'no-cors', keepalive: true})` mit `Content-Type: text/plain`. Das ist Absicht:

- **`text/plain` vermeidet die CORS-Vorabanfrage.** Ein Apps-Script-Web-App
  kann auf `OPTIONS` keine CORS-Header liefern; mit `application/json` würde
  der Browser preflighten und der Aufruf scheitern. Apps Script liest den
  rohen Text über `e.postData.contents` — der JSON-Inhalt kommt unverändert an.
- **Die Antwort ist nicht auswertbar.** `no-cors` liefert eine „opaque
  response“; ob die Zeile wirklich geschrieben wurde, weiß der Browser nicht.
  Deshalb der Knopf „Alle senden“ als Netz und `kommentarId` zum Entdoppeln.
- **Kein Wiederholungs-Puffer.** Der Zustand bleibt im Speicher der Sitzung;
  fehlgeschlagene Meldungen gehen beim Neuladen verloren. Wer Zustellung
  garantieren will, exportiert zusätzlich JSON.

---

## Layout: in-flow vs. schwebend (ganze Seite kommentieren)

> **Zwangsregel:** Ist der Container `<body>` oder `<html>`, schaltet das
> Werkzeug `notes` selbsttätig auf `'floating'`. Das in-flow-Layout umschließt
> den Container mit einem Wrapper — bei `<body>` hieße das, ihn aus dem Dokument
> auszuhängen: `document.body` wäre danach `null` und **jedes** weitere Skript
> der Seite stürbe mit.

Standard (`notes: 'inline'`): das Werkzeug **umschließt den Container** und baut
eine zweispaltige Ansicht (Dokument + Randspalte). Das setzt einen abgegrenzten
Inhaltscontainer voraus.

Mit **`notes: 'floating'`** wird die Seite **nicht umgebaut**: der Container
bleibt unverändert an Ort und Stelle, Aktionsleiste **und** Notizen liegen in
einem schwebenden Panel hinter dem Button unten rechts (wie die Overlays). So
lässt sich ein beliebig großer Container kommentieren — bis hin zur **ganzen
Seite inklusive Header und Footer**:

```html
<script>
  Kommentare.init({ container: 'body', notes: 'floating', autor: '…' });
</script>
```

Damit `container: 'body'` sauber funktioniert, ignoriert die Textauswahl
automatisch `<script>`/`<style>` sowie alle werkzeugeigenen Bedienelemente
(Panel, Overlays, Popover; markiert mit `data-kommentare-ui`).

**Eingabefelder und Editoren:** Text zu markieren bedeutet dort *bearbeiten*,
nicht kommentieren. Auswahlen in `input`, `textarea`, `select` und
`[contenteditable]` (z. B. dem WordPress-Block-Editor) lösen daher **kein**
Kommentarfeld aus. Solche Bereiche lassen sich weiterhin per **Element** oder
**Punkt** kommentieren.

> Die in-flow-Variante (`inline`) reflowt die Seite und eignet sich für einen
> Artikel-/Content-Container; die schwebende Variante (`floating`) lässt das
> Seitenlayout unangetastet und ist für ganze Seiten gedacht.

## Gestaltung / Theme

Alle Farben, Radien und Schatten liegen als CSS-Variablen auf
`.kommentare-scope`. Zum Anpassen die Werte nach `kommentare.css` überschreiben
(eigenes Stylesheet nach diesem laden). Dark-Mode ist enthalten:

- automatisch per `prefers-color-scheme`,
- oder explizit per Klasse `kommentare-dark` / `kommentare-light` am Scope-Element,
- oder per `themeToggle: true` (☾/☀-Umschalter) bzw. `instanz.setTheme(...)`.

Mit `onThemeChange` lässt sich die restliche Seite mitfärben (so macht es
`demo.js` über `data-theme` am `<html>`).

### Im fremden Theme

Schaltflächen, Textmarkierung und Eingabefeld hängen unter `.kommentare-scope`
(`.kommentare-scope .kommentare-btn`, `.kommentare-scope mark.kommentare-mark`,
`.kommentare-compose.kommentare-scope textarea`). Damit setzen sie sich auch
gegen Theme-Regeln wie `.entry-content button` oder `.entry-content mark` durch.
Eigenschaften, die ein Theme gern global setzt und das Werkzeug sonst nicht
bräuchte — `margin`, `text-transform`, `min-height`, `box-shadow`,
`text-shadow`, `box-sizing` —, werden dort ausdrücklich zurückgesetzt.
Eingabe, Menü und Hilfe rechnen mit `box-sizing: border-box` und passen damit
auch ohne globales `* { box-sizing: border-box }` auf 320 px.

**Wer Klassen statt Variablen überschreibt**, braucht seit Plugin 1.19.0
dieselbe Spezifität, also z. B. `.kommentare-scope .kommentare-btn { … }`
statt `.kommentare-btn { … }`. Über die CSS-Variablen ändert sich nichts.

**Druck:** Im Druck gilt immer die helle Palette (`!important` auf den
Flächen-, Schrift- und Markierungsvariablen) — auch im Dunkelmodus und auch
gegen Theme-Variablen der Seite. Hintergründe druckt der Browser nicht; helle
Schrift landete sonst unsichtbar auf weißem Papier.

Wer eine Seite baut, die dem Werkzeug vorgeschaltet ist — ein Anmelde- oder
Namensdialog etwa —, sollte dort schon umschalten lassen und die Wahl als
`theme` in `init(...)` geben; sonst sitzt man bis zum Start in einer Ansicht
fest. Die Demo macht genau das: Die Umschalter im Seitenkopf und im
Namens-Modal setzen `data-theme` am `<html>` und reichen den Wert an
`init(...)` weiter; läuft das Werkzeug schon, geht die Wahl über
`instanz.setTheme(...)` an es.

Wichtig für eigene Umgebungen: Farben, Linien und Schatten aus Variablen
nehmen, nicht als festes `#000` schreiben. Sonst steht im Dunkelmodus schwarze
Schrift auf schwarzer Fläche — der Akzeptanztest misst das Namens-Modal
deshalb gegen 4,5:1.

---

## UI-Texte / i18n

Alle sichtbaren Texte liegen im `TEXTE`-Objekt (`Kommentare.TEXTE`, Standard
Deutsch). Pro Instanz überschreibbar:

```js
Kommentare.init({
  container: '[data-kommentierbar]',
  texte: { notizenKopf: 'Notes', speichern: 'Save', hilfeTitel: 'How it works' }
});
```

### Statuszeile

Nach Speichern, Ändern, Löschen, Herunterladen und Laden erscheint für ein
paar Sekunden eine kurze Meldung (`.kommentare-status`, unten mittig). Sie ist
zugleich `role="status"` — Vorlesehilfen sagen sie an, ohne dass der Fokus
springt. Ausgeblendet wird sie nur über `opacity`, nie über `display` oder
`visibility`: Eine Live-Region, die beim Ändern des Textes nicht im
Barrierefreiheitsbaum steht, sagen manche Vorlesehilfen gar nicht an.

Die Texte heißen `meldung…` (z. B. `meldungGespeichert`,
`meldungGeladenMehr` mit Platzhalter `{n}`) und lassen sich wie alle anderen
über `texte` ersetzen.

Im Element- und Punkt-Modus steht die Statuszeile, solange der Modus läuft:
erst der Hinweis (`hinweisElement` / `hinweisPunkt`), wie es weitergeht, beim
Ansteuern per Tastatur dann das jeweilige Element („Element 3/12: p „…““).
Mit dem Ende des Modus verschwindet sie.

### Löschen und rückgängig

Gelöscht wird sofort — an der Stelle der Notiz bleibt aber für zehn Sekunden
eine Zeile `kommentare-note-geloescht` mit „Kommentar gelöscht“ und dem Knopf
„rückgängig“ (`rueckgaengig`), und der Fokus liegt auf diesem Knopf statt auf
`<body>`. Solange der Fokus in der Zeile steht, verschwindet sie nicht.
Rückgängig setzt Kommentar und Markierung wieder ein, fokussiert die Notiz,
ruft `onCreate` und meldet der Sammelstelle `wiederhergestellt`.

### Während des Schreibens

Das Eingabefeld zitiert die Stelle (`kommentare-compose-zitat`, zugleich
`aria-describedby` des Feldes). Im Text bleibt sie markiert —
`mark.kommentare-vorlaeufig`, gestrichelt umrandet, ohne Tab-Halt und nicht
als Kommentar gezählt; „Abbrechen“ stellt den Text unverändert wieder her. Bei
Element und Punkt bleibt der Umriss bzw. die Punktmarke stehen.

### Tastatur und Telefon

| | Maus | Tastatur | Telefon |
|---|---|---|---|
| Text | markieren, loslassen — auch außerhalb des Bereichs (die Auswahl wird auf ihn zugeschnitten) | Umschalt + Pfeiltasten (Caret-Browsing, F7), Umschalt loslassen | Auswahl ziehen, dann „Kommentieren“ (`kommentare-auswahl`) antippen |
| Element / Punkt | Modus-Knopf, dann anklicken | Modus-Knopf, ↓/↑ steuert Elemente an, Enter wählt (Punkt: Mitte), Esc beendet und setzt den Fokus zurück | wie Maus |

Auf dem Telefon öffnet das Feld nicht schon beim ersten Loslassen — sonst
ließe sich die Auswahl nie über das erste Wort hinaus ziehen. Der Knopf liegt
unter der Auswahl, weil iOS und Android ihr eigenes Menü darüber legen.

Per Tastatur ansteuerbar sind Inhaltselemente (`h1`–`h6`, `p`, `li`,
`blockquote`, `pre`, `figure`, `img`, `table`, `td`, `a`, `button` …) in
Dokumentreihenfolge; der erste Druck beginnt beim ersten Element im Bild.

### Entwürfe

Ein getippter, noch nicht gespeicherter Kommentar wird nicht überschrieben:
Eine neue Markierung, ein Element- oder Punkt-Klick oder „bearbeiten“ an einer
anderen Notiz lassen ihn stehen und melden das in der Statuszeile. Esc
verwirft ihn erst beim zweiten Druck (innerhalb von drei Sekunden), „Abbrechen“
sofort. „Speichern“ ist gesperrt, solange das Feld leer ist.

---

## WordPress-Plugin

Ordner `wordpress/kommentare-tool/` nach `wp-content/plugins/` kopieren (oder als
ZIP hochladen) und aktivieren.

### Persönliche Werte werden nachgeladen

Autorname, Adresse der Sammelstelle, Geheimwort und E-Mail-Empfänger stehen
**nicht** im ausgelieferten HTML. Das Inline-Skript enthält nur, was für alle
gleich ist; die persönlichen Werte holt der Browser über

```
GET /wp-json/kommentare-tool/v1/konfiguration
```

Der Endpunkt prüft die Berechtigung erneut und antwortet mit
`Cache-Control: no-store, private`:

- **Angemeldet** reicht nicht. Das Startskript schickt `?kontext=frontend|admin`
  und eine eigene Nonce (`X-Kommentare-Zugang`), die nur auf Seiten entsteht,
  auf denen das Werkzeug tatsächlich lädt — nach allen Einstellungen und
  Filtern. Dazu muss der jeweilige Bereich (Frontend/Backend) eingeschaltet
  sein. Eine `wp_rest`-Nonce allein bekommt jede angemeldete Person überall.
- **Gäste** bekommen nur im Frontend eine Antwort, und nur wenn das Werkzeug
  offen ausgeliefert wird (Frontend an, „nur angemeldet" aus). Eine Nonce
  hilft hier nicht — für Gäste ist sie für alle gleich, und eine
  zwischengespeicherte Seite trüge nach einem Tag eine verfallene. Wer Gäste
  per `kommentare_should_load` aussperrt, filtert deshalb
  `kommentare_rest_erlaubt` mit.
- Im Backend-Kontext gelten die Backend-Werte (`kommentare_build_config(true)`).

Der Filter `kommentare_rest_erlaubt` hat das letzte Wort und bekommt den
Kontext als zweites Argument. Scheitert der
Abruf, startet das Werkzeug trotzdem — dann ohne Namen und ohne Sammelstelle,
also im harmlosen Zustand.

Zweck: Ein fehlgeleiteter Voll-Seiten-Cache kann nichts Persönliches an Fremde
ausliefern, und wer die Seite ohne Anmeldung abruft, bekommt die Adresse der
Sammelstelle nicht zu sehen. `DONOTCACHEPAGE` bleibt zusätzlich gesetzt.

Welche Schlüssel betroffen sind, steht in `kommentare_persoenliche_schluessel()`.

### Einstellungsseite (Einstellungen → Kommentator)

Das Wesentliche ist im Backend eintragbar — ohne `functions.php`. Gespeichert
wird als **eine** Option `kommentare_optionen` (Array):

| Schlüssel | Typ | Standard | Bedeutung |
|---|---|---|---|
| `webhook` | string | leer | Adresse der zentralen Sammelstelle; leer = aus |
| `webhook_auto` | 0/1 | `1` | automatisch bei jeder Änderung melden |
| `webhook_token` | string | leer | Geheimwort für die Sammelstelle |
| `container` | string | `body` | kommentierbarer Bereich (CSS-Selektor) |
| `email` | string | leer | Empfänger für „Per E-Mail senden“ |
| `frontend` | 0/1 | `1` | im Frontend laden |
| `nur_eingeloggt` | 0/1 | **`1`** | im Frontend nur für angemeldete Nutzer:innen (sichere Vorgabe) |
| `backend` | 0/1 | `1` | in wp-admin laden |

Beim Speichern geprüft (`kommentare_optionen_pruefen()`): `webhook` nur `http(s)`
(`esc_url_raw` mit Schema-Whitelist), `email` über `sanitize_email`, `container`
über `sanitize_text_field` mit Rückfall auf `body`. Abgelehnte Eingaben melden
sich über `add_settings_error` sichtbar, statt still verworfen zu werden.

### Filter

Die Filter bleiben die vollständige Konfigurationsebene und haben **Vorrang**:
die gespeicherte Einstellung ist jeweils nur der Vorgabewert, den der Filter
bekommt. Bestehende `functions.php`-Einbindungen wirken unverändert weiter.

| Filter | Typ | Standard |
|---|---|---|
| `kommentare_container_selector` | string | Einstellung `container` (`body`) |
| `kommentare_notes` | string | `floating` (Notizen schweben; `inline` = Randspalte) |
| `kommentare_should_load` | bool | Einstellung `frontend`, standardmäßig auf angemeldete Nutzer:innen eingeschränkt |
| `kommentare_should_load_admin` | bool, `$hook` | Einstellung `backend` (`true`) |
| `kommentare_autor` | string | Anzeigename bzw. „Gast“ |
| `kommentare_read_only` | bool | `false` |
| `kommentare_help` | bool | `true` |
| `kommentare_theme_toggle` | bool | `true` |
| `kommentare_toolbar_mode` | string | `floating` |
| `kommentare_resizable` | bool | `true` |
| `kommentare_email` | string | Einstellung `email` (leer = Button aus) |
| `kommentare_elements` | bool | `true` |
| `kommentare_points` | bool | `true` |
| `kommentare_exclude` | string, `$is_admin` | Frontend `#wpadminbar`, Backend leer |
| `kommentare_webhook` | string | Einstellung `webhook` (leer = aus) |
| `kommentare_webhook_auto` | bool | Einstellung `webhook_auto` (`true`) |
| `kommentare_webhook_token` | string | Einstellung `webhook_token` (leer) |
| `kommentare_rest_erlaubt` | bool, `$kontext` | ob der Konfigurations-Endpunkt antwortet (`frontend` oder `admin`) |
| `kommentare_admin_ausnahmen` | array | Admin-Seiten ohne Werkzeug (Customizer, Site-Editor, Widgets, Datei-Editoren, eigene Einstellungsseite) |
| `kommentare_init_config` | array | vollständige init-Optionen (z. B. `texte`) |
| `kommentare_updates` | bool | `true` — ob nach neuen Fassungen gesucht wird |
| `kommentare_update_repo` | string | `daimpad/kommentator` (Format `owner/repo`) |

Die gebündelten Assets unter `wordpress/kommentare-tool/assets/` sind Kopien der
Root-Dateien. Nach Änderungen synchronisieren:

```bash
npm run sync-plugin-assets
```

### Update-Anbindung (`updater.php`)

Das Plugin liegt nicht im WordPress-Verzeichnis und meldet neue Fassungen
deshalb selbst. Es hängt sich in `pre_set_site_transient_update_plugins` (Update
anbieten) und `plugins_api` (Details-Fenster). Der Header `Update URI` hält
wordpress.org davon ab, den Slug für sich zu beanspruchen — **erst ab
WordPress 5.8**. Für ältere Fassungen (und gegen jeden anderen Filter, der etwas
einträgt) entfernt `kommentare_update_pruefen` einen Update-Eintrag für dieses
Plugin, dessen Paket nicht von `https://github.com` kommt. Beim Löschen räumt
`uninstall.php` den Zwischenspeicher `kommentare_tool_release` mit weg.

| | |
|---|---|
| Quelle | `https://api.github.com/repos/<repo>/releases?per_page=10` |
| Es zählt | erstes Release mit Tag `wp-v*`, kein Entwurf, keine Vorabfassung, mit Anhang `kommentare-tool-<version>.zip` |
| Paketquelle | **nur** `https://` auf `github.com` — alles andere wird verworfen |
| Zwischenspeicher | 6 h bei Erfolg, 15 min nach einem Fehlschlag (`kommentare_tool_release`) |
| Bei Fehlern | nichts passiert: kein Hinweis, kein Abbruch, keine Wiederholungsschleife |
| Sofort prüfen | Link „Nach Updates suchen" in der Plugin-Liste (Nonce + `update_plugins`) |

Es wird nur gefragt, nie gemeldet: Die Anfrage trägt keine Angaben über die
Website, nur eine Kennung der Art `kommentare-tool/<version>`. Die
Release-Notizen sind fremder Text und werden vor der Anzeige maskiert — aus
`updater.php` gelangt kein HTML aus der Antwort in die Seite.

---

## Release: Plugin getrennt vom Werkzeug

Das WordPress-Plugin hat einen **eigenen, getaggten Release-Kanal** — unabhängig
vom statischen Werkzeug. So gibt es immer einen Stand, der **nur das Plugin**
enthält und direkt in WordPress installierbar ist.

| | Plugin | statisches Werkzeug |
|---|---|---|
| Tag-Schema | `wp-v<version>` (z. B. `wp-v1.9.0`) | keins nötig (läuft über GitHub Pages/`main`) |
| Version | Plugin-Header in `kommentare-tool.php` | — |
| Ergebnis | Release mit `kommentare-tool-<version>.zip` | Dateien im Repo-Root |

### ZIP lokal bauen

```bash
npm run build-plugin        # -> dist/kommentare-tool-<version>.zip
```

Das Skript (`scripts/build-plugin-zip.sh`) bricht ab, wenn

1. Header-Version, `KOMMENTARE_VERSION` und `Stable tag` in der `readme.txt`
   nicht übereinstimmen,
2. die gebündelten Assets von `kommentare.js`/`kommentare.css` abweichen
   (verhindert das Ausliefern eines veralteten Stands),
3. die PHP-Datei einen Syntaxfehler hat,
4. eine übergebene Version nicht zum Plugin-Header passt.

Das ZIP enthält genau einen Ordner `kommentare-tool/` (so erwartet es WordPress)
mit `kommentare-tool.php`, `updater.php`, `uninstall.php`, `readme.txt`,
`assets/` und `LICENSE`.

### Release veröffentlichen

Neue Plugin-Version: Version in `kommentare-tool.php` (Header **und**
`KOMMENTARE_VERSION`) sowie `Stable tag` in der `readme.txt` erhöhen, einen
Changelog-Abschnitt `= <version> =` ergänzen — dann:

```bash
git tag wp-v1.9.1 && git push origin wp-v1.9.1
```

Der Workflow `.github/workflows/release-wp-plugin.yml` baut das ZIP, zieht die
Release-Notizen aus dem passenden Changelog-Abschnitt der `readme.txt` und
veröffentlicht den Release. Alternativ ohne Tag: **Actions → „WordPress-Plugin
Release" → Run workflow** mit der Version.

> Der Workflow braucht Schreibrechte für Releases (`permissions: contents: write`
> ist gesetzt). Falls die Repo-Einstellung *Settings → Actions → General →
> Workflow permissions* auf „Read repository contents" steht, dort auf
> „Read and write permissions" umstellen.

---

## Tests

Headless-Akzeptanztest (Playwright). Deckt alle Abnahmekriterien plus
Bearbeiten, i18n, `onChange`, prefix/suffix-Disambiguierung, A11y-Attribute,
Floating-Menü, ziehbare Spalte und das Demo-Modal ab — dazu Tastatur-
Bedienung, Telefon (Touch, Tippziele) und enge Ansichten (quer, 200 % Zoom).

```bash
npm install            # installiert playwright (devDependency)
npx playwright install chromium
npm test               # Werkzeug + Plugin-Logik
npm run test-plugin    # nur die Plugin-Logik (uebersprungen ohne PHP)
```

Optional mit vorinstalliertem Chromium:

```bash
CHROMIUM_PATH=/pfad/zu/chrome node test/acceptance.mjs
```

---

## Barrierefreiheit

- Sichtbarer Tastatur-Fokus überall; `prefers-reduced-motion` respektiert.
- Markierungen sind fokussierbar (`role="button"`, `tabindex`, `aria-label`) und
  per Enter/Space aktivierbar; Notizen ebenso.
- Alles geht ohne Maus: Text, Element und Punkt kommentieren (siehe „Tastatur
  und Telefon“), bearbeiten, löschen und rückgängig machen.
- Sichtbarer Name = vorgelesener Name (WCAG 2.5.3): Die Modus-Knöpfe tragen
  kein abweichendes `aria-label`, ihren Zustand `aria-pressed`. „bearbeiten“,
  „löschen“ und „rückgängig“ hängen an den sichtbaren Namen den Anfang des
  Kommentars an — zehnmal „löschen“ in der Knopfliste hilft niemandem.
- Tippziele auf Touch-Geräten (`pointer: coarse`) mindestens 44 × 44 px; die
  Nummern an Elementen und Punkten bekommen eine unsichtbar größere
  Trefferfläche.
- Das Menü ist nie höher als der Platz über dem Menü-Knopf und scrollt sonst —
  auch auf einem Telefon quer und bei 200 % Zoom.
- Modale (Hilfe, Info) schließen per ×, Escape und Klick auf den Hintergrund.
- Responsiv bis mobil (Randspalte klappt unter den Text).

---

## Zugriffsschutz (bewusste Entscheidung)

Das Namensfeld dient der **Zuordnung**, nicht dem Zugriffsschutz. Echten Schutz
(„Name + Passwort“) realisiert der Betrieb auf Server-Ebene, z. B. per HTTP
Basic Auth (`.htaccess`) oder — in WordPress — per Login/Rollen. Geteilte
Sichtbarkeit ist asynchron und ohne Backend: exportieren → einsammeln →
importieren.
