/* ============================================================================
   Akzeptanztest (headless, Playwright) für das Kommentar-Werkzeug.
   ----------------------------------------------------------------------------
   Voraussetzung:
     npm install --save-dev playwright
     npx playwright install chromium
   Ausführen:
     node test/acceptance.mjs
   Optional (vorinstalliertes Chromium):
     CHROMIUM_PATH=/pfad/zu/chrome node test/acceptance.mjs
   ========================================================================== */
import { chromium } from "playwright";
import { pathToFileURL } from "url";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const demoUrl = pathToFileURL(resolve(__dirname, "..", "demo.html")).href;

const launchOpts = { args: ["--no-sandbox"] };
if (process.env.CHROMIUM_PATH) launchOpts.executablePath = process.env.CHROMIUM_PATH;

const results = [];
function check(name, cond) {
  results.push([name, !!cond]);
  console.log((cond ? "PASS" : "FAIL") + " — " + name);
}

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
page.on("pageerror", (e) => console.log("  [pageerror]", e.message));

// Die Seite ist eine Landingpage: Das Namens-Modal öffnet sich erst mit
// „Demo starten“. Laden = Seite öffnen, Demo starten, Modal bestätigen.
async function load(p = page) {
  await p.goto(demoUrl);
  await p.click("#demo-start");
  await p.fill("#gate-name", "Gast");
  await p.click("#gate-go");
}
await load();

// Auswahl im Container per exaktem Text erzeugen und Kommentar speichern.
async function selectAndComment(exact, comment) {
  await page.evaluate((exact) => {
    const content = document.getElementById("content");
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node, full = "", map = [];
    while ((node = walker.nextNode())) { map.push([full.length, node]); full += node.nodeValue; }
    const idx = full.indexOf(exact);
    if (idx < 0) throw new Error("not found: " + exact);
    const end = idx + exact.length;
    const locate = (off) => { let prev = map[0]; for (const [s, n] of map) { if (off < s) break; prev = [s, n]; } return { node: prev[1], offset: off - prev[0] }; };
    const a = locate(idx), b = locate(end);
    const range = document.createRange();
    range.setStart(a.node, a.offset); range.setEnd(b.node, b.offset);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    content.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  }, exact);
  await page.fill(".kommentare-compose textarea", comment);
  await page.evaluate(() => {
    const btns = document.querySelectorAll(".kommentare-compose .kommentare-btn");
    btns[btns.length - 1].click(); // Speichern
  });
}

// --- Abnahmekriterium 1: Markieren -> Kommentieren ---
await selectAndComment("Zeichenposition im Text", "Erster Kommentar von Gast.");
check("Markierung im Text erzeugt", (await page.locator("#content mark.kommentare-mark").count()) === 1);
check("Notiz in Randspalte erzeugt", (await page.locator(".kommentare-note").count()) === 1);

// A11y-Attribute an der Markierung
const markAttrs = await page.evaluate(() => {
  const m = document.querySelector("#content mark.kommentare-mark");
  return { role: m.getAttribute("role"), tab: m.getAttribute("tabindex"), aria: m.getAttribute("aria-label") };
});
check("A11y: Markierung hat role=button", markAttrs.role === "button");
check("A11y: Markierung ist fokussierbar (tabindex=0)", markAttrs.tab === "0");
check("A11y: Markierung hat aria-label", !!markAttrs.aria && markAttrs.aria.includes("Zeichenposition"));

// Export (nur eigener Autor) -> W3C-JSON
const exported = await page.evaluate(() => instanz.export());
const parsed = JSON.parse(exported);
check("Export ist gültiges JSON mit 1 Annotation", parsed.annotations && parsed.annotations.length === 1);
const w3c = parsed.annotations[0];
check("W3C: type Annotation", w3c.type === "Annotation");
check("W3C: TextQuoteSelector", w3c.target.selector.some((s) => s.type === "TextQuoteSelector"));
check("W3C: TextPositionSelector", w3c.target.selector.some((s) => s.type === "TextPositionSelector"));
check("Export: sourceTitle vorhanden", typeof parsed.sourceTitle === "string" && parsed.sourceTitle.length > 0);

// --- Download-Formate (Markdown), Drucken, E-Mail ---
const md = await page.evaluate(() => instanz.exportMarkdown());
check("Markdown: Kopf & Quelle", md.startsWith("# Notizen") && md.includes("Quelle:"));
check("Markdown: Wortlaut enthalten", md.includes("Zeichenposition im Text"));
check("Markdown: Kommentartext enthalten", md.includes("Erster Kommentar von Gast."));

const dlBtns = await page.evaluate(() =>
  [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")].map((b) => b.textContent));
check("Download: JSON-Button", dlBtns.includes("Kommentare (JSON)"));
check("Download: Markdown-Button", dlBtns.includes("Notizen (Markdown)"));
check("Download: Drucken/PDF-Button", dlBtns.includes("Als PDF / drucken"));
check("E-Mail: Button vorhanden (email gesetzt)", dlBtns.includes("Per E-Mail senden"));

const mailto = await page.evaluate(() => instanz._mailtoHref());
check("E-Mail: mailto an kontakt@nozilla.de", mailto.startsWith("mailto:kontakt@nozilla.de?subject="));
check("E-Mail: Body enthält den Kommentar", decodeURIComponent(mailto).includes("Erster Kommentar von Gast."));

// --- Hilfe-Button öffnet/schließt das Panel ---
const helpInitiallyHidden = await page.evaluate(() =>
  document.querySelector(".kommentare-help").classList.contains("kommentare-hidden"));
await page.evaluate(() => {
  const b = [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")]
    .find((x) => x.getAttribute("aria-label") === "Hilfe anzeigen");
  b.click();
});
const helpOpened = await page.evaluate(() =>
  !document.querySelector(".kommentare-help").classList.contains("kommentare-hidden"));
await page.keyboard.press("Escape");
const helpClosed = await page.evaluate(() =>
  document.querySelector(".kommentare-help").classList.contains("kommentare-hidden"));
check("Hilfe: Panel initial verborgen", helpInitiallyHidden === true);
check("Hilfe: Button öffnet Panel", helpOpened === true);
check("Hilfe: Escape schließt Panel", helpClosed === true);

// --- Theme-Umschalter setzt Theme-Klasse + färbt die Seite ---
const themeRes = await page.evaluate(() => {
  const b = [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")]
    .find((x) => x.getAttribute("aria-label") === "Hell-/Dunkelmodus umschalten");
  const has = !!b;
  if (b) b.click();
  const content = document.getElementById("content");
  return {
    has,
    scopeThemed: content.classList.contains("kommentare-dark") || content.classList.contains("kommentare-light"),
    pageThemed: ["dark", "light"].includes(document.documentElement.getAttribute("data-theme"))
  };
});
check("Theme: Umschalter vorhanden", themeRes.has);
check("Theme: Klick setzt Theme-Klasse am Scope", themeRes.scopeThemed);
check("Theme: Demo-Seite folgt (data-theme am <html>)", themeRes.pageThemed);

// --- Floating-Menü (Button unten rechts) ---
const fab = await page.evaluate(() => ({
  hasFab: !!document.querySelector(".kommentare-fab"),
  hiddenBefore: document.querySelector(".kommentare-panel").classList.contains("kommentare-hidden")
}));
await page.evaluate(() => document.querySelector(".kommentare-fab").click());
const fabOpened = await page.evaluate(() =>
  !document.querySelector(".kommentare-panel").classList.contains("kommentare-hidden"));
await page.evaluate(() => document.querySelector(".kommentare-fab").click()); // wieder schließen
check("Floating: FAB unten rechts vorhanden", fab.hasFab);
check("Floating: Menü initial verborgen", fab.hiddenBefore === true);
check("Floating: FAB öffnet das Menü", fabOpened === true);

// --- Ziehbare Notizspalte ---
const resize = await page.evaluate(() => {
  const g = document.querySelector(".kommentare-gutter");
  if (!g) return { has: false };
  const body = document.querySelector(".kommentare-body");
  const rect = body.getBoundingClientRect();
  const width = () => document.querySelector(".kommentare-margin").getBoundingClientRect().width;
  const before = width();
  g.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: rect.right - 300 }));
  document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 1, clientX: rect.right - 460 }));
  document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
  return { has: true, before, after: width() };
});
check("Resizable: Ziehgriff vorhanden", resize.has === true);
check("Resizable: Ziehen verbreitert die Notizspalte", resize.after > resize.before + 20);

// --- Bearbeiten einer bestehenden Notiz ---
await page.evaluate(() => {
  const btns = [...document.querySelectorAll(".kommentare-note-actions .kommentare-btn")];
  btns.find((b) => b.textContent === "bearbeiten").click();
});
await page.fill(".kommentare-compose textarea", "Bearbeiteter Text.");
await page.evaluate(() => {
  const btns = document.querySelectorAll(".kommentare-compose .kommentare-btn");
  btns[btns.length - 1].click();
});
const editedBody = (await page.locator(".kommentare-note .kommentare-note-body").first().textContent()).trim();
check("Bearbeiten: Notiztext aktualisiert", editedBody === "Bearbeiteter Text.");
check("Bearbeiten: weiterhin genau 1 Notiz", (await page.locator(".kommentare-note").count()) === 1);

// --- Abnahmekriterium 2: Reload + Import -> gleiche Stelle ---
await load();
await page.evaluate((json) => instanz.import(json), exported);
check("Reload+Import: Markierung wiederhergestellt", (await page.locator("#content mark.kommentare-mark").count()) === 1);
const markText = (await page.locator("#content mark.kommentare-mark").first().textContent()).trim();
check("Reload+Import: exakter Wortlaut verankert", markText === "Zeichenposition im Text");

// --- prefix/suffix-Disambiguierung bei mehrfachem Vorkommen ---
// "Text" kommt mehrfach vor; die Position stimmt nach Reload nicht -> Fallback per Wortlaut.
await load();
const dis = await page.evaluate(() => {
  const full = (function () {
    const w = document.createTreeWalker(document.getElementById("content"), NodeFilter.SHOW_TEXT);
    let s = "", n; while ((n = w.nextNode())) s += n.nodeValue; return s;
  })();
  // Zweites Vorkommen von "Text" gezielt ansteuern über prefix/suffix.
  const needle = "Text";
  const first = full.indexOf(needle);
  const second = full.indexOf(needle, first + 1);
  const pre = full.slice(Math.max(0, second - 20), second);
  const suf = full.slice(second + needle.length, second + needle.length + 20);
  instanz.import({ annotations: [{
    id: "disambig-1", type: "Annotation", creator: { name: "Test" },
    body: [{ type: "TextualBody", value: "zweites Vorkommen" }],
    target: { selector: [
      { type: "TextQuoteSelector", exact: needle, prefix: pre, suffix: suf },
      { type: "TextPositionSelector", start: 999999, end: 999999 } // Position absichtlich falsch
    ] } }] });
  const marks = [...document.querySelectorAll("#content mark.kommentare-mark")];
  // Position der gesetzten Markierung im Volltext ermitteln
  const m = marks[0];
  const range = document.createRange();
  range.selectNode(m);
  return { count: marks.length, second, foundText: m ? m.textContent : null };
});
check("Disambiguierung: genau eine Markierung gesetzt", dis.count === 1);
check("Disambiguierung: Wortlaut getroffen", dis.foundText === "Text");

// --- Abnahmekriterium 3: mehrere Autor:innen, Dedupe nach id ---
await load();
const fileA = JSON.stringify({ annotations: [{
  id: "shared-1", type: "Annotation", creator: { name: "Alice" },
  body: [{ type: "TextualBody", value: "Alice Kommentar" }],
  target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext", prefix: "", suffix: "" }] } }] });
const fileB = JSON.stringify({ annotations: [
  { id: "shared-1", type: "Annotation", creator: { name: "Alice-dup" },
    body: [{ type: "TextualBody", value: "DUPLIKAT" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } },
  { id: "bob-2", type: "Annotation", creator: { name: "Bob" },
    body: [{ type: "TextualBody", value: "Bob Kommentar" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "verschachtelte\n      Elemente" }] } }] });
await page.evaluate((f) => instanz.import(f), fileA);
await page.evaluate((f) => instanz.import(f), fileB);
const all = await page.evaluate(() => instanz.getAnnotations());
check("Dedupe nach id: shared-1 nur einmal", all.filter((a) => a.id === "shared-1").length === 1);
check("Mehrere Autoren: Alice + Bob", all.some((a) => a.creator.name === "Alice") && all.some((a) => a.creator.name === "Bob"));
check("Duplikat verworfen (erster gewinnt)", all.find((a) => a.id === "shared-1").body[0].value === "Alice Kommentar");

// --- onChange-Callback ---
const changeFires = await page.evaluate(async () => {
  let count = 0;
  // eigener Container: #content gehört bereits der Demo-Instanz
  const host = document.createElement("div");
  host.id = "c-onchange";
  host.innerHTML = "<p>Platzhaltertext für den Callback.</p>";
  document.querySelector(".wrap").appendChild(host);
  const i2 = Kommentare.init({ container: "#c-onchange", autor: "CB", onChange: () => { count++; } });
  i2.import({ annotations: [{ id: "cb-1", creator: { name: "CB" }, body: [{ value: "x" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } }] });
  const after = count;
  i2.destroy();
  host.remove();
  return after;
});
check("onChange feuert bei Import", changeFires >= 1);

// --- i18n: per-Instanz-Texte ---
await load();
const i18nHead = await page.evaluate(() => {
  const host = document.querySelector(".wrap");
  const d = document.createElement("div"); d.id = "c-i18n"; d.innerHTML = "<p>Hello world text.</p>";
  host.appendChild(d);
  const i = Kommentare.init({ container: "#c-i18n", autor: "EN", texte: { notizenKopf: "NOTES" } });
  const head = d.parentNode.querySelector(".kommentare-margin-head") ||
    document.querySelector(".kommentare-margin-head:last-of-type");
  const heads = [...document.querySelectorAll(".kommentare-margin-head")].map((e) => e.textContent);
  i.destroy();
  return heads;
});
check("i18n: Instanz-Text 'NOTES' angewandt", i18nHead.includes("NOTES"));

// --- destroy() stellt Ausgangs-DOM wieder her ---
await load();
const pristine = await page.evaluate(() => document.getElementById("content").innerHTML);
await selectAndComment("Platzhaltertext", "temp");
await page.evaluate(() => instanz.destroy());
const afterDestroy = await page.evaluate(() => document.getElementById("content").innerHTML);
check("destroy(): keine Markierungen mehr", !/kommentare-mark/.test(afterDestroy));
check("destroy(): Container-Inhalt = Ausgangszustand", afterDestroy === pristine);
const leftover = await page.evaluate(() => ({
  toolbar: document.querySelectorAll(".kommentare-toolbar").length,
  margin: document.querySelectorAll(".kommentare-margin").length,
  compose: document.querySelectorAll(".kommentare-compose").length
}));
check("destroy(): Aktionsleiste/Randspalte/Popover entfernt",
  leftover.toolbar === 0 && leftover.margin === 0 && leftover.compose === 0);

// --- Namens-Modal: NICHT beim Laden, sondern mit „Demo starten“ ----------
await page.goto(demoUrl); // bewusst OHNE load() – wir prüfen das Modal selbst
const beimLaden = await page.evaluate(() => ({
  gateZu: getComputedStyle(document.getElementById("gate")).display === "none",
  noInstanz: typeof window.instanz === "undefined"
}));
check("Landingpage: kein Modal beim Laden", beimLaden.gateZu === true);
await page.click("#demo-start");
const gateBefore = await page.evaluate(() => {
  const g = document.getElementById("gate");
  return { visible: g && getComputedStyle(g).display !== "none", noInstanz: typeof window.instanz === "undefined" };
});
await page.fill("#gate-name", "Gast");
await page.click("#gate-go");
const gateAfter = await page.evaluate(() => ({
  hidden: getComputedStyle(document.getElementById("gate")).display === "none",
  hasInstanz: typeof window.instanz !== "undefined"
}));
check("Modal: erscheint mit „Demo starten“", gateBefore.visible === true);
check("Modal: Werkzeug startet erst nach Übernehmen", gateBefore.noInstanz === true);
check("Modal: verschwindet nach Übernehmen", gateAfter.hidden === true && gateAfter.hasInstanz === true);

// --- Element-Kommentare (beliebige Web-Elemente statt nur Text) ---
await load();
const elToggle = await page.evaluate(() => {
  const b = document.querySelector(".kommentare-margin .kommentare-el-toggle");
  return !!b && b.textContent === "Element kommentieren";
});
check("Element: Umschalt-Button über den Notizen", elToggle === true);

// erstes <p> im Container per API auswählen und kommentieren
await page.evaluate(() => window.instanz._selectElement(document.querySelector("#content p")));
await page.fill(".kommentare-compose textarea", "Diese Box prüfen.");
await page.evaluate(() => {
  const b = document.querySelectorAll(".kommentare-compose .kommentare-btn");
  b[b.length - 1].click();
});
check("Element: Overlay-Markierung erzeugt", (await page.locator(".kommentare-el-mark").count()) === 1);
check("Element: Element-Notiz in Randspalte", (await page.locator(".kommentare-note-element").count()) === 1);

const elAnns = await page.evaluate(() => instanz.getAnnotations());
check("Element: Export enthält CssSelector",
  elAnns.some((a) => a.target.selector.some((s) => s.type === "CssSelector")));

// Reload + Import: Element-Markierung wird über den CSS-Selektor wieder verankert
const elExport = await page.evaluate(() => instanz.export());
await load();
await page.evaluate((j) => instanz.import(j), elExport);
check("Element: nach Reload+Import wiederhergestellt", (await page.locator(".kommentare-el-mark").count()) === 1);
const reText = (await page.locator(".kommentare-note-element .kommentare-note-body").first().textContent()).trim();
check("Element: Kommentartext wiederhergestellt", reText === "Diese Box prüfen.");

// --- Punkt-Kommentare (an eine bestimmte Stelle anheften) ---
await load();
const ptToggle = await page.evaluate(() => {
  const b = document.querySelector(".kommentare-margin .kommentare-point-toggle");
  return !!b && b.textContent === "Punkt anheften";
});
check("Punkt: Umschalt-Button über den Notizen", ptToggle === true);

// Punkt in der Mitte/oben des ersten <p> setzen (Element-relativer Anker)
await page.evaluate(() => {
  const p = document.querySelector("#content p");
  const r = p.getBoundingClientRect();
  window.instanz._placePoint(p, r.left + r.width * 0.5, r.top + r.height * 0.3);
});
await page.fill(".kommentare-compose textarea", "Genau hier.");
await page.evaluate(() => {
  const b = document.querySelectorAll(".kommentare-compose .kommentare-btn");
  b[b.length - 1].click();
});
check("Punkt: Pin-Marker erzeugt", (await page.locator(".kommentare-point-mark").count()) === 1);
check("Punkt: Punkt-Notiz in Randspalte", (await page.locator(".kommentare-note-point").count()) === 1);

const ptAnns = await page.evaluate(() => instanz.getAnnotations());
check("Punkt: Export enthält FragmentSelector (Prozent-Position)",
  ptAnns.some((a) => a.target.selector.some((s) => s.type === "FragmentSelector" && /xywh=percent:/.test(s.value || ""))));

const ptExport = await page.evaluate(() => instanz.export());
await load();
await page.evaluate((j) => instanz.import(j), ptExport);
check("Punkt: nach Reload+Import wiederhergestellt", (await page.locator(".kommentare-point-mark").count()) === 1);
const ptText = (await page.locator(".kommentare-note-point .kommentare-note-body").first().textContent()).trim();
check("Punkt: Kommentartext wiederhergestellt", ptText === "Genau hier.");

// --- Floating-Notizen: ganze Fläche (inkl. „Header") kommentierbar, kein Reflow ---
await load();
const fn = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "fullpage";
  host.innerHTML = '<header id="fp-head"><h2>Kopfbereich Titel</h2></header>' +
    "<main><p>Inhalt eins zwei drei.</p></main>" +
    '<footer id="fp-foot"><small>Fusszeile Text</small></footer>';
  document.body.appendChild(host);
  const parentBefore = host.parentNode;
  window.__fn = window.Kommentare.init({ container: "#fullpage", notes: "floating", autor: "FN" });
  return {
    notReflowed: host.parentNode === parentBefore && parentBefore.nodeName === "BODY",
    panelHasNotes: !!document.querySelector(".kommentare-panel-notes"),
    marginInPanel: !!document.querySelector(".kommentare-panel-notes .kommentare-margin"),
    docClass: host.classList.contains("kommentare-doc")
  };
});
check("Floating-Notizen: Seite nicht umgebaut (kein Wrapper)", fn.notReflowed === true);
check("Floating-Notizen: Notizen im schwebenden Panel", fn.panelHasNotes && fn.marginInPanel);
check("Floating-Notizen: kein kommentare-doc auf großem Container", fn.docClass === false);

// „Header"-Text kommentieren (ganze Seite kommentierbar)
const fnMarks = await page.evaluate(() => {
  const h = document.querySelector("#fp-head h2"), tn = h.firstChild;
  const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, tn.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  h.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  window.__fn._composeText.value = "Kopf prüfen.";
  window.__fn._saveComment();
  return {
    headMarks: document.querySelectorAll("#fp-head mark.kommentare-mark").length,
    panelNotes: document.querySelectorAll(".kommentare-panel-notes .kommentare-note").length
  };
});
check("Floating-Notizen: Header-Text kommentierbar", fnMarks.headMarks === 1);
check("Floating-Notizen: Notiz im Panel gelistet", fnMarks.panelNotes === 1);

const fnDestroy = await page.evaluate(() => {
  window.__fn.destroy();
  return {
    panelGone: !document.querySelector(".kommentare-panel-notes"),
    hostStays: !!document.getElementById("fullpage"),
    noMarks: document.querySelectorAll("#fullpage mark.kommentare-mark").length === 0
  };
});
check("Floating-Notizen: destroy() entfernt Panel, Container bleibt",
  fnDestroy.panelGone && fnDestroy.hostStays && fnDestroy.noMarks);

// --- Regression: exportMarkdown/E-Mail mit gemischten Kommentar-Arten ---
await load();
await selectAndComment("Platzhaltertext", "Textnotiz.");
await page.evaluate(() => {
  window.instanz._selectElement(document.querySelector("#content p"));
  document.querySelector(".kommentare-compose textarea").value = "Elementnotiz.";
  window.instanz._saveComment();
  const p2 = document.querySelectorAll("#content p")[1];
  const r = p2.getBoundingClientRect();
  window.instanz._placePoint(p2, r.left + r.width * 0.4, r.top + r.height * 0.5);
  document.querySelector(".kommentare-compose textarea").value = "Punktnotiz.";
  window.instanz._saveComment();
});
const mixed = await page.evaluate(() => {
  const out = {};
  try { out.md = window.instanz.exportMarkdown(); out.crash = false; }
  catch (e) { out.crash = true; }
  try { window.instanz._mailtoHref(); out.mailCrash = false; }
  catch (e) { out.mailCrash = true; }
  return out;
});
check("Markdown: kein Absturz bei gemischten Arten", mixed.crash === false && mixed.mailCrash === false);
check("Markdown: kein 'undefined' im Text", mixed.md && !mixed.md.includes("undefined"));
check("Markdown: Element- und Punkt-Überschriften", mixed.md.includes("⬚") && mixed.md.includes("◆"));
// Farb-Emoji lassen sich weder färben noch themen und sehen auf jedem System
// anders aus — im Werkzeug haben sie nichts zu suchen.
check("Markdown: keine Farb-Emoji", !/[\u{1F000}-\u{1FAFF}]/u.test(mixed.md));

// --- Regression: Overlay-Position bei positioniertem/verschobenem <body> ---
const offsetRes = await page.evaluate(() => {
  document.body.style.position = "relative";
  document.body.style.margin = "40px";
  const p2 = document.querySelectorAll("#content p")[2];
  const r = p2.getBoundingClientRect();
  window.instanz._placePoint(p2, r.left + r.width * 0.5, r.top + r.height * 0.5);
  document.querySelector(".kommentare-compose textarea").value = "Versatztest.";
  window.instanz._saveComment();
  const pins = document.querySelectorAll(".kommentare-point-mark");
  const pin = pins[pins.length - 1];
  const pr = pin.getBoundingClientRect();
  const rr = p2.getBoundingClientRect();
  const res = {
    dx: Math.abs((pr.left + pr.width / 2) - (rr.left + rr.width * 0.5)),
    dy: Math.abs((pr.top + pr.height / 2) - (rr.top + rr.height * 0.5))
  };
  document.body.style.position = "";
  document.body.style.margin = "";
  return res;
});
check("Overlay: Pin sitzt trotz body{position:relative;margin} korrekt (±2px)",
  offsetRes.dx <= 2 && offsetRes.dy <= 2);

// --- Regression: Druck im Floating-Notizen-Modus zeigt die Notizen ---
const printPage = await browser.newPage({ viewport: { width: 1000, height: 700 } });
await load(printPage);
await printPage.evaluate(() => {
  window.instanz.destroy();
  window.instanz = window.Kommentare.init({ container: "#content", notes: "floating", autor: "Gast" });
  window.instanz.import({ annotations: [{ id: "pr-1", type: "Annotation", creator: { name: "Gast" },
    body: [{ type: "TextualBody", value: "Drucknotiz" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } }] });
});
await printPage.emulateMedia({ media: "print" });
const printRes = await printPage.evaluate(() => {
  const margin = document.querySelector(".kommentare-panel-notes .kommentare-margin");
  const toolbar = document.querySelector(".kommentare-panel-notes .kommentare-toolbar");
  return {
    notizenSichtbar: margin ? margin.offsetParent !== null : false,
    toolbarAus: toolbar ? getComputedStyle(toolbar).display === "none" : true
  };
});
await printPage.close();
check("Druck (floating notes): Notizen sichtbar", printRes.notizenSichtbar === true);
check("Druck (floating notes): Werkzeugleiste ausgeblendet", printRes.toolbarAus === true);

// --- exclude-Option: Bereiche vom Kommentieren ausnehmen ---
await load();
const excl = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "exclhost";
  host.innerHTML = '<div id="adminbar"><p>Adminleiste Text</p></div>' +
    "<main><p>Normaler Inhalt eins zwei.</p></main>";
  document.body.appendChild(host);
  const inst = window.Kommentare.init({
    container: "#exclhost", notes: "floating", autor: "EX", exclude: "#adminbar"
  });
  // 1) Text im ausgeschlossenen Bereich: Auswahl wird verworfen
  const tn = host.querySelector("#adminbar p").firstChild;
  const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, tn.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  // eigenes Popover der Instanz prüfen (mehrere Instanzen auf der Seite!)
  const composeOffen = !inst._composeEl.classList.contains("kommentare-hidden");
  // 2) Element im ausgeschlossenen Bereich ist kein gültiges Ziel
  const zielAdmin = inst._elementTargetFrom(host.querySelector("#adminbar p"));
  const zielInhalt = inst._elementTargetFrom(host.querySelector("main p"));
  // 3) Ausgeschlossener Text fehlt im Volltext (Offsets bleiben stabil)
  const volltext = inst._plainText();
  inst.destroy(); host.remove();
  return { composeOffen, adminAusgeschlossen: zielAdmin === null, inhaltOk: !!zielInhalt,
           textAusgeschlossen: !volltext.includes("Adminleiste") };
});
check("exclude: Auswahl im ausgeschlossenen Bereich verworfen", excl.composeOffen === false);
check("exclude: Element dort kein Ziel, Inhalt weiterhin schon", excl.adminAusgeschlossen && excl.inhaltOk);
check("exclude: Text zählt nicht zu den Offsets", excl.textAusgeschlossen === true);

// --- Live-Theme: ☾/☀-Knopf folgt im Auto-Modus dem Systemwechsel ---
await page.emulateMedia({ colorScheme: "light" });
await load();
const iconHell = await page.evaluate(() =>
  [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")]
    .find((b) => b.getAttribute("aria-label") === "Hell-/Dunkelmodus umschalten").textContent);
await page.emulateMedia({ colorScheme: "dark" });
// das matchMedia-Change-Event feuert asynchron -> auf den Icon-Wechsel warten
const iconDunkel = await page.waitForFunction(() => {
  const b = [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")]
    .find((x) => x.getAttribute("aria-label") === "Hell-/Dunkelmodus umschalten");
  return b && b.textContent === "☀" ? b.textContent : false;
}, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => "timeout");
check("Live-Theme: Knopf wechselt bei Systemwechsel (auto)", iconHell === "☾" && iconDunkel === "☀");
await page.emulateMedia({ colorScheme: "light" });

// --- Namens-Modal im Dunkelmodus: lesbar, und die Wahl geht an init() ------
// Vorher stand dort schwarze Schrift auf fast schwarzer Fläche (1,16:1).
await page.emulateMedia({ colorScheme: "dark" });
await page.goto(demoUrl);
await page.click("#demo-start");
const gateDunkel = await page.evaluate(() => {
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
  };
  const kontrast = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const box = document.querySelector(".gate-box");
  const flaeche = getComputedStyle(box).backgroundColor;
  const werte = [".gate-box h2", ".gate-step", ".gate-box label", ".gate-step svg"]
    .map((s) => kontrast(getComputedStyle(document.querySelector(s)).color, flaeche));
  const feld = document.querySelector(".gate-box input");
  werte.push(kontrast(getComputedStyle(feld).color, getComputedStyle(feld).backgroundColor));
  return { min: Math.min.apply(null, werte),
           icon: document.getElementById("gate-theme").textContent };
});
check("Modal dunkel: Text erfüllt 4,5:1", gateDunkel.min >= 4.5);
check("Modal dunkel: Umschalter zeigt die Sonne", gateDunkel.icon === "☀");
await page.click("#gate-theme");
const gateHell = await page.evaluate(() => ({
  attr: document.documentElement.getAttribute("data-theme"),
  icon: document.getElementById("gate-theme").textContent,
  pressed: document.getElementById("gate-theme").getAttribute("aria-pressed")
}));
check("Modal: Umschalter setzt data-theme am <html>",
      gateHell.attr === "light" && gateHell.icon === "☾" && gateHell.pressed === "false");
await page.fill("#gate-name", "Gast");
await page.click("#gate-go");
const uebernommen = await page.evaluate(() => {
  const scope = document.querySelector(".kommentare-scope");
  return { hell: scope.classList.contains("kommentare-light"),
           dunkel: scope.classList.contains("kommentare-dark") };
});
check("Modal: gewähltes Theme startet das Werkzeug",
      uebernommen.hell === true && uebernommen.dunkel === false);
await page.emulateMedia({ colorScheme: "light" });
await load();

// --- Demo-Palette: keine Fremdfarbe aus dem Werkzeug im Dunkelmodus --------
// Die Dunkel-Regeln von kommentare.css sind spezifischer als ein schlichtes
// `.kommentare-scope`. Wird in demo.css eine Variable vergessen, fällt sie im
// Dunkeln auf die Werkzeugfarbe zurück — zuletzt das Indigo (#8b85ff) an
// Eingabefeld, Speichern-Knopf und Titelpunkt. Das hier findet so etwas.
await page.emulateMedia({ colorScheme: "dark" });
await load();
await page.evaluate(() => {
  const c = document.getElementById("content");
  const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) if (n.nodeValue.trim().length > 40) break;
  const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 30);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  c.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
});
await page.evaluate(() => { const f = document.querySelector(".kommentare-fab"); if (f) f.click(); });
const fremdfarben = await page.evaluate(() => {
  const props = ["color", "backgroundColor", "borderTopColor", "borderRightColor",
                 "borderBottomColor", "borderLeftColor", "outlineColor", "caretColor",
                 "accentColor", "fill", "stroke", "textDecorationColor"];
  // Blau-violett: Blau deutlich über Grün, Rot über Grün. Das CI kennt nur
  // Papier, Tinte und Signal-Grün — nichts davon erfüllt das.
  const violett = (v) => {
    const m = (v || "").match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (!m) return false;
    const r = +m[1], g = +m[2], b = +m[3], a = m[4] === undefined ? 1 : +m[4];
    return a >= 0.05 && b > g + 25 && r > g + 5 && b > 60;
  };
  const out = [];
  const scope = document.querySelector(".kommentare-scope");
  const alle = [scope].concat([...document.querySelectorAll(
    ".kommentare-scope *, .kommentare-panel, .kommentare-panel *, .kommentare-fab, .kommentare-margin *")]);
  for (const el of alle) {
    if (!el) continue;
    for (const ps of [null, "::before", "::after", "::placeholder", "::selection"]) {
      const cs = getComputedStyle(el, ps);
      for (const pr of props) {
        if (violett(cs[pr])) out.push((el.className.baseVal ?? el.className ?? el.tagName) + (ps || "") + " " + pr + "=" + cs[pr]);
      }
    }
  }
  return out;
});
if (fremdfarben.length) console.log("  gefunden:", fremdfarben.slice(0, 6));
check("Demo dunkel: keine Fremdfarbe des Werkzeugs (Indigo)", fremdfarben.length === 0);
await page.emulateMedia({ colorScheme: "light" });
await load();

// --- ARIA: Panel ist region (kein menu), FAB verweist per aria-controls ---
const aria = await page.evaluate(() => {
  const panel = document.querySelector(".kommentare-panel");
  const fab = document.querySelector(".kommentare-fab");
  return { role: panel ? panel.getAttribute("role") : null,
           controls: fab && panel ? fab.getAttribute("aria-controls") === panel.id : false };
});
check("ARIA: Panel role=region statt menu", aria.role === "region");
check("ARIA: FAB hat aria-controls aufs Panel", aria.controls === true);

// --- Offsets bei Element-Grenzpunkten (Dreifachklick, Mehr-Absatz-Auswahl) ---
await load();
const off = await page.evaluate(() => {
  const p0 = document.querySelector("#content p");
  return {
    gesamt: window.instanz._plainText().length,
    mitElement: window.instanz._globalOffset(p0, 0),
    mitTextknoten: window.instanz._globalOffset(p0.firstChild, 0)
  };
});
check("Offsets: Element-Grenzpunkt liefert echte Position (nicht Gesamtlänge)",
  off.mitElement === off.mitTextknoten && off.mitElement < off.gesamt);

// Dreifachklick-Auswahl (endContainer ist ein Element) trifft genau den Absatz
const triple = await page.evaluate(() => {
  const p0 = document.querySelector("#content p");
  const r = document.createRange();
  r.setStart(p0.firstChild, 0);
  r.setEnd(p0, p0.childNodes.length);   // Element-Grenzpunkt
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.getElementById("content").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  const q = window.instanz.pending ? window.instanz.pending.quote : "";
  const erwartet = p0.textContent.trim();
  window.instanz._closeCompose();
  return { passt: q === erwartet, laenge: q.length, erwartet: erwartet.length };
});
check("Offsets: Dreifachklick umfasst genau den Absatz", triple.passt === true);

// Auswahl über zwei Absätze mit Element-Grenzpunkten an beiden Enden
const multi = await page.evaluate(() => {
  const ps = document.querySelectorAll("#content p");
  const r = document.createRange();
  r.setStart(ps[0], 0);
  r.setEnd(ps[1], ps[1].childNodes.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.getElementById("content").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  const q = window.instanz.pending ? window.instanz.pending.quote : "";
  window.instanz._closeCompose();
  return { beginnt: q.indexOf(ps[0].textContent.trim().slice(0, 20)) === 0,
           endet: q.indexOf(ps[1].textContent.trim().slice(-20)) === q.length - 20 };
});
check("Offsets: Auswahl über zwei Absätze wird korrekt erfasst",
  multi.beginnt === true && multi.endet === true);

// --- Eingabefelder/Editoren: Auswahl dort kommentiert nicht (WP-Editor) ---
const editable = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "edithost";
  host.innerHTML = '<div contenteditable="true" id="ce"><p>Text im Editor.</p></div>' +
    '<textarea id="ta">Text im Feld.</textarea><p id="frei">Freier Text.</p>';
  document.body.appendChild(host);
  const inst = window.Kommentare.init({ container: "#edithost", notes: "floating", autor: "ED" });
  // eigenes Popover der Instanz prüfen (mehrere Instanzen auf der Seite!)
  const compose = inst._composeEl;
  function versuch(node) {
    const tn = node.firstChild;
    const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, tn.length);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    const offen = !compose.classList.contains("kommentare-hidden");
    inst._closeCompose();
    return offen;
  }
  const res = {
    contenteditable: versuch(host.querySelector("#ce p")),
    freierText: versuch(host.querySelector("#frei")),
    elementZiel: !!inst._elementTargetFrom(host.querySelector("#ce"))
  };
  inst.destroy(); host.remove();
  return res;
});
check("Editor-Schutz: Auswahl in contenteditable kommentiert nicht", editable.contenteditable === false);
check("Editor-Schutz: normaler Text weiterhin kommentierbar", editable.freierText === true);
check("Editor-Schutz: Editor-Bereich bleibt als Element kommentierbar", editable.elementZiel === true);

// --- Meldestelle (webhook): automatischer Versand + „Alle senden“ ---------
const HOOK = "https://beispiel.test/webhook";
const gesendet = [];
await page.route(HOOK, async (route) => {
  gesendet.push(route.request().postData() || "");
  await route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
});
async function warteAufMeldungen(n) {
  for (let i = 0; i < 50 && gesendet.length < n; i++) await page.waitForTimeout(100);
  return gesendet.length;
}

await load();
check("Webhook: ohne Adresse kein „Alle senden“-Knopf",
  (await page.locator(".kommentare-send").count()) === 0);

const hook = await page.evaluate((url) => {
  const host = document.createElement("div");
  host.id = "hookhost";
  host.innerHTML = "<p>Ein Satz zum Melden.</p>";
  document.body.appendChild(host);
  const inst = window.Kommentare.init({
    container: "#hookhost", notes: "floating", autor: "Melder", webhook: url
  });
  const tn = host.querySelector("p").firstChild;
  const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, tn.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  inst._composeText.value = "Bitte prüfen.";
  inst._saveComment();                       // -> automatischer Versand
  const knopf = inst._sendBtn ? inst._sendBtn.textContent : "";
  inst.send();                               // -> „Alle senden“
  const rueckmeldung = inst._sendBtn ? inst._sendBtn.textContent : "";
  const hinweis = inst._helpEl
    ? inst._helpEl.querySelector(".kommentare-help-note").textContent : "";
  const schritte = inst._helpEl
    ? [...inst._helpEl.querySelectorAll(".kommentare-help-list li b")].map((b) => b.textContent) : [];
  window.hookInstanz = inst;
  return { knopf, rueckmeldung, hinweis, schritte, sitzung: inst._sitzung };
}, HOOK);

check("Webhook: „Alle senden“-Knopf vorhanden", hook.knopf === "Alle senden");
check("Webhook: Knopf meldet den Versand zurück", hook.rueckmeldung === "Abgeschickt (1)");
check("Webhook: Hilfe nennt den Sende-Schritt", hook.schritte.includes("Senden"));
check("Webhook: Hilfe weist auf den Datenversand hin",
  hook.hinweis.includes("zentrale Tabelle") && hook.hinweis.includes("Keine IP-Adresse"));

check("Webhook: automatischer Versand + „Alle senden“ erreichen die Adresse",
  (await warteAufMeldungen(2)) === 2);
const meldung = JSON.parse(gesendet[0] || "{}");
const eintrag = (meldung.eintraege || [])[0] || {};
check("Webhook: Nutzlast ist JSON mit eintraege[]",
  meldung.generator === "kommentar-tool" && (meldung.eintraege || []).length === 1);
check("Webhook: Eintrag trägt Kommentar, Stelle und Art",
  eintrag.kommentar === "Bitte prüfen." &&
  eintrag.stelle === "Ein Satz zum Melden." && eintrag.art === "Text");
check("Webhook: Eintrag trägt Seiten-URL, Titel, Autor:in und Zeitpunkt",
  typeof eintrag.seitenUrl === "string" && eintrag.seitenUrl.length > 0 &&
  typeof eintrag.seitenTitel === "string" &&
  eintrag.autor === "Melder" && /^\d{4}-\d{2}-\d{2}T/.test(eintrag.zeitpunkt || ""));
check("Webhook: Eintrag trägt anonyme Sitzungs-ID statt IP",
  eintrag.sitzung === hook.sitzung && hook.sitzung.length > 1 &&
  !("ip" in eintrag) && !/\bip\b/i.test(Object.keys(eintrag).join(",")));
check("Webhook: Eintrag trägt Browser-Angaben",
  typeof eintrag.userAgent === "string" && eintrag.userAgent.length > 0 &&
  /^\d+×\d+$/.test(eintrag.bildschirm || "") && "sprache" in eintrag);
check("Webhook: Kommentar-ID erlaubt der Gegenstelle das Entdoppeln",
  !!eintrag.kommentarId && eintrag.aktion === "neu");

// Löschen meldet sich als eigene Aktion (damit die Zeile markiert werden kann)
const geloescht = await page.evaluate(() => {
  const inst = window.hookInstanz;
  const id = [...inst.annos.keys()][0];
  inst._removeAnno(id);
  return id;
});
await warteAufMeldungen(3);
const letzte = JSON.parse(gesendet[gesendet.length - 1] || "{}");
check("Webhook: Löschen meldet aktion=gelöscht",
  ((letzte.eintraege || [])[0] || {}).aktion === "gelöscht" &&
  ((letzte.eintraege || [])[0] || {}).kommentarId === geloescht);

// webhookAuto:false -> kein automatischer Versand, „Alle senden“ weiterhin
const vorherAus = gesendet.length;
const manuell = await page.evaluate((url) => {
  window.hookInstanz.destroy();
  document.getElementById("hookhost").remove();
  const host = document.createElement("div");
  host.id = "hookhost2";
  host.innerHTML = "<p>Noch ein Satz.</p>";
  document.body.appendChild(host);
  const inst = window.Kommentare.init({
    container: "#hookhost2", notes: "floating", autor: "Melder",
    webhook: url, webhookAuto: false
  });
  const tn = host.querySelector("p").firstChild;
  const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, tn.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  inst._composeText.value = "Ohne Automatik.";
  inst._saveComment();
  window.hookInstanz2 = inst;
  return true;
}, HOOK);
await page.waitForTimeout(300);
check("Webhook: webhookAuto:false sendet nicht automatisch",
  manuell === true && gesendet.length === vorherAus);
await page.evaluate(() => window.hookInstanz2.send());
check("Webhook: „Alle senden“ funktioniert auch ohne Automatik",
  (await warteAufMeldungen(vorherAus + 1)) === vorherAus + 1);

// Ungültige/nicht-https Adressen werden ignoriert (kein Knopf, kein Versand)
const ungueltig = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "hookhost3"; host.innerHTML = "<p>Text.</p>";
  document.body.appendChild(host);
  const inst = window.Kommentare.init({
    container: "#hookhost3", notes: "floating", autor: "X", webhook: "javascript:alert(1)"
  });
  const res = { webhook: inst.webhook, knopf: !!inst._sendBtn };
  inst.destroy(); host.remove();
  window.hookInstanz2.destroy(); document.getElementById("hookhost2").remove();
  return res;
});
check("Webhook: nur http(s)-Adressen werden übernommen",
  ungueltig.webhook === "" && ungueltig.knopf === false);

// --- Markierungen über mehrere Knoten: löschen & hervorheben --------------
await load();
const mehrknoten = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "mk";
  host.innerHTML = "<p>Anfang <b>fett</b> und <i>kursiv</i> Ende.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#mk", notes: "floating", autor: "MK" });
  const p = host.querySelector("p");
  const r = document.createRange();
  r.setStart(p.firstChild, 0);
  r.setEnd(p.lastChild, p.lastChild.length);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  inst._composeText.value = "Über mehrere Knoten.";
  inst._saveComment();
  const teile = host.querySelectorAll("mark.kommentare-mark").length;
  const id = [...inst.annos.keys()][0];
  inst._focusAnno(id);
  const aktiv = host.querySelectorAll("mark.kommentare-mark.is-active").length;
  inst._removeAnno(id);
  const res = {
    teile,
    alleAktiv: aktiv === teile,
    restMarks: host.querySelectorAll("mark.kommentare-mark").length,
    textIntakt: host.textContent.trim() === "Anfang fett und kursiv Ende."
  };
  inst.destroy(); host.remove();
  return res;
});
check("Mehrknoten: Auswahl erzeugt mehrere Markierungs-Teile", mehrknoten.teile > 1);
check("Mehrknoten: Löschen entfernt ALLE Teile", mehrknoten.restMarks === 0);
check("Mehrknoten: Text bleibt unverändert", mehrknoten.textIntakt === true);
check("Mehrknoten: Hervorheben erfasst alle Teile", mehrknoten.alleAktiv === true);

// --- Doppelte Initialisierung auf demselben Container ---------------------
const doppel = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "dop"; host.innerHTML = "<p>Doppelt hält nicht besser.</p>";
  document.querySelector(".wrap").appendChild(host);
  const a = window.Kommentare.init({ container: "#dop", notes: "floating", autor: "D" });
  let fehler = null;
  try { window.Kommentare.init({ container: "#dop", notes: "floating", autor: "D2" }); }
  catch (e) { fehler = e.message; }
  const attribut = host.getAttribute("data-kommentare-aktiv");
  a.destroy();
  const nachDestroy = host.hasAttribute("data-kommentare-aktiv");
  // nach destroy() muss init() wieder greifen
  let erneut = null;
  try { const b = window.Kommentare.init({ container: "#dop", notes: "floating", autor: "D3" });
        erneut = "ok"; b.destroy(); } catch (e) { erneut = e.message; }
  host.remove();
  return { fehler, attribut, nachDestroy, erneut };
});
check("Doppel-Init: zweite Instanz wird abgelehnt",
  !!doppel.fehler && doppel.fehler.indexOf("bereits eine Instanz") > -1);
check("Doppel-Init: Container ist als belegt markiert", doppel.attribut === "1");
check("Doppel-Init: destroy() gibt den Container frei", doppel.nachDestroy === false);
check("Doppel-Init: nach destroy() klappt init() wieder", doppel.erneut === "ok");

// --- Hilfe-Modal: Fokus bleibt im Dialog ----------------------------------
await load();
await page.click(".kommentare-fab");
await page.evaluate(() => {
  [...document.querySelectorAll(".kommentare-toolbar .kommentare-btn")]
    .find((b) => b.getAttribute("aria-label") === "Hilfe anzeigen").click();
});
const fokusStart = await page.evaluate(() =>
  document.querySelector(".kommentare-help").contains(document.activeElement));
// mehrfach Tab: der Fokus darf den Dialog nicht verlassen
for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
const fokusVorwaerts = await page.evaluate(() =>
  document.querySelector(".kommentare-help").contains(document.activeElement));
await page.keyboard.press("Shift+Tab");
await page.keyboard.press("Shift+Tab");
const fokusRueckwaerts = await page.evaluate(() =>
  document.querySelector(".kommentare-help").contains(document.activeElement));
check("Hilfe-Modal: Fokus startet im Dialog", fokusStart === true);
check("Hilfe-Modal: Tab verlässt den Dialog nicht", fokusVorwaerts === true);
check("Hilfe-Modal: Shift+Tab verlässt den Dialog nicht", fokusRueckwaerts === true);
await page.keyboard.press("Escape");

// --- Sammelstelle: 64-KiB-Grenze wird nicht überschritten -----------------
const HOOK2 = "https://beispiel.test/gross";
const gross = [];
await page.route(HOOK2, async (route) => {
  gross.push((route.request().postData() || "").length);
  await route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
});
await load();
const buendel = await page.evaluate((url) => {
  const host = document.createElement("div");
  host.id = "gr"; host.innerHTML = "<p>Ein Satz für viele Kommentare hier.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#gr", notes: "floating", autor: "G", webhook: url });
  // 300 Einträge -> deutlich über 64 KiB in einer einzelnen Sendung
  const viele = [];
  for (let i = 0; i < 300; i++) {
    viele.push(inst._webhookEntry({ id: "id" + i, kind: "text", quote: "Stelle " + i,
      body: "Kommentar Nummer " + i + " mit etwas Text.", author: "G", created: "" }, "neu"));
  }
  const einzeln = JSON.stringify({ eintraege: viele }).length;
  const teile = inst._webhookBuendel(viele);
  const groessen = teile.map((t) => new Blob([inst._webhookPayload(t)]).size);
  const gesendet = inst._webhookSend(viele);
  // ein einzelner überlanger Eintrag lässt sich nicht teilen
  const riese = inst._webhookEntry({ id: "riese", kind: "text", quote: "x",
    body: "ä".repeat(80000), author: "G", created: "" }, "neu");
  const riesenTeile = inst._webhookBuendel([riese]).length;
  const res = {
    ungeteiltBytes: einzeln, teile: teile.length, groessen,
    maxTeil: Math.max(...groessen), summeEintraege: teile.reduce((n, t) => n + t.length, 0),
    gesendet, riesenTeile
  };
  inst.destroy(); host.remove();
  return res;
}, HOOK2);
for (let i = 0; i < 40 && gross.length < buendel.teile; i++) await page.waitForTimeout(100);
check("Sammelstelle: große Menge wird gebündelt", buendel.teile > 1 && buendel.ungeteiltBytes > 65536);
check("Sammelstelle: jedes Bündel bleibt unter 64 KiB", buendel.maxTeil < 65536);
check("Sammelstelle: kein Eintrag geht beim Bündeln verloren", buendel.summeEintraege === 300);
check("Sammelstelle: alle Bündel erreichen die Adresse",
  buendel.gesendet === true && gross.length === buendel.teile);
check("Sammelstelle: einzelner überlanger Eintrag bleibt eine Sendung", buendel.riesenTeile === 1);

// Überlanger Einzelkommentar (>64 KiB) kommt trotzdem an (ohne keepalive)
const riesig = [];
const HOOK3 = "https://beispiel.test/riesig";
await page.route(HOOK3, async (route) => {
  riesig.push((route.request().postData() || "").length);
  await route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
});
await page.evaluate((url) => {
  const host = document.createElement("div");
  host.id = "ri"; host.innerHTML = "<p>Kurzer Satz.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#ri", notes: "floating", autor: "R", webhook: url });
  inst._webhookSend([inst._webhookEntry({ id: "r1", kind: "text", quote: "x",
    body: "y".repeat(120000), author: "R", created: "" }, "neu")]);
  inst.destroy(); host.remove();
}, HOOK3);
for (let i = 0; i < 40 && !riesig.length; i++) await page.waitForTimeout(100);
check("Sammelstelle: Sendung über 64 KiB geht trotzdem raus",
  riesig.length === 1 && riesig[0] > 65536);

// --- <body> als Container darf niemals ausgehängt werden -----------------
const bodySchutz = await page.evaluate(() => {
  // Demo-Instanz weicht; wir prüfen auf dem echten <body> dieser Seite
  window.instanz.destroy();
  let fehler = null, inst = null;
  try {
    inst = window.Kommentare.init({ container: "body", notes: "inline",
                                    toolbarMode: "floating", autor: "B" });
  } catch (e) { fehler = e.message; }
  const res = {
    initFehler: fehler,
    bodyLebt: document.body !== null,
    bodyAmHtml: document.body && document.body.parentNode === document.documentElement,
    // der Schutz greift, indem auf schwebende Notizen umgeschaltet wird
    notizenSchweben: inst ? inst.notesMode === "floating" : null,
    // fremder Code muss danach weiterhin mit document.body arbeiten können
    fremdesSkript: (function () {
      try { var d = document.createElement("div"); document.body.appendChild(d);
            document.body.removeChild(d); return "ok"; }
      catch (e) { return e.message; }
    })()
  };
  if (inst) inst.destroy();
  return res;
});
check("body-Schutz: init wirft nicht", bodySchutz.initFehler === null);
check("body-Schutz: document.body bleibt erhalten", bodySchutz.bodyLebt === true);
check("body-Schutz: <body> hängt weiter am <html>", bodySchutz.bodyAmHtml === true);
check("body-Schutz: Notizen schalten auf schwebend um", bodySchutz.notizenSchweben === true);
check("body-Schutz: fremder Code kann document.body weiter nutzen", bodySchutz.fremdesSkript === "ok");

// --- Ungültiger Container-Selektor wirft nicht ---------------------------
await load();
const selektor = await page.evaluate(() => {
  const versuch = (sel) => {
    try { const i = window.Kommentare.init({ container: sel, notes: "floating" });
          i.destroy(); return "init"; }
    catch (e) { return e.constructor.name; }
  };
  return { kaputt: versuch(".a,"), leer: versuch("#gibtesnicht") };
});
check("Selektor: ungültiger Selektor wirft nur die eigene Meldung",
  selektor.kaputt === "Error" && selektor.leer === "Error");

// --- Meldung an die Sammelstelle: URL, Löschen, Sitzungskennung ----------
const HOOK4 = "https://beispiel.test/datenschutz";
const ds = [];
await page.route(HOOK4, async (route) => {
  ds.push(JSON.parse(route.request().postData() || "{}"));
  await route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
});
await load();
const dsMeldung = await page.evaluate((url) => {
  const host = document.createElement("div");
  host.id = "dsx"; host.innerHTML = "<p>Ein Satz zum Melden hier.</p>";
  document.querySelector(".wrap").appendChild(host);
  // ohne Sammelstelle darf keine Sitzungskennung entstehen
  const ohne = window.Kommentare.init({ container: "#dsx", notes: "floating", autor: "O" });
  const ohneSitzung = ohne._sitzung;
  ohne.destroy();

  const inst = window.Kommentare.init({ container: "#dsx", notes: "floating", autor: "D", webhook: url });
  const tn = host.querySelector("p").firstChild;
  const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 8);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  inst._composeText.value = "Geheimer Kommentartext.";
  inst._saveComment();
  const id = [...inst.annos.keys()][0];
  inst._removeAnno(id);
  const res = { ohneSitzung, mitSitzung: inst._sitzung };
  inst.destroy(); host.remove();
  return res;
}, HOOK4);
for (let i = 0; i < 40 && ds.length < 2; i++) await page.waitForTimeout(100);
const neu = (ds[0] || {}).eintraege ? ds[0].eintraege[0] : {};
const weg = (ds[1] || {}).eintraege ? ds[1].eintraege[0] : {};
check("Meldung: Sitzungskennung nur mit Sammelstelle",
  dsMeldung.ohneSitzung === "" && dsMeldung.mitSitzung.length > 1);
check("Meldung: Seiten-URL ohne Abfrageteil und Fragment",
  typeof neu.seitenUrl === "string" && neu.seitenUrl.indexOf("?") === -1 &&
  neu.seitenUrl.indexOf("#") === -1);
check("Meldung: Löschen überträgt den Kommentartext nicht erneut",
  weg.aktion === "gelöscht" && weg.kommentar === "" && weg.stelle === "" &&
  weg.kommentarId === neu.kommentarId);

// --- Import verkraftet unerwartete Inhalte ------------------------------
const importRobust = await page.evaluate(() => {
  const inst = window.instanz;
  const versuch = (wert) => { try { return inst.import(wert); } catch (e) { return e.constructor.name; } };
  return {
    zahl: versuch(42), nullwert: versuch(null), leer: versuch({}),
    falscheListe: versuch({ annotations: "keine Liste" }),
    muell: versuch([null, 5, "x", {}]),
    kaputtesJson: versuch("{nicht json")
  };
});
check("Import: unerwartete Werte werfen nicht",
  importRobust.zahl === 0 && importRobust.nullwert === 0 && importRobust.leer === 0 &&
  importRobust.falscheListe === 0 && importRobust.muell === 0);
check("Import: kaputtes JSON meldet sich weiterhin", importRobust.kaputtesJson === "SyntaxError");

// --- Geheimwort für die Sammelstelle ------------------------------------
const HOOK5 = "https://beispiel.test/token";
const tok = [];
await page.route(HOOK5, async (route) => {
  tok.push(JSON.parse(route.request().postData() || "{}"));
  await route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
});
await load();
await page.evaluate((url) => {
  const host = document.createElement("div");
  host.id = "tk"; host.innerHTML = "<p>Ein Satz mit Geheimwort.</p>";
  document.querySelector(".wrap").appendChild(host);
  const mit = window.Kommentare.init({ container: "#tk", notes: "floating", autor: "T",
                                       webhook: url, webhookToken: "losungswort" });
  mit._webhookSend([mit._webhookEntry({ id: "t1", kind: "text", quote: "x",
    body: "mit", author: "T", created: "" }, "neu")]);
  mit.destroy();
  const ohne = window.Kommentare.init({ container: "#tk", notes: "floating", autor: "T", webhook: url });
  ohne._webhookSend([ohne._webhookEntry({ id: "t2", kind: "text", quote: "x",
    body: "ohne", author: "T", created: "" }, "neu")]);
  ohne.destroy(); host.remove();
}, HOOK5);
for (let i = 0; i < 40 && tok.length < 2; i++) await page.waitForTimeout(100);
check("Geheimwort: wird bei gesetztem Token mitgeschickt",
  tok.length === 2 && tok[0].token === "losungswort");
check("Geheimwort: fehlt im Brief, wenn keines gesetzt ist",
  tok.length === 2 && !("token" in tok[1]));

// --- Fokus verlässt das ausgeblendete Popover ---------------------------
await load();
const fokusFluss = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "ff"; host.innerHTML = "<p>Ein Satz fuer den Fokus.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#ff", notes: "floating", autor: "FF" });
  const waehle = () => {
    const p = host.querySelector("p");
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { if (n.nodeValue.length >= 4) break; }
    const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 4);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  };
  waehle();
  inst._composeText.value = "gespeichert";
  inst._saveComment();
  const nachSpeichern = {
    imPopover: inst._composeEl.contains(document.activeElement),
    aufMarkierung: document.activeElement &&
      document.activeElement.classList.contains("kommentare-mark")
  };
  waehle();
  inst._closeCompose();
  const nachAbbruch = { imPopover: inst._composeEl.contains(document.activeElement) };
  inst.destroy(); host.remove();
  return { nachSpeichern, nachAbbruch };
});
check("Fokus: verlässt nach dem Speichern das Popover",
  fokusFluss.nachSpeichern.imPopover === false);
check("Fokus: landet auf der erzeugten Markierung",
  fokusFluss.nachSpeichern.aufMarkierung === true);
check("Fokus: verlässt das Popover auch beim Abbrechen",
  fokusFluss.nachAbbruch.imPopover === false);

// --- Löschen bei offenem Bearbeiten-Popover -----------------------------
const beimLoeschen = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "bl"; host.innerHTML = "<p>Loeschen waehrend offen.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#bl", notes: "floating", autor: "BL" });
  const p = host.querySelector("p");
  const r = document.createRange(); r.setStart(p.firstChild, 0); r.setEnd(p.firstChild, 8);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  inst._composeText.value = "erste Fassung";
  inst._saveComment();
  const id = [...inst.annos.keys()][0];
  inst._startEdit(id);
  const offenVorher = !inst._composeEl.classList.contains("kommentare-hidden");
  inst._removeAnno(id);
  const res = {
    offenVorher,
    offenNachher: !inst._composeEl.classList.contains("kommentare-hidden"),
    editingHaengt: inst._editing === id
  };
  inst.destroy(); host.remove();
  return res;
});
check("Löschen: Popover war offen", beimLoeschen.offenVorher === true);
check("Löschen: Popover schließt mit der Notiz", beimLoeschen.offenNachher === false);
check("Löschen: kein hängender Bearbeiten-Zustand", beimLoeschen.editingHaengt === false);

// --- Lange Zeichenketten sprengen die Notizspalte nicht -----------------
await load();
await page.click(".kommentare-fab");
const umbruch = await page.evaluate(() => {
  const inst = window.instanz;
  inst.import({ annotations: [{ id: "lang1", creator: { name: "Gast" },
    body: [{ value: "Zeichenketteohneleerzeichen".repeat(25) }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } }] });
  const body = inst._notesEl.querySelector('[data-anno-id="lang1"] .kommentare-note-body');
  return {
    breite: body.scrollWidth,
    liste: inst._notesEl.clientWidth,
    laeuftUeber: body.scrollWidth > inst._notesEl.clientWidth + 2
  };
});
check("Umbruch: langer Text bleibt in der Notizspalte", umbruch.laeuftUeber === false);

// --- Notizen tragen einen zugänglichen Namen ---------------------------
const notizName = await page.evaluate(() => {
  const n = window.instanz._notesEl.querySelector(".kommentare-note");
  return { label: n.getAttribute("aria-label"), rolle: n.getAttribute("role"),
           tab: n.getAttribute("tabindex") };
});
check("A11y: Notiz hat einen aria-label",
  !!notizName.label && notizName.label.indexOf("Gast") === 0);
check("A11y: Notiz bleibt Listenelement und fokussierbar",
  notizName.rolle === "listitem" && notizName.tab === "0");

// === Paket 1 =============================================================

// --- Notiz-Knöpfe per Tastatur ------------------------------------------
// Enter/Leertaste auf „bearbeiten“/„löschen“ stiegen zur Notiz auf; deren
// keydown rief preventDefault() und verschluckte den Klick des Knopfes.
await load();
await selectAndComment("Platzhaltertext", "Tastaturnotiz");
const knopf = async (text) => {
  await page.evaluate((text) => {
    const b = [...window.instanz._notesEl.querySelectorAll(".kommentare-note-actions .kommentare-btn")]
      .find((x) => x.textContent === text);
    b.focus();
  }, text);
};
await knopf("bearbeiten");
await page.keyboard.press("Enter");
const nachBearbeiten = await page.evaluate(() => ({
  offen: !window.instanz._composeEl.classList.contains("kommentare-hidden"),
  editing: window.instanz._editing !== null
}));
check("Tastatur: Enter auf „bearbeiten“ öffnet das Bearbeiten",
  nachBearbeiten.offen && nachBearbeiten.editing);
await page.evaluate(() => window.instanz._closeCompose());
await knopf("löschen");
await page.keyboard.press(" ");
const nachLoeschen = await page.evaluate(() => window.instanz.getAnnotations().length);
check("Tastatur: Leertaste auf „löschen“ löscht die Notiz", nachLoeschen === 0);

// --- Statuszeile statt Stille und alert() --------------------------------
await load();
let dialoge = 0;
page.on("dialog", (d) => { dialoge++; d.dismiss(); });
const statusText = () => page.evaluate(() => window.instanz._statusEl.textContent);
const warteStatus = (erwartet) => page.waitForFunction(
  (e) => window.instanz._statusEl && window.instanz._statusEl.textContent.indexOf(e) !== -1,
  erwartet, { timeout: 3000 }).then(() => true).catch(() => false);
const statusAttr = await page.evaluate(() => {
  const s = window.instanz._statusEl;
  return { role: s.getAttribute("role"), live: s.getAttribute("aria-live") };
});
check("Status: eigene Live-Region (role=status, polite)",
  statusAttr.role === "status" && statusAttr.live === "polite");

await selectAndComment("Platzhaltertext", "Statusprobe");
check("Status: Speichern wird gemeldet", await warteStatus("Kommentar gespeichert"));

const ladeDatei = async (name, inhalt) => {
  await page.setInputFiles("input[type=file]", {
    name, mimeType: "application/json", buffer: Buffer.from(inhalt)
  });
};
const eigenerExport = await page.evaluate(() => window.instanz.export());
await ladeDatei("doppelt.json", eigenerExport);
check("Status: dieselbe Datei erneut -> „Nichts Neues“", await warteStatus("Nichts Neues"));

await ladeDatei("kaputt.json", "{kaputt");
check("Status: kaputte Datei wird gemeldet",
  await warteStatus("Datei konnte nicht gelesen werden: kaputt.json"));
check("Status: kein blockierendes alert() mehr", dialoge === 0);

await ladeDatei("fremd.json", '{"foo":1}');
check("Status: Datei ohne Kommentare wird gemeldet",
  await warteStatus("Keine Kommentare in der Datei gefunden"));

const gemischt = await page.evaluate(() => {
  const eigen = JSON.parse(window.instanz.export());
  const liste = eigen.annotations || eigen;
  const neu = (id, t) => ({ id, type: "Annotation", creator: { name: "Andere" },
    body: [{ type: "TextualBody", value: t }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Zeichenposition" }] } });
  return JSON.stringify({ annotations: liste.concat([neu("st-a", "eins"), neu("st-b", "zwei")]) });
});
await ladeDatei("gemischt.json", gemischt);
check("Status: neu und vorhanden werden gezählt",
  await warteStatus("2 neue Kommentare geladen · 1 schon vorhanden"));

await page.evaluate(() => {
  const b = [...window.instanz._notesEl.querySelectorAll(".kommentare-note-actions .kommentare-btn")]
    .find((x) => x.textContent === "löschen");
  b.click();
});
check("Status: Löschen wird gemeldet", await warteStatus("Kommentar gelöscht"));

// --- Entwurf geht nicht mehr verloren ------------------------------------
await load();
const markiere = (exact) => page.evaluate((exact) => {
  const c = document.getElementById("content");
  const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const i = n.nodeValue.indexOf(exact);
    if (i !== -1) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + exact.length);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      c.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      return true;
    }
  }
  return false;
}, exact);
await markiere("Platzhaltertext");
await page.fill(".kommentare-compose textarea", "Langer, wichtiger Entwurf");
await markiere("Zeichenposition");
const nachZweiterAuswahl = await page.evaluate(() => ({
  text: window.instanz._composeText.value,
  zitat: window.instanz.pending && window.instanz.pending.quote
}));
check("Entwurf: neue Auswahl überschreibt den Text nicht",
  nachZweiterAuswahl.text === "Langer, wichtiger Entwurf");
check("Entwurf: die ursprüngliche Stelle bleibt gemerkt",
  nachZweiterAuswahl.zitat === "Platzhaltertext");
check("Entwurf: Hinweis erscheint", await warteStatus("Erst den offenen Kommentar"));

await page.focus(".kommentare-compose textarea");
await page.keyboard.press("Escape");
const nachErstemEsc = await page.evaluate(() =>
  !window.instanz._composeEl.classList.contains("kommentare-hidden"));
check("Entwurf: erstes Esc verwirft nicht", nachErstemEsc === true);
check("Entwurf: erstes Esc kündigt das zweite an", await warteStatus("Noch einmal Esc"));
await page.keyboard.press("Escape");
const nachZweitemEsc = await page.evaluate(() =>
  window.instanz._composeEl.classList.contains("kommentare-hidden"));
check("Entwurf: zweites Esc verwirft", nachZweitemEsc === true);

// Ohne Text schließt ein einzelnes Esc sofort — keine unnötige Hürde
await markiere("Platzhaltertext");
await page.keyboard.press("Escape");
check("Entwurf: leeres Feld schließt mit einem Esc", await page.evaluate(() =>
  window.instanz._composeEl.classList.contains("kommentare-hidden")));

// Leeres Speichern ist gesperrt und schließt nicht still
await markiere("Platzhaltertext");
const leer = await page.evaluate(() => {
  const inst = window.instanz;
  const gesperrt = inst._saveBtn.disabled;
  inst._saveComment();
  return { gesperrt, nochOffen: !inst._composeEl.classList.contains("kommentare-hidden"),
           anzahl: inst.getAnnotations().length };
});
check("Leer: „Speichern“ ist gesperrt", leer.gesperrt === true);
check("Leer: Speichern ohne Text schließt nicht still", leer.nochOffen === true && leer.anzahl === 0);
await page.fill(".kommentare-compose textarea", "jetzt mit Text");
check("Leer: mit Text wird „Speichern“ frei",
  await page.evaluate(() => window.instanz._saveBtn.disabled === false));
await page.evaluate(() => window.instanz._saveComment());

// Beim Bearbeiten: unveränderter Text ist kein Entwurf, geleerter Text sperrt
const bearbeiten = await page.evaluate(() => {
  const inst = window.instanz;
  const id = inst.getAnnotations()[0].id;
  inst._startEdit(id);
  const unveraendertKeinEntwurf = inst._hatEntwurf() === false;
  inst._composeText.value = "";
  inst._composeText.dispatchEvent(new Event("input"));
  const gesperrt = inst._saveBtn.disabled;
  inst._saveComment();
  const alterText = inst.getAnnotations()[0].body[0].value;
  inst._closeCompose();
  return { unveraendertKeinEntwurf, gesperrt, alterText };
});
check("Bearbeiten: unveränderter Text gilt nicht als Entwurf", bearbeiten.unveraendertKeinEntwurf);
check("Bearbeiten: geleertes Feld sperrt „Speichern“", bearbeiten.gesperrt === true);
check("Bearbeiten: kein stilles Speichern mit leerem Text", bearbeiten.alterText === "jetzt mit Text");

// --- Auswahl über mehrere Blöcke: keine Leer-Markierungen ---------------
const bloecke = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "bloecke";
  host.innerHTML =
    "\n  <p>Erster Absatz endet hier.</p>\n  <p>Zweiter Absatz beginnt.</p>\n" +
    "  <ul>\n    <li>Punkt eins</li>\n    <li>Punkt zwei</li>\n  </ul>\n" +
    "  <table><tbody>\n    <tr>\n      <td>Zelle A</td>\n      <td>Zelle B</td>\n    </tr>\n  </tbody></table>\n";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#bloecke", notes: "floating", autor: "Block" });
  const ps = host.querySelectorAll("p"), li = host.querySelectorAll("li"), td = host.querySelectorAll("td");
  // Relativ zum Container messen: Nach dem Speichern springt der Fokus auf
  // die Markierung und scrollt die Seite — das ist kein Layout-Sprung.
  const relativ = (e) => e.getBoundingClientRect().top - host.getBoundingClientRect().top;
  const vorher = { p2: relativ(ps[1]), li2: relativ(li[1]) };
  const waehle = (a, ao, b, bo) => {
    const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    host.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  };
  // Über zwei Absätze, über die Liste, über die Tabellenzeile
  waehle(ps[0].firstChild, 15, ps[1].firstChild, 7);
  inst._composeText.value = "über zwei Absätze"; inst._saveComment();
  waehle(li[0].firstChild, 0, li[1].firstChild, 5);
  inst._composeText.value = "über die Liste"; inst._saveComment();
  waehle(td[0].firstChild, 0, td[1].firstChild, 5);
  inst._composeText.value = "über die Zeile"; inst._saveComment();
  const marks = [...host.querySelectorAll("mark.kommentare-mark")];
  const res = {
    anzahl: inst.getAnnotations().length,
    falscheEltern: marks.filter((m) => /^(DIV|UL|OL|TR|TBODY|TABLE)$/.test(m.parentNode.nodeName)).length,
    leere: marks.filter((m) => m.textContent === "").length,
    nurLeerraum: marks.filter((m) => !/\S/.test(m.textContent)).length,
    sprungP2: Math.abs(relativ(ps[1]) - vorher.p2),
    sprungLi2: Math.abs(relativ(li[1]) - vorher.li2),
    kopfzeilen: inst.exportMarkdown().split("\n").filter((z) => z.indexOf("## ") === 0)
  };
  inst.destroy(); host.remove();
  return res;
});
check("Blöcke: drei Kommentare angelegt", bloecke.anzahl === 3);
check("Blöcke: kein <mark> direkt in div/ul/tr", bloecke.falscheEltern === 0);
check("Blöcke: keine leeren oder reinen Leerraum-Markierungen",
  bloecke.leere === 0 && bloecke.nurLeerraum === 0);
check("Blöcke: nachfolgender Inhalt springt nicht", bloecke.sprungP2 < 1 && bloecke.sprungLi2 < 1);
check("Blöcke: Markdown-Überschriften bleiben einzeilig",
  bloecke.kopfzeilen.length === 3 && bloecke.kopfzeilen.every((z) => z.indexOf("\n") === -1 &&
    /„.*“/.test(z)));

// --- Exporte nehmen keine Sitzungs- oder Schlüsselparameter mit ----------
await page.goto(demoUrl + "?page_id=42&_wpnonce=abc123&foo=bar&access_token=xyz&Passwort=geheim#anker");
await page.click("#demo-start");
await page.fill("#gate-name", "Gast");
await page.click("#gate-go");
await selectAndComment("Platzhaltertext", "Adressprobe");
const adressen = await page.evaluate(() => {
  const inst = window.instanz;
  const json = JSON.parse(inst.export());
  const md = inst.exportMarkdown();
  const mail = decodeURIComponent(inst._mailtoHref ? inst._mailtoHref() : "");
  return { source: json.source, md, mail };
});
const sauber = (s) => !/_wpnonce|abc123|access_token|xyz|Passwort|geheim|#anker/.test(s);
check("Export: JSON-Quelle ohne Nonce, Token, Passwort, Anker", sauber(adressen.source));
check("Export: Seitenkennung bleibt erhalten",
  /page_id=42/.test(adressen.source) && /foo=bar/.test(adressen.source));
check("Export: Markdown-Quelle bereinigt", sauber(adressen.md) && /page_id=42/.test(adressen.md));
check("Export: E-Mail-Text bereinigt", !adressen.mail || sauber(adressen.mail));

// --- Fokus: Modal hält ihn, übergibt ihn, Menü und Ring --------------------
await page.goto(demoUrl);
await page.click("#demo-start");
// Tab läuft im Modal im Kreis
const imModal = [];
for (let i = 0; i < 6; i++) {
  await page.keyboard.press("Tab");
  imModal.push(await page.evaluate(() => !!document.activeElement.closest("#gate")));
}
check("Modal: Tab verlässt das Namens-Modal nicht", imModal.every(Boolean));
await page.focus("#gate-name");
await page.keyboard.press("Enter");
check("Modal: danach liegt der Fokus auf dem Text",
  await page.evaluate(() => document.activeElement && document.activeElement.id === "content"));

// Menü: Tab führt vom Knopf ins Menü, Esc zurück auf den Knopf
await page.focus(".kommentare-fab");
await page.keyboard.press("Enter");
await page.keyboard.press("Tab");
check("Menü: Tab nach dem Öffnen landet im Menü",
  await page.evaluate(() => !!document.activeElement.closest(".kommentare-panel")));
await page.keyboard.press("Escape");
const nachEsc = await page.evaluate(() => ({
  zu: window.instanz._panelEl.classList.contains("kommentare-hidden"),
  fokusAufKnopf: document.activeElement === window.instanz._fabEl
}));
check("Menü: Esc schließt und gibt den Fokus an den Knopf zurück",
  nachEsc.zu && nachEsc.fokusAufKnopf);

// Fokusring: mindestens 3:1 gegen den Seitenhintergrund (WCAG 1.4.11)
// Erst per Tastatur fokussieren — nur dann greift :focus-visible, sonst misst
// man die Ringfarbe eines Knopfes, der gar keinen Ring zeigt.
await page.keyboard.press("Escape");
await page.focus(".kommentare-fab");
const sichtbar = await page.evaluate(() => window.instanz._fabEl.matches(":focus-visible"));
check("Fokusring: Knopf zeigt den Ring (Vorbedingung)", sichtbar === true);
const ring = await page.evaluate(() => {
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
  };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const fab = window.instanz._fabEl;
  const farbe = getComputedStyle(fab).outlineColor;
  return k(farbe, getComputedStyle(document.body).backgroundColor);
});
check("Fokusring: mindestens 3:1 gegen das Papier", ring >= 3);

// Randspalte schneidet den Ring nicht ab: Innenabstand >= Ringbreite + Abstand
const platz = await page.evaluate(() => {
  const btn = document.querySelector(".kommentare-margin .kommentare-mode-toggle");
  if (!btn) return null;
  btn.focus();
  const cs = getComputedStyle(btn);
  const ringAussen = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
  const spalte = btn.closest(".kommentare-margin");
  const scs = getComputedStyle(spalte);
  if (scs.overflowY === "visible") return { ok: true };
  const s = spalte.getBoundingClientRect(), b = btn.getBoundingClientRect();
  const links = b.left - (s.left + parseFloat(scs.borderLeftWidth));
  // Rechte Schnittkante = Polsterkante ohne Scrollbalken
  const rechts = (s.left + parseFloat(scs.borderLeftWidth) + spalte.clientWidth) - b.right;
  return { ok: links >= ringAussen - 0.5 && rechts >= ringAussen - 0.5, links, rechts, ringAussen };
});
if (platz && !platz.ok) console.log("  Randspalte:", JSON.stringify(platz));
check("Fokusring: Randspalte lässt Platz für den ganzen Ring", !platz || platz.ok);

// Auch das Eingabefeld: Im Fokus braucht es einen sichtbaren Ring (>= 3:1
// gegen das Papier). Erst nach dem Übergang messen (0,15 s), sonst sieht man
// noch den Ruhezustand.
const feldRahmen = await page.evaluate(async () => {
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
  };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const inst = window.instanz;
  inst._openCompose({ left: 100, right: 100, top: 100, bottom: 100 });
  const ta = inst._composeText; ta.focus();
  await new Promise((r) => setTimeout(r, 350));
  const cs = getComputedStyle(ta);
  const ring = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2
    ? k(cs.outlineColor, getComputedStyle(document.body).backgroundColor) : 0;
  inst._closeCompose();
  return ring;
});
check("Fokusring: Eingabefeld zeigt einen Ring mit mindestens 3:1", feldRahmen >= 3);

// === Paket 2 ==============================================================

// --- Element-Kommentare landen nicht auf dem Nachbarelement ---------------
await load();
const elementTreue = await page.evaluate(() => {
  const host = document.createElement("div");
  host.id = "et";
  host.innerHTML = "<p>Absatz eins mit Text.</p><p>Absatz zwei mit Text.</p><p>Absatz drei mit Text.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: "#et", notes: "floating", autor: "ET" });
  const drei = host.querySelectorAll("p")[2];
  inst._selectElement(drei);
  inst._composeText.value = "zu Absatz drei";
  inst._saveComment();
  const a = inst.annos.get([...inst.annos.keys()][0]);
  const vorher = inst._resolveElement(a);

  // Etwas schiebt sich davor (Cookie-Banner, eingeschobener Absatz)
  const banner = document.createElement("p"); banner.textContent = "Neuer erster Absatz.";
  host.insertBefore(banner, host.firstChild);
  const nachher = inst._resolveElement(a);

  // Export -> Import auf eine Seite, die einen Absatz mehr hat
  const json = inst.export();
  inst.destroy();
  const inst2 = window.Kommentare.init({ container: "#et", notes: "floating", autor: "Andere" });
  inst2.import(json);
  const b = inst2.annos.get([...inst2.annos.keys()][0]);
  const importiert = inst2._resolveElement(b);

  // Element verschwindet ganz -> Notiz sagt es, statt still woanders zu zeigen
  host.querySelectorAll("p")[3].remove();
  inst2._render();
  const notiz = inst2._notesEl.querySelector('[data-anno-id="' + b.id + '"]');
  const res = {
    vorher: vorher && vorher.textContent,
    nachher: nachher && nachher.textContent,
    importiert: importiert && importiert.textContent,
    weg: inst2._resolveElement(b),
    verwaist: notiz.classList.contains("kommentare-note-verwaist"),
    hinweis: !!notiz.querySelector(".kommentare-note-hinweis"),
    label: notiz.getAttribute("aria-label")
  };
  inst2.destroy(); host.remove();
  return res;
});
check("Element: vorher richtig verankert", elementTreue.vorher === "Absatz drei mit Text.");
check("Element: Absatz davor eingeschoben -> bleibt am richtigen Element",
  elementTreue.nachher === "Absatz drei mit Text.");
check("Element: Import auf veränderte Seite -> richtiges Element",
  elementTreue.importiert === "Absatz drei mit Text.");
check("Element: verschwundenes Element -> keine falsche Stelle", elementTreue.weg === null);
check("Element: Notiz zeigt „Stelle nicht gefunden“",
  elementTreue.verwaist && elementTreue.hinweis && /Stelle nicht gefunden/.test(elementTreue.label));

// --- Text-Notiz ohne Fundstelle wird ebenfalls gekennzeichnet --------------
const textVerwaist = await page.evaluate(() => {
  const inst = window.instanz;
  inst.import({ annotations: [{ id: "weg-1", creator: { name: "X" },
    body: [{ value: "zu einem Satz, den es nicht mehr gibt" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Diesen Satz gibt es nirgends" }] } }] });
  const n = inst._notesEl.querySelector('[data-anno-id="weg-1"]');
  const gefunden = inst._notesEl.querySelector('.kommentare-note:not(.kommentare-note-verwaist)');
  return { verwaist: n.classList.contains("kommentare-note-verwaist"), andereNormal: !!gefunden || inst.annos.size === 1 };
});
check("Text: Notiz ohne Fundstelle ist gekennzeichnet", textVerwaist.verwaist);

// --- Element-Modus auf der eigenen Markierung wählt das Element darum -----
await load();
await selectAndComment("Platzhaltertext", "Text-Notiz");
const aufMarkierung = await page.evaluate(() => {
  const mark = document.querySelector("#content mark.kommentare-mark");
  const ziel = window.instanz._elementTargetFrom(mark);
  return ziel && ziel.tagName;
});
check("Element-Modus: eigene <mark> ist kein Ziel, sondern ihr Absatz", aufMarkierung === "P");

// --- Beim Scrollen wird nicht neu aufgelöst --------------------------------
const aufloesungen = await page.evaluate(() => {
  const inst = window.instanz;
  inst._selectElement(document.querySelectorAll("#content p")[1]);
  inst._composeText.value = "Element-Notiz"; inst._saveComment();
  let n = 0; const echt = inst._resolveElement;
  inst._resolveElement = function (a) { n++; return echt.call(this, a); };
  for (let i = 0; i < 20; i++) inst._positionOverlays();
  inst._resolveElement = echt;
  return n;
});
check("Element: 20× Neupositionieren ohne erneutes Auflösen", aufloesungen === 0);

// --- Fremdes Theme: Knöpfe, Markierung, Textfeld bleiben, wie sie sind ----
// Neutrale Seite ohne demo.css, damit das Werkzeug-CSS allein antritt.
async function neutraleSeite(viewport, opts = {}) {
  const p = await browser.newPage({ viewport, ...opts });
  await p.goto(demoUrl);
  await p.evaluate(() => {
    document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
      if (!/kommentare\.css/.test(l.href)) l.remove();
    });
    document.querySelectorAll("style").forEach((s) => s.remove());
  });
  return p;
}
const themaSeite = await neutraleSeite({ width: 1280, height: 900 });
const themaVergleich = await themaSeite.evaluate(async () => {
  const host = document.createElement("div");
  host.className = "thema";
  host.innerHTML = '<div id="th"><p>Ein Satz mit Platzhaltertext darin.</p><p>Noch ein Absatz.</p></div>';
  document.body.appendChild(host);
  const inst = window.Kommentare.init({ container: "#th", autor: "T" });
  inst.import({ annotations: [{ id: "t1", creator: { name: "T" }, body: [{ value: "Notiz" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } }] });
  inst._openCompose({ left: 20, right: 20, top: 20, bottom: 20 });
  const ziele = {
    notizKnopf: host.querySelector(".kommentare-note-actions .kommentare-btn"),
    leistenKnopf: host.querySelector(".kommentare-toolbar .kommentare-btn"),
    speichern: document.querySelector(".kommentare-compose-row .kommentare-btn:last-child"),
    markierung: host.querySelector("mark.kommentare-mark"),
    textfeld: document.querySelector(".kommentare-compose textarea")
  };
  const props = ["textTransform", "marginTop", "marginLeft", "minHeight", "backgroundColor", "color",
    "paddingTop", "paddingLeft", "letterSpacing", "textShadow", "boxShadow"];
  const messen = () => {
    const r = {};
    for (const k in ziele) {
      const cs = getComputedStyle(ziele[k]); const b = ziele[k].getBoundingClientRect();
      r[k] = props.map((x) => x + "=" + cs[x]).concat(["w=" + Math.round(b.width), "h=" + Math.round(b.height)]);
    }
    return r;
  };
  // Übergänge aus: sonst misst man mitten in der Überblendung den alten Wert
  const ruhig = document.createElement("style");
  ruhig.textContent = "*{transition:none!important}";
  document.head.appendChild(ruhig);
  ziele.textfeld.blur();
  const vorher = messen();
  const st = document.createElement("style");
  st.textContent = [
    // So schreiben Themes ihre Knöpfe: Großbuchstaben, Mindesthöhe, Abstand, volle Breite
    "button{text-transform:uppercase;margin:14px;min-height:64px;letter-spacing:.3em;text-shadow:0 0 2px red;width:100%}",
    ".thema button{background:#c00;color:#fff;padding:22px 40px;box-shadow:0 0 0 6px #c00}",
    ".thema mark{background:transparent;color:#c00;padding:0}",
    "textarea{min-height:240px;margin:24px;text-transform:uppercase;letter-spacing:.2em;box-shadow:inset 0 0 0 4px red}"
  ].join("\n");
  document.head.appendChild(st);
  const nachher = messen();
  const abw = {};
  for (const k in vorher) {
    const d = vorher[k].filter((v, i) => v !== nachher[k][i]);
    if (d.length) abw[k] = d.map((v) => v + " -> " + nachher[k][vorher[k].indexOf(v)]);
  }
  return abw;
});
await themaSeite.close();
for (const k of ["notizKnopf", "leistenKnopf", "speichern", "markierung", "textfeld"]) {
  check("Fremdes Theme: " + k + " unverändert" + (themaVergleich[k] ? " (" + themaVergleich[k].join("; ") + ")" : ""),
    !themaVergleich[k]);
}

// --- 320 px, ohne globales border-box: nichts ragt aus dem Bildschirm ------
const schmalSeite = await neutraleSeite({ width: 320, height: 640 });
const ueberstand = await schmalSeite.evaluate(async () => {
  const host = document.createElement("div");
  host.innerHTML = '<div id="sm"><p>Ein Satz mit Platzhaltertext darin.</p></div>';
  document.body.appendChild(host);
  const inst = window.Kommentare.init({ container: "#sm", toolbarMode: "floating", autor: "S" });
  const raus = {};
  const pruefe = (name, el) => {
    const b = el.getBoundingClientRect();
    if (b.left < -0.5 || b.right > document.documentElement.clientWidth + 0.5) raus[name] = [Math.round(b.left), Math.round(b.right)];
  };
  inst._openCompose({ left: 300, right: 300, top: 40, bottom: 40 });
  pruefe("Eingabe", document.querySelector(".kommentare-compose"));
  inst._closeCompose && inst._closeCompose();
  inst._composeEl.classList.add("kommentare-hidden");
  inst._fabEl.click();
  pruefe("Menü", inst._panelEl);
  inst._openHelp();
  pruefe("Hilfe", document.querySelector(".kommentare-help-box"));
  return raus;
});
await schmalSeite.close();
check("320 px ohne border-box: Eingabe, Menü, Hilfe bleiben im Bild" +
  (Object.keys(ueberstand).length ? " " + JSON.stringify(ueberstand) : ""), Object.keys(ueberstand).length === 0);

// --- Drucken im Dunkelmodus: dunkle Schrift auf hellem Papier -------------
const helligkeit = (rgb) => {
  const m = rgb.match(/\d+(\.\d+)?/g).map(Number);
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
};
for (const [name, neutral] of [["Werkzeug allein", true], ["Demo-Seite", false]]) {
  const dp = neutral ? await neutraleSeite({ width: 1000, height: 900 }, { colorScheme: "dark" })
                     : await browser.newPage({ viewport: { width: 1000, height: 900 }, colorScheme: "dark" });
  if (!neutral) await load(dp);
  const farben = await dp.evaluate(() => {
    let inst = window.instanz, root = document.getElementById("content");
    if (!inst) {
      const host = document.createElement("div");
      host.innerHTML = '<div id="dr"><p>Ein Satz mit Platzhaltertext darin.</p></div>';
      document.body.appendChild(host);
      inst = window.Kommentare.init({ container: "#dr", autor: "D" });
      root = host;
    }
    inst.import({ annotations: [{ id: "d1", creator: { name: "D" }, body: [{ value: "Druck-Notiz" }],
      target: { selector: [{ type: "TextQuoteSelector", exact: "Platzhaltertext" }] } }] });
    return null;
  });
  await dp.emulateMedia({ media: "print", colorScheme: "dark" });
  await dp.waitForTimeout(400); // Farbüberblendung der Markierung abwarten
  const f = await dp.evaluate(() => {
    const note = document.querySelector('.kommentare-note[data-anno-id="d1"]');
    const mark = document.querySelector('mark.kommentare-mark[data-anno-id="d1"]') || document.querySelector("mark.kommentare-mark");
    return { notiz: getComputedStyle(note).color, mark: getComputedStyle(mark).backgroundColor, markText: getComputedStyle(mark).color };
  });
  await dp.close();
  check("Druck im Dunkelmodus (" + name + "): Notiztext dunkel (" + f.notiz + ")", helligkeit(f.notiz) < 0.2);
  check("Druck im Dunkelmodus (" + name + "): Markierung hell mit dunkler Schrift (" + f.mark + " / " + f.markText + ")",
    helligkeit(f.mark) > 0.6 && helligkeit(f.markText) < 0.2);
}

// === Paket 3: Tastatur und Telefon ======================================
{ // eigener Gültigkeitsbereich: Namen wie nachLoeschen gibt es oben schon

// Auswahl im #content setzen, ohne ein Ereignis auszulösen.
async function auswaehlen(p, exact) {
  await p.evaluate((exact) => {
    const c = document.getElementById("content");
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    let n, full = "", map = [];
    while ((n = w.nextNode())) { map.push([full.length, n]); full += n.nodeValue; }
    const i = full.indexOf(exact);
    if (i < 0) throw new Error("nicht gefunden: " + exact);
    const at = (off) => { let prev = map[0]; for (const m of map) { if (off < m[0]) break; prev = m; } return [prev[1], off - prev[0]]; };
    const [a, ao] = at(i), [b, bo] = at(i + exact.length);
    const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, exact);
}
const composeOffen = (p = page) => p.evaluate(() =>
  !document.querySelector(".kommentare-compose").classList.contains("kommentare-hidden"));

// --- #17: Die Stelle bleibt beim Schreiben sichtbar -----------------------
await load();
const vorherHtml = await page.evaluate(() => document.getElementById("content").innerHTML);
await auswaehlen(page, "Platzhaltertext");
await page.evaluate(() => document.getElementById("content").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
const beimSchreiben = await page.evaluate(() => {
  const z = document.querySelector(".kommentare-compose-zitat");
  const ta = document.querySelector(".kommentare-compose textarea");
  const v = document.querySelectorAll("#content mark.kommentare-vorlaeufig");
  return { zitat: z.textContent, sichtbar: !z.classList.contains("kommentare-hidden"),
    beschreibt: ta.getAttribute("aria-describedby") === z.id,
    vorlaeufig: Array.from(v).map((m) => m.textContent).join(""),
    zaehltNicht: document.querySelectorAll("#content mark.kommentare-mark").length === 0 };
});
check("Schreiben: Feld zitiert die Stelle", beimSchreiben.zitat === "„Platzhaltertext“" && beimSchreiben.sichtbar);
check("Schreiben: Zitat beschreibt das Feld (aria-describedby)", beimSchreiben.beschreibt);
check("Schreiben: Stelle bleibt markiert (vorläufig)", beimSchreiben.vorlaeufig === "Platzhaltertext");
check("Schreiben: vorläufige Markierung zählt nicht als Kommentar", beimSchreiben.zaehltNicht);
await page.click(".kommentare-compose .kommentare-btn:first-of-type"); // Abbrechen
const nachAbbruch = await page.evaluate(() => document.getElementById("content").innerHTML);
check("Schreiben: Abbrechen stellt den Text unverändert wieder her", nachAbbruch === vorherHtml);
await selectAndComment("Platzhaltertext", "Jetzt gespeichert");
check("Schreiben: nach dem Speichern nur die echte Markierung",
  (await page.locator("#content mark.kommentare-vorlaeufig").count()) === 0 &&
  (await page.locator("#content mark.kommentare-mark").count()) === 1);

const elementSichtbar = await page.evaluate(() => {
  const inst = window.instanz;
  inst._selectElement(document.querySelectorAll("#content p")[1]);
  const hover = document.querySelector(".kommentare-hover");
  const an = hover && !hover.classList.contains("kommentare-hidden");
  const zitat = document.querySelector(".kommentare-compose-zitat").textContent;
  inst._closeCompose();
  return { an, zitat, aus: hover.classList.contains("kommentare-hidden") };
});
check("Schreiben: gewähltes Element bleibt umrandet", elementSichtbar.an && elementSichtbar.aus);
check("Schreiben: Feld zitiert das Element", /^⬚ p: „/.test(elementSichtbar.zitat));

// Erst ein Element wählen (ohne zu tippen), dann doch Text markieren:
// Gespeichert werden muss ein TEXT-Kommentar, nicht der Element-Kommentar.
const wechsel = await page.evaluate(() => {
  const inst = window.instanz;
  inst._selectElement(document.querySelectorAll("#content p")[2]);
  return inst.annos.size;
});
await auswaehlen(page, "Zeichenposition im Text");
await page.evaluate(() => document.getElementById("content").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
await page.fill(".kommentare-compose textarea", "Doch zum Text");
await page.click(".kommentare-compose-row .kommentare-btn:last-child");
const gewechselt = await page.evaluate(() => [...window.instanz.annos.values()].find((a) => a.body === "Doch zum Text"));
check("Schreiben: von Element auf Text gewechselt -> Text-Kommentar", gewechselt && gewechselt.kind === "text");
await page.evaluate((n) => { const i = window.instanz; [...i.annos.values()].filter((a) => a.body === "Doch zum Text").forEach((a) => i._removeAnno(a.id)); }, wechsel);
await page.evaluate(() => document.querySelectorAll(".kommentare-note-geloescht").forEach((z) => z.remove()));

// --- #5: Löschen lässt sich zurücknehmen, Fokus bleibt an Ort und Stelle ---
const loeschKnopf = page.locator('.kommentare-note-actions button[aria-label^="löschen: Jetzt gespeichert"]');
check("Namen: löschen-Knopf trägt den Kommentar im Namen", (await loeschKnopf.count()) === 1);
await loeschKnopf.focus();
await page.keyboard.press("Enter");
const nachLoeschen = await page.evaluate(() => ({
  annos: window.instanz.annos.size,
  marks: document.querySelectorAll("#content mark.kommentare-mark").length,
  zeile: !!document.querySelector(".kommentare-note-geloescht"),
  fokus: document.activeElement && document.activeElement.textContent,
  fokusInZeile: !!(document.activeElement && document.activeElement.closest(".kommentare-note-geloescht"))
}));
check("Löschen: Kommentar und Markierung weg", nachLoeschen.annos === 0 && nachLoeschen.marks === 0);
check("Löschen: Zeile „gelöscht – rückgängig“ an der Stelle der Notiz", nachLoeschen.zeile);
check("Löschen: Fokus auf „rückgängig“ statt auf <body>", nachLoeschen.fokusInZeile && nachLoeschen.fokus === "rückgängig");
await page.keyboard.press("Enter");
await page.waitForTimeout(80);
const nachUndo = await page.evaluate(() => ({
  annos: window.instanz.annos.size,
  mark: Array.from(document.querySelectorAll("#content mark.kommentare-mark")).map((m) => m.textContent).join(""),
  zeile: !!document.querySelector(".kommentare-note-geloescht"),
  fokusNotiz: !!(document.activeElement && document.activeElement.classList.contains("kommentare-note")),
  status: document.querySelector(".kommentare-status").textContent
}));
check("Rückgängig: Kommentar und Markierung wieder da", nachUndo.annos === 1 && nachUndo.mark === "Platzhaltertext");
check("Rückgängig: Fokus auf der Notiz, Zeile weg", nachUndo.fokusNotiz && !nachUndo.zeile);
check("Rückgängig: Statusmeldung", /wiederhergestellt/.test(nachUndo.status));
// Die Zeile verschwindet nicht unter dem Fokus weg
const bleibtUnterFokus = await page.evaluate(async () => {
  const inst = window.instanz;
  const echt = window.setTimeout;
  let aufraeumen = null;
  window.setTimeout = function (f, ms) { if (ms === 10000) { aufraeumen = f; return 0; } return echt(f, ms); };
  inst._removeAnno([...inst.annos.keys()][0]);
  window.setTimeout = echt;
  const zeile = document.querySelector(".kommentare-note-geloescht");
  aufraeumen();                                   // Zeit ist um, Fokus steht noch drin
  const nochDa = !!zeile.parentNode;
  document.querySelector(".kommentare-el-toggle").focus(); // Fokus geht weiter
  await new Promise((r) => echt(r, 20));
  return { nochDa, danachWeg: !zeile.parentNode };
});
check("Rückgängig: Zeile bleibt, solange der Fokus darin steht", bleibtUnterFokus.nochDa && bleibtUnterFokus.danachWeg);

// --- #12: Tastatur ----------------------------------------------------------
// Umschalt loslassen beendet eine Tastatur-Auswahl wie das Loslassen der Maus
await load();
await auswaehlen(page, "Zeichenposition im Text");
await page.keyboard.down("Shift");
await page.keyboard.up("Shift");
check("Tastatur: Umschalt loslassen öffnet das Feld zur Auswahl",
  (await composeOffen()) && (await page.evaluate(() => window.instanz.pending && window.instanz.pending.quote)) === "Zeichenposition im Text");
await page.evaluate(() => window.instanz._closeCompose());

// Über den Rand hinausgezogen: losgelassen wird außerhalb des Containers
const ziehen = await page.evaluate(() => {
  const c = document.getElementById("content");
  const p = c.querySelectorAll("p")[1];
  const t = p.firstChild;
  c.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  const r = document.createRange(); r.setStart(t, 0);
  const draussen = document.querySelector("footer") || document.body.lastElementChild;
  r.setEnd(draussen, 0);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  draussen.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  const pend = window.instanz.pending;
  return { offen: !document.querySelector(".kommentare-compose").classList.contains("kommentare-hidden"),
    beginn: pend && pend.quote.slice(0, 12), absatz: p.textContent.trim().slice(0, 12),
    ende: pend && pend.end === window.instanz._plainText().trimEnd().length };
});
check("Maus: über den Rand gezogen öffnet trotzdem, auf den Container zugeschnitten",
  ziehen.offen && ziehen.beginn === ziehen.absatz && ziehen.ende);
await page.evaluate(() => window.instanz._closeCompose());

// Element-Modus ohne Maus
await page.locator(".kommentare-el-toggle").focus();
await page.keyboard.press("Enter");
const hinweis = await page.evaluate(() => new Promise((r) => setTimeout(() =>
  r(document.querySelector(".kommentare-status").textContent), 80)));
check("Element-Modus: Hinweis, wie es weitergeht", /↓\/↑/.test(hinweis) && /Esc/.test(hinweis));
await page.keyboard.press("ArrowDown");
const erstes = await page.evaluate(() => window.instanz._kandidaten().indexOf(window.instanz._kbZiel));
await page.keyboard.press("ArrowDown");
const zweites = await page.evaluate(() => window.instanz._kandidaten().indexOf(window.instanz._kbZiel));
await page.keyboard.press("ArrowUp");
const zurueck = await page.evaluate(() => window.instanz._kandidaten().indexOf(window.instanz._kbZiel));
await page.keyboard.press("ArrowDown");
check("Element-Modus: ↓ springt zum nächsten, ↑ zurück", erstes >= 0 && zweites === erstes + 1 && zurueck === erstes);
await page.waitForTimeout(80); // Statuszeile setzt ihren Text nach 30 ms
const angesteuert = await page.evaluate(() => {
  const z = window.instanz._kbZiel, h = document.querySelector(".kommentare-hover");
  const a = z.getBoundingClientRect(), b = h.getBoundingClientRect();
  return { tag: z.tagName, deckt: Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2 && !h.classList.contains("kommentare-hidden"),
    status: document.querySelector(".kommentare-status").textContent };
});
check("Element-Modus: ↓ steuert ein Element an, Umriss liegt darauf", angesteuert.deckt);
check("Element-Modus: Ansage nennt das Element", /^Element \d+\/\d+: /.test(angesteuert.status));
await page.keyboard.press("Enter");
const gewaehlt = await page.evaluate(() => ({ offen: !document.querySelector(".kommentare-compose").classList.contains("kommentare-hidden"),
  tag: window.instanz.pendingEl && window.instanz.pendingEl.tag, fokus: document.activeElement.tagName }));
check("Element-Modus: Enter wählt und öffnet das Feld", gewaehlt.offen && gewaehlt.tag === angesteuert.tag.toLowerCase() && gewaehlt.fokus === "TEXTAREA");
await page.keyboard.type("Per Tastatur");
await page.keyboard.press("Control+Enter");
check("Element-Modus: per Tastatur gespeichert",
  await page.evaluate(() => [...window.instanz.annos.values()].some((a) => a.kind === "element" && a.body === "Per Tastatur")));

// Punkt-Modus ohne Maus: Pin in die Mitte des Elements
await page.locator(".kommentare-point-toggle").focus();
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
const pin = await page.evaluate(() => window.instanz.pendingPoint && [window.instanz.pendingPoint.rx, window.instanz.pendingPoint.ry]);
check("Punkt-Modus: per Tastatur in die Mitte geheftet", pin && Math.abs(pin[0] - 0.5) < 0.01 && Math.abs(pin[1] - 0.5) < 0.01);
await page.evaluate(() => window.instanz._closeCompose());

// Esc beendet und gibt den Fokus an den Modus-Knopf zurück
await page.locator(".kommentare-el-toggle").focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(80);
await page.keyboard.press("Escape");
await page.waitForTimeout(80);
const nachEsc = await page.evaluate(() => ({ modus: window.instanz._mode,
  fokus: document.activeElement.classList.contains("kommentare-el-toggle"),
  status: document.querySelector(".kommentare-status").textContent }));
check("Element-Modus: Esc beendet, Fokus zurück am Knopf, Hinweis weg",
  nachEsc.modus === null && nachEsc.fokus && nachEsc.status === "");

// --- #18: Namen ---------------------------------------------------------------
const namen = await page.evaluate(() => {
  const e = document.querySelector(".kommentare-el-toggle"), p = document.querySelector(".kommentare-point-toggle");
  return { e: e.getAttribute("aria-label"), p: p.getAttribute("aria-label"), ePressed: e.getAttribute("aria-pressed") };
});
check("Namen: Modus-Knöpfe ohne abweichendes aria-label (WCAG 2.5.3)", namen.e === null && namen.p === null && namen.ePressed === "false");

// --- #13 + #19: Telefon ------------------------------------------------------
const tel = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
tel.on("pageerror", (e) => console.log("  [pageerror]", e.message));
await load(tel);
await tel.waitForFunction(() => window.instanz);
await tel.evaluate(() => document.getElementById("content").dispatchEvent(new Event("touchstart", { bubbles: true })));
await auswaehlen(tel, "Platzhaltertext");      // erstes Loslassen: ein Wort
await tel.evaluate(() => document.getElementById("content").dispatchEvent(new Event("touchend", { bubbles: true })));
await tel.waitForTimeout(250);
const nachWort = await tel.evaluate(() => {
  const k = document.querySelector(".kommentare-auswahl");
  return { feld: !document.querySelector(".kommentare-compose").classList.contains("kommentare-hidden"),
    knopf: !k.classList.contains("kommentare-hidden") };
});
check("Telefon: erstes Loslassen öffnet das Feld nicht", !nachWort.feld);
check("Telefon: Knopf „Kommentieren“ erscheint an der Auswahl", nachWort.knopf);
// Auswahl erweitern (Ziehgriffe) — der Knopf folgt
const satz = await tel.evaluate(() => {
  const p = document.querySelector("#content p");
  return p.textContent.trim().split(/(?<=[.!?])\s/)[0];
});
await auswaehlen(tel, satz);
await tel.waitForTimeout(250);
const lage = await tel.evaluate(() => {
  const k = document.querySelector(".kommentare-auswahl").getBoundingClientRect();
  const s = getSelection().getRangeAt(0).getBoundingClientRect();
  const b = document.querySelector(".kommentare-auswahl-knopf").getBoundingClientRect();
  return { unter: k.top >= s.bottom, imBild: k.left >= 0 && k.right <= innerWidth && k.bottom <= innerHeight, hoehe: b.height };
});
check("Telefon: Knopf liegt unter der Auswahl und im Bild", lage.unter && lage.imBild);
await tel.tap(".kommentare-auswahl-knopf");
await tel.waitForTimeout(100);
const nachTipp = await tel.evaluate(() => ({ offen: !document.querySelector(".kommentare-compose").classList.contains("kommentare-hidden"),
  quote: window.instanz.pending && window.instanz.pending.quote,
  knopfWeg: document.querySelector(".kommentare-auswahl").classList.contains("kommentare-hidden") }));
check("Telefon: Antippen öffnet das Feld mit der ganzen Auswahl", nachTipp.offen && nachTipp.quote === satz && nachTipp.knopfWeg);
await tel.fill(".kommentare-compose textarea", "Vom Telefon");
await tel.tap(".kommentare-compose-row .kommentare-btn:last-child");
await tel.waitForTimeout(100);

// Tippziele: alles Bedienbare des Werkzeugs mindestens 44 × 44 px
await tel.evaluate(() => { const i = window.instanz; i._selectElement(document.querySelectorAll("#content p")[1]);
  i._composeText.value = "Element"; i._saveComment(); });
const kleinMessen = (nurIn) => tel.evaluate((nurIn) => {
  const zuKlein = [];
  const ziele = document.querySelectorAll(
    ".kommentare-scope button, .kommentare-scope [role=button]:not(mark), .kommentare-el-badge, .kommentare-point-mark");
  ziele.forEach((e) => {
    if (nurIn && !e.closest(nurIn)) return;
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height || e.closest(".kommentare-hidden")) return;
    // Trefferfläche: Mitte ± 21 px muss noch das Element treffen
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const trifft = (x, y) => { const t = document.elementFromPoint(x, y); return t && (t === e || e.contains(t)); };
    if (!trifft(cx, cy)) return; // verdeckt — gerade nicht antippbar
    const ok = (b.width >= 43.5 && b.height >= 43.5) || (trifft(cx - 21, cy) && trifft(cx + 21, cy) && trifft(cx, cy - 21) && trifft(cx, cy + 21));
    if (!ok) zuKlein.push((e.textContent || e.className).trim().slice(0, 20) + " " + Math.round(b.width) + "×" + Math.round(b.height));
  });
  return zuKlein;
}, nurIn);
const kleinSeite = await kleinMessen(null);          // Notizen, Nummern, Pins
await tel.evaluate(() => document.querySelector(".kommentare-fab").click());
await tel.waitForTimeout(150);
const klein = kleinSeite.concat(await kleinMessen(".kommentare-panel")); // Menü
check("Telefon: alle Tippziele mindestens 44 px" + (klein.length ? " (" + klein.join(", ") + ")" : ""), klein.length === 0);
await tel.close();

// --- #14: Telefon quer / 200 % Zoom: Menü bleibt im Bild und scrollt ------
for (const vp of [{ width: 667, height: 375 }, { width: 640, height: 360 }]) {
  const q = await browser.newPage({ viewport: vp });
  await load(q);
  await q.waitForFunction(() => window.instanz);
  await q.evaluate(() => document.querySelector(".kommentare-fab").click());
  await q.waitForTimeout(150);
  const m = await q.evaluate(() => {
    const p = document.querySelector(".kommentare-panel"), b = p.getBoundingClientRect();
    const letzter = p.querySelectorAll("button"); const l = letzter[letzter.length - 1];
    l.scrollIntoView({ block: "nearest" });
    const lb = l.getBoundingClientRect();
    return { oben: b.top >= 0, unten: b.bottom <= innerHeight, erreichbar: lb.top >= b.top - 1 && lb.bottom <= b.bottom + 1 };
  });
  check("Eng " + vp.width + "×" + vp.height + ": Menü im Bild, letzter Knopf erreichbar", m.oben && m.unten && m.erreichbar);
  await q.close();
}

}

// === Paket 4: Daten, Instanzen, Kleinkram ===============================
{
// --- #20: „Gast“ ist niemand Bestimmtes -------------------------------------
await load();   // Demo: Autor „Gast“
await selectAndComment("Platzhaltertext", "Meine eigene Notiz");
const gast = await page.evaluate(() => {
  const inst = window.instanz;
  inst.import({ annotations: [{ id: "fremd-1", type: "Annotation", creator: { name: "Gast", id: "urn:uuid:fremde-person" },
    body: [{ value: "Notiz eines anderen Gasts" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Zeichenposition im Text" }] } }] });
  const note = inst._notesEl.querySelector('[data-anno-id="fremd-1"]');
  const exp = JSON.parse(inst.export());
  const eigene = exp.annotations.find((a) => a.body[0].value === "Meine eigene Notiz");
  return { knoepfe: note.querySelectorAll(".kommentare-note-actions button").length,
    imExport: exp.annotations.some((a) => a.id === "fremd-1"),
    eigeneKennung: eigene && eigene.creator.id === inst._autorId && /^urn:uuid:/.test(inst._autorId),
    eigeneImExport: !!eigene };
});
check("Gast: fremde Gast-Notiz hat kein bearbeiten/löschen", gast.knoepfe === 0);
check("Gast: fremde Gast-Notiz landet nicht im eigenen Export", !gast.imExport && gast.eigeneImExport);
check("Gast: Export trägt die Kennung der Sitzung (creator.id)", gast.eigeneKennung);
const benannt = await page.evaluate(() => {
  const host = document.createElement("div"); host.innerHTML = "<p>Ein Satz für Anna.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: host, autor: "Anna", notes: "floating" });
  // Alte Datei von Anna ohne Kennung: per Name weiterhin ihre eigene
  inst.import([{ id: "anna-alt", type: "Annotation", creator: { name: "Anna" }, body: [{ value: "x" }],
    target: { selector: [{ type: "TextQuoteSelector", exact: "Satz" }] } }]);
  const r = inst._istMeins(inst.annos.get("anna-alt"));
  inst.destroy(); host.remove();
  return r;
});
check("Gast: benannte Person erkennt ihre alte Datei weiter am Namen", benannt === true);

// --- #24: Bearbeitungen kommen beim Zusammenführen an ----------------------
const bearbeitung = await page.evaluate(async () => {
  const inst = window.instanz;
  const id = [...inst.annos.values()].find((a) => a.body === "Meine eigene Notiz").id;
  const alt = inst.export();
  await new Promise((r) => setTimeout(r, 5));
  inst.annos.get(id).body = "Meine geänderte Notiz";
  inst.annos.get(id).modified = new Date().toISOString();
  const neu = inst.export();
  const modifiedExportiert = !!JSON.parse(neu).annotations.find((a) => a.id === id).modified;
  // Zweite Instanz (eine Kollegin) führt beide Fassungen zusammen
  const host = document.createElement("div"); host.innerHTML = document.getElementById("content").innerHTML;
  document.querySelector(".wrap").appendChild(host);
  const k = window.Kommentare.init({ container: host, autor: "Kollegin", notes: "floating" });
  k.import(alt);
  const n1 = k.import(neu);
  const aktualisiert = k._letzterImportAktualisiert;
  const nachNeu = k.annos.get(id).body;
  k.import(alt);   // ältere Fassung darf die neuere nicht überschreiben
  const nachAlt = k.annos.get(id).body;
  k.destroy(); host.remove();
  return { modifiedExportiert, n1, aktualisiert, nachNeu, nachAlt };
});
check("Import: modified wird exportiert", bearbeitung.modifiedExportiert);
check("Import: neuere Fassung ersetzt den Text", bearbeitung.nachNeu === "Meine geänderte Notiz" && bearbeitung.aktualisiert === 1 && bearbeitung.n1 === 0);
check("Import: ältere Fassung überschreibt die neuere nicht", bearbeitung.nachAlt === "Meine geänderte Notiz");

// --- #25: gültige W3C-Varianten -------------------------------------------
const w3c = await page.evaluate(() => {
  const host = document.createElement("div");
  host.innerHTML = "<p>Alpha Beta Gamma Delta Epsilon.</p>";
  document.querySelector(".wrap").appendChild(host);
  const inst = window.Kommentare.init({ container: host, autor: "W", notes: "floating" });
  const tq = (exact) => ({ type: "TextQuoteSelector", exact });
  const r = {};
  r.selektorObjekt = inst.import([{ id: "v1", type: "Annotation", body: { type: "TextualBody", value: "Objekt-Body" }, target: { source: "x", selector: tq("Alpha") } }]);
  r.bodyValue = inst.import([{ id: "v2", type: "Annotation", bodyValue: "Nur bodyValue", target: { selector: [tq("Beta")] } }]);
  r.refinedBy = inst.import([{ id: "v3", type: "Annotation", body: "Text-Body", target: { selector: { type: "CssSelector", value: ":scope > p:nth-of-type(1)", refinedBy: tq("Alpha Beta") } } }]);
  r.creatorText = inst.import([{ id: "v4", type: "Annotation", creator: "Ida", body: [{ value: "c" }], target: [{ selector: [tq("Gamma")] }] }]);
  r.zahl = inst.import([{ id: 7, type: "Annotation", body: [{ value: "Zahl" }], target: { selector: [tq("Delta")] } }]);
  r.zahlAlsText = inst.import([{ id: "7", type: "Annotation", body: [{ value: "Zahl" }], target: { selector: [tq("Delta")] } }]);
  r.page = inst.import({ type: "AnnotationPage", items: [{ id: "v5", type: "Annotation", body: [{ value: "Page" }], target: { selector: [tq("Epsilon")] } }] });
  r.collection = inst.import({ type: "AnnotationCollection", first: { items: [{ id: "v6", type: "Annotation", body: [{ value: "Coll" }], target: { selector: [tq("Gamma Delta")] } }] } });
  r.einzeln = inst.import({ id: "v7", type: "Annotation", body: [{ value: "Einzeln" }], target: { selector: [tq("Beta Gamma")] } });
  const ohneId = { type: "Annotation", body: [{ value: "Ohne id" }], target: { selector: [tq("Delta Epsilon")] } };
  r.ohneId1 = inst.import([ohneId]); r.ohneId2 = inst.import([ohneId]);
  const g = (id) => inst.annos.get(id) || {};
  r.texte = [g("v1").body, g("v2").body, g("v3").kind, g("v3").fingerprint, g("v4").author, g("v1").quote];
  r.marken = host.querySelectorAll("mark.kommentare-mark").length;
  inst.destroy(); host.remove();
  return r;
});
check("W3C: selector als Objekt, body als Objekt", w3c.selektorObjekt === 1 && w3c.texte[0] === "Objekt-Body" && w3c.texte[5] === "Alpha");
check("W3C: bodyValue", w3c.bodyValue === 1 && w3c.texte[1] === "Nur bodyValue");
check("W3C: CssSelector mit refinedBy", w3c.refinedBy === 1 && w3c.texte[2] === "element" && w3c.texte[3] === "Alpha Beta");
check("W3C: creator als Text, target als Liste", w3c.creatorText === 1 && w3c.texte[4] === "Ida");
check("W3C: id 7 und \"7\" sind dieselbe Notiz", w3c.zahl === 1 && w3c.zahlAlsText === 0);
check("W3C: AnnotationPage, AnnotationCollection, einzelne Annotation", w3c.page === 1 && w3c.collection === 1 && w3c.einzeln === 1);
check("W3C: ohne id nicht doppelt", w3c.ohneId1 === 1 && w3c.ohneId2 === 0);

// --- #26: Inhalt oberhalb wächst -> Marker wandern mit -------------------
const wachsen = await page.evaluate(async () => {
  const inst = window.instanz;
  const ziel = document.querySelectorAll("#content p")[2];
  inst._selectElement(ziel); inst._composeText.value = "Element"; inst._saveComment();
  const marker = () => document.querySelector(".kommentare-el-mark:last-of-type");
  const banner = document.createElement("div"); banner.style.height = "180px"; banner.textContent = "Banner";
  document.body.insertBefore(banner, document.body.firstChild);
  await new Promise((r) => setTimeout(r, 120));
  const a = ziel.getBoundingClientRect(), m = [...document.querySelectorAll(".kommentare-el-mark")].pop().getBoundingClientRect();
  banner.remove();
  await new Promise((r) => setTimeout(r, 120));
  return Math.abs(a.top - m.top);
});
check("Marker: wachsen oberhalb des Containers wandert mit", wachsen < 2);

// --- #27: verschachtelte Instanzen ----------------------------------------
const verschachtelt = await page.evaluate(() => {
  const host = document.createElement("div");
  host.innerHTML = '<p>Außen ein Satz.</p><div id="innen"><p>Innen ein anderer Satz.</p></div>';
  document.querySelector(".wrap").appendChild(host);
  const aussen = window.Kommentare.init({ container: host, autor: "A", notes: "floating", toolbarMode: "floating" });
  const innen = window.Kommentare.init({ container: host.querySelector("#innen"), autor: "I", notes: "floating", toolbarMode: "floating" });
  innen.import([{ id: "i1", type: "Annotation", body: [{ value: "innen" }], target: { selector: [{ type: "TextQuoteSelector", exact: "anderer" }] } }]);
  aussen.import([]);   // leerer Import der äußeren
  const innenMarken = host.querySelectorAll("#innen mark.kommentare-mark").length;
  // Auswahl im inneren Container: nur die innere Instanz öffnet ein Feld
  const t = host.querySelector("#innen p").lastChild;
  const r = document.createRange(); r.setStart(t, 1); r.setEnd(t, 6);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  host.querySelector("#innen").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  const res = { innenMarken, innenOffen: !!innen.pending, aussenOffen: !!aussen.pending };
  innen._closeCompose(); aussen._closeCompose();
  // Dasselbe per Tastatur: Hier kommt die äußere Instanz zuerst dran
  // (ihr Listener am Dokument hängt früher) — sie muss die Auswahl lassen.
  const t2 = host.querySelector("#innen p").lastChild;   // nach normalize() ein neuer Knoten
  const r2 = document.createRange(); r2.setStart(t2, 1); r2.setEnd(t2, 6);
  getSelection().removeAllRanges(); getSelection().addRange(r2);
  document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", bubbles: true }));
  res.tasteInnen = !!innen.pending; res.tasteAussen = !!aussen.pending;
  innen._closeCompose(); aussen._closeCompose();
  const f = [...document.querySelectorAll(".kommentare-fab")].map((e) => e.getBoundingClientRect().top);
  res.fabsGetrennt = new Set(f.map(Math.round)).size === f.length;
  innen.destroy(); aussen.destroy(); host.remove();
  return res;
});
check("Instanzen: leerer Import außen lässt innere Markierungen stehen", verschachtelt.innenMarken === 1);
check("Instanzen: Auswahl innen öffnet nur das innere Feld", verschachtelt.innenOffen && !verschachtelt.aussenOffen);
check("Instanzen: auch per Tastatur nur die innere", verschachtelt.tasteInnen && !verschachtelt.tasteAussen);
check("Instanzen: Menü-Knöpfe liegen nicht übereinander", verschachtelt.fabsGetrennt);

// --- #30: Kleinkram -----------------------------------------------------------
// Fehler in onCreate unterdrückt die Meldung an die Sammelstelle nicht mehr
const rueckruf = await page.evaluate(async () => {
  const host = document.createElement("div"); host.innerHTML = "<p>Ein Satz mit Fehler.</p>";
  document.querySelector(".wrap").appendChild(host);
  let fehlerGesehen = false;
  const alt = window.onerror;
  window.onerror = () => { fehlerGesehen = true; return true; };
  const inst = window.Kommentare.init({ container: host, autor: "R", notes: "floating",
    webhook: "https://sammel.test/hook", onCreate: () => { throw new Error("kaputt"); } });
  let gemeldet = 0;
  inst._webhookAuto = function () { gemeldet++; };
  inst._selectElement(host.querySelector("p")); inst._composeText.value = "x"; inst._saveComment();
  await new Promise((r) => setTimeout(r, 30));
  window.onerror = alt;
  const r = { gemeldet, fehlerGesehen, gespeichert: inst.annos.size === 1 };
  inst.destroy(); host.remove();
  return r;
});
check("Rückruf: Fehler in onCreate stoppt Speichern und Meldung nicht", rueckruf.gemeldet === 1 && rueckruf.gespeichert);
check("Rückruf: der Fehler bleibt sichtbar (window.onerror)", rueckruf.fehlerGesehen);

// Ziehgriff bei rechts-nach-links: die Pfeiltaste zur Spalte hin verbreitert
const rtl = await page.evaluate(() => {
  const wrap = document.createElement("div"); wrap.dir = "rtl";
  wrap.innerHTML = '<div id="rtl-c"><p>نص تجريبي للتعليق.</p></div>';
  document.querySelector(".wrap").appendChild(wrap);
  const inst = window.Kommentare.init({ container: "#rtl-c", autor: "R" });
  const g = inst._gutterEl, vorher = inst._currentNotes();
  g.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  const nachher = inst._currentNotes();
  const spalteLinks = inst._marginEl.getBoundingClientRect().left < inst.container.getBoundingClientRect().left;
  inst.destroy(); wrap.remove();
  return { breiter: nachher > vorher, spalteLinks };
});
check("RTL: Notizspalte links, Pfeil zu ihr hin macht sie breiter", rtl.spalteLinks && rtl.breiter);

// Überlappende Kommentare sind unterscheidbar
await load();
const ueberlapp = await page.evaluate(() => {
  const inst = window.instanz;
  inst.import([
    { id: "o1", type: "Annotation", creator: { name: "X" }, body: [{ value: "lang" }], target: { selector: [{ type: "TextQuoteSelector", exact: "Zeichenposition im Text" }] } },
    { id: "o2", type: "Annotation", creator: { name: "Y" }, body: [{ value: "kurz" }], target: { selector: [{ type: "TextQuoteSelector", exact: "position" }] } }]);
  const innen = document.querySelector('mark.kommentare-mark mark.kommentare-mark');
  const aussen = innen && innen.parentElement.closest("mark.kommentare-mark");
  return innen ? { verschieden: getComputedStyle(innen).backgroundColor !== getComputedStyle(aussen).backgroundColor,
    klickInnen: innen.dataset.annoId } : null;
});
check("Überlappung: innerer Teil sieht anders aus", ueberlapp && ueberlapp.verschieden);

// Viele Notizen: Zähler im Kopf und Filter
const filter = await page.evaluate(() => {
  const inst = window.instanz;
  const worte = ["Dieser", "Absatz", "Markier", "Satz", "speichere"];
  inst.import(worte.map((w, i) => ({ id: "f" + i, type: "Annotation", creator: { name: "F" }, body: [{ value: "Filterprobe " + w }],
    target: { selector: [{ type: "TextQuoteSelector", exact: w }] } })));
  const f = inst._filterEl, kopf = inst._marginHeadEl;
  const sichtbar = !f.classList.contains("kommentare-hidden");
  const kopfVorher = kopf.textContent;
  f.value = "Markier"; f.dispatchEvent(new Event("input"));
  const gezeigt = [...inst._notesEl.querySelectorAll(".kommentare-note[data-anno-id]")].filter((n) => !n.classList.contains("kommentare-hidden")).length;
  const kopfGefiltert = kopf.textContent;
  inst._render();
  const bleibt = [...inst._notesEl.querySelectorAll(".kommentare-note[data-anno-id]")].filter((n) => !n.classList.contains("kommentare-hidden")).length;
  f.value = ""; f.dispatchEvent(new Event("input"));
  return { sichtbar, kopfVorher, gezeigt, kopfGefiltert, bleibt, label: f.getAttribute("aria-label"), n: inst.annos.size };
});
check("Filter: erscheint ab sechs Notizen, mit Namen", filter.sichtbar && /filtern/.test(filter.label));
check("Filter: Kopf zählt die Notizen", filter.kopfVorher === "Notizen (" + filter.n + ")");
check("Filter: filtert und zählt mit, auch nach Neuaufbau",
  filter.gezeigt === 1 && filter.kopfGefiltert === "Notizen (1/" + filter.n + ")" && filter.bleibt === 1);

// --- #29: eine Auswahl durchläuft den Baum nur einmal --------------------
const durchlaeufe = await page.evaluate(() => {
  const inst = window.instanz, echt = inst._textNodes;
  let n = 0;
  inst._textNodes = function (r) { n++; return echt.call(this, r); };
  const w = document.createTreeWalker(document.getElementById("content"), NodeFilter.SHOW_TEXT);
  let t; while ((t = w.nextNode()) && t.nodeValue.trim().length < 8) {}
  const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 6);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  inst._auswahlLesen();
  inst._textNodes = echt;
  getSelection().removeAllRanges();
  return n;
});
check("Auswahl: ein Baumdurchlauf statt drei", durchlaeufe === 1);
}

// === Landingpage ==========================================================

// --- Esc schließt das selbst geöffnete Modal, ohne zu starten ------------
await page.emulateMedia({ colorScheme: "light" });
await page.goto(demoUrl);
await page.focus("#demo-start");
await page.keyboard.press("Enter");
await page.keyboard.press("Escape");
const nachEscape = await page.evaluate(() => ({
  zu: getComputedStyle(document.getElementById("gate")).display === "none",
  kein: typeof window.instanz === "undefined",
  fokus: document.activeElement && document.activeElement.id
}));
check("Landing: Esc schließt das Modal ohne Start", nachEscape.zu && nachEscape.kein);
check("Landing: Fokus kehrt zum Start-Knopf zurück", nachEscape.fokus === "demo-start");

// --- „Demo ausprobieren“ im Aufmacher öffnet das Modal --------------------
await page.click(".nz-cta [data-demo-start]");
check("Landing: Knopf im Aufmacher öffnet das Modal", await page.evaluate(() =>
  getComputedStyle(document.getElementById("gate")).display !== "none"));
await page.keyboard.press("Escape");

// --- Vorher markiert: Nach dem Namen öffnet sich das Feld für diese Stelle -
await page.evaluate(() => {
  const c = document.getElementById("content");
  const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) if (n.nodeValue.indexOf("Platzhaltertext") !== -1) break;
  const i = n.nodeValue.indexOf("Platzhaltertext");
  const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 15);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  c.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
});
const nachMarkieren = await page.evaluate(() =>
  getComputedStyle(document.getElementById("gate")).display !== "none");
check("Landing: Markieren vor dem Start öffnet das Modal", nachMarkieren);
await page.fill("#gate-name", "Früh");
await page.click("#gate-go");
const fruehesFeld = await page.evaluate(() => ({
  offen: !window.instanz._composeEl.classList.contains("kommentare-hidden"),
  zitat: window.instanz.pending && window.instanz.pending.quote,
  leiste: document.getElementById("demo-startleiste").hidden
}));
check("Landing: danach steht das Kommentarfeld für genau diese Stelle offen",
  fruehesFeld.offen && fruehesFeld.zitat === "Platzhaltertext");
check("Landing: Startleiste verschwindet nach dem Start", fruehesFeld.leiste === true);
await page.evaluate(() => window.instanz._closeCompose());
await page.click(".nz-cta [data-demo-start]");
check("Landing: nach dem Start öffnet „Demo ausprobieren“ kein zweites Modal",
  await page.evaluate(() => getComputedStyle(document.getElementById("gate")).display === "none"));

// --- Umschalter im Seitenkopf: vor dem Start die Seite, danach auch das Werkzeug
await page.goto(demoUrl);
await page.click("#seite-theme");
const kopfVorher = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
check("Landing: Umschalter im Kopf schaltet die Seite", kopfVorher === "dark");
await page.click("#demo-start");
check("Landing: Modal-Umschalter zeigt denselben Stand", await page.evaluate(() =>
  document.getElementById("gate-theme").textContent === "☀"));
await page.fill("#gate-name", "Gast");
await page.click("#gate-go");
await page.click("#seite-theme");
const kopfNachher = await page.evaluate(() => ({
  seite: document.documentElement.getAttribute("data-theme"),
  werkzeug: window.instanz._theme
}));
check("Landing: nach dem Start schaltet der Kopf auch das Werkzeug",
  kopfNachher.seite === "light" && kopfNachher.werkzeug === "light");

// --- Aufbau: eine h1, keine übersprungene Ebene, Anker führen ins Ziel -----
const aufbau = await page.evaluate(() => {
  const h = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")]
    .filter((x) => !x.closest("#gate, [data-kommentare-ui]"))
    .map((x) => +x.tagName[1]);
  let sprung = false;
  for (let i = 1; i < h.length; i++) if (h[i] - h[i - 1] > 1) sprung = true;
  const anker = [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href").slice(1));
  return { h1: h.filter((x) => x === 1).length, sprung,
           tote: anker.filter((id) => !document.getElementById(id)) };
});
check("Landing: genau eine h1", aufbau.h1 === 1);
check("Landing: keine übersprungene Überschriftenebene", aufbau.sprung === false);
check("Landing: alle Seitenanker haben ein Ziel", aufbau.tote.length === 0);

// --- Telefon: nichts ragt seitlich hinaus, Überschrift passt --------------
const telefon = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
await telefon.goto(demoUrl);
const schmal = await telefon.evaluate(() => {
  const el = document.querySelector(".nz-cover h1");
  const h1 = el.getBoundingClientRect();
  // „Rückmeldungen“ muss auf EINER Zeile stehen — overflow-wrap würde es
  // sonst mitten im Wort brechen: nichts ragt hinaus, aber es sieht kaputt aus.
  const t = el.firstChild, i = t.nodeValue.indexOf("Rückmeldungen");
  const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 13);
  const zeilen = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
  return { breite: document.documentElement.scrollWidth, fenster: innerWidth, h1rechts: h1.right, zeilen };
});
check("Telefon: keine waagerechte Bildlaufleiste", schmal.breite <= schmal.fenster);
check("Telefon: Aufmacher-Überschrift bleibt im Bild", schmal.h1rechts <= schmal.fenster);
check("Telefon: „Rückmeldungen“ bricht nicht mitten im Wort", schmal.zeilen === 1);
await telefon.close();

// --- Enger Bildschirm (200 % Zoom): Modal bleibt ganz erreichbar ---------
const eng = await browser.newPage({ viewport: { width: 640, height: 400 } });
await eng.goto(demoUrl);
await eng.click("#demo-start");
const engModal = await eng.evaluate(() => {
  const g = document.getElementById("gate");
  g.scrollTop = 0;
  const box = g.querySelector(".gate-box").getBoundingClientRect();
  g.scrollTop = g.scrollHeight;
  const go = document.getElementById("gate-go").getBoundingClientRect();
  return { oben: box.top, untenSichtbar: go.bottom <= innerHeight };
});
check("Eng: Modal beginnt nicht oberhalb des Bildes", engModal.oben >= 0);
check("Eng: „Übernehmen“ ist per Scrollen erreichbar", engModal.untenSichtbar);
await eng.close();

await browser.close();
const failed = results.filter((r) => !r[1]);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
process.exit(failed.length ? 1 : 0);
