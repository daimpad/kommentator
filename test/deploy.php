<?php
/* ============================================================================
   Test des Auslieferungs-Endpunkts (deploy.php) — ohne Webserver und ohne Git.
   ----------------------------------------------------------------------------
   Geprüft wird die Entscheidungskette: Methode, Signatur, Ereignis, Zweig.
   Der eigentliche Git-Aufruf wird untergeschoben, es wird also nichts geholt
   und nichts zurückgesetzt.

   Ausführen:
     php test/deploy.php     (bzw. `npm test`, wenn PHP da ist)
   ========================================================================== */

// Nur auf der Kommandozeile. Liegt test/ auf einem Server im Web, darf ein
// Aufruf von außen hier nichts tun — vorher lief der Test dann einfach los.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

// Protokoll in eine Wegwerfdatei lenken — vorher schrieb jeder Testlauf
// erfundene Einträge ins echte Protokoll des Servers.
$testLog = sys_get_temp_dir() . '/kommentator-deploy-test-' . getmypid() . '.log';
@unlink($testLog);
define('KOMMENTATOR_DEPLOY_LOG', $testLog);

require __DIR__ . '/../deploy.php';   // PHP_SAPI === 'cli' -> nichts wird ausgeführt

$ok = 0; $bad = 0;
function pruef($name, $bedingung) {
    global $ok, $bad;
    if ($bedingung) { $ok++; echo "PASS — $name\n"; }
    else { $bad++; echo "FAIL — $name\n"; }
}

$geheim = 'geheimwort-fuer-den-test';
$rumpf  = json_encode(array('ref' => 'refs/heads/main', 'after' => 'abc123'));
$sig    = 'sha256=' . hash_hmac('sha256', $rumpf, $geheim);

/* Statt Git aufzurufen, merken wir uns nur, DASS ausgeliefert worden wäre. */
$GLOBALS['ausgeliefert'] = 0;
$attrappe = function ($verzeichnis, $zweig) {
    $GLOBALS['ausgeliefert']++;
    return array('ok' => true, 'ausgabe' => array(), 'stand' => 'abc1234');
};
$scheitert = function ($verzeichnis, $zweig) {
    return array('ok' => false, 'ausgabe' => array('fatal: kaputt'), 'stand' => '');
};
function code($r) { return $r[0]; }

/* --- Signaturprüfung ---------------------------------------------------- */
pruef('Signatur: gueltige Signatur wird angenommen',
    kommentator_deploy_signatur_ok($rumpf, $sig, $geheim) === true);
pruef('Signatur: falsches Geheimwort wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf, $sig, 'anderes') === false);
pruef('Signatur: veraenderter Rumpf wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf . ' ', $sig, $geheim) === false);
pruef('Signatur: fehlende Kopfzeile wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf, null, $geheim) === false);
pruef('Signatur: leere Kopfzeile wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf, '', $geheim) === false);
pruef('Signatur: sha1 aus alter Zeit wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf, 'sha1=' . hash_hmac('sha1', $rumpf, $geheim), $geheim) === false);
pruef('Signatur: nackter Hash ohne Praefix wird abgewiesen',
    kommentator_deploy_signatur_ok($rumpf, hash_hmac('sha256', $rumpf, $geheim), $geheim) === false);
// Ohne eingerichtetes Geheimwort darf NICHTS durchgehen — auch keine
// Anfrage, die eine leere Signatur ueber ein leeres Geheimwort rechnet.
pruef('Signatur: ohne Geheimwort geht nichts durch',
    kommentator_deploy_signatur_ok($rumpf, 'sha256=' . hash_hmac('sha256', $rumpf, ''), '') === false);

/* --- Entscheidungskette -------------------------------------------------- */
$GLOBALS['ausgeliefert'] = 0;
$r = kommentator_deploy_behandeln('POST', 'push', $sig, $rumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: gueltiger Push liefert aus', code($r) === 200 && $GLOBALS['ausgeliefert'] === 1);
pruef('Ablauf: Antwort nennt den neuen Stand', strpos($r[1], 'abc1234') !== false);

$GLOBALS['ausgeliefert'] = 0;
$r = kommentator_deploy_behandeln('GET', 'push', $sig, $rumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: GET wird abgewiesen', code($r) === 405 && $GLOBALS['ausgeliefert'] === 0);

$r = kommentator_deploy_behandeln('POST', 'push', 'sha256=falsch', $rumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: falsche Signatur liefert nicht aus', code($r) === 401 && $GLOBALS['ausgeliefert'] === 0);

$r = kommentator_deploy_behandeln('POST', 'push', $sig, $rumpf, 'application/json', '', $attrappe);
pruef('Ablauf: ohne eingerichtetes Geheimwort passiert nichts (503, nicht 401)',
    code($r) === 503 && $GLOBALS['ausgeliefert'] === 0);

// ping: GitHub schickt das beim Anlegen des Hakens — muss 200 geben, sonst
// zeigt GitHub den Haken als kaputt an. Aber ausliefern darf es nicht.
$pingRumpf = json_encode(array('zen' => 'Non-blocking is better than blocking.'));
$pingSig   = 'sha256=' . hash_hmac('sha256', $pingRumpf, $geheim);
$r = kommentator_deploy_behandeln('POST', 'ping', $pingSig, $pingRumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: ping wird bestaetigt, liefert aber nicht aus',
    code($r) === 200 && $r[1] === 'pong' && $GLOBALS['ausgeliefert'] === 0);

// Ein ping OHNE gueltige Signatur darf auch kein pong bekommen.
$r = kommentator_deploy_behandeln('POST', 'ping', 'sha256=falsch', $pingRumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: ping ohne Signatur wird abgewiesen', code($r) === 401);

$fremdRumpf = json_encode(array('ref' => 'refs/heads/feature-xyz'));
$fremdSig   = 'sha256=' . hash_hmac('sha256', $fremdRumpf, $geheim);
$r = kommentator_deploy_behandeln('POST', 'push', $fremdSig, $fremdRumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: fremder Zweig liefert nicht aus', code($r) === 202 && $GLOBALS['ausgeliefert'] === 0);

// Ein Tag-Push (refs/tags/wp-v1.17.0) ist kein Zweig — die Releases des
// Plugins duerfen die Seite nicht anfassen.
$tagRumpf = json_encode(array('ref' => 'refs/tags/wp-v1.17.0'));
$tagSig   = 'sha256=' . hash_hmac('sha256', $tagRumpf, $geheim);
$r = kommentator_deploy_behandeln('POST', 'push', $tagSig, $tagRumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: Tag-Push liefert nicht aus', code($r) === 202 && $GLOBALS['ausgeliefert'] === 0);

$r = kommentator_deploy_behandeln('POST', 'issues', $sig, $rumpf, 'application/json', $geheim, $attrappe);
pruef('Ablauf: anderes Ereignis liefert nicht aus', code($r) === 202 && $GLOBALS['ausgeliefert'] === 0);

$r = kommentator_deploy_behandeln('POST', 'push', $sig, $rumpf, 'application/json', $geheim, $scheitert);
pruef('Ablauf: gescheiterte Auslieferung meldet 500', code($r) === 500);

$gross = str_repeat('x', 6 * 1024 * 1024);
$r = kommentator_deploy_behandeln('POST', 'push', 'sha256=egal', $gross, 'application/json', $geheim, $attrappe);
pruef('Ablauf: uebergrosser Rumpf wird vorher abgewiesen', code($r) === 413);

/* --- Formular-Zustellung (Content type: form) ---------------------------- */
$formRumpf = 'payload=' . urlencode($rumpf);
$formSig   = 'sha256=' . hash_hmac('sha256', $formRumpf, $geheim);
$GLOBALS['ausgeliefert'] = 0;
$r = kommentator_deploy_behandeln('POST', 'push', $formSig, $formRumpf,
    'application/x-www-form-urlencoded', $geheim, $attrappe);
pruef('Formular: payload= wird gelesen und ausgeliefert',
    code($r) === 200 && $GLOBALS['ausgeliefert'] === 1);

/* --- Ref-Auswertung ------------------------------------------------------ */
pruef('Ref: JSON wird gelesen',
    kommentator_deploy_ref($rumpf) === 'refs/heads/main');
pruef('Ref: kaputtes JSON gibt leer', kommentator_deploy_ref('{kaputt') === '');
pruef('Ref: JSON ohne ref gibt leer', kommentator_deploy_ref('{"a":1}') === '');
pruef('Ref: Zahl statt Zeichenkette gibt leer', kommentator_deploy_ref('{"ref":42}') === '');

/* --- Kein Geheimnis in der ausgelieferten Datei -------------------------- */
$quelle = file_get_contents(__DIR__ . '/../deploy.php');
pruef('Quelle: enthaelt kein fest verdrahtetes Geheimwort',
    strpos($quelle, 'KOMMENTATOR_DEPLOY_SECRET') !== false
    && !preg_match('#\$geheim\s*=\s*[\'"][^\'"]{8,}[\'"]#', $quelle));

/* --- Geheimwort und Protokoll nie im Webroot ---------------------------- */
// Klon in einem Unterordner des Webroots: „eine Ebene höher" ist dann noch
// im Netz. Die Datei wäre unter https://<domain>/.kommentator-deploy-secret
// für jeden abrufbar.
$lage = sys_get_temp_dir() . '/kommentator-lage-' . getmypid();
@mkdir("$lage/html/klon", 0777, true);
@mkdir("$lage/html2", 0777, true);
file_put_contents("$lage/html/.kommentator-deploy-secret", "oeffentlich\n");
file_put_contents("$lage/.kommentator-deploy-secret", "geschuetzt\n");
putenv('KOMMENTATOR_DEPLOY_SECRET');
pruef('Lage: Datei im Webroot wird erkannt',
    kommentator_deploy_im_webroot("$lage/html/.kommentator-deploy-secret", "$lage/html") === true);
pruef('Lage: Datei darüber ist nicht im Webroot',
    kommentator_deploy_im_webroot("$lage/.kommentator-deploy-secret", "$lage/html") === false);
pruef('Lage: Namensgleicher Nachbarordner zählt nicht (html2 ist nicht html)',
    kommentator_deploy_im_webroot("$lage/html2/x", "$lage/html") === false);
pruef('Lage: ohne Webroot (Kommandozeile) keine Sperre',
    kommentator_deploy_im_webroot("$lage/html/x", '') === false);
pruef('Geheimwort: Datei im Webroot wird nicht gelesen',
    kommentator_deploy_geheimnis("$lage/html", "$lage/html/.kommentator-deploy-secret") === '');
pruef('Geheimwort: Datei außerhalb wird gelesen',
    kommentator_deploy_geheimnis("$lage/html", "$lage/.kommentator-deploy-secret") === 'geschuetzt');
pruef('Geheimwort: Lagefehler nennt den Grund',
    strpos(kommentator_deploy_lagefehler("$lage/html", "$lage/html/.kommentator-deploy-secret"), 'Webroot') !== false);
pruef('Geheimwort: außerhalb kein Lagefehler',
    kommentator_deploy_lagefehler("$lage/html", "$lage/.kommentator-deploy-secret") === '');
putenv('KOMMENTATOR_DEPLOY_SECRET=aus-der-umgebung');
pruef('Geheimwort: aus der Umgebung ist nie ein Lagefehler',
    kommentator_deploy_lagefehler("$lage/html", "$lage/html/.kommentator-deploy-secret") === ''
    && kommentator_deploy_geheimnis("$lage/html", "$lage/html/.kommentator-deploy-secret") === 'aus-der-umgebung');
putenv('KOMMENTATOR_DEPLOY_SECRET');
$vorher = is_file($testLog) ? file_get_contents($testLog) : '';
kommentator_deploy_protokoll('DARF NICHT REIN', dirname($testLog));
pruef('Protokoll: im Webroot wird nichts geschrieben',
    (is_file($testLog) ? file_get_contents($testLog) : '') === $vorher);

// Echt über HTTP: PHPs eingebauter Server setzt DOCUMENT_ROOT wie Apache.
$port = 0;
$sock = @stream_socket_server('tcp://127.0.0.1:0');
if ($sock) { $port = (int) substr(strrchr(stream_socket_get_name($sock, false), ':'), 1); fclose($sock); }
if ($port && function_exists('proc_open')) {
    copy(__DIR__ . '/../deploy.php', "$lage/html/klon/deploy.php");
    $abfrage = function ($wurzel) use ($port, $lage) {
        $env = array('PATH' => getenv('PATH'));   // bewusst ohne KOMMENTATOR_DEPLOY_SECRET
        $proc = proc_open(array(PHP_BINARY, '-S', "127.0.0.1:$port", '-t', $wurzel),
            array(array('pipe', 'r'), array('file', '/dev/null', 'w'), array('file', '/dev/null', 'w')), $pipes, null, $env);
        $pfad = $wurzel === "$lage/html" ? '/klon/deploy.php' : '/deploy.php';
        $rumpf = json_encode(array('ref' => 'refs/heads/main'));
        // Beide Male dieselbe Datei ($lage/html/…) mit passender Signatur —
        // entscheidend ist allein, ob sie im Webroot liegt.
        $geheim = 'oeffentlich';
        $ctx = stream_context_create(array('http' => array('method' => 'POST', 'ignore_errors' => true,
            'header' => "Content-Type: application/json\r\nX-GitHub-Event: push\r\nX-Hub-Signature-256: sha256="
                . hash_hmac('sha256', $rumpf, $geheim), 'content' => $rumpf)));
        $antwort = false;
        for ($i = 0; $i < 50 && $antwort === false; $i++) {
            usleep(100000);
            $antwort = @file_get_contents("http://127.0.0.1:$port$pfad", false, $ctx);
        }
        $status = isset($http_response_header[0]) ? $http_response_header[0] : '';
        proc_terminate($proc); proc_close($proc);
        return array($status, (string) $antwort);
    };
    list($status, $text) = $abfrage("$lage/html");
    pruef('HTTP: Klon im Unterordner -> 503 mit Hinweis aufs Webroot',
        strpos($status, '503') !== false && strpos($text, 'Webroot') !== false);
    pruef('HTTP: dabei kein Protokoll im Webroot', !is_file("$lage/html/kommentator-deploy.log"));
    // Gegenprobe: Klon IST das Webroot -> Datei darüber gilt, Signatur passt,
    // es geht bis zur Auslieferung (die mangels Git-Klon scheitert: 500).
    list($status, $text) = $abfrage("$lage/html/klon");
    pruef('HTTP: Klon als Webroot -> Geheimwort darüber wird angenommen',
        strpos($status, '500') !== false && strpos($text, 'Auslieferung') !== false);
} else {
    echo "(eingebauter PHP-Server nicht verfügbar — HTTP-Proben übersprungen)\n";
}
exec('rm -rf ' . escapeshellarg($lage));

/* --- Protokoll, exec(), belegte Sperre ---------------------------------- */
pruef('Protokoll: landet in der umgelenkten Datei', kommentator_deploy_protokolldatei() === $testLog);
pruef('Protokoll: Testlauf schreibt dorthin', is_file($testLog) && strpos(file_get_contents($testLog), 'OK') !== false);

$ohneExec = function ($v, $z) { return array('ok' => false, 'grund' => 'exec', 'ausgabe' => array('exec() aus'), 'stand' => ''); };
$r = kommentator_deploy_behandeln('POST', 'push', $sig, $rumpf, 'application/json', $geheim, $ohneExec);
pruef('exec: abgeschaltet gibt 501 statt nacktem PHP-Fehler', code($r) === 501);
pruef('exec: wird protokolliert', strpos(file_get_contents($testLog), 'exec() ist abgeschaltet') !== false);
pruef('exec: hier verfuegbar erkannt', kommentator_deploy_exec_verfuegbar() === true);

// In einem eigenen PHP-Prozess mit abgeschaltetem exec() pruefen, dass die
// Auslieferung sauber „exec" meldet statt fatal abzubrechen.
$php = escapeshellarg(PHP_BINARY);
$probe = 'define("KOMMENTATOR_DEPLOY_LOG", ' . var_export($testLog, true) . ');'
       . 'require ' . var_export(realpath(__DIR__ . '/../deploy.php'), true) . ';'
       . '$r = kommentator_deploy_ausfuehren(sys_get_temp_dir(), "main"); echo $r["grund"];';
$ausgabe = shell_exec($php . ' -d disable_functions=exec -r ' . escapeshellarg($probe) . ' 2>&1');
pruef('exec: mit disable_functions=exec kein fataler Fehler', trim((string) $ausgabe) === 'exec');

$spaeter = function ($v, $z) { return array('ok' => true, 'nachgeholt' => true, 'ausgabe' => array(), 'stand' => ''); };
$r = kommentator_deploy_behandeln('POST', 'push', $sig, $rumpf, 'application/json', $geheim, $spaeter);
pruef('Sperre: belegte Sperre gibt 202 statt 500', code($r) === 202);

/* --- Echte Git-Proben (nur, wenn git da ist) ---------------------------- */
if (trim((string) shell_exec('command -v git 2>/dev/null')) !== '') {
    $basis = sys_get_temp_dir() . '/kommentator-deploy-git-' . getmypid();
    exec('rm -rf ' . escapeshellarg($basis));
    mkdir($basis, 0700, true);
    $q = function ($s) { return escapeshellarg($s); };
    $g = 'git -c user.email=t@t.de -c user.name=Test -c init.defaultBranch=main';
    $sh = function ($cmd) { exec($cmd . ' 2>&1', $aus, $code); return $code; };
    $sh("$g init -q --bare " . $q("$basis/fern.git"));
    $sh("$g clone -q " . $q("$basis/fern.git") . ' ' . $q("$basis/arbeit"));
    $A = "$basis/arbeit";
    file_put_contents("$A/seite.html", "Stand 1");
    $sh("cd " . $q($A) . " && $g add -A && $g commit -qm eins && $g tag wp-v1.0.0 && $g push -q origin HEAD:main --tags");
    $sh("$g clone -q -b main " . $q("$basis/fern.git") . ' ' . $q("$basis/web"));
    $W = "$basis/web";
    $sh("cd " . $q($W) . " && $g fetch -q --tags origin");

    // Release-Tag im Fern-Repo versetzen (wie bei einem erneuten Release)
    file_put_contents("$A/seite.html", "Stand 2");
    $sh("cd " . $q($A) . " && $g commit -qam zwei && $g tag -f wp-v1.0.0 && $g push -q origin HEAD:main && $g push -q -f origin wp-v1.0.0");

    $r = kommentator_deploy_ausfuehren($W, 'main');
    pruef('Git: versetzter Tag blockiert die Auslieferung nicht', $r['ok'] === true);
    pruef('Git: neuer Stand ist ausgeliefert', trim(file_get_contents("$W/seite.html")) === 'Stand 2');

    // Belegte Sperre: zweiter Lauf hinterlässt eine Marke statt zu scheitern
    $sperre = fopen("$basis/.kommentator-deploy.lock", 'c');
    flock($sperre, LOCK_EX);
    $r = kommentator_deploy_ausfuehren($W, 'main');
    pruef('Git: belegte Sperre -> nachgeholt statt Fehler', !empty($r['nachgeholt']) && $r['ok'] === true);
    pruef('Git: Marke fuer den Nachlauf liegt bereit', is_file("$basis/.kommentator-deploy.nochmal"));
    flock($sperre, LOCK_UN); fclose($sperre);

    file_put_contents("$A/seite.html", "Stand 3");
    $sh("cd " . $q($A) . " && $g commit -qam drei && $g push -q origin HEAD:main");
    $r = kommentator_deploy_ausfuehren($W, 'main');
    pruef('Git: nächster Lauf holt nach und räumt die Marke weg',
        $r['ok'] === true && !is_file("$basis/.kommentator-deploy.nochmal")
        && trim(file_get_contents("$W/seite.html")) === 'Stand 3');
    exec('rm -rf ' . escapeshellarg($basis));
} else {
    echo "(git nicht vorhanden — Git-Proben übersprungen)\n";
}

@unlink($testLog);
echo "\n$ok/" . ($ok + $bad) . " Prüfungen bestanden\n";
exit($bad ? 1 : 0);
