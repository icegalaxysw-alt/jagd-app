/* Modul „Einschießen“ (nur Admin): Klick-Rechner, geführtes Einschießen, Scheibe, kurze Distanz,
   Kimme und Korn, Klickwert einmessen, Flugbahn, Trefferfoto. Rechnung in einschiessen-rechnen.js und einschiessen-foto.js.
   Alles bleibt auf dem Gerät. */
(() => {
'use strict';
const R = window.ES_RECHNEN, F = window.ES_FOTO, RW = window.RW;
if (!R || !F || !RW) return;     // Rechenteil fehlt: Modul gar nicht erst anbieten
const sb = RW.sb, LS = 'einschiessen_v1';
const leer = () => ({user:null, admin:false, t:[], f:{d:'100', klick:'cm', eigen:'', einheit:'cm', soll:'', sollDir:'H', getrennt:false, gtH:'', gtS:'', gtD:'100',
  k100:false, v0:'', visier:'', bc:'', null:'100', wind:'', gramm:'', vl:'500', vd:'50', va:'klick', ea:'h', en:'', ex1:'', ex2:'', kv:'', kn:'', km:'', kd:'50', spalt:'', rohr:'30', lauf:''}});
let E = leer();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.f) E = {...E, ...s, f:{...E.f, ...s.f}}; } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(E)); } catch(e) {} };
const z = k => R.zahl(E.f[k]);
const zeig = (n, s = 1) => Number.isFinite(n) ? n.toFixed(s).replace('.', ',') : '–';

document.head.insertAdjacentHTML('beforeend', `<style>
  #es .sh{max-height:96%}
  #es h3{margin:18px 0 8px;font:700 17px/1.2 var(--tf);color:var(--accent)}
  #es p{margin:6px 0;line-height:1.4}
  #es .m{color:var(--muted);font-size:13.5px}
  #es button,#es a.b{min-height:44px;padding:6px 12px;background:var(--panel2);color:var(--fg);border:1px solid var(--line);border-radius:10px;font:15px/1.3 var(--uf);cursor:pointer}
  #es a.b{display:flex;align-items:center;justify-content:center;text-decoration:none}
  #es button[aria-pressed=true]{color:var(--accent);border-color:var(--accent);font-weight:700}
  #es button.haupt{background:var(--accent);color:var(--accInk);font-weight:700}
  #es .x{width:40px;height:40px;min-height:0;padding:0;border-radius:50%;background:none;font-size:22px}
  #es .sym{width:20px;height:20px;margin-right:8px;vertical-align:-4px;fill:none;stroke:var(--accent);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;color:var(--accent)}
  #es .liste{display:flex;flex-direction:column;gap:8px}
  #es .liste button{text-align:left;padding:10px 12px}
  #es .liste b{display:block;font-family:var(--tf);font-size:17px}
  #es .liste small{color:var(--muted)}
  #es label{display:block;font-size:14px;color:var(--muted);margin:8px 0}
  #es input[type=text],#es select{display:block;width:100%;min-height:44px;margin-top:3px;padding:0 10px;box-sizing:border-box;background:var(--panel2);color:var(--fg);border:1px solid var(--line);border-radius:10px;font:16px var(--uf)}
  #es .seg{display:flex;flex-wrap:wrap;gap:6px}
  #es .seg button{flex:1}
  #es .g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px;align-items:end}
  #es .tr{display:grid;grid-template-columns:1fr auto 1fr auto auto;gap:6px;align-items:center;margin:6px 0}
  #es .tr input{margin:0}
  #es .tr.aus input{opacity:.4}
  #es .erg{display:grid;grid-template-columns:1fr 1fr;gap:8px;position:sticky;top:-2px;background:var(--bg);padding:6px 0;z-index:1}
  #es .erg>div{border:1px solid var(--line);border-radius:12px;text-align:center;padding:8px}
  #es .erg b{display:block;font:700 40px/1.1 var(--tf);color:var(--accent)}
  #es .warn{border:1px solid var(--danger);color:var(--dangerFg);border-radius:10px;padding:8px 10px;margin:8px 0;font-size:14px}
  #es table{width:100%;border-collapse:collapse;font-size:14px}
  #es td,#es th{padding:5px 3px;border-bottom:1px solid var(--line);text-align:right}
  #es canvas{width:100%;touch-action:manipulation;border:1px solid var(--line);border-radius:10px}
</style>`);
document.body.insertAdjacentHTML('beforeend', `<div id="es" class="ov" hidden><div class="sh" role="dialog" aria-modal="true" aria-labelledby="esTitel">
  <div class="sh-head"><button type="button" data-start>‹ Auswahl</button><h2 id="esTitel">Einschießen</h2><button class="x" type="button" data-zu aria-label="Schließen">×</button></div>
  <p class="m">Testversion: Werte erst nach einem Probeschuss übernehmen.</p><div id="esInhalt"></div></div></div>`);
const box = document.getElementById('es'), inhalt = document.getElementById('esInhalt'), titel = document.getElementById('esTitel');

/* ---------- Bausteine ---------- */
// eigene Strich-Symbole, Farbe aus dem Design (auch Nachtmodus)
const SYMBOLE = {
  treffer:'<path d="M14 11 7 18M7 13v5h5"/><path d="M15 5h.01M19 7h.01M17 10h.01" stroke-width="3.2"/>',
  anleitung:'<path d="M3 20h5v-5h5v-5h5V5h3"/>',
  blatt:'<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M10 10h4v4h-4z" fill="currentColor"/>',
  bahn:'<path d="M3 16C8 6 15 6 21 18"/><path d="M3 16h18" stroke-dasharray="2 3"/>',
  kurz:'<path d="M3 8h8M3 5v6M11 5v6M3 17h18M3 14v6M21 14v6"/>',
  visier:'<path d="M3 9h5v6h8V9h5M12 21V9"/>',
  mass:'<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/>',
  foto:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'
};
const sym = n => `<svg class="sym" viewBox="0 0 24 24" aria-hidden="true">${SYMBOLE[n]}</svg>`;
const feld = (k, l, ph = '', im = 'decimal') => `<label>${l}<input type="text" inputmode="${im}" autocomplete="off" data-f="${k}" placeholder="${ph}" value="${RW.esc(E.f[k])}"></label>`;
const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button type="button" data-set="${k}" data-v="${v}" aria-pressed="${String(E.f[k]) === v}">${t}</button>`).join('')}</div>`;
const wahl = (k, l, opts) => `<label>${l}<select data-f="${k}">${opts.map(([v, t]) => `<option value="${v}"${E.f[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const distanz = () => `<h3>Schussentfernung</h3>${seg('d', [['25', '25 m'], ['50', '50 m'], ['100', '100 m']])}${feld('d', 'eigene Entfernung (m)')}`;
function klickwert(){
  return `<h3>Verstellung am Zielfernrohr</h3>${wahl('klick', 'Ein Klick bewegt', [...R.KLICKWERTE, ['eigen', 'Selbst eingeben']].map(x => [x[0], x[1]]))}
    ${E.f.klick === 'eigen' ? `<div class="g2">${feld('eigen', 'Betrag je Klick', 'z. B. 0,73')}${wahl('einheit', 'Einheit', [['cm', 'cm / 100 m'], ['mm', 'mm / 100 m'], ['moa', 'MOA'], ['mrad', 'MRAD'], ['zoll', 'Zoll / 100 yd']])}</div>` : ''}
    <label><input type="checkbox" data-c="getrennt"${E.f.getrennt ? ' checked' : ''}> Die beiden Türme haben verschiedene Werte</label>
    ${E.f.getrennt ? `<div class="g2">${feld('gtH', 'cm je Klick in der Höhe')}${feld('gtS', 'cm je Klick an der Seite')}${feld('gtD', 'auf Distanz (m)')}</div>` : ''}`;
}
// cm je Klick auf 100 m: {h, s} oder null
function klickCm(){
  if (E.f.getrennt) { const d = z('gtD'), h = z('gtH') * 100 / d, s = z('gtS') * 100 / d; return h > 0 && s > 0 ? {h, s} : null; }
  const w = E.f.klick === 'eigen' ? z('eigen') * R.EINHEITEN[E.f.einheit] : (R.KLICKWERTE.find(x => x[0] === E.f.klick) || [])[2];
  return w > 0 ? {h:w, s:w} : null;
}
const trefferCm = () => E.t.map(t => ({x:R.zahl(t.x) * (t.xd === 'L' ? -1 : 1) , y:R.zahl(t.y || '0') * (t.yd === 'T' ? -1 : 1), aus:t.aus}))
  .map((p, i) => ({...p, x:E.t[i].x === '' && E.t[i].y !== '' ? 0 : p.x})).filter((p, i) => E.t[i].x !== '' || E.t[i].y !== '');
function trefferListe(){
  if (!E.t.length) for (let i = 0; i < 3; i++) E.t.push({x:'', xd:'R', y:'', yd:'T'});
  return E.t.map((t, i) => `<div class="tr${t.aus ? ' aus' : ''}">
    <input type="text" inputmode="decimal" data-t="${i}" data-k="x" value="${RW.esc(t.x)}" placeholder="cm" aria-label="Treffer ${i + 1} seitlich">
    <button type="button" data-dir="${i}" data-k="xd">${t.xd === 'L' ? 'links' : 'rechts'}</button>
    <input type="text" inputmode="decimal" data-t="${i}" data-k="y" value="${RW.esc(t.y)}" placeholder="cm" aria-label="Treffer ${i + 1} Höhe">
    <button type="button" data-dir="${i}" data-k="yd">${t.yd === 'T' ? 'tief' : 'hoch'}</button>
    <button type="button" data-aus="${i}" title="Zählt mit / Ausreißer" aria-pressed="${!t.aus}">✓</button></div>`).join('');
}

/* ---------- Ansichten: html() baut die Seite, erg() nur das Ergebnis (Eingabefelder behalten den Fokus) ---------- */
function klickErg(kurz){
  const k = klickCm(), d = z('d'), m = R.mitte(trefferCm());
  if (!k) return '<p class="warn">Es fehlt noch, was ein Klick bewegt.</p>';
  if (!(d > 0)) return '<p class="warn">Es fehlt die Schussentfernung.</p>';
  let soll = (z('soll') || 0) * (E.f.sollDir === 'T' ? -1 : 1), info = '';
  if (kurz) {
    const v0 = z('v0'), visier = z('visier');
    if (!(v0 > 0 && visier >= 0)) return '<p class="warn">Es fehlen V0 und die Höhe der Optik.</p>';
    info = `<p class="m">Auf ${zeig(d, 0)} m muss dein Treffer ${zeig(Math.abs(R.sollKurz({v0, visier, d, soll100:soll})))} cm ${R.sollKurz({v0, visier, d, soll100:soll}) < 0 ? 'unter' : 'über'} dem Ziel sitzen. Das ist gerechnet ohne Luftwiderstand, bestätige es auf 100 m.</p>
      ${v0 < 500 ? '<p class="warn">Bei langsamen Patronen weicht diese Rechnung stärker ab.</p>' : ''}`;
    soll = R.sollKurz({v0, visier, d, soll100:soll});
  }
  if (!m) return info + '<p class="m">Unten die Einschläge eintragen, dann erscheinen die Klicks.</p>';
  const c = R.korrektur({m, soll, d, wertH:k.h, wertS:k.s});
  const karte = (name, n, plus, minus) => `<div>${name}<b>${Math.abs(n)}</b>${n ? `Klick${Math.abs(n) > 1 ? 's' : ''} ${n > 0 ? plus : minus}` : 'nicht drehen'}</div>`;
  return `<div class="erg">${karte('Seitenturm', c.seite, 'rechts →', '← links')}${karte('Höhenturm', c.hoehe, 'hoch ↑', 'tief ↓')}</div>
    <p class="m">Mittelpunkt von ${m.n} ${m.n > 1 ? 'Einschlägen' : 'Einschlag'}: ${zeig(Math.abs(m.x))} cm ${m.x < 0 ? 'links' : 'rechts'}, ${zeig(Math.abs(m.y))} cm ${m.y < 0 ? 'tief' : 'hoch'}.</p>
    ${m.n < 3 ? '<p class="warn">Unter drei Schüssen ist der Mittelpunkt wackelig.</p>' : ''}
    ${m.streu > 5 * d / 50 ? '<p class="warn">Große Streuung: einen Ausrutscher abwählen oder die Serie wiederholen.</p>' : ''}
    ${Math.max(Math.abs(c.seite), Math.abs(c.hoehe)) > 60 ? '<p class="warn">Ungewöhnlich viel Verstellung. Montage, Entfernung und Klickmaß kontrollieren.</p>' : ''}${info}`;
}
const treffer = () => `<h3>Deine Einschläge</h3><p class="m">Je Schuss den Abstand zum Ziel in cm, erst seitlich, dann in der Höhe.</p>
  <button type="button" data-v="foto">${sym('foto')}Einschläge vom Foto lesen</button>${trefferListe()}
  <div class="seg"><button type="button" data-plus>+ Schuss</button><button type="button" data-neu>Alle löschen</button></div>`;
const sollFeld = () => `<h3>Wo soll der Treffer sitzen?</h3><div class="g2">${feld('soll', 'Abstand in cm (0 = im Ziel)', '0')}${seg('sollDir', [['T', 'darunter'], ['H', 'darüber']])}</div>`;
const kurzFelder = () => `<div class="g2">${feld('v0', 'Mündungsgeschwindigkeit V0 (m/s)', 'z. B. 800')}${feld('visier', 'Optik über Lauf (cm)', 'z. B. 4,5')}</div>
  <p class="m">Gemessen von der Mitte der Optik zur Mitte des Laufs.</p><button type="button" data-v="visier">Dieses Maß bestimmen</button>`;

const V = {
  start:{t:'Einschießen', html:() => [
      ['Am Schießstand', [['rechner', sym('treffer') + 'Treffer in Klicks umrechnen', 'Abweichungen eingeben oder Foto lesen'], ['gefuehrt', sym('anleitung') + 'Mit Anleitung', 'Eine komplette Runde, Schritt für Schritt']]],
      ['Vorbereiten', [['scheibe', sym('blatt') + 'Zielscheibe drucken', 'Ein Blatt A4'], ['flugbahn', sym('bahn') + 'Treffpunkt auf Entfernung', 'Tabelle aus Munitionsdaten']]],
      ['Sonderfälle', [['k100', sym('kurz') + 'Nur kurze Bahn da', 'Trotzdem für 100 m einstellen'], ['kimme', sym('visier') + 'Offene Visierung', 'Kimme oder Korn verschieben'], ['einmessen', sym('mass') + 'Klickmaß unbekannt', 'Aus zwei Serien bestimmen']]]]
      .map(([kopf, l]) => `<h3>${kopf}</h3><div class="liste">${l.map(([v, b, u]) => `<button type="button" data-v="${v}"><b>${b}</b><small>${u}</small></button>`).join('')}</div>`).join('')},
  rechner:{t:'Treffer → Klicks', html:() => `<div data-erg></div>${treffer()}${sollFeld()}${distanz()}${klickwert()}`, erg:() => klickErg(false)},
  k100:{t:'Kurze Bahn', html:() => `<div data-erg></div><p class="m">Dein Stand ist kürzer als 100 m? Trag bei der Schussentfernung die tatsächlichen Meter ein.</p>${kurzFelder()}${distanz()}${treffer()}${sollFeld()}${klickwert()}`, erg:() => klickErg(true)},
  gefuehrt:{t:'Mit Anleitung', html:() => {
    const S = [
      ['Bevor es losgeht', '<p>Geschossen wird nur auf einem Stand oder vor sicherem Kugelfang, mit Gehörschutz. Geladen wird erst dort.</p><p>Wackelt an Montage oder Optik etwas, zuerst festziehen.</p>'],
      ['Aufbauen', `<p>Blatt ohne Verkleinern drucken und befestigen. 50 m sind für den Anfang angenehm.</p><button type="button" data-v="scheibe">Zielscheibe öffnen</button>${distanz()}`],
      ['Deine Optik', `<p>Schau auf die Kappen der Türme oder ins Handbuch: Dort steht, was ein Klick bewirkt.</p>${klickwert()}`],
      ['Erste Serie', '<p>Gewehr stabil ablegen und dreimal auf die Mitte des dunklen Quadrats schießen, jedes Mal neu in Anschlag gehen. An den Türmen noch nichts drehen.</p><p>Erst entladen, dann nach vorn gehen.</p>'],
      ['Auswerten', `<div data-erg></div>${treffer()}`],
      ['Nachstellen und prüfen', '<p>Stell die Türme wie angezeigt, auf deren Pfeile achten. Auf ein neues Blatt ein bis drei Schüsse zur Probe.</p><p>Passt es noch nicht, die alten Werte löschen und von vorn auswerten. Wurde näher als 100 m geschossen, später auf 100 m bestätigen.</p><button type="button" data-v="k100">Nur kurze Bahn da</button>']];
    const i = Math.min(schritt, S.length - 1);
    return `<p class="m">Schritt ${i + 1} von ${S.length}</p><h3>${S[i][0]}</h3>${S[i][1]}<div class="seg" style="margin-top:14px">${i ? '<button type="button" data-schritt="-1">‹ Zurück</button>' : ''}${i < S.length - 1 ? '<button type="button" class="haupt" data-schritt="1">Weiter ›</button>' : ''}</div>`;
  }, erg:() => klickErg(false)},
  scheibe:{t:'Zielscheibe', html:() => `<p>Drucke das A4-Blatt ohne Verkleinern (Einstellung 100 %).</p>
    <p class="m">Zur Kontrolle: Das dunkle Quadrat misst 3 cm, jedes Kästchen 1 cm. Die Ecken dienen dem Foto als Passmarken.</p>
    <p><a class="b" href="einschiessen-scheibe.pdf" target="_blank" rel="noopener">PDF anzeigen</a></p>
    <p><a class="b" href="einschiessen-scheibe.pdf" download="einschiess-scheibe.pdf">PDF speichern</a></p>`},
  kimme:{t:'Offene Visierung', html:() => `<h3>Weg 1: Aus zwei Serien</h3><p class="m">Serie schießen, Visier um eine bekannte Menge verstellen, zweite Serie schießen. Nur die Höhe oder nur die Seite auf einmal.</p>
      <div class="g2">${feld('kv', '1. Serie: Mitte (cm)', 'hoch/rechts +', 'text')}${feld('km', 'Verstellt (Umdrehungen oder Klicks)', 'hoch/rechts +', 'text')}
      ${feld('kn', '2. Serie: Mitte (cm)', 'hoch/rechts +', 'text')}${feld('soll', 'Soll-Lage (cm, 0 = Fleck)', '0', 'text')}</div><p class="m">Tief und links mit Minus eintragen.</p><div data-erg></div>
      <h3>Weg 2: Über die Visierlänge</h3><div class="g2">${feld('vl', 'Abstand Kimme–Korn (mm)')}${feld('vd', 'Distanz (m)')}</div>${feld('ex1', 'Treffpunkt soll wandern um (cm)', 'z. B. 8')}<div data-erg2></div>`,
    erg:() => { const w = R.wirkung(z('kv'), z('kn'), z('km')), ziel = z('soll') || 0;
      if (!Number.isFinite(w)) return '<p class="m">Alle drei Werte eintragen.</p>';
      if (Math.abs(w * z('km')) < 1) return '<p class="warn">Der Treffpunkt hat sich kaum bewegt. Mehr verstellen.</p>';
      const rest = (ziel - z('kn')) / w;
      return `<div class="erg"><div>Noch verstellen<b>${zeig(Math.abs(rest), 2)}</b>${rest >= 0 ? 'Richtung hoch/rechts' : 'Richtung tief/links'}</div><div>Wirkung<b>${zeig(Math.abs(w), 1)}</b>cm je Einheit</div></div>${w < 0 ? '<p class="warn">Der Treffpunkt ist entgegen deiner Verstellung gewandert. „Verstellt“ meint die Richtung, in die der Treffpunkt wandern sollte.</p>' : ''}`; },
    erg2:() => { const n = R.visierWeg(z('ex1'), z('vl'), z('vd')); return Number.isFinite(n) && z('vl') > 0 && z('vd') > 0 ? `<p><b>${zeig(Math.abs(n), 2)} mm</b>: Kimme in die gewünschte Richtung schieben, oder das Korn in die Gegenrichtung.</p>` : ''; }},
  einmessen:{t:'Klickmaß bestimmen', html:() => `<p class="m">Du weißt nicht, was ein Klick bewirkt? Schieße eine Serie, drehe deutlich in eine Richtung und schieße noch eine.</p>
      ${seg('ea', [['h', 'Höhenturm'], ['s', 'Seitenturm']])}<div class="g2">${feld('d', 'Distanz (m)')}${feld('en', 'Gedrehte Klicks (hoch/rechts +)', 'z. B. 20', 'text')}
      ${feld('ex1', '1. Serie: Mitte (cm)', 'hoch/rechts +', 'text')}${feld('ex2', '2. Serie: Mitte (cm)', 'hoch/rechts +', 'text')}</div><div data-erg></div>`,
    erg:() => { const cm = R.wirkung(z('ex1'), z('ex2'), z('en')), d = z('d'), w = Math.abs(cm) * 100 / d;
      if (!(w > 0)) return '<p class="m">Alle Werte eintragen.</p>';
      return `<div class="erg"><div>je 100 m<b>${zeig(w, 2)}</b>cm pro Klick</div><div>auf ${zeig(d, 0)} m<b>${zeig(Math.abs(cm), 2)}</b>cm pro Klick</div></div>
        ${Math.abs(z('en')) < 10 || Math.abs(cm * z('en')) < 5 ? '<p class="warn">Wenige Klicks oder wenig Bewegung: ungenau. Mindestens 10 Klicks drehen.</p>' : ''}
        ${cm < 0 ? '<p class="warn">Der Treffpunkt ist in die Gegenrichtung gewandert. Prüfe die Pfeile am Turm.</p>' : ''}
        <button type="button" data-nutzen="${w.toFixed(3)}">Diesen Wert verwenden</button>`; }},
  flugbahn:{t:'Treffpunkt auf Entfernung', html:() => `<p class="m">Schätzung mit Widerstandsmodell G1, Normluft 15 °C auf Meereshöhe. BC (G1) steht bei vielen Herstellern in den Munitionsdaten.</p>
      <div class="g2">${feld('v0', 'V0 (m/s)', 'z. B. 800')}${feld('bc', 'BC (G1)', 'z. B. 0,4')}${feld('visier', 'Optik über Lauf (cm)', 'z. B. 4,5')}${feld('null', 'Eingeschossen auf (m)')}
      ${feld('wind', 'Seitenwind (m/s)', '0')}${feld('gramm', 'Geschossgewicht (g)', 'z. B. 9,7')}</div>${klickwert()}<div data-erg></div>`,
    erg:() => { const x = {v0:z('v0'), bc:z('bc'), visier:z('visier'), nullD:z('null'), wind:z('wind') || 0, gramm:z('gramm') || 0};
      if (!(x.v0 > 200 && x.v0 < 1500 && x.bc > .05 && x.bc < 1.5 && x.visier >= 0 && x.nullD >= 25 && x.nullD <= 500)) return '<p class="m">Es fehlen V0, BC, Optikhöhe oder die Entfernung.</p>';
      const f = R.flugbahn(x), g = R.gee(x), k = klickCm();
      if (!f) return '<p class="warn">So weit fliegt dieses Geschoss in der Schätzung nicht.</p>';
      return `<table><tr><th>m</th><th>hoch/tief cm</th>${k ? '<th>Klicks</th>' : ''}<th>v m/s</th>${x.gramm ? '<th>Joule</th>' : ''}${x.wind ? '<th>Wind cm</th>' : ''}</tr>${f.zeilen.map(r => {
        const n = k ? Math.round(-r.y / R.cmProKlick(k.h, r.d)) || 0 : 0;
        return `<tr><td>${r.d}</td><td>${zeig(r.y)}</td>${k ? `<td>${n ? Math.abs(n) + (n > 0 ? ' ↑' : ' ↓') : '0'}</td>` : ''}<td>${Math.round(r.v)}</td>${x.gramm ? `<td>${Math.round(r.joule)}</td>` : ''}${x.wind ? `<td>${zeig(Math.abs(r.wind))}</td>` : ''}</tr>`; }).join('')}</table>
        ${g ? `<p>Günstigste Einschießentfernung (höchstens 4 cm hoch): <b>${g.gee} m</b>, auf 100 m dann ${zeig(g.auf100)} cm hoch. Bis ${g.bis} m nicht tiefer als 4 cm.</p>` : ''}<p class="m">Auf dem Stand nachprüfen.</p>`; }},
  visier:{t:'Höhe der Optik', html:() => `<p class="m">Von der Seite messen, nichts abbauen.</p>${feld('spalt', 'Luft zwischen Optikrohr und Lauf (cm)', 'z. B. 1,5')}
      ${wahl('rohr', 'Durchmesser des Mittelrohrs', [['25.4', '25,4 mm'], ['30', '30 mm'], ['34', '34 mm']])}${feld('lauf', 'Dicke des Laufs an dieser Stelle (mm)', 'z. B. 20')}<div data-erg></div>
      <button type="button" data-v="visierfoto">${sym('foto')}Stattdessen per Foto messen</button>`,
    erg:() => { const h = z('spalt') + z('rohr') / 20 + z('lauf') / 20;
      return h > 0 ? `<p><b>Optik über Lauf: ${zeig(h)} cm</b></p><button type="button" data-visier="${h.toFixed(1)}">Übernehmen</button>` : '<p class="m">Beide Maße eintragen.</p>'; }},
  foto:{t:'Trefferfoto', html:() => `<p class="m">Die ausgedruckte Scheibe möglichst gerade und hell fotografieren, alle vier Eckquadrate im Bild. Das Foto bleibt auf dem Gerät.</p>
      <label>Foto wählen<input type="file" accept="image/*" data-datei></label><p id="esFotoText" class="m"></p><canvas hidden></canvas><div id="esFotoKn" class="seg"></div>`},
  visierfoto:{t:'Höhe per Foto', html:() => `<p class="m">Waffe genau von der Seite fotografieren. Dann vier Punkte antippen: Zielfernrohr-Rohr oben und unten, Lauf oben und unten.</p>
      ${wahl('rohr', 'Durchmesser des Mittelrohrs', [['25.4', '25,4 mm'], ['30', '30 mm'], ['34', '34 mm']])}<label>Foto wählen<input type="file" accept="image/*" data-datei></label><p id="esFotoText" class="m"></p><canvas hidden></canvas><div id="esFotoKn" class="seg"></div>`}
};

/* ---------- Foto ---------- */
let foto = null;
function fotoLaden(datei){
  const url = URL.createObjectURL(datei), bild = new Image();
  bild.onload = () => {
    URL.revokeObjectURL(url);
    const f = Math.min(1, 1400 / Math.max(bild.width, bild.height)), w = Math.round(bild.width * f), h = Math.round(bild.height * f);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(bild, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, grau = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) grau[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
    foto = {art:ansicht === 'foto' ? 'scheibe' : 'visier', bild:c, grau, w, h, punkte:[], loecher:null};
    if (foto.art === 'scheibe') { const m = F.findeMarken(grau, w, h); if (m) { foto.punkte = m; erkennen(); } }
    fotoZeichnen();
  };
  bild.onerror = () => { URL.revokeObjectURL(url); document.getElementById('esFotoText').textContent = 'Das Bild lässt sich nicht öffnen.'; };
  bild.src = url;
}
function erkennen(){
  const h = F.homographie(F.MARKEN, foto.punkte);
  foto.h = h; foto.zurueck = F.homographie(foto.punkte, F.MARKEN);
  foto.loecher = F.findeLoecher(F.entzerre(foto.grau, foto.w, foto.bild.height, h));
}
function fotoZeichnen(){
  const c = inhalt.querySelector('canvas'), g = c.getContext('2d'); c.hidden = false; c.width = foto.w; c.height = foto.bild.height; g.drawImage(foto.bild, 0, 0);
  const r = foto.w / 60, kreis = ([x, y], farbe) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = r / 3; g.strokeStyle = farbe; g.stroke(); };
  foto.punkte.forEach(p => kreis(p, '#c9a24a'));
  if (foto.loecher) foto.loecher.forEach(l => kreis(F.abbild(foto.h, l), '#ff3b30'));
  const text = document.getElementById('esFotoText'), kn = document.getElementById('esFotoKn');
  if (foto.art === 'visier') {
    const [a, b, d, e] = foto.punkte;
    text.textContent = ['Tippe: Rohr oben', 'Tippe: Rohr unten', 'Tippe: Lauf oben', 'Tippe: Lauf unten'][foto.punkte.length] || '';
    let h = NaN;
    if (e) h = Math.hypot((a[0] + b[0] - d[0] - e[0]) / 2, (a[1] + b[1] - d[1] - e[1]) / 2) / Math.hypot(a[0] - b[0], a[1] - b[1]) * z('rohr') / 10;
    kn.innerHTML = (h > 0 ? `<button type="button" class="haupt" data-visier="${h.toFixed(1)}">${zeig(h)} cm übernehmen</button>` : '') + '<button type="button" data-foto="neu">Punkte neu</button>';
    return;
  }
  text.textContent = !foto.loecher ? `Eckquadrate nicht sicher erkannt. Tippe sie an: ${['oben links', 'oben rechts', 'unten rechts', 'unten links'][foto.punkte.length]}.`
    : `${foto.loecher.length} Treffer erkannt. Tippe auf einen roten Kreis, um ihn zu entfernen, oder auf ein Loch, um es zu ergänzen. Löcher im schwarzen Feld bitte selbst antippen.`;
  kn.innerHTML = (foto.loecher && foto.loecher.length ? '<button type="button" class="haupt" data-foto="ok">Treffer übernehmen</button>' : '') + '<button type="button" data-foto="ecken">Ecken selbst setzen</button>';
}
function fotoTipp(e){
  const c = e.target, b = c.getBoundingClientRect(), p = [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height];
  if (foto.art === 'visier') { if (foto.punkte.length < 4) foto.punkte.push(p); }
  else if (!foto.loecher) { foto.punkte.push(p); if (foto.punkte.length === 4) erkennen(); }
  else {
    const i = foto.loecher.findIndex(l => { const q = F.abbild(foto.h, l); return Math.hypot(q[0] - p[0], q[1] - p[1]) < foto.w / 35; });
    if (i >= 0) foto.loecher.splice(i, 1); else foto.loecher.push(F.abbild(foto.zurueck, p));
  }
  fotoZeichnen();
}

/* ---------- Ablauf ---------- */
let ansicht = 'start', schritt = 0, zurueck = 'rechner';
function rechnen(){
  const v = V[ansicht], a = inhalt.querySelector('[data-erg]'), b = inhalt.querySelector('[data-erg2]');
  if (a && v.erg) a.innerHTML = v.erg();
  if (b && v.erg2) b.innerHTML = v.erg2();
}
function zeige(name = ansicht){
  const oben = name === ansicht ? box.querySelector('.sh').scrollTop : 0;
  if (name === 'foto' || name === 'visier') zurueck = ansicht === 'visier' ? zurueck : ansicht;
  ansicht = name; titel.textContent = V[name].t; inhalt.innerHTML = V[name].html();
  box.querySelector('[data-start]').style.visibility = name === 'start' ? 'hidden' : '';
  rechnen(); box.querySelector('.sh').scrollTop = oben;
}
box.addEventListener('input', e => {
  const x = e.target, d = x.dataset;
  if (d.f && x.tagName === 'INPUT') { E.f[d.f] = x.value; if (d.f === 'd') inhalt.querySelectorAll('[data-set="d"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === x.value)); }
  else if (d.t !== undefined) E.t[d.t][d.k] = x.value;
  else return;
  save(); rechnen();
});
box.addEventListener('change', e => {
  const x = e.target, d = x.dataset;
  if (d.datei !== undefined) { if (x.files[0]) fotoLaden(x.files[0]); return; }
  if (d.c) E.f[d.c] = x.checked; else if (d.f && x.tagName === 'SELECT') E.f[d.f] = x.value; else return;
  save(); if (ansicht === 'visierfoto') { if (foto) fotoZeichnen(); } else zeige();
});
box.addEventListener('click', e => {
  if (e.target === box || e.target.closest('[data-zu]')) return zu();
  if (e.target.tagName === 'CANVAS' && foto) return fotoTipp(e);
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.start !== undefined) return zeige('start');
  if (d.v && !d.set) { if (d.v === 'gefuehrt') schritt = 0; foto = null; return zeige(d.v); }
  if (d.schritt) { schritt += +d.schritt; return zeige(); }
  if (d.set) E.f[d.set] = d.v;
  else if (d.dir !== undefined) { const t = E.t[d.dir]; t[d.k] = d.k === 'xd' ? (t.xd === 'L' ? 'R' : 'L') : (t.yd === 'T' ? 'H' : 'T'); }
  else if (d.aus !== undefined) E.t[d.aus].aus = !E.t[d.aus].aus;
  else if (d.plus !== undefined) E.t.push({x:'', xd:'R', y:'', yd:'T'});
  else if (d.neu !== undefined) E.t = [];
  else if (d.nutzen) { E.f.klick = 'eigen'; E.f.einheit = 'cm'; E.f.eigen = d.nutzen.replace('.', ','); E.f.getrennt = false; save(); return zeige('rechner'); }
  else if (d.visier) { E.f.visier = d.visier.replace('.', ','); save(); foto = null; return zeige(zurueck === 'flugbahn' ? 'flugbahn' : 'k100'); }
  else if (d.foto === 'neu') { foto.punkte = []; return fotoZeichnen(); }
  else if (d.foto === 'ecken') { foto.punkte = []; foto.loecher = null; return fotoZeichnen(); }
  else if (d.foto === 'ok') {
    E.t = foto.loecher.map(F.trefferCm).map(p => ({x:zeig(Math.abs(p.x)), xd:p.x < 0 ? 'L' : 'R', y:zeig(Math.abs(p.y)), yd:p.y < 0 ? 'T' : 'H'}));
    save(); foto = null; return zeige(zurueck === 'foto' ? 'rechner' : zurueck);
  }
  else return;
  save(); zeige();
});

/* ---------- Menü und Rechte ---------- */
const zu = () => { box.hidden = true; };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) zu(); });
document.querySelector('#bPlan').insertAdjacentHTML('afterend', '<button id="bEinschiessen" role="menuitem" hidden>Einschießen <small>Admin</small></button>');
const knopf = document.getElementById('bEinschiessen');
const gate = () => { knopf.hidden = !E.admin; if (!E.admin) zu(); };
knopf.onclick = () => { if (!E.admin) return; RW.showMenu(false); box.hidden = false; zeige('start'); };
async function rolle(){
  if (!sb || !E.user || !navigator.onLine) return;
  const id = E.user, me = await sb.from('mitglieder').select('rolle').eq('user_id', id).maybeSingle();
  if (me.error || E.user !== id) return;      // offline oder Fehler: letzter bekannter Stand
  E.admin = !!me.data && me.data.rolle === 'admin';
  save(); gate();
}
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== E.user)) { E = leer(); E.user = id; save(); gate(); }
  if (id) rolle();
}, 0));
addEventListener('online', rolle);
gate();
})();
