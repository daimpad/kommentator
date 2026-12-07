=== Kommentare (Textstellen-Annotation) ===
Contributors: daimpad
Tags: annotation, kommentare, markierung, feedback, review
Requires at least: 5.0
Tested up to: 6.8
Requires PHP: 7.0
Stable tag: 1.21.0
License: MIT
License URI: https://opensource.org/licenses/MIT

Textstellen markieren und kommentieren, als JSON exportieren, Rückmeldungen zusammenführen. Ohne Backend, ohne externe Abhängigkeiten.

== Beschreibung ==

Dieses Plugin bindet das statische Kommentar-Werkzeug (kommentare.css +
kommentare.js) ein — ab Werk auf allen Seiten im Frontend (für angemeldete
Nutzer:innen) und im Backend. Nutzer:innen markieren
Textstellen mit der Maus (oder per Touch), erfassen Kommentare in einer
Randspalte und laden ihre eigenen Kommentare als JSON herunter. Der Betrieb
sammelt die Dateien ein und liest sie über „Kommentare laden" gemeinsam ein –
alle Notizen erscheinen dann nebeneinander.

Der Zustand bleibt im Speicher der Sitzung (kein localStorage, kein Backend).

Optional lässt sich eine zentrale Sammelstelle hinterlegen (Einstellungsseite
oder Filter `kommentare_webhook`): dann melden sich neue Kommentare zusätzlich automatisch
an eine Adresse – z. B. an ein Google-Apps-Script-Web-App vor einem Google
Sheet. So laufen viele Kommentierende auf vielen Seiten in einer Tabelle
zusammen. Ohne Adresse verlässt kein Kommentar den Browser.

= Zugriffsschutz =

Das Namensfeld dient nur der Zuordnung, nicht dem Schutz. Echten Schutz regelt
der Betrieb per WordPress-Login/Rollen (Filter `kommentare_should_load`) oder
per HTTP Basic Auth in der .htaccess.

== Installation ==

1. Ordner `kommentare-tool` nach `wp-content/plugins/` hochladen
   (oder als ZIP über „Plugins > Installieren > Plugin hochladen").
2. Plugin „Kommentare (Textstellen-Annotation)" aktivieren.
3. Fertig – die ganze Seite ist kommentierbar, im **Frontend wie im Backend**
   (wp-admin). Der Knopf für alle Funktionen sitzt unten rechts.

Hinweis: In Eingabefeldern und Editoren (Textfelder, Block-Editor) löst das
Markieren von Text absichtlich keinen Kommentar aus – dort schreibt man. Solche
Bereiche lassen sich weiterhin über „Element kommentieren" oder „Punkt anheften"
kommentieren.

== Einstellungen (Backend) ==

Unter **Einstellungen → Kommentator** lässt sich das Wesentliche eintragen,
ohne Code anzufassen:

* **Adresse der Sammelstelle** – leer = aus (dann verlässt kein Kommentar den
  Browser). Mit Adresse landen neue Kommentare automatisch in der Tabelle.
* **Geheimwort** – wird bei jeder Meldung mitgeschickt; das Apps Script weist
  Einträge ohne den richtigen Wert ab. Empfohlen, sobald eine Sammelstelle
  läuft. Es hält Fremde fern, nicht die eigenen Nutzer:innen: Adresse und
  Geheimwort erreichen den Browser jeder Person, die das Werkzeug lädt.
* **Automatisch melden** – aus = nur der Knopf „Alle senden" schickt.
* **Laden im Frontend / im Backend** – je einzeln an- und abschaltbar.
* **Im Frontend nur angemeldete Nutzer:innen** – **ab Werk eingeschaltet.** Die
  Adresse der Sammelstelle erreicht jeden Browser, der das Werkzeug lädt, und
  lässt sich nicht geheim halten; ohne diesen Haken könnte auf einer öffentlichen Seite jede:r in deine
  Tabelle schreiben. Nur abhaken, wenn Rückmeldungen von nicht angemeldeten
  Personen ausdrücklich erwünscht sind.
* **Kommentierbarer Bereich** – CSS-Selektor, Standard `body`.
* **E-Mail-Empfänger** – für „Per E-Mail senden"; leer = Knopf aus.

Die Filter unten funktionieren unverändert weiter und haben **Vorrang**: die
gespeicherte Einstellung ist nur der Vorgabewert. Wer schon per functions.php
konfiguriert hat, muss nichts ändern.

== Anpassung (Filter) ==

* `kommentare_container_selector` (string) – CSS-Selektor des kommentierbaren
  Bereichs. Standard: `body` (ganze Seite inkl. Header/Footer). Auf den Inhalt
  einschränken: `.entry-content` bzw. `.wp-block-post-content`.
* `kommentare_notes` (string) – `'floating'` (Notizen schweben, Seite bleibt
  unverändert – Standard) oder `'inline'` (Notizen als Randspalte, baut die
  Seite um; nur für einen abgegrenzten Inhaltscontainer sinnvoll).
* `kommentare_should_load` (bool) – ob im Frontend geladen wird. Standard: die
  Einstellung (Frontend an, ab Werk nur für Angemeldete). Einschränken z. B.
  auf `is_singular()`. Wer damit Gäste zulässt oder aussperrt, filtert
  `kommentare_rest_erlaubt` mit.
* `kommentare_rest_erlaubt` (bool, string $kontext) – ob der Endpunkt die
  persönlichen Werte (Name, Sammelstelle, Geheimwort, E-Mail) herausgibt.
  `$kontext` ist `'frontend'` oder `'admin'`.
* `kommentare_should_load_admin` (bool, string $hook) – ob im Backend (wp-admin)
  geladen wird. Standard: `true` (alle Admin-Seiten). Abschalten mit
  `add_filter('kommentare_should_load_admin', '__return_false')`.
* `kommentare_autor` (string) – angezeigter Autorname. Standard: Anzeigename des
  eingeloggten Benutzers, sonst „Gast".
* `kommentare_read_only` (bool) – nur ansehen, keine neuen Kommentare.
* `kommentare_help` (bool) – „?“-Hilfe-Button. Standard: an.
* `kommentare_theme_toggle` (bool) – Hell-/Dunkel-Umschalter. Standard: an.
* `kommentare_toolbar_mode` (string) – `'floating'` (Button unten rechts,
  Standard) oder `'bar'` (Balken oben).
* `kommentare_resizable` (bool) – ziehbare Notizspalte. Standard: an.
* `kommentare_email` (string) – E-Mail-Empfänger für „Per E-Mail senden“
  (leer = Button aus). Standard: leer.
* `kommentare_elements` (bool) – Element-Kommentare (Boxen/Bilder). Standard: an.
* `kommentare_points` (bool) – Punkt an eine Stelle anheften. Standard: an.
* `kommentare_exclude` (string, bool $is_admin) – CSS-Selektor für vom
  Kommentieren ausgenommene Bereiche. Standard: Frontend `#wpadminbar`,
  Backend leer (die Admin-Oberfläche selbst ist kommentierbar).
* `kommentare_admin_ausnahmen` (string[]) – Admin-Seiten, auf denen das Werkzeug
  nicht lädt. Standard: Customizer, Site-Editor, Widgets, Datei-Editoren und
  die eigene Einstellungsseite.
* `kommentare_webhook` (string) – https-Adresse einer zentralen Sammelstelle,
  an die neue Kommentare gemeldet werden (z. B. ein Google-Apps-Script-Web-App
  vor einem Google Sheet). Standard: leer = aus, dann verlässt kein Kommentar
  den Browser. Anleitung: TUTORIAL.md, Abschnitt 8 „Kommentare in einem Google
  Sheet sammeln".
* `kommentare_webhook_auto` (bool) – automatisch bei jeder Änderung melden.
  Standard: an. Aus = nur der Knopf „Alle senden" schickt.
* `kommentare_webhook_token` (string) – Geheimwort, das bei jeder Meldung als
  `token` mitgeht. Standard: die Einstellung, leer = keins.
* `kommentare_init_config` (array, bool $is_admin) – vollständige init-Optionen;
  hier lassen sich z. B. eigene UI-Texte (`texte`) ergänzen.
* `kommentare_updates` (bool) – ob nach neuen Fassungen gesucht wird.
  Standard: an. `__return_false` schaltet die Anfrage an GitHub ganz ab.
* `kommentare_update_repo` (string) – Repository im Format `owner/repo`, aus
  dessen Releases aktualisiert wird. Standard: `daimpad/kommentator`. Das
  Paket muss ein Anhang auf github.com sein, sonst wird es verworfen.

Beispiel (functions.php des Themes):

    add_filter('kommentare_container_selector', function () {
        return '.wp-block-post-content';
    });
    add_filter('kommentare_should_load', function ($load) {
        return $load && is_user_logged_in();
    });

== Externe Dienste ==

**Aktualisierungen (GitHub).** Das Plugin liegt nicht im WordPress-Verzeichnis
und fragt deshalb selbst nach neuen Fassungen: höchstens alle sechs Stunden
eine Leseanfrage an `https://api.github.com/repos/daimpad/kommentator/releases`.
Übermittelt wird dabei nichts über die Website — nur die technisch
unvermeidbare IP-Adresse des Servers und eine Kennung der Art
„kommentare-tool/<Version>". Es werden keine Kommentare, Adressen, Namen oder
Nutzungsdaten gesendet. Abschalten: `add_filter('kommentare_updates',
'__return_false');` — dann findet keine Anfrage statt, Updates müssen dann
wieder von Hand eingespielt werden.

Ansonsten kontaktiert das Plugin im Auslieferungszustand **keinen** externen
Dienst; es verlässt kein Kommentar den Browser.

Wird unter „Einstellungen → Kommentator" eine **Sammelstelle** eingetragen,
meldet der Browser jede Änderung an diese Adresse. Übermittelt werden:
Zeitpunkt, Seiten-Adresse (ohne Abfrageteil) und Seitentitel, angezeigter Name,
Art und Ort der Markierung, Kommentartext, Kommentar-Kennung, Browserkennung,
Spracheinstellung und Bildschirmgröße. **Keine IP-Adresse.** Zur Gruppierung
dient eine zufällige Kennung im Sitzungsspeicher des Browsers, die mit dem
Schließen des Tabs verfällt; Cookies werden nicht gesetzt.

Empfänger ist der Betreiber der eingetragenen Adresse — üblicherweise ein
eigenes Google Sheet hinter einem Apps-Script-Web-App. Liegt die Sammelstelle
außerhalb der EU, findet insoweit eine Drittlandübermittlung statt; die
IP-Adresse ist dem Empfänger dabei auf Transportebene technisch bekannt.
Ein Textbaustein für die Datenschutzerklärung steht unter
„Werkzeuge → Datenschutz" bereit.

Die Adresse der Sammelstelle steht nicht im Seitenquelltext, sie kommt über
einen Endpunkt nach — erreicht aber jeden Browser, der das Werkzeug lädt, und
lässt sich nicht geheim halten. Auf öffentlich erreichbaren Seiten deshalb „Im Frontend nur
angemeldete Nutzer:innen" gesetzt lassen (Vorgabe).

Ist eine E-Mail-Adresse hinterlegt, kommt sie auf demselben Weg in den
Browser — der Knopf „Per E-Mail senden" öffnet einen lokalen Entwurf, es wird nichts
serverseitig verschickt.

== Changelog ==

= 1.21.0 =
Letztes Paket aus der Prüfung: Daten, mehrere Instanzen, Kleinkram.

* Fix: Wer „Gast" heißt (Vorgabe ohne Anmeldung), ist niemand Bestimmtes. Lud
  man die Datei eines anderen Gasts, galten dessen Notizen als eigene — man
  konnte sie löschen, und sie landeten im eigenen Export. Eigentum richtet sich
  jetzt nach einer Kennung der Sitzung (im Export als creator.id); echte Namen
  erkennen ihre alte Datei weiter am Namen.
* Fix: Bearbeitungen kamen beim Zusammenführen nie an — bei gleicher id blieb
  die alte Fassung stehen. Jetzt trägt der Export den Zeitpunkt der
  Bearbeitung (modified), und die neuere Fassung gewinnt. Die Meldung sagt,
  wie viele aktualisiert wurden.
* Import liest mehr gültiges W3C: selector als Objekt oder mit refinedBy,
  bodyValue, body als Objekt oder Text, creator als Text, AnnotationPage und
  -Collection. id 7 und "7" sind dieselbe Notiz; ohne id lädt dieselbe Datei
  nicht doppelt.
* Fix: Element- und Punktmarker blieben stehen, wenn oberhalb Inhalt
  nachwuchs (Banner, Bilder).
* Fix: Zwei Instanzen ineinander störten sich — ein leerer Import der äußeren
  entfernte die Markierungen der inneren, und zwei Menü-Knöpfe lagen genau
  übereinander.
* Fix: Ein Fehler in einem Rückruf der Seite (onCreate u. a.) unterdrückte die
  Meldung an die Sammelstelle.
* Fix: Der Ziehgriff der Notizspalte arbeitete bei Schrift von rechts nach
  links verkehrt herum.
* Neu: Überlappende Kommentare sind unterscheidbar. Die Randspalte zählt die
  Notizen und zeigt ab sechs ein Filterfeld.
* Schneller: Eine Auswahl durchläuft den Text nur noch einmal statt dreimal.
  Aufbau der Oberfläche in überschaubare Teile zerlegt.
* Texte: neu sind gast, meldungAktualisiert, filterPlatzhalter und filterAria;
  herunterladenBtn entfällt (wurde nicht verwendet).

= 1.20.0 =
Drittes Paket aus der Prüfung: Tastatur und Telefon.

* Neu: Löschen lässt sich zurücknehmen. An der Stelle der Notiz steht zehn
  Sekunden lang „Kommentar gelöscht — rückgängig", der Fokus liegt auf dem
  Knopf (vorher fiel er auf den Seitenanfang).
* Neu: Ohne Maus bedienbar. Text mit Umschalt + Pfeiltasten markieren
  (Caret-Browsing, F7) und Umschalt loslassen. Im Element- und Punkt-Modus
  steuern ↓/↑ die Elemente an, Enter wählt, Esc beendet und setzt den Fokus
  zurück. Ein Hinweis sagt, wie es geht.
* Telefon: Das Kommentarfeld öffnet nicht mehr beim ersten Loslassen mit einem
  einzigen Wort. Die Auswahl lässt sich ziehen, bis sie passt; dann
  „Kommentieren" unter der Auswahl antippen.
* Beim Schreiben bleibt die Stelle markiert (gestrichelt), und das Feld zitiert
  sie — auch für Vorlesehilfen. Bei Element und Punkt bleibt der Umriss stehen.
* Fix: Wer beim Markieren über den Rand des Bereichs hinauszog, bekam kein
  Kommentarfeld. Die Auswahl wird jetzt auf den Bereich zugeschnitten.
* Fix: War ein Element gewählt und markierte man dann doch Text, speicherte
  „Speichern" einen Element-Kommentar.
* Fix: Das Menü ragte auf einem Telefon quer und bei 200 % Zoom oben aus dem
  Bild. Jetzt passt es hinein und scrollt.
* Barrierefreiheit: Die Modus-Knöpfe werden mit ihrem sichtbaren Namen
  vorgelesen (WCAG 2.5.3); „bearbeiten" und „löschen" nennen den Kommentar,
  zu dem sie gehören. Tippziele auf Touch-Geräten mindestens 44 px.
* Texte: neu sind rueckgaengig, meldungWiederhergestellt,
  auswahlKommentieren, hinweisElement und hinweisPunkt; elementAria und
  punktAria entfallen.

= 1.19.0 =
Zweites Paket aus der Prüfung von Code und Bedienung.

* Fix: Element-Kommentare landeten auf dem Nachbarelement, sobald sich davor
  etwas einschob (Cookie-Banner, neuer Absatz) — auch nach dem Laden auf eine
  geänderte Seite. Ein Treffer zählt jetzt nur, wenn auch der Inhalt passt;
  sonst wird das richtige Element gesucht, und findet es sich nicht, zeigt die
  Notiz nirgendwohin statt auf das falsche.
* Neu: Notizen, deren Stelle sich nicht mehr findet (Text geändert, Element
  entfernt), sagen das: „Stelle nicht gefunden — der Text hat sich wohl
  geändert", gestrichelter Rahmen, auch für Vorlesehilfen.
* Fix: Im Element-Modus wurde über einer Textmarkierung die Markierung selbst
  gewählt — der Kommentar verschwand mit dem Löschen der Text-Notiz. Jetzt
  zählt das Element darum.
* Leistung: Beim Scrollen wird nur noch neu positioniert, nicht bei jedem Bild
  jedes Element neu gesucht.
* Im Theme: Knöpfe, Markierungen und das Eingabefeld setzen sich gegen
  Theme-Regeln wie „.entry-content button" durch und erben keine
  Großbuchstaben, Mindesthöhen, Abstände oder Schatten des Themes mehr.
  Wer Klassen des Werkzeugs per eigenem CSS überschreibt, braucht jetzt
  `.kommentare-scope` davor (z. B. `.kommentare-scope .kommentare-btn`); über
  die CSS-Variablen ändert sich nichts.
* Fix: Eingabe, Menü und Hilfe ragten auf schmalen Telefonen (320 px) über
  den Rand, wenn das Theme kein globales border-box setzt.
* Fix: Drucken im Dunkelmodus ergab helle Schrift auf weißem Papier. Im
  Druck gilt jetzt immer die helle Palette.
* Sicherheit (Updates): Ein Update-Eintrag für dieses Plugin, dessen Paket
  nicht aus den GitHub-Releases stammt (wordpress.org vor WordPress 5.8,
  fremde Filter), wird entfernt.
* Beim Löschen des Plugins wird auch der Zwischenspeicher der Update-Abfrage
  entfernt.
* Texte: Einstellungsseite und Beschreibung sagen jetzt richtig, wo die
  Adresse der Sammelstelle landet (über den Endpunkt im Browser jeder Person,
  die das Werkzeug lädt — nicht mehr im Seitenquelltext). Beispiele ohne
  PHP-7.4-Pfeilfunktionen.

= 1.18.0 =
Ergebnis einer Prüfung von Code und Bedienung.

* Sicherheit: Der Konfigurations-Endpunkt gab Adresse der Sammelstelle und
  Geheimwort an jede angemeldete Person heraus — auch an Abonnent:innen auf
  Seiten mit offener Registrierung und auch dort, wo das Werkzeug per Filter
  für sie gar nicht lud. Er antwortet Angemeldeten jetzt nur noch mit einer
  eigenen Nonce, die ausschließlich auf Seiten mit geladenem Werkzeug entsteht,
  und nur, wenn der Bereich (Frontend/Backend) eingeschaltet ist. Im Backend
  liefert er die Backend-Werte. Der Filter kommentare_rest_erlaubt bekommt als
  zweites Argument den Kontext („frontend" oder „admin") und gilt jetzt auch
  für Angemeldete.
* Fix: „bearbeiten" und „löschen" an einer Notiz reagierten nicht auf Enter
  oder Leertaste — ohne Maus ließ sich keine Notiz ändern.
* Fix: Ein getippter Kommentar ging verloren, sobald man eine andere Stelle
  markierte; Esc verwarf ihn ohne Nachfrage. Jetzt bleibt der Entwurf stehen
  (mit Hinweis), und Esc verwirft erst beim zweiten Druck. „Speichern" ist bei
  leerem Feld gesperrt — vorher schloss es still, und beim Bearbeiten blieb
  unbemerkt der alte Text stehen.
* Fix: Eine Auswahl über mehrere Absätze, Listenpunkte oder Tabellenzellen
  erzeugte leere Markierungen zwischen den Blöcken (ungültiges HTML, gelbe
  Flecken, verrutschter Inhalt) und brach die Überschrift im Markdown-Export um.
* Datenschutz: Export, Markdown und E-Mail-Text nehmen die Seitenadresse ohne
  Sitzungs- und Schlüsselparameter mit (z. B. _wpnonce aus wp-admin) und ohne
  Anker. Die Seitenkennung (page_id u. ä.) bleibt erhalten.
* Neu: Kurze Statusmeldungen nach Speichern, Ändern, Löschen, Herunterladen
  und Laden — sichtbar und für Vorlesehilfen (role=status). Beim Laden steht
  da, wie viele Kommentare neu waren und wie viele schon vorhanden; eine
  unlesbare Datei meldet sich dort statt mit einem blockierenden Dialog.
* Barrierefreiheit: Nach dem Öffnen des Menüs führt Tab ins Menü, Esc gibt den
  Fokus an den Menü-Knopf zurück. Die Randspalte schneidet den Fokusring nicht
  mehr ab.
* Hilfetext nannte einen Knopf, den es so nicht gibt.

= 1.17.0 =
* Neu: Das Plugin meldet neue Fassungen selbst. Sie erscheinen wie bei jedem
  anderen Plugin unter „Plugins" und „Dashboard → Aktualisierungen" — mit
  Details-Fenster, Ein-Klick-Update und dem Schalter für automatische Updates.
  Das Herunterladen und Hochladen von Hand entfällt.
* Dazu fragt das Plugin höchstens alle sechs Stunden die Releases dieses
  Repositories bei GitHub ab. Es wird nur gefragt, nie gemeldet: keine
  Kommentare, keine Adressen, keine Namen, keine Nutzungsdaten. Abschalten mit
  `add_filter('kommentare_updates', '__return_false')`.
* Als Paketquelle wird ausschließlich ein ZIP-Anhang auf github.com
  akzeptiert. Scheitert die Abfrage, passiert nichts — kein Fehler, kein
  Hinweis, und für 15 Minuten keine neue Anfrage.
* In der Plugin-Liste steht jetzt „Nach Updates suchen", wenn das Warten auf
  die nächste Abfrage zu lange dauert.

= 1.16.1 =
* Geändert: Die Überschrift einer Punkt-Notiz und ihre Zeile im
  Markdown-Export beginnen mit „◆" statt mit einem Farb-Emoji. Farb-Emoji
  lassen sich weder einfärben noch dem Erscheinungsbild anpassen und sehen auf
  jedem System anders aus. Am Datenmodell und an den Exporten ändert sich
  sonst nichts.

= 1.16.0 =
Ergebnis einer Prüfung des Werkzeugs auf Code- und Bedienfehler.

* Fix: Wurde eine Notiz gelöscht, während ihr Bearbeiten-Feld offen war, blieb
  das Feld stehen — der dort getippte Text verschwand beim Speichern
  kommentarlos. Das Feld schließt jetzt mit der Notiz.
* Fix: Nach dem Speichern oder Abbrechen blieb der Tastaturfokus im
  ausgeblendeten Eingabefeld hängen; die Tastaturbedienung begann danach im
  Nichts. Der Fokus springt jetzt auf die erzeugte Markierung.
* Fix: Lange Zeichenketten ohne Leerzeichen (URLs, Pfade, Prüfsummen)
  sprengten die Notizspalte seitlich. Sie brechen jetzt um.
* Barrierefreiheit: Notizen tragen einen zugänglichen Namen — Vorlesehilfen
  kündigten bisher nur „Listenelement" an, obwohl die Notiz zur Markierung
  springt.

= 1.15.0 =
* Neu: Feld „Geheimwort". Es geht bei jeder Meldung als „token" mit, das Apps
  Script kann damit fremde Einträge abweisen. Bisher konnte jede:r, der die
  Adresse der Sammelstelle kannte, in die Tabelle schreiben. Das Beispiel im
  Tutorial prüft den Wert jetzt.
* Neu: Autorname, Adresse der Sammelstelle, Geheimwort und E-Mail-Empfänger
  stehen nicht mehr im ausgelieferten HTML. Der Browser lädt sie über
  /wp-json/kommentare-tool/v1/konfiguration nach; der Endpunkt prüft die
  Berechtigung erneut und verbietet das Zwischenspeichern. Damit kann auch ein
  fehlgeleiteter Seiten-Cache nichts Persönliches an Fremde ausliefern, und
  nicht angemeldete Besucher:innen sehen die Adresse gar nicht erst.
  Scheitert der Abruf, startet das Werkzeug ohne Namen und ohne Sammelstelle.
* Neuer Filter kommentare_webhook_token und kommentare_rest_erlaubt.

= 1.14.0 =
Ergebnis einer Sicherheits- und Robustheitsprüfung. Kein Befund war von
unangemeldeten Dritten ausnutzbar; behoben wurden Absturz- und Kollisionspfade.

* Fix: Die Kombination „ganze Seite" + Notizen als Randspalte hängte den
  <body> aus dem Dokument aus — die Seite blieb funktionslos und riss jedes
  weitere Skript mit. Für body/html erzwingt das Werkzeug jetzt schwebende
  Notizen.
* Fix: Ein verschachteltes Formularfeld beim Speichern konnte einen fatalen
  Fehler auf options.php auslösen (weißer Bildschirm, nichts gespeichert).
* Fix: Die Adresse der Sammelstelle wird jetzt zusätzlich mit wp_parse_url()
  geprüft — protokollrelative Adressen wurden vorher gespeichert und der
  Versand blieb still aus.
* Fix: „Kommentare laden" blockierte auf großen Seiten über eine Sekunde
  (1500 Absätze, 100 Kommentare: 1046 ms -> 52 ms).
* Datenschutz: An die Sammelstelle geht nur noch Herkunft und Pfad der Seite,
  nicht mehr der Abfrageteil — in wp-admin standen dort _wpnonce, Aktionen und
  Beitrags-IDs. Beim Löschen wird der Kommentartext nicht erneut übertragen.
  Die Sitzungskennung entsteht nur noch, wenn eine Sammelstelle konfiguriert
  ist. Neuer Textbaustein unter „Werkzeuge → Datenschutz".
* Caching: Seiten mit personalisierter Konfiguration setzen DONOTCACHEPAGE —
  ein Voll-Seiten-Cache für Angemeldete hätte die Einstellung „nur angemeldet"
  ausgehebelt und fremde Namen sowie die Sammelstellen-Adresse ausgeliefert.
* Kollisionen: Das Werkzeug lädt nicht mehr im Customizer, im Site-Editor, in
  den Block-Widgets, in den Datei-Editoren und auf seiner eigenen
  Einstellungsseite (Filter kommentare_admin_ausnahmen). Der Start wiederholt
  sich jetzt, wenn ein Optimierungs-Plugin das Skript verzögert lädt, und
  läuft in try/catch — vorher fehlte das Werkzeug spurlos bzw. riss ein
  zusammengefasstes Skriptbündel mit. Textknoten werden nur noch am
  betroffenen Elternknoten zusammengeführt statt dokumentweit (Block-Editor).
  Asset-Handles heißen jetzt kommentare-tool.
* Standards: neue uninstall.php (die Option bleibt nicht mehr zurück),
  Text Domain auf den Plugin-Slug korrigiert, readme-Kopf vervollständigt
  (Tested up to), Abschnitt „Externe Dienste", Hinweis im Netzwerk-Admin.
* Ehrlichere Rückmeldung: „Abgeschickt" statt „Gesendet" — eine
  Empfangsbestätigung ist technisch nicht möglich.
* Stapelebenen (z-index) sind jetzt über CSS-Variablen anpassbar, falls ein
  Chat-Widget oder Consent-Banner darüber liegen muss.

= 1.13.0 =
* Geändert: „Im Frontend nur angemeldete Nutzer:innen" ist jetzt die VORGABE
  (vorher aus). Das Werkzeug erscheint im Frontend damit nur noch für
  angemeldete Personen – sicher voreingestellt, weil die Adresse der
  Sammelstelle im Seitenquelltext steht.
* WICHTIG BEIM UPDATE: Wer die Einstellungen noch nie gespeichert hat, sieht
  das Werkzeug im Frontend danach nur noch angemeldet. Sollen weiterhin alle
  Besucher:innen kommentieren, den Haken unter Einstellungen → Kommentator
  entfernen und speichern. Wer den Haken unter 1.12.0 bereits bewusst gesetzt
  oder entfernt hat, behält seine Einstellung.
* Der Hinweistext auf der Einstellungsseite benennt Vorgabe und Folgen jetzt
  ausdrücklich.

= 1.12.0 =
* Neu: Einstellung „Im Frontend nur angemeldete Nutzer:innen". Wichtig, sobald
  eine Sammelstelle eingetragen ist: die Adresse steht im Seitenquelltext, auf
  einer öffentlichen Seite könnte sonst jede:r in die Tabelle schreiben.
  Vorgabe ist aus – bestehende Installationen verhalten sich unverändert.
* Fix: Beim Löschen eines Kommentars, dessen Markierung über mehrere Elemente
  lief (z. B. über ein <b> oder eine Absatzgrenze), blieben Teile der farbigen
  Markierung ohne zugehörige Notiz stehen. Jetzt verschwinden alle Teile.
* Fix: Klick auf eine Notiz hebt jetzt die ganze Markierung hervor, nicht nur
  ihr erstes Stück.
* Fix: Große Sendungen an die Sammelstelle scheiterten still und meldeten
  trotzdem Erfolg (64-KiB-Grenze von sendBeacon/keepalive, die für alle
  offenen Anfragen zusammen gilt). Ab rund 100 Kommentaren ging bei „Alle
  senden" nichts mehr raus. Sendungen werden jetzt gebündelt, große Mengen
  gehen ohne keepalive raus, und echte Fehler erscheinen am Knopf.
* Barrierefreiheit: Im Hilfe-Dialog bleibt der Tastaturfokus jetzt im Dialog.
* Robustheit: Zwei Instanzen auf demselben Bereich werden erkannt und
  abgelehnt, statt sich gegenseitig zu überlagern.

= 1.11.0 =
* Neu: Einstellungsseite unter „Einstellungen → Kommentator". Adresse der
  Sammelstelle, automatischer Versand, kommentierbarer Bereich, E-Mail-Empfänger
  und ob im Frontend/Backend geladen wird — alles im Backend eintragbar, ohne
  die functions.php anzufassen.
* „Einstellungen"-Link direkt in der Plugin-Liste.
* Die Filter bleiben unverändert bestehen und haben weiterhin Vorrang: die
  gespeicherte Einstellung ist nur der Vorgabewert. Bestehende Einbindungen per
  functions.php funktionieren also unverändert weiter.
* Eingaben werden geprüft: die Sammelstelle nimmt nur http(s)-Adressen an,
  ungültige Eingaben werden mit sichtbarem Hinweis abgelehnt statt still
  geschluckt.

= 1.10.0 =
* Neu: zentrale Sammelstelle. Mit dem Filter kommentare_webhook gehen neue
  Kommentare automatisch an eine Adresse – z. B. an ein Google-Apps-Script-Web-App
  vor einem Google Sheet. Damit laufen viele Kommentierende auf vielen Seiten in
  einer einzigen Tabelle zusammen.
* Gemeldet werden Zeitpunkt, Seiten-URL und -Titel, Autor:in, Art (Text/Element/
  Punkt), markierte Stelle, Kommentar, Kommentar-ID, Browser, Sprache und
  Bildschirmgröße – KEINE IP-Adresse, nur eine anonyme Sitzungskennung.
* Neuer Knopf „Alle senden" als Netz für den automatischen Versand; Filter
  kommentare_webhook_auto schaltet die Automatik ab.
* Ohne gesetzte Adresse bleibt alles wie bisher: kein Versand, kein Knopf.

= 1.9.0 =
* Backend: das Werkzeug lädt jetzt auch in wp-admin (Filter
  kommentare_should_load_admin) – Admin-Oberfläche, Menü und Adminleiste sind
  dort kommentierbar.
* Frontend: lädt jetzt auf allen Seiten (vorher nur einzelne Beiträge/Seiten).
* Fix: Text-Kommentare griffen bei üblichen Auswahlarten nicht richtig – ein
  Dreifachklick markierte den Absatz plus den Rest der Seite, eine Auswahl über
  mehrere Absätze wurde ganz verworfen (Offset-Berechnung bei
  Element-Grenzpunkten).
* In Eingabefeldern/Editoren löst Text markieren keinen Kommentar mehr aus
  (dort wird geschrieben); Element-/Punkt-Kommentare bleiben möglich.

= 1.8.0 =
* Neue Option/Filter kommentare_exclude: Bereiche vom Kommentieren ausnehmen;
  Standard schließt die WordPress-Admin-Bar (#wpadminbar) aus.
* Theme-Knopf folgt im Auto-Modus live dem Systemwechsel (hell/dunkel).
* Barrierefreiheit: Panel als role="region" mit aria-controls am Menü-Button;
  Auswahl-Cursor nicht mehr über den Werkzeug-Bedienelementen.
* Schnelleres Sortieren der Notizliste bei vielen Kommentaren.

= 1.7.1 =
* Fix: „Notizen (Markdown)“/„Per E-Mail senden“ stürzten mit Element-/
  Punkt-Kommentaren ab; Markdown zeigt jetzt passende Überschriften je Art.
* Fix: Pins/Element-Rahmen saßen falsch, wenn das Theme body positioniert
  (position:relative/margin).
* Fix: „Als PDF / drucken“ druckt im Floating-Notizen-Modus jetzt auch die
  Notizliste mit.

= 1.7.0 =
* Ganze Seite kommentierbar: Container-Standard jetzt `body` (Header + Inhalt +
  Footer), Notizen schweben (notes: 'floating') – die Seite wird nicht umgebaut.
* Neuer Filter kommentare_notes.

= 1.6.0 =
* Punkt-Kommentare: an eine bestimmte Stelle einen Pin anheften
  (Element-relativ verankert; Filter kommentare_points).

= 1.5.0 =
* Element-Kommentare: beliebige Web-Elemente (Boxen/Container/Bilder) statt nur
  Text kommentieren (Filter kommentare_elements).

= 1.4.0 =
* Download-Untermenü: JSON, „Notizen“ als Markdown, „Als PDF / drucken“.
* „Per E-Mail senden“ (öffnet Entwurf; Empfänger via Filter kommentare_email).
* Druckstil (@media print) für sauberen PDF-Export.

= 1.3.0 =
* Floating-Button unten rechts (Menü) statt Balken oben; ziehbare Notizspalte.
* Neue Filter: kommentare_toolbar_mode, kommentare_resizable.
* Theme-Umschalter jetzt standardmäßig an.

= 1.2.0 =
* „?“-Hilfe-Button mit Kurzanleitung, optionaler Hell-/Dunkel-Umschalter.
* Export speichert zusätzlich den Seitentitel (sourceTitle).
* Neue Filter: kommentare_help, kommentare_theme_toggle.

= 1.1.0 =
* Modernisiertes Design (weiche Flächen, Akzentfarbe, Dark-Mode, Pill-Buttons).
* MIT-Lizenz.

= 1.0.0 =
* Erste Version: Einbindung der statischen Assets, Filter zur Konfiguration.
