<?php
/**
 * deploy.php — Auslieferung auf einen eigenen Webserver per GitHub-Webhook.
 * ---------------------------------------------------------------------------
 * Liegt das Repository als Git-Klon im Webroot, holt dieses Skript nach jedem
 * Push auf `main` den neuen Stand. GitHub schickt dazu einen POST an
 *
 *     https://<deine-domain>/deploy.php
 *
 * Einrichtung siehe TUTORIAL.md, Abschnitt „Auf einen eigenen Server
 * ausliefern". Kurz:
 *   1. Geheimwort würfeln:  openssl rand -hex 32
 *   2. Es AUSSERHALB des Webroots ablegen, eine Ebene über dem Klon:
 *        echo '<geheimwort>' > ../.kommentator-deploy-secret
 *        chmod 600 ../.kommentator-deploy-secret
 *      (oder als Umgebungsvariable KOMMENTATOR_DEPLOY_SECRET)
 *      Das geht nur, wenn der Klon selbst das Webroot ist. Liegt er in einem
 *      Unterordner, wäre „eine Ebene höher" noch im Netz — dann lehnt dieses
 *      Skript mit 503 ab und schreibt auch kein Protokoll.
 *   3. In GitHub: Settings → Webhooks → Add webhook, Content type
 *      application/json, dasselbe Geheimwort als „Secret", nur das
 *      Ereignis „push".
 *
 * Grundsätze:
 *   - In dieser Datei steht KEIN Geheimnis. Wer sie liest, gewinnt nichts.
 *   - Ohne gültige Signatur passiert gar nichts — geprüft wird mit
 *     hash_equals() über den rohen Rumpf, nicht über geparste Felder.
 *   - Es wird nur geholt, nie gepusht: `fetch` + `reset --hard`. Der Klon ist
 *     eine Auslieferung, kein Arbeitsplatz; lokale Änderungen an versionierten
 *     Dateien gehen dabei verloren. Das ist die Absicht.
 *   - Zwei gleichzeitige Zustellungen stolpern nicht übereinander (Sperrdatei).
 * ======================================================================== */

/** Zweig, der ausgeliefert wird. Nur übliche Zweignamen — er landet in einer Refspec. */
function kommentator_deploy_zweig() {
    $zweig = getenv('KOMMENTATOR_DEPLOY_BRANCH');
    return is_string($zweig) && preg_match('#^[A-Za-z0-9._/-]+$#', $zweig) ? $zweig : 'main';
}

/** Verzeichnis des Klons — dort, wo diese Datei liegt. */
function kommentator_deploy_verzeichnis() {
    return __DIR__;
}

/** Wo die Geheimwort-Datei liegt: eine Ebene über dem Klon. */
function kommentator_deploy_geheimnisdatei() {
    return dirname(kommentator_deploy_verzeichnis()) . '/.kommentator-deploy-secret';
}

/** Das Webroot des Servers, wie PHP es meldet ('' auf der Kommandozeile). */
function kommentator_deploy_webroot() {
    return isset($_SERVER['DOCUMENT_ROOT']) ? (string) $_SERVER['DOCUMENT_ROOT'] : '';
}

/**
 * Liegt ein Pfad im Webroot — also im Netz abrufbar?
 *
 * „Eine Ebene über dem Klon" ist nur dann außerhalb, wenn der Klon selbst das
 * Webroot ist. Liegt er in einem Unterordner (…/html/kommentator), landet
 * die Geheimwort-Datei in …/html/ — und wäre unter
 * https://<domain>/.kommentator-deploy-secret für jeden lesbar. Die
 * .htaccess des Klons schützt dort nichts, sie gilt nur für den Klon.
 * Die Datei selbst muss es nicht geben; verglichen wird ihr Ordner.
 */
function kommentator_deploy_im_webroot($pfad, $webroot) {
    if (!is_string($webroot) || $webroot === '') {
        return false;
    }
    $wurzel = realpath($webroot);
    $ort    = realpath(dirname((string) $pfad));
    if ($wurzel === false || $ort === false) {
        return false;
    }
    $wurzel = rtrim($wurzel, '/') . '/';
    return strpos(rtrim($ort, '/') . '/', $wurzel) === 0;
}

/**
 * Das gemeinsame Geheimwort.
 * Erst die Umgebungsvariable, dann eine Datei eine Ebene über dem Klon.
 * Leer heißt: nicht eingerichtet — dann wird nichts ausgeliefert.
 * Eine Datei im Webroot wird nicht gelesen: Ein Geheimwort, das jeder
 * herunterladen kann, schützt nichts. Die Auslieferung lehnt dann ab und
 * sagt, warum (kommentator_deploy_lagefehler).
 */
function kommentator_deploy_geheimnis($webroot = null, $datei = null) {
    $aus_umgebung = getenv('KOMMENTATOR_DEPLOY_SECRET');
    if (is_string($aus_umgebung) && trim($aus_umgebung) !== '') {
        return trim($aus_umgebung);
    }
    if ($datei === null) {
        $datei = kommentator_deploy_geheimnisdatei();
    }
    if ($webroot === null) {
        $webroot = kommentator_deploy_webroot();
    }
    if (kommentator_deploy_im_webroot($datei, $webroot)) {
        return '';
    }
    if (is_readable($datei)) {
        $inhalt = trim((string) file_get_contents($datei));
        if ($inhalt !== '') {
            return $inhalt;
        }
    }
    return '';
}

/**
 * Signatur prüfen — der Kern der ganzen Sache.
 *
 * GitHub schickt `X-Hub-Signature-256: sha256=<hmac>` über den ROHEN Rumpf.
 * Verglichen wird mit hash_equals(): ein gewöhnliches === bräuchte je nach
 * Übereinstimmung unterschiedlich lange und verriete das Geheimnis
 * Zeichen für Zeichen.
 */
function kommentator_deploy_signatur_ok($rumpf, $kopfzeile, $geheim) {
    if (!is_string($geheim) || $geheim === '') {
        return false;   // nicht eingerichtet: im Zweifel nichts tun
    }
    if (!is_string($kopfzeile) || strpos($kopfzeile, 'sha256=') !== 0) {
        return false;
    }
    $erwartet = 'sha256=' . hash_hmac('sha256', (string) $rumpf, $geheim);
    return hash_equals($erwartet, $kopfzeile);
}

/**
 * Den Zweig aus dem Rumpf lesen.
 * GitHub kann als JSON oder als Formular (`payload=…`) zustellen.
 * Rückgabe: der Ref-Name (z. B. „refs/heads/main") oder ''.
 */
function kommentator_deploy_ref($rumpf, $inhaltstyp = 'application/json') {
    $roh = (string) $rumpf;
    if (strpos((string) $inhaltstyp, 'application/x-www-form-urlencoded') === 0) {
        parse_str($roh, $felder);
        $roh = isset($felder['payload']) ? (string) $felder['payload'] : '';
    }
    $daten = json_decode($roh, true);
    if (!is_array($daten) || !isset($daten['ref']) || !is_string($daten['ref'])) {
        return '';
    }
    return $daten['ref'];
}

/**
 * Wohin das Protokoll schreibt. Umlenkbar (Konstante oder Umgebungsvariable
 * KOMMENTATOR_DEPLOY_LOG) — vor allem für den Test, der sonst bei jedem Lauf
 * erfundene Einträge ins echte Protokoll des Servers schrieb.
 */
function kommentator_deploy_protokolldatei() {
    if (defined('KOMMENTATOR_DEPLOY_LOG')) {
        return KOMMENTATOR_DEPLOY_LOG;
    }
    $aus_umgebung = getenv('KOMMENTATOR_DEPLOY_LOG');
    if (is_string($aus_umgebung) && $aus_umgebung !== '') {
        return $aus_umgebung;
    }
    return dirname(kommentator_deploy_verzeichnis()) . '/kommentator-deploy.log';
}

/**
 * Was an der Lage der Dateien nicht stimmt — '' wenn alles gut ist.
 * Nur die Geheimwort-DATEI zählt; kommt es aus der Umgebung, liegt nichts
 * herum.
 */
function kommentator_deploy_lagefehler($webroot = null, $datei = null) {
    $aus_umgebung = getenv('KOMMENTATOR_DEPLOY_SECRET');
    if (is_string($aus_umgebung) && trim($aus_umgebung) !== '') {
        return '';
    }
    if ($datei === null) {
        $datei = kommentator_deploy_geheimnisdatei();
    }
    if ($webroot === null) {
        $webroot = kommentator_deploy_webroot();
    }
    if (kommentator_deploy_im_webroot($datei, $webroot)) {
        return 'Nicht eingerichtet: Die Geheimwort-Datei laege im Webroot und waere oeffentlich abrufbar. '
             . 'Den Klon selbst zum Webroot machen oder KOMMENTATOR_DEPLOY_SECRET setzen.';
    }
    return '';
}

/**
 * Eine Zeile ins Protokoll — nie ein Grund, die Auslieferung abzubrechen.
 * Im Webroot wird nicht protokolliert: Das Protokoll enthält Git-Ausgaben
 * mit Pfaden und Ständen, die niemanden draußen etwas angehen.
 */
function kommentator_deploy_protokoll($zeile, $webroot = null) {
    $datei = kommentator_deploy_protokolldatei();
    if (kommentator_deploy_im_webroot($datei, $webroot === null ? kommentator_deploy_webroot() : $webroot)) {
        return;
    }
    // Nicht endlos wachsen lassen: ab 1 MB einmal beiseitelegen.
    if (@filesize($datei) > 1024 * 1024) {
        @rename($datei, $datei . '.1');
    }
    $stempel = gmdate('Y-m-d H:i:s') . ' UTC  ';
    @file_put_contents($datei, $stempel . $zeile . "\n", FILE_APPEND | LOCK_EX);
}

/**
 * Darf PHP hier überhaupt Befehle starten? Viele Shared-Hoster schalten exec()
 * ab. Unter PHP 7 meldet function_exists() abgeschaltete Funktionen trotzdem
 * als vorhanden — deshalb zusätzlich disable_functions lesen.
 */
function kommentator_deploy_exec_verfuegbar() {
    if (!function_exists('exec')) {
        return false;
    }
    $aus = array_map('trim', explode(',', strtolower((string) ini_get('disable_functions'))));
    return !in_array('exec', $aus, true);
}

/**
 * Den neuen Stand holen.
 *
 * `-c safe.directory` ist kein Beiwerk: Gehört der Klon einem anderen Konto
 * als dem, unter dem PHP läuft, verweigert Git sonst mit „dubious ownership"
 * die Arbeit — der häufigste Grund, warum so ein Haken scheinbar grundlos
 * nichts tut. HOME wird gesetzt, weil der Webserver-Benutzer oft keines hat.
 */
function kommentator_deploy_ausfuehren($verzeichnis, $zweig) {
    $ergebnis = array('ok' => false, 'ausgabe' => array(), 'stand' => '', 'grund' => '');
    if (!kommentator_deploy_exec_verfuegbar()) {
        $ergebnis['grund'] = 'exec';
        $ergebnis['ausgabe'][] = 'exec() ist auf diesem Server abgeschaltet.';
        return $ergebnis;
    }
    if (!is_dir($verzeichnis . '/.git')) {
        $ergebnis['ausgabe'][] = 'Kein Git-Klon: ' . $verzeichnis;
        return $ergebnis;
    }

    // Läuft schon eine Auslieferung, geht dieser Push nicht verloren: Er
    // hinterlässt eine Marke, und der laufende Durchgang holt danach noch
    // einmal. Vorher endete er mit 500 — und hatte der erste Lauf schon vor
    // dem zweiten Push geholt, blieb der Server auf dem älteren Stand.
    $marke  = dirname($verzeichnis) . '/.kommentator-deploy.nochmal';
    $sperre = @fopen(dirname($verzeichnis) . '/.kommentator-deploy.lock', 'c');
    if ($sperre && !flock($sperre, LOCK_EX | LOCK_NB)) {
        @touch($marke);
        // Gerade freigeworden? Dann selbst laufen, statt auf einen Lauf zu
        // hoffen, der die Marke nicht mehr sieht.
        if (!flock($sperre, LOCK_EX | LOCK_NB)) {
            fclose($sperre);
            $ergebnis['ok'] = true;
            $ergebnis['nachgeholt'] = true;
            $ergebnis['ausgabe'][] = 'Läuft bereits — wird im Anschluss nachgeholt.';
            return $ergebnis;
        }
    }

    $git = 'HOME=' . escapeshellarg($verzeichnis)
         . ' git -c safe.directory=' . escapeshellarg($verzeichnis)
         . ' -C ' . escapeshellarg($verzeichnis);

    // Nur den einen Zweig holen, ohne Tags: `--tags` scheiterte dauerhaft
    // („would clobber existing tag"), sobald ein Release-Tag einmal versetzt
    // wurde — und ab dann lief keine Auslieferung mehr.
    $refspec  = '+refs/heads/' . $zweig . ':refs/remotes/origin/' . $zweig;
    $schritte = array(
        $git . ' fetch --prune --no-tags origin ' . escapeshellarg($refspec) . ' 2>&1',
        $git . ' reset --hard ' . escapeshellarg('origin/' . $zweig) . ' 2>&1',
    );

    $runden = 0;
    do {
        @unlink($marke);
        $alleOk = true;
        foreach ($schritte as $befehl) {
            $zeilen = array();
            $code = 0;
            exec($befehl, $zeilen, $code);
            foreach ($zeilen as $z) {
                $ergebnis['ausgabe'][] = $z;
            }
            if ($code !== 0) {
                $alleOk = false;
                break;
            }
        }
        $runden++;
    } while ($alleOk && file_exists($marke) && $runden < 3);

    if ($alleOk) {
        $stand = array();
        exec($git . ' rev-parse --short HEAD 2>&1', $stand);
        $ergebnis['stand'] = isset($stand[0]) ? trim($stand[0]) : '';
    }
    $ergebnis['ok'] = $alleOk;
    $ergebnis['runden'] = $runden;

    if ($sperre) {
        flock($sperre, LOCK_UN);
        fclose($sperre);
    }
    return $ergebnis;
}

/**
 * Die ganze Entscheidungskette an einem Ort — damit sie prüfbar ist, ohne
 * eine Auslieferung auszulösen. Rückgabe: array(HTTP-Code, Text).
 */
function kommentator_deploy_behandeln($methode, $ereignis, $signatur, $rumpf, $inhaltstyp, $geheim, $ausfuehren = null) {
    if (strtoupper((string) $methode) !== 'POST') {
        return array(405, 'Nur POST.');
    }
    if (strlen((string) $rumpf) > 5 * 1024 * 1024) {
        return array(413, 'Rumpf zu gross.');
    }
    // Kein Geheimwort lesbar: Das ist ein Einrichtungsfehler, keine falsche
    // Signatur. Mit 401 sah beides gleich aus — meist war nur die Datei für
    // den PHP-Benutzer nicht lesbar (chmod 600 als anderer Benutzer).
    if (!is_string($geheim) || $geheim === '') {
        return array(503, 'Nicht eingerichtet: Geheimwort fehlt oder ist nicht lesbar.');
    }
    if (!kommentator_deploy_signatur_ok($rumpf, $signatur, $geheim)) {
        return array(401, 'Signatur ungueltig.');
    }
    // Erst NACH der Signaturprüfung wird der Inhalt überhaupt angesehen.
    if ($ereignis === 'ping') {
        return array(200, 'pong');
    }
    if ($ereignis !== 'push') {
        return array(202, 'Ereignis ignoriert: ' . (string) $ereignis);
    }
    $zweig = kommentator_deploy_zweig();
    $ref = kommentator_deploy_ref($rumpf, $inhaltstyp);
    if ($ref !== 'refs/heads/' . $zweig) {
        return array(202, 'Anderer Zweig, nichts zu tun: ' . ($ref === '' ? '?' : $ref));
    }
    if (!is_callable($ausfuehren)) {
        $ausfuehren = function ($verzeichnis, $zweig) {
            return kommentator_deploy_ausfuehren($verzeichnis, $zweig);
        };
    }
    $r = call_user_func($ausfuehren, kommentator_deploy_verzeichnis(), $zweig);
    if (!empty($r['grund']) && $r['grund'] === 'exec') {
        kommentator_deploy_protokoll('FEHLER  exec() ist abgeschaltet — Auslieferung per Webhook hier nicht möglich');
        return array(501, 'Der Server erlaubt keine Befehle (exec).');
    }
    if (!empty($r['nachgeholt'])) {
        kommentator_deploy_protokoll('SPÄTER  ' . $zweig . ' — läuft bereits, wird nachgeholt');
        return array(202, 'Läuft bereits — wird im Anschluss nachgeholt.');
    }
    if (empty($r['ok'])) {
        kommentator_deploy_protokoll('FEHLER  ' . implode(' | ', (array) $r['ausgabe']));
        return array(500, 'Auslieferung fehlgeschlagen.');
    }
    kommentator_deploy_protokoll('OK      ' . $zweig . ' -> ' . $r['stand']);
    return array(200, 'Ausgeliefert: ' . $zweig . ' -> ' . $r['stand']);
}

/* --- Ausführung nur im Web, nicht auf der Kommandozeile ------------------
   So kann der Test die Funktionen oben einzeln prüfen, ohne dass beim
   Einbinden der Datei etwas ausgeliefert wird. */
if (PHP_SAPI !== 'cli') {
    $rumpf = file_get_contents('php://input');
    $lage  = kommentator_deploy_lagefehler();
    list($code, $text) = $lage !== '' ? array(503, $lage) : kommentator_deploy_behandeln(
        isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : '',
        isset($_SERVER['HTTP_X_GITHUB_EVENT']) ? $_SERVER['HTTP_X_GITHUB_EVENT'] : '',
        isset($_SERVER['HTTP_X_HUB_SIGNATURE_256']) ? $_SERVER['HTTP_X_HUB_SIGNATURE_256'] : '',
        $rumpf,
        isset($_SERVER['CONTENT_TYPE']) ? $_SERVER['CONTENT_TYPE'] : 'application/json',
        kommentator_deploy_geheimnis()
    );
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $text, "\n";
}
