# Tutorial — Nutzung, Installation & Einsatz

Dieses Tutorial führt Schritt für Schritt durch das Kommentar-Werkzeug: erst
ausprobieren, dann in eine eigene Seite einbinden, bedienen, Kommentare teilen,
in WordPress installieren und schließlich veröffentlichen.

**Inhalt**

1. [In 1 Minute ausprobieren](#1-in-1-minute-ausprobieren)
2. [In eine eigene Seite einbinden](#2-in-eine-eigene-seite-einbinden)
3. [Bedienung (für Nutzer:innen)](#3-bedienung-für-nutzerinnen)
4. [Kommentare teilen & zusammenführen](#4-kommentare-teilen--zusammenführen)
5. [In WordPress installieren](#5-in-wordpress-installieren)
6. [Veröffentlichen auf GitHub Pages](#6-veröffentlichen-auf-github-pages)
7. [Echten Zugriffsschutz einrichten](#7-echten-zugriffsschutz-einrichten)
8. [Kommentare in einem Google Sheet sammeln](#8-kommentare-in-einem-google-sheet-sammeln)
9. [Problembehebung](#9-problembehebung)

---

## 1. In 1 Minute ausprobieren

Kein Server, kein Build nötig.

1. Repository herunterladen (grüner „Code“-Button → *Download ZIP*, oder
   `git clone`).
2. `demo.html` im Browser öffnen (Doppelklick).
3. **Demo starten** (oder gleich einen Satz im Beispieltext markieren) →
   Namen eingeben → **Übernehmen**. Hell oder dunkel lässt sich vorher oben
   rechts umschalten.
4. Im Text mit der Maus eine Stelle markieren → Kommentar eintippen →
   **Speichern**.

Fertig. Über den Button **☰ unten rechts** erreichst du alle Funktionen.

---

## 2. In eine eigene Seite einbinden

**Wohin kommt was?**

- Das **`<link>`** gehört in den **`<head>`**.
- Das **`<script src="kommentare.js">`** und der **`init`-Aufruf** gehören ganz
  ans **Ende**, direkt **vor `</body>`** (nach dem Inhalt) — nicht in den `<head>`
  und nicht vor den zu kommentierenden Bereich.

### Variante A — ganze Seite (empfohlen, inkl. Header & Footer)

Nichts am Markup ändern; die Seite bleibt unverändert, die Notizen schweben:

```html
<head>
  <link rel="stylesheet" href="kommentare.css">
</head>
<body>
  … deine komplette Seite (Header, Inhalt, Footer) …

  <!-- ganz unten, vor </body> -->
  <script src="kommentare.js"></script>
  <script>
    Kommentare.init({
      container: 'body',      // die ganze Seite ist kommentierbar
      notes: 'floating',      // Notizen schweben (Seite wird NICHT umgebaut)
      autor: 'Vorname Nachname'
    });
  </script>
</body>
```

> Wenn früher „das Feld zum Kommentieren oberhalb der Seite" erschien, lag das
> an der in-flow-Variante (`notes: 'inline'`), die eine Randspalte/Leiste in die
> Seite einbaut. Mit **`notes: 'floating'`** passiert das nicht — nichts wird in
> den Seitenfluss eingefügt.

### Variante B — nur ein Inhaltsbereich (Randspalte neben dem Text)

```html
<div data-kommentierbar>
  … dein Fließtext …
</div>
<script src="kommentare.js"></script>
<script>
  Kommentare.init({
    container: '[data-kommentierbar]',
    autor: 'Vorname Nachname',
    toolbarMode: 'floating',
    themeToggle: true
  });
</script>
```

Hier erzeugt das Werkzeug Randspalte und Menü selbst. Der Container sollte dann
**nur den Fließtext** umfassen (keine Sidebar), sonst verschieben sich die
gespeicherten Zeichenpositionen.

`kommentare.css` und `kommentare.js` müssen erreichbar sein (Pfade ggf. anpassen).
Alle Optionen: [Technische Dokumentation](TECHNISCHE_DOKUMENTATION.md).

---

## 3. Bedienung (für Nutzer:innen)

| Aktion | So geht’s |
|---|---|
| **Markieren & kommentieren** | Textstelle mit der Maus markieren → Text eingeben → Speichern. Das Feld zitiert die Stelle, und sie bleibt markiert, solange du schreibst |
| **… auf dem Telefon** | Auswahl ziehen, bis sie passt → „Kommentieren“ unter der Auswahl antippen |
| **… mit der Tastatur** | Umschalt + Pfeiltasten (Caret-Browsing, F7) → Umschalt loslassen |
| **Element kommentieren** | Knopf „Element kommentieren“ über den Notizen → Box/Bild anklicken → Text eingeben. Ohne Maus: ↓/↑ steuert an, Enter wählt, Esc beendet |
| **Punkt anheften** | Knopf „Punkt anheften“ über den Notizen → genaue Stelle anklicken → Text eingeben. Ohne Maus wie oben; der Punkt sitzt dann in der Mitte des Elements |
| **Notiz ↔ Markierung** | Klick auf eine Markierung, ein Element-Badge oder eine Notiz hebt beide hervor |
| **Bearbeiten / Löschen** | Bei den eigenen Notizen über „bearbeiten“ / „löschen“ — auch per Tastatur. Nach dem Löschen steht für zehn Sekunden „rückgängig“ an derselben Stelle |
| **Entwurf verwerfen** | „Abbrechen“, oder zweimal Esc — ein einzelnes Esc warnt nur, damit getippter Text nicht aus Versehen verschwindet |
| **Notizspalte breiter ziehen** | Am Griff zwischen Text und Notizen ziehen |
| **Alle Funktionen** | Button **☰ unten rechts** öffnet das Menü |
| **Herunterladen** | „Kommentare (JSON)“ oder „Notizen (Markdown)“ im Menü |
| **Als PDF / drucken** | öffnet den Druckdialog → „Als PDF speichern“ (Bedienelemente werden ausgeblendet) |
| **Per E-Mail senden** | lädt die Datei herunter und öffnet einen E-Mail-Entwurf (falls konfiguriert) |
| **Hilfe** | „?“ im Menü zeigt die Kurzanleitung |
| **Hell/Dunkel** | ☾/☀ im Menü — auf der Demo-Seite auch oben rechts im Seitenkopf und im Namens-Modal |

Kommentare bleiben im Browser der Sitzung — bis du sie exportierst.

---

## 4. Kommentare teilen & zusammenführen

Es gibt **kein Backend**. Teilen läuft asynchron in drei Schritten:

1. **Exportieren:** Jede:r lädt über *Kommentare (JSON)* eine JSON-Datei mit
   den eigenen Kommentaren herunter (Dateiname enthält Namen und Datum).
2. **Einsammeln:** Die betreibende Person sammelt die JSON-Dateien ein
   (z. B. per E-Mail/Upload).
3. **Zusammenführen:** Auf derselben Seite über *Kommentare laden* alle Dateien
   auswählen. Die Notizen erscheinen nebeneinander, **dedupliziert nach `id`**,
   mit den Namen der jeweiligen Autor:innen. Kommt eine Notiz in einer
   **neueren Fassung** (später bearbeitet), gilt der neuere Text — egal in
   welcher Reihenfolge die Dateien geladen werden.

> **Tipp:** Mit einem echten Namen statt „Gast“ erkennt das Werkzeug die eigene
> Datei von gestern wieder und lässt sie weiter bearbeiten. Notizen anderer
> „Gast“-Dateien bleiben fremd — man kann sie lesen, aber nicht ändern.

Damit die Markierungen exakt sitzen, muss der zugrunde liegende **Text
unverändert** sein. Jede Export-Datei enthält `source` (URL) und `sourceTitle`,
sodass klar bleibt, zu welcher Seite sie gehört.

---

## 5. In WordPress installieren

**Variante A — Plugin (empfohlen)**

1. **ZIP herunterladen** — im Repository unter
   [**Releases**](https://github.com/daimpad/kommentator/releases) den neuesten
   Eintrag „WordPress-Plugin *x.y.z*" öffnen und `kommentare-tool-x.y.z.zip`
   herunterladen. (Diese Releases enthalten **nur das Plugin**.)
   *Alternativ selbst bauen:* `npm run build-plugin` → `dist/`.
2. WordPress-Admin → **Plugins → Installieren → Plugin hochladen** → ZIP wählen.
3. Aktivieren. Fertig — die **ganze Seite** ist kommentierbar, im **Frontend
   wie im Backend** (wp-admin): Inhalt, Header, Footer, Admin-Menü und
   Adminleiste. Der Knopf für alle Funktionen sitzt unten rechts.

> **Aktualisieren:** Ab 1.17.0 meldet sich das Plugin selbst. Neue Fassungen
> erscheinen wie bei jedem anderen Plugin unter **Plugins** und
> **Dashboard → Aktualisierungen** — mit „Details anzeigen", Ein-Klick-Update
> und dem Schalter für automatische Updates. Dafür fragt das Plugin höchstens
> alle sechs Stunden bei GitHub nach; es wird nur gefragt, nie gemeldet.
> Ungeduldig? In der Plugin-Liste steht **„Nach Updates suchen"**.
> Abschalten: `add_filter('kommentare_updates', '__return_false');` — dann
> wieder von Hand: neues ZIP hochladen und die vorhandene Version ersetzen
> lassen. Wer noch 1.16.1 oder älter installiert hat, macht diesen einen
> Schritt einmal von Hand; danach läuft es von allein.
>
> **Löschen** (nicht nur deaktivieren) entfernt auch die gespeicherten
> Einstellungen inklusive der Sammelstellen-Adresse.

> **In Eingabefeldern und Editoren** (Textfelder, Block-Editor) löst das
> Markieren von Text absichtlich *keinen* Kommentar aus — dort schreibt man.
> Diese Bereiche lassen sich über **„Element kommentieren"** oder **„Punkt
> anheften"** kommentieren.

### Einstellen — ohne Code

**Einstellungen → Kommentator** (oder der Link *Einstellungen* in der
Plugin-Liste). Dort lässt sich eintragen:

| Feld | Wofür |
|---|---|
| **Adresse der Sammelstelle** | Kommentare in einer zentralen Tabelle sammeln (siehe [Abschnitt 8](#8-kommentare-in-einem-google-sheet-sammeln)); leer = aus |
| **Jede Änderung automatisch melden** | aus = nur der Knopf „Alle senden" schickt |
| **Laden im Frontend / im Backend** | je einzeln abschaltbar |
| **Im Frontend nur angemeldete Nutzer:innen** | **Standard: an.** Abhaken nur, wenn Rückmeldungen von nicht angemeldeten Personen erwünscht sind — mit Sammelstelle kann dann jede:r in deine Tabelle schreiben |
| **Kommentierbarer Bereich** | CSS-Selektor; Standard `body` = ganze Seite. Nur der Inhalt: `.wp-block-post-content` |
| **E-Mail-Empfänger** | für „Per E-Mail senden"; leer = Knopf aus |

### Feiner justieren — per Filter

Alles Weitere (Element-/Punkt-Kommentare, Theme-Umschalter, Nur-Lesen, eigene
Texte) läuft über Filter in der `functions.php` deines Themes. Ein Filter hat
dabei immer **Vorrang** vor der gespeicherten Einstellung:

```php
// nur für eingeloggte Nutzer:innen
add_filter('kommentare_should_load', function ($load) { return $load && is_user_logged_in(); });
// Punkt-Kommentare abschalten
add_filter('kommentare_points', '__return_false');
// nur ansehen, keine neuen Kommentare
add_filter('kommentare_read_only', '__return_true');
```

Weitere Filter: siehe `wordpress/kommentare-tool/readme.txt` und die
[Technische Dokumentation](TECHNISCHE_DOKUMENTATION.md#wordpress-plugin).

**Variante B — Child-Theme**

`kommentare.css`/`kommentare.js` ins Theme legen und per
`wp_enqueue_style`/`wp_enqueue_script` einbinden, dann per
`wp_add_inline_script` den `init`-Aufruf mit `container: '.entry-content'`
ergänzen.

---

## 6. Veröffentlichen auf GitHub Pages

Die statischen Dateien lassen sich direkt als Website ausliefern.

1. Repository nach GitHub pushen (Dateien im Root).
2. Repo → **Settings → Pages**.
3. **Build and deployment → Source:** „**GitHub Actions**“. Der passende
   Workflow liegt bei: `.github/workflows/static.yml` lädt das Repository
   unverändert hoch — gebaut wird nichts.
4. Nach ~1–2 Minuten ist die Seite unter
   `https://<name>.github.io/<repo>/` erreichbar. `index.html` leitet auf
   `demo.html` weiter.

Jeder weitere Push auf `main` stößt den Workflow an und veröffentlicht neu
(Verlauf unter **Actions → „Deploy static content to Pages“**). Falls du den
alten Stand siehst: hart neu laden (Strg/Cmd + Shift + R) oder privates
Fenster — GitHubs CDN cacht einige Minuten.

> Ebenso möglich ist „**Deploy from a branch**“ (`main`, `/ (root)`). Dann
> `static.yml` entfernen — sonst läuft bei jedem Push ein zweiter
> Veröffentlichungsweg, der scheitert.

### Auf einen eigenen Webserver ausliefern

Wer die Seite lieber unter eigener Adresse betreibt, legt das Repository als
**Git-Klon in den Webroot** und lässt es sich nach jedem Push selbst
aktualisieren. Dafür liegen zwei Dateien bereit: `deploy.php` (der Auslöser)
und `.htaccess` (die Absicherung).

**Der Klon muss das Webroot selbst sein** (`DocumentRoot` zeigt auf den
Klon), nicht ein Unterordner davon. Geheimwort und Protokoll liegen eine Ebene
über dem Klon — bei einem Unterordner wäre das noch im Netz, die Datei unter
`https://deine-domain/.kommentator-deploy-secret` abrufbar. `deploy.php` merkt
das und lehnt dann mit `503` ab, statt ein öffentliches Geheimwort zu nutzen.
Geht es nicht anders, das Geheimwort als Umgebungsvariable
`KOMMENTATOR_DEPLOY_SECRET` setzen.

**Zuerst das Wichtigste: `.git/` gehört nicht ins Web.** Ein Klon im Webroot
macht sonst die vollständige Historie öffentlich lesbar — probier
`https://deine-domain/.git/config`. Die mitgelieferte `.htaccess` sperrt das
(Apache) — aber nur, wenn Apache sie auch liest: Im `<Directory>`-Block des
Webroots braucht es `AllowOverride All` (mindestens
`AllowOverride FileInfo AuthConfig Indexes Options`). Viele Distributionen
stehen ab Werk auf `AllowOverride None`; dann wird die Datei still ignoriert.
Die Probe oben muss **404** liefern.

Für **nginx** gibt es kein Gegenstück; dort in den Server-Block, und zwar
**vor** den PHP-Block (`location ~ \.php$`) — nginx nimmt den ersten passenden
regulären Ausdruck:

```nginx
location ^~ /.well-known/ { }      # Let's Encrypt muss hier durch
location ~ /\.      { deny all; }  # .git, .github, .kommentator-* …
location ~ ^/(test|scripts|wordpress|node_modules|dist)/ { deny all; }
location = /kommentator-deploy.log { deny all; }
```

**Einrichten — vier Schritte:**

1. **Klonen** (falls noch nicht geschehen):

   ```bash
   cd /pfad/zum/webroot
   git clone https://github.com/daimpad/kommentator.git .
   ```

2. **Geheimwort würfeln und ablegen** — eine Ebene **über** dem Klon, damit es
   nie ausgeliefert werden kann:

   ```bash
   openssl rand -hex 32 > ../.kommentator-deploy-secret
   chmod 600 ../.kommentator-deploy-secret
   ```

   Alternativ als Umgebungsvariable `KOMMENTATOR_DEPLOY_SECRET`.

3. **Haken in GitHub setzen:** Repo → **Settings → Webhooks → Add webhook**

   | Feld | Wert |
   |---|---|
   | Payload URL | `https://deine-domain/deploy.php` |
   | Content type | `application/json` |
   | Secret | derselbe Wert wie in Schritt 2 |
   | Events | nur **„Just the push event"** |

4. **Probe:** GitHub schickt beim Anlegen sofort ein `ping`. Unter *Recent
   Deliveries* muss **200** mit dem Rumpf `pong` stehen. Danach einmal auf
   `main` pushen — die Antwort lautet dann
   `Ausgeliefert: main -> <kurze Kennung>`.

**Was dabei passiert:** `deploy.php` prüft die Signatur (`X-Hub-Signature-256`)
mit `hash_equals` über den rohen Rumpf, und zwar **bevor** es den Inhalt
überhaupt ansieht. Erst danach wird genau der Zweig `main` geholt (ohne Tags) und mit
`git reset --hard origin/main` ausgeliefert. Alles andere wird abgewiesen:
falsche Signatur (401), anderer Zweig oder ein Tag-Push wie `wp-v1.17.0` (202,
folgenlos), GET statt POST (405). Kommt ein Push, während noch ausgeliefert
wird, geht er nicht verloren: Er wird direkt im Anschluss nachgeholt (202). Ein Protokoll landet als
`kommentator-deploy.log` neben dem Geheimwort, also außerhalb des Webroots —
läge es im Webroot, schreibt `deploy.php` gar keins.

> **Der Klon ist eine Auslieferung, kein Arbeitsplatz.** `reset --hard`
> verwirft lokale Änderungen an versionierten Dateien — das ist die Absicht.
> Wer dort direkt etwas anpassen will, macht es im Repository und pusht.

**Wenn nichts passiert**, steht die Antwort in GitHub unter *Recent
Deliveries*:

| Antwort | Ursache |
|---|---|
| `404` | `.htaccess` sperrt zu viel, oder PHP läuft für diesen Pfad nicht |
| `401 Signatur ungueltig` | Geheimwort in GitHub und auf dem Server stimmen nicht überein |
| `503 … laege im Webroot` | Der Klon liegt in einem Unterordner des Webroots; das Geheimwort wäre öffentlich. Klon zum Webroot machen oder `KOMMENTATOR_DEPLOY_SECRET` setzen |
| `503 Nicht eingerichtet` | Geheimwort fehlt oder ist für den PHP-Benutzer nicht lesbar — liegt die Datei am richtigen Ort (eine Ebene über dem Klon), und gehört sie dem Benutzer, unter dem PHP läuft? (`chown`/`chgrp` statt nur `chmod 600`) |
| `501 Der Server erlaubt keine Befehle` | `exec()` ist abgeschaltet (häufig bei Shared Hosting) — dann geht es nur über SSH oder einen Cron-Abgleich |
| `500 Auslieferung fehlgeschlagen` | Details in `../kommentator-deploy.log` — meist Rechte oder Gits „dubious ownership" (deshalb setzt das Skript `safe.directory`) |
| `202 Anderer Zweig` | erwartet wird `main`; anderer Zweig via `KOMMENTATOR_DEPLOY_BRANCH` |
| `202 Läuft bereits` | kein Fehler — die laufende Auslieferung holt diesen Stand gleich mit |

---

## 7. Echten Zugriffsschutz einrichten

Das Namensfeld ist **kein** Passwortschutz. Wer den Zugang beschränken will,
regelt das serverseitig, z. B. per HTTP Basic Auth (Apache):

`.htaccess`:

```apache
AuthType Basic
AuthName "Kommentierung"
AuthUserFile /absoluter/pfad/zu/.htpasswd
Require valid-user
```

`.htpasswd` erzeugen (Benutzer „anna“):

```bash
htpasswd -c /absoluter/pfad/zu/.htpasswd anna
```

`AuthUserFile` gehört **außerhalb** des Webroots. Und: Liegt der Kommentator
als Git-Klon mit `deploy.php` auf dem Server, nicht die versionierte
`.htaccess` des Klons ändern — `reset --hard` setzt sie bei der nächsten
Auslieferung zurück. Stattdessen in die Server-Konfiguration
(`<Directory>`-Block des vHosts). GitHub kann sich nicht anmelden; den
Auslöser deshalb ausnehmen:

```apache
<Directory /pfad/zum/klon>
  AuthType Basic
  AuthName "Kommentierung"
  AuthUserFile /absoluter/pfad/zu/.htpasswd
  Require valid-user
  # GitHub-Webhook: kann sich nicht anmelden, ist durch die Signatur geschützt
  <Files "deploy.php">
    Require all granted
  </Files>
</Directory>
```

In WordPress übernehmen das Login/Rollen bzw. der Filter
`kommentare_should_load`.

---

## 8. Kommentare in einem Google Sheet sammeln

Ohne Backend läuft das Teilen asynchron (Abschnitt 4). Wenn stattdessen **viele
Kommentierende auf vielen Seiten in einer einzigen Tabelle** zusammenlaufen
sollen, gibt es einen optionalen Weg: eine **Sammelstelle**. Das Werkzeug meldet
jede Änderung an eine Adresse; dahinter hängt ein kleines Google-Apps-Script,
das die Zeile ins Sheet schreibt. Kein Server, keine Datenbank, kein Hosting.

> Ohne `webhook` bleibt alles wie bisher: es verlässt kein Kommentar den Browser.

### Schritt 1 — Tabelle anlegen

Neues Google Sheet erstellen, z. B. „Kommentare“. Die Kopfzeile legt das Skript
selbst an.

### Schritt 2 — Apps Script einfügen

Im Sheet: **Erweiterungen → Apps Script**. Den vorhandenen Code durch diesen
ersetzen und speichern:

```javascript
/* Nimmt Meldungen des Kommentar-Werkzeugs entgegen und schreibt sie ins Sheet.
   Vorhandene Kommentar-IDs werden aktualisiert statt doppelt angelegt. */
const BLATT = 'Kommentare';
const SPALTEN = ['Zeitpunkt', 'Seiten-URL', 'Seitentitel', 'Autor:in', 'Art',
                 'Aktion', 'Markierte Stelle', 'Kommentar', 'Kommentar-ID',
                 'Sitzung', 'Browser', 'Sprache', 'Bildschirm'];
const SPALTE_ID = 9; // Position von 'Kommentar-ID' in SPALTEN

// Gemeinsames Geheimwort — denselben Wert unter „Einstellungen → Kommentator"
// ins Feld „Geheimwort" eintragen. Leer lassen = keine Prüfung (nicht
// empfohlen, sobald die Seite öffentlich erreichbar ist).
const GEHEIMWORT = 'hier-dein-langes-zufaelliges-wort';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000); // gleichzeitige Meldungen nacheinander abarbeiten
  try {
    const daten = JSON.parse(e.postData.contents);
    // Fremde Einträge abweisen: die Adresse steht im Seitenquelltext und
    // lässt sich nicht geheim halten, das Geheimwort schon.
    if (GEHEIMWORT && daten.token !== GEHEIMWORT) {
      return ContentService.createTextOutput('abgelehnt');
    }
    const blatt = holeBlatt();
    const letzte = blatt.getLastRow();
    const ids = letzte > 1
      ? blatt.getRange(2, SPALTE_ID, letzte - 1, 1).getValues().map(r => String(r[0]))
      : [];

    (daten.eintraege || []).forEach(k => {
      const zeile = [k.zeitpunkt, k.seitenUrl, k.seitenTitel, k.autor, k.art,
                     k.aktion, k.stelle, k.kommentar, k.kommentarId, k.sitzung,
                     k.userAgent, k.sprache, k.bildschirm];
      const pos = ids.indexOf(String(k.kommentarId));
      if (pos >= 0) {
        blatt.getRange(pos + 2, 1, 1, zeile.length).setValues([zeile]);
      } else {
        blatt.appendRow(zeile);
        ids.push(String(k.kommentarId));
      }
    });
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function holeBlatt() {
  const datei = SpreadsheetApp.getActiveSpreadsheet();
  let blatt = datei.getSheetByName(BLATT) || datei.insertSheet(BLATT);
  if (blatt.getLastRow() === 0) {
    blatt.appendRow(SPALTEN);
    blatt.setFrozenRows(1);
  }
  return blatt;
}
```

### Schritt 3 — Als Web-App veröffentlichen

**Bereitstellen → Neue Bereitstellung → Typ „Web-App“**, dann:

| Einstellung | Wert |
|---|---|
| Ausführen als | **Ich** (dein Google-Konto) |
| Zugriff | **Jeder** |

Beim ersten Mal fragt Google nach Berechtigungen — bestätigen. Danach die
angezeigte Adresse kopieren; sie endet auf `/exec`.

> „Zugriff: Jeder“ ist nötig, weil die kommentierenden Browser nicht bei Google
> angemeldet sind. Wer die Adresse kennt, kann Zeilen schreiben — sie gehört
> also nicht in öffentlich einsehbaren Code, wenn das stört. Nach jeder
> Skript-Änderung: **Bereitstellen → Bereitstellungen verwalten → bearbeiten →
> neue Version**, sonst läuft weiter der alte Stand.

### Schritt 4 — Adresse und Geheimwort eintragen

**WordPress** — im Backend: **Einstellungen → Kommentator**, die `/exec`-Adresse
ins Feld *Adresse* und dasselbe Geheimwort wie im Skript ins Feld *Geheimwort*.
Speichern, fertig.

**Statische Einbindung** (`demo.js` bzw. dein Start-Code):

```js
Kommentare.init({
  container: '[data-kommentierbar]',
  autor: name,
  webhook: 'https://script.google.com/macros/s/AKfycb…/exec',
  webhookToken: 'hier-dein-langes-zufaelliges-wort'
});
```

> **Wozu das Geheimwort?** Die `/exec`-Adresse steht im Seitenquelltext — bei
> einem Werkzeug, das im Browser läuft, geht das nicht anders. Ohne Prüfung
> könnte jede:r, der sie liest, Zeilen in deine Tabelle schreiben. Mit
> Geheimwort weist das Skript alles ab, was den richtigen Wert nicht mitbringt.
> Nimm eine lange Zufallszeichenkette, keinen Namen.

<details>
<summary>Alternativ per <code>functions.php</code></summary>

```php
add_filter('kommentare_webhook', function () { return 'https://script.google.com/macros/s/AKfycb…/exec'; });
add_filter('kommentare_webhook_token', function () { return 'hier-dein-langes-zufaelliges-wort'; });
```

Filter haben Vorrang vor den gespeicherten Einstellungen.
</details>

Fertig. Ab jetzt landet jeder neue, geänderte und gelöschte Kommentar
automatisch als Zeile in der Tabelle — von jeder Seite, auf der das Werkzeug
läuft. Im Menü erscheint zusätzlich **„Alle senden“**, das alle eigenen
Kommentare noch einmal komplett schickt.

### Was in der Tabelle steht

Zeitpunkt · Seiten-URL · Seitentitel · Autor:in · Art (Text/Element/Punkt) ·
Aktion (neu/geändert/gelöscht) · markierte Stelle · Kommentar · Kommentar-ID ·
Sitzung · Browser · Sprache · Bildschirm.

**Keine IP-Adresse.** Weder Browser-JS noch Apps Script bekommen sie zu sehen —
dafür bräuchte es einen vorgeschalteten Proxy (z. B. Cloudflare Worker). Sie ist
außerdem ein personenbezogenes Datum und damit DSGVO-relevant. Stattdessen gibt
es eine **anonyme Sitzungskennung**, die die Meldungen eines Tabs gruppiert und
beim Schließen verfällt. Ist die Sammelstelle aktiv, sagt der „?“-Hilfetext das
den Kommentierenden ausdrücklich.

### Grenzen

| Punkt | Bedeutung |
|---|---|
| Keine Empfangsbestätigung | Der Versand ist „abschicken und gut“ (CORS lässt keine lesbare Antwort zu). „Alle senden“ ist das Netz; Doppelte fängt die Kommentar-ID ab. |
| Kein Rückkanal | Die Tabelle füllt sich, aber die Seite liest **nicht** aus ihr. Gemeinsames Sehen läuft weiterhin über „Kommentare laden“ (Abschnitt 4). |
| Datenschutzerklärung | Unter *Werkzeuge → Datenschutz* liegt ein fertiger Textbaustein, sobald das Plugin aktiv ist. |
| Öffentliche Adresse | Die `/exec`-Adresse steht im Seitenquelltext — bei einem Client-Werkzeug unvermeidbar. Zwei Gegenmittel, beide ab Werk vorgesehen: das **Geheimwort** (das Skript weist fremde Einträge ab) und **„Im Frontend nur angemeldete Nutzer:innen"** (Vorgabe). In WordPress lädt der Browser Adresse und Geheimwort erst nach der Anmeldung nach — im HTML stehen sie nicht mehr. |
| Apps-Script-Kontingente | Für Review-Runden weit ausreichend; bei sehr hohem Aufkommen sind Cloudflare Worker oder Airtable die robustere Wahl — die Adresse tauschst du einfach aus, die Nutzlast bleibt gleich. |

Aufbau der Nutzlast: [Technische Dokumentation](TECHNISCHE_DOKUMENTATION.md).

---

## 9. Problembehebung

| Symptom | Ursache / Lösung |
|---|---|
| Markierungen sitzen nach Reload falsch | Der Text hat sich geändert. Für exakte Verankerung Text stabil halten. |
| Auf GitHub Pages erscheint der alte Stand | CDN-Cache: hart neu laden oder privates Fenster; unter **Actions** prüfen, ob „Deploy static content to Pages“ durchgelaufen ist. |
| Menü/Notizen fehlen | Stimmt der `container`-Selektor? Wird `kommentare.js` geladen (Konsole prüfen)? |
| Positionen verschieben sich | Container umfasst zu viel (Sidebar/Widgets). Enger fassen. |
| Nichts lässt sich markieren | `readOnly: true` gesetzt? Oder Auswahl außerhalb des Containers. |

Mehr Details: [Technische Dokumentation](TECHNISCHE_DOKUMENTATION.md).
