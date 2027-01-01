'use strict';
// Ausfalltest: node ausfall-test.js   (braucht Edge oder Chrome und Netz für Leaflet, Geoman und die Supabase-Bibliothek)
// Startet die App unsichtbar im Browser und lässt je Durchlauf genau ein Modul beim Laden abstürzen.
// Erwartet: Alle anderen Module sind da, das Menü ist vollständig, nur das kaputte Modul meldet einen Fehler.
// Datendienste (Supabase, Wetter, Karten) sind gesperrt, es werden keine echten Daten berührt.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const {execFile} = require('child_process');
const dir = __dirname;

// Modul → Menüknöpfe, die mit ihm ausfallen dürfen
const MODULE = {
  'aufgaben.js':['bTasks'], 'drueckjagd.js':['bHunt'], 'wildkamera.js':['bWild'], 'jagdplan.js':[], 'jagdzeiten.js':['bZeiten'], 'waffen.js':['bWaffen'],
  'einschiessen-rechnen.js':['bEinschiessen'], 'einschiessen-foto.js':['bEinschiessen'], 'einschiessen.js':['bEinschiessen'],
  'ansitz.js':['bAnsitz'], 'hunde.js':['bHunde'], 'uebungen.js':[], 'revierbuch.js':['bBuch'], 'mettwurst.js':['bMett'], 'kassenbuch.js':['bKasse'], 'rezepte.js':['bRezepte'], 'rezepte-pdf.js':[]
};
const KNOEPFE = [...new Set(Object.values(MODULE).flat())];
const KERN = ['basis.js', 'karte.js', 'wetter.js', 'werkzeuge.js', 'strecke.js', 'kirr.js', 'app.js'];

const BROWSER = [process.env.BROWSER_EXE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && fs.existsSync(p));
if (!BROWSER) { console.log('FEHLER  Kein Edge oder Chrome gefunden (Pfad über BROWSER_EXE angeben).'); process.exit(1); }

// Läuft in der Seite, vor allen anderen Skripten
const MELDER = `(() => {
  const fehler = [];
  addEventListener('error', e => { if (e.message) fehler.push((e.filename || '').split('/').pop().split('?')[0] + ': ' + e.message); });
  addEventListener('unhandledrejection', e => fehler.push('Promise: ' + (e.reason && e.reason.message || e.reason)));
  addEventListener('load', () => setTimeout(() => {
    const menu = document.querySelector('#menu'), da = id => !!document.getElementById(id);
    const lose = [...menu.querySelectorAll('.grp > div')].concat(menu).some(d => [...d.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
    const leer = [...menu.querySelectorAll('.grp')].filter(g => !g.lastElementChild.children.length).length;
    // offene Knöpfe (ohne Admin) wirklich antippen
    for (const id of ['bPlan', 'bBuch', 'bHunde', 'bTasks', 'bKirr', 'bStrecke', 'bUpdates']) { const b = document.getElementById(id); if (b) b.click(); }
    let wetter = null;
    try { wetter = RW.wetterText({t:5, s:10, d:90}); } catch(e) {}
    const aus = document.createElement('pre'); aus.id = 'ergebnis';
    aus.textContent = JSON.stringify({fehler, da:${JSON.stringify(KNOEPFE)}.filter(da), lose, leer, wetter,
      gruppen:[...menu.querySelectorAll('.grp .kopf')].map(k => k.textContent.trim()), abmelden:!!menu.querySelector('.grp #bLogout')});
    setTimeout(() => { aus.textContent = JSON.stringify({...JSON.parse(aus.textContent), fehler}); document.body.append(aus); }, 300);
  }, 300));
})();`;

const TYP = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/manifest+json'};
const starte = kaputt => http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html';
  const antwort = (code, typ, text) => { res.writeHead(code, {'Content-Type':typ, 'Cache-Control':'no-store'}); res.end(text); };
  if (name === '_melder.js') return antwort(200, TYP['.js'], MELDER);
  if (name === 'sw.js' || !/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(dir, name))) return antwort(404, 'text/plain', '');
  if (name === kaputt) return antwort(200, TYP['.js'], "throw new Error('Ausfall');");
  let inhalt = fs.readFileSync(path.join(dir, name));
  if (name === 'index.html') inhalt = inhalt.toString('utf8').replace('<head>', '<head><script src="_melder.js"></script>');
  antwort(200, TYP[path.extname(name)] || 'application/octet-stream', inhalt);
});

function lauf(port){
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'jagd-ausfall-'));
  const regeln = 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE cdnjs.cloudflare.com, EXCLUDE unpkg.com, EXCLUDE cdn.jsdelivr.net';
  return new Promise((ok, nein) => execFile(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-sync',
    `--user-data-dir=${profil}`, `--host-resolver-rules=${regeln}`, '--virtual-time-budget=8000', '--dump-dom', `http://127.0.0.1:${port}/`],
  {maxBuffer:32e6, timeout:60e3}, (err, out) => {
    try { fs.rmSync(profil, {recursive:true, force:true, maxRetries:5, retryDelay:200}); } catch(e) {}
    const m = String(out).match(/<pre id="ergebnis">([\s\S]*?)<\/pre>/);
    if (!m) return nein(new Error('Kein Ergebnis aus dem Browser' + (err ? ': ' + err.message.slice(0, 200) : '')));
    ok(JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')));
  }));
}

(async () => {
  // Jedes Skript aus index.html muss hier eingeordnet sein, sonst bliebe ein neues Modul ungeprüft
  const skripte = [...fs.readFileSync(path.join(dir, 'index.html'), 'utf8').matchAll(/<script src="([^"?:]+\.js)\?v=/g)].map(m => m[1]);
  let schlecht = 0;
  for (const s of skripte) if (!MODULE[s] && !KERN.includes(s)) { schlecht++; console.log(`FEHLER  ${s} fehlt in ausfall-test.js (MODULE oder KERN)`); }

  let gruppen = null;
  async function pruefe(kaputt){
    const maengel = [], server = starte(kaputt);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    try {
      const e = await lauf(server.address().port), darf = kaputt ? MODULE[kaputt] : [];
      const fehlt = KNOEPFE.filter(k => !e.da.includes(k) && !darf.includes(k));
      const fremd = e.fehler.filter(f => !kaputt || !f.startsWith(kaputt + ':'));
      if (kaputt && fremd.length === e.fehler.length) maengel.push('Ausfall wurde nicht ausgelöst');
      if (fehlt.length) maengel.push('fehlt auch: ' + fehlt.join(', '));
      if (fremd.length) maengel.push('Folgefehler: ' + [...new Set(fremd)].join(' | '));
      if (e.lose) maengel.push('loser Text im Menü');
      if (e.leer) maengel.push('leere Menügruppe');
      if (!e.abmelden) maengel.push('Menü unvollständig (Abmelden nicht einsortiert)');
      if (!e.wetter) maengel.push('Wetter-Schnittstelle fehlt');
      if (!kaputt) gruppen = e.gruppen;
      else if (gruppen && !darf.length && e.gruppen.join() !== gruppen.join()) maengel.push('Menügruppen verändert');
    } catch (err) { maengel.push(err.message); }
    server.close();
    if (maengel.length) schlecht++;
    console.log(`${maengel.length ? 'FEHLER' : 'OK    '}  ${kaputt ? 'ohne ' + kaputt : 'alles geladen'}${maengel.length ? '\n        ' + maengel.join('\n        ') : ''}`);
  }
  await pruefe(null);                         // zuerst der Normalfall als Vergleich
  const offen = Object.keys(MODULE);
  await Promise.all(Array.from({length:4}, async () => { while (offen.length) await pruefe(offen.shift()); }));
  console.log(schlecht ? `\n${schlecht} Fehler.` : '\nAlle Ausfälle bleiben auf ihr Modul begrenzt.');
  process.exit(schlecht ? 1 : 0);
})();
