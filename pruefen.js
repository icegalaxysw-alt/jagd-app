'use strict';
// Prüfskript: node pruefen.js   (im Ordner revier-app ausführen)
// Prüft: 1) Syntax jeder Datei und der Gesamtheit, 2) doppelte globale Namen (const/let/function/class),
//        3) Ladereihenfolge: Name wird auf oberster Ebene benutzt, bevor seine Datei geladen ist,
//        4) Versionsnummern in index.html, sw.js und app.js stimmen überein.
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = __dirname;
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="([^"?]+\.js)\?v=\d+"/g)].map(m => m[1]);
let fehler = 0;
const bad = msg => { fehler++; console.log('FEHLER  ' + msg); };

// 1) Syntax
const src = {};
for (const f of files) {
  src[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  try { new vm.Script(src[f], {filename: f}); } catch (e) { bad(`Syntax ${f}: ${e.message}`); }
}
try { new vm.Script(files.map(f => src[f]).join('\n'), {filename: 'alle.js'}); } catch (e) { bad('Syntax gesamt: ' + e.message); }

// 2) doppelte Namen auf oberster Ebene (Einrückung 0). Dateien, die komplett in (() => { … })(); oder (root => { … })(…); stehen,
//    haben einen eigenen Namensraum: sie werden nur gegen sich selbst geprüft.
const iife = f => /^\((?:\(\)|root) => \{/m.test(src[f]) && /^\}\)\(.*\);\s*$/.test(src[f].trimEnd().split('\n').pop());
const decl = {};
for (const f of files) {
  if (iife(f)) continue;
  src[f].split('\n').forEach((l, i) => {
    const m = l.match(/^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/);
    if (m) (decl[m[1]] = decl[m[1]] || []).push(`${f}:${i + 1}`);
  });
}
for (const [n, w] of Object.entries(decl)) if (w.length > 1) bad(`Name "${n}" mehrfach deklariert: ${w.join(', ')}`);

for (const f of files.filter(iife)) { const seen = {};
  src[f].split('\n').forEach((l, i) => { const m = l.match(/^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/); if (m) { if (seen[m[1]]) bad(`Name "${m[1]}" doppelt in ${f}: Zeile ${seen[m[1]]} und ${i + 1}`); seen[m[1]] = i + 1; } }); }

// 3) Ladereihenfolge: Top-Level-Zeilen (nicht eingerückt, nicht Funktionsdeklaration) dürfen nur Namen
//    aus gleichen oder früheren Dateien nutzen. Funktionen/Handler im Innern laufen später und sind ok.
const owner = {};
for (const [n, w] of Object.entries(decl)) owner[n] = files.indexOf(w[0].split(':')[0]);
files.forEach((f, fi) => {
  if (iife(f)) return;
  src[f].split('\n').forEach((l, i) => {
    if (!l || /^\s/.test(l) || /^(?:async\s+)?function\b|^\/\/|^\/\*|^\}|^'use strict'/.test(l)) return;
    // Funktionskörper aus Pfeilfunktionen grob ausblenden: alles hinter "=>" oder "function" zählt nicht als sofort ausgeführt
    const sofort = l.split(/=>|function\s*\(|function\s+\w+\s*\(/)[0].replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''").replace(/[\w$]+\s*:(?!:)/g, '');
    for (const [n, o] of Object.entries(owner)) {
      if (o > fi && new RegExp('(?<![\\w$.\'"])' + n.replace(/\$/g, '\\$') + '(?![\\w$\'"])').test(sofort))
        bad(`${f}:${i + 1} nutzt "${n}" beim Laden, definiert erst in ${files[o]}`);
    }
  });
});

// 4) Versionsnummern
const vHtml = [...html.matchAll(/\?v=(\d+)/g)].map(m => m[1]);
const vSw = (fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').match(/const VERSION = (\d+)/) || [])[1];
const vApp = (src['app.js'].match(/const APP_VERSION = (\d+)/) || [])[1];
const alle = new Set([...vHtml, vSw, vApp]);
if (alle.size !== 1) bad(`Versionen uneinheitlich: index.html ${[...new Set(vHtml)].join('/')}, sw.js ${vSw}, app.js ${vApp}`);

// sw.js muss alle Dateien kennen
const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
for (const f of files) if (!sw.includes(`'./${f}?v='`)) bad(`sw.js kennt ${f} nicht`);

// 5) Jede Version braucht einen Eintrag in UPDATES (app.js). Sieht der Nutzer nichts von der Änderung,
//    die Versionsnummer stattdessen bewusst hier eintragen.
const OHNE_UPDATE = [48, 49, 50, 51, 52, 53, 55, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 73, 74, 75, 76, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 95];
const liste = (src['app.js'].match(/const UPDATES = \[([\s\S]*?)\r?\n\];/) || [])[1];
if (liste === undefined) bad('UPDATES in app.js nicht gefunden');
else if (!new RegExp(`\\{\\s*v:\\s*${vApp}\\b`).test(liste) && !OHNE_UPDATE.includes(Number(vApp)))
  bad(`Kein Eintrag für Version ${vApp} in UPDATES (app.js). Ergänzen oder, falls nichts sichtbar ist, in OHNE_UPDATE (pruefen.js) eintragen.`);

console.log(fehler ?`\n${fehler} Fehler.` : `OK: ${files.length} Dateien, Version ${[...alle][0]}, keine Fehler.`);
process.exit(fehler ? 1 : 0);
