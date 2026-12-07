# CLAUDE.md

Leitfaden für KI-Agenten (und Menschen), die in diesem Repository arbeiten.

## Projekt in einem Satz

Ein einbindbares, **statisches** Kommentar-Werkzeug (Vanilla-JS): Textstellen
markieren, kommentieren, als JSON exportieren und mehrere Exporte
zusammenführen — ohne Server, ohne Build, ohne externe Abhängigkeiten.

## Architektur & wichtige Dateien

| Pfad | Rolle |
|---|---|
| `kommentare.js` | Kernwerkzeug. `Kommentare.init(options)` → Instanz. Eine IIFE, `Instanz`-Prototyp, W3C-Konvertierung. |
| `kommentare.css` | Alle Stile, unter dem Präfix `kommentare-` gekapselt. Themebar über CSS-Variablen auf `.kommentare-scope`. |
| `demo.html` / `demo.js` | **Landingpage mit Demo** (Aufmacher, Demo, Funktionen, Einbinden, Datenschutz, Fragen). Das Werkzeug läuft nur auf `#content`. `demo.js` ist **nur** Demo-Glue, nicht Teil des Werkzeugs. |
| `demo.css` | Erscheinungsbild der Demo-Seite im **nozilla-CI**. Färbt das Werkzeug ausschließlich über dessen CSS-Variablen um — `kommentare.css` bleibt neutral. |
| `nozilla/` | Aus [nozilla-ci](https://github.com/daimpad/nozilla-ci) übernommen: Logo und zwei Schriftschnitte (OFL). Nur für die Demo-Seite. |
| `index.html` | Wurzel-Weiterleitung auf `demo.html` für GitHub Pages. |
| `deploy.php` / `.htaccess` | Nur für einen **eigenen** Webserver: GitHub-Webhook zieht den Klon nach, der selbst das Webroot ist (liegt das Geheimwort im Webroot, lehnt `deploy.php` ab); die `.htaccess` sperrt `.git/`. Auf Pages ohne Wirkung. |
| `wordpress/kommentare-tool/` | WordPress-Plugin; `assets/` sind **Kopien** von `kommentare.{js,css}`. `updater.php` holt Aktualisierungen aus den GitHub-Releases. |
| `test/acceptance.mjs` | Headless-Playwright-Test, treibt `demo.html`. Testquelle fürs Werkzeug. |
| `test/plugin-einstellungen.php` | Test der Plugin-Logik (Einstellungsseite, Filter-Vorrang, Update-Anbindung) gegen eine WordPress-Attrappe. Läuft mit, wenn PHP vorhanden ist. |
| `test/deploy.php` | Test des Auslieferungs-Endpunkts (Signatur, Ereignis, Zweig) — ohne Webserver, ohne Git. |
| `README.md` | Schicke Landingpage. |
| `UEBERBLICK.md` | Ausführliche Einordnung: was/wofür/für wen. Nicht-technisch. |
| `TECHNISCHE_DOKUMENTATION.md` | API, Datenmodell, Theming, Filter, Tests. |
| `TUTORIAL.md` | Schritt-für-Schritt Nutzung/Installation/Deploy. |

## Nicht aufweichen (Projektprinzipien)

- **Keine externen Abhängigkeiten**, kein Bundler, kein Build-Schritt, **kein
  `localStorage`**. Zustand lebt im Speicher der Sitzung.
- **Ohne Konfiguration verlässt nichts den Browser.** Die Sammelstelle
  (`webhook`) ist opt-in und muss es bleiben: leer = kein Versand, kein Knopf.
  Gemeldet werden nie IP-Adressen, nur eine anonyme Sitzungskennung
  (`sessionStorage`); ist sie aktiv, benennt der Hilfetext den Versand.
- **Datenmodell W3C-Web-Annotation-nah** beibehalten (`TextQuoteSelector` +
  `TextPositionSelector`). Verankerung: Position zuerst, Fallback über Wortlaut,
  Disambiguierung per `prefix`/`suffix`.
- **Deutsche UI-Texte**, zentral im `TEXTE`-Objekt; pro Instanz via `texte`
  überschreibbar.
- **CSS-Klassennamen stabil halten** — `kommentare.js` und `test/acceptance.mjs`
  hängen daran. Umbenennungen brechen Tests.
- Das **Namensfeld ist kein Zugriffsschutz** (nur Zuordnung). Echten Schutz
  regelt der Betrieb serverseitig (HTTP Basic Auth / WordPress-Login).
- Barrierefreiheit wahren: sichtbarer Fokus, `prefers-reduced-motion`, ARIA an
  Markierungen/Notizen/Modalen, responsiv.
- Mehrere Instanzen pro Seite dürfen sich nicht stören (instanz-lokaler Zustand,
  gescopte Abfragen); zwei Instanzen auf **demselben** Container werden abgelehnt.
- **`<body>`/`<html>` als Container erzwingen schwebende Notizen.** Das
  in-flow-Layout würde den Container umschließen und damit `<body>` aushängen —
  `document.body` wäre `null` und die ganze Seite tot. Nicht aufweichen.
- **`normalize()` nur am betroffenen Elternknoten**, nie dokumentweit: bei
  `container: body` läge sonst fremd verwaltetes DOM (Block-Editor) darunter.

## Nach jeder Änderung

1. **Tests laufen lassen** (siehe unten) — müssen grün sein.
2. Bei Änderungen an `kommentare.js`/`kommentare.css`: **Plugin-Assets
   synchronisieren**: `npm run sync-plugin-assets`.
3. Neue Funktionen: einen Check in `test/acceptance.mjs` ergänzen und Doku
   (`TECHNISCHE_DOKUMENTATION.md`, ggf. `TUTORIAL.md`, README) aktualisieren.

## Tests

```bash
npm install
npx playwright install chromium
npm test          # Werkzeug (Playwright) + Plugin-Logik (PHP)
npm run test-plugin  # nur die Plugin-Logik
npm run test-deploy  # nur die Auslieferung (deploy.php)
```

Der Test lädt `demo.html`. Das **Namens-Modal** öffnet sich erst mit „Demo
starten“ (`#demo-start`) oder wenn man vorher einen Satz markiert — eine
Landingpage verlangt nicht vor jedem Inhalt einen Namen. Die Hilfsfunktion
`load()` klickt „Demo starten“ und bestätigt das Modal (Autor „Gast“).
`window.instanz` existiert erst **nach** dem Modal.

Der Beispieltext in `#content` ist frei formulierbar, aber die Tests hängen an
drei Dingen: dem Wort „Platzhaltertext“, der Wendung „Zeichenposition im
Text“ und mindestens drei `<p>`.

## Deployment

GitHub Pages, Quelle **„GitHub Actions“** über `.github/workflows/static.yml`:
Jeder Push auf `main` lädt das Repository unverändert hoch (kein Build;
`.nojekyll` liegt im Root). Den Workflow nicht mit einem Build-Schritt
anreichern — die Dateien werden so ausgeliefert, wie sie im Repo liegen.

Daneben kann dasselbe `main` auf einem **eigenen Webserver** als Git-Klon im
Webroot liegen: `deploy.php` nimmt den GitHub-Webhook entgegen, prüft die
Signatur und macht `fetch` + `reset --hard`. Beides läuft nebeneinander, keins
weiß vom anderen. Wichtig: In `deploy.php` darf **nie** ein Geheimwort landen —
es kommt aus `KOMMENTATOR_DEPLOY_SECRET` oder einer Datei über dem Klon.

## Release: Plugin getrennt vom Werkzeug

Das **WordPress-Plugin** hat einen eigenen Release-Kanal, das statische Werkzeug
läuft weiter über Pages/`main`. Diese Trennung nicht vermischen.

- Tag-Schema **`wp-v<version>`** (z. B. `wp-v1.9.0`) → Workflow
  `.github/workflows/release-wp-plugin.yml` baut `kommentare-tool-<version>.zip`
  und veröffentlicht den Release; Notizen kommen aus dem Changelog-Abschnitt
  `= <version> =` der `wordpress/kommentare-tool/readme.txt`.
- Vor dem Tag: Version an **drei** Stellen erhöhen — Plugin-Header,
  `KOMMENTARE_VERSION`, `Stable tag` in der `readme.txt` — plus Changelog-
  Abschnitt. `npm run build-plugin` prüft das und bricht bei Abweichung ab
  (auch bei nicht synchronisierten Assets).
- `dist/` ist Build-Ausgabe und liegt in `.gitignore`.
- **Der Tag-Push scheitert in Agenten-Umgebungen an HTTP 403.** Dann den
  Workflow von Hand auslösen (`workflow_dispatch`, Version eintragen) — der
  Release-Schritt legt den Tag selbst an, und zwar auf genau den gebauten
  Commit (`target_commitish`). Von Hand geht das nur aus `main`.
- **Der Release-Workflow lässt erst `npm test` laufen** (Browser, Plugin,
  Auslieferung) und baut nur, wenn alles grün ist. Tests nicht umgehen — ein
  Release erreicht über das Auto-Update sofort alle Seiten.
- **Installierte Plugins ziehen sich das Update selbst** (`updater.php`, ab
  1.17.0). Der Release ist damit die Auslieferung: Der Anhang muss
  `kommentare-tool-<version>.zip` heißen und an einem `wp-v*`-Tag hängen,
  sonst findet ihn niemand.

## Git-Workflow

- Entwicklung auf einem Feature-Branch, PR gegen `main`.
- Ist der zugehörige PR bereits **gemergt**, gilt Folgearbeit als frische
  Änderung: Branch neu von `origin/main` ziehen und einen **neuen** PR öffnen —
  nicht auf gemergter Historie stapeln.
- Commits/PRs klar und auf Deutsch beschreiben.

## Konventionen

- Reines ES5-taugliches JS in `kommentare.js` (var, Funktionsausdrücke) — es
  soll ohne Transpiler überall laufen.
- CSS: neue Regeln unter dem `kommentare-`-Präfix; Farben/Radien/Schatten als
  CSS-Variablen, damit alles themebar bleibt.
- **Erscheinungsbild gehört in `demo.css`, nicht in `kommentare.css`.** Die
  Demo trägt das nozilla-CI (Papier `#FFFEE5`, Tinte `#000`, Signal-Grün
  `#00FF9C` nur für Aktionen, Radius immer 0, harte Versatz-Schatten). Das
  Werkzeug selbst bleibt farblich neutral — sonst kann es niemand sonst
  einsetzen.
- **Keine Farb-Emoji** — weder in der Oberfläche noch in den Exporten noch in
  der Doku. Sie lassen sich nicht einfärben, nicht themen und sehen auf jedem
  System anders aus; das CI schließt sie aus. Einfarbige Zeichen als Symbol
  (`☰`, `☾`/`☀`, `⬚`, `◆`) sind in Ordnung.
- **Auch in `demo.css` Farben aus den Variablen nehmen, nie festes `#000`.**
  Sonst steht im Dunkelmodus schwarze Schrift auf schwarzer Fläche. Fest
  schwarz bleibt nur, was auf dem Signal-Grün liegt — das wechselt mit dem
  Modus nicht.
- Keine `console.log`-Reste, keine toten Optionen.
