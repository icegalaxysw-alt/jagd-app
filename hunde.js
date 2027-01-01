'use strict';
/* ---------- Hundeausbildung: Schleppen und Fährten legen, nacharbeiten, als Bild verschicken ---------- */
(() => {
// Werte stammen aus den Prüfungsordnungen. null = hier kein Wert hinterlegt.
const VZPO = 'JGHV VZPO, HZP §15', VGPO = 'JGHV VGPO', VSWP = 'JGHV VSwPO/VFsPO, §10a', DTK = 'DTK-Prüfungsordnung';
const FREI = {id:'frei', name:'Training', faecher:[
  {id:'schweiss', name:'Schweißfährte', info:'Freie Übung'},
  {id:'haarschleppe', name:'Haarwildschleppe', info:'Freie Übung'},
  {id:'federschleppe', name:'Federwildschleppe', info:'Freie Übung'}
]};
const RASSEN = [
  {id:'dl', name:'Deutsch Langhaar', hinweis:'Zuordnung zum Deutsch Langhaar ist meine Schlussfolgerung aus den JGHV-Ordnungen; eigene DL-Verbandsprüfungen sind nicht belegt.', pruefungen:[
    {id:'hzp', name:'HZP', quelle:VZPO, faecher:[
      {id:'haarschleppe', name:'Haarwildschleppe', soll:300, info:'ca. 300 m, 2 stumpfwinklige Haken (1. Haken nach ca. 100 m), Abstand mind. 80 m'},
      {id:'federschleppe', name:'Federwildschleppe', soll:200, info:'ca. 200 m, 2 stumpfwinklige Haken, Abstand mind. 80 m'}
    ]},
    {id:'vgp', name:'VGP', quelle:VGPO, faecher:[
      {id:'uebernacht', name:'Schweißfährte Übernacht', soll:400, info:'ca. 400 m, 2 stumpfwinklige Haken, 1/4 l Schweiß, Stehzeit mind. 14 h (Totverbeller/-verweiser: ca. 200 m zusätzlich)'},
      {id:'tag', name:'Schweißfährte Tagfährte', soll:400, info:'ca. 400 m, 2 stumpfwinklige Haken, 1/4 l Schweiß, Stehzeit 2 bis ca. 5 h'},
      {id:'haarschleppe', name:'Haarwildschleppe', soll:300, info:'ca. 300 m, 2 Haken'},
      {id:'federschleppe', name:'Federwildschleppe', soll:200, info:'ca. 200 m'}
    ]},
    {id:'vswp', name:'VSwP / VFsP', quelle:VSWP, faecher:[
      {id:'schweiss20', name:'Schweißfährte 20 h', soll:1000, info:'mind. 1000 m, 3 nahezu rechtwinklige Haken, Stehzeit 20 h'},
      {id:'schweiss40', name:'Schweißfährte 40 h', soll:1000, info:'mind. 1000 m, 3 nahezu rechtwinklige Haken, Stehzeit 40 h'},
      {id:'schuh20', name:'Fährtenschuhfährte 20 h', soll:1000, info:'mind. 1000 m, 3 nahezu rechtwinklige Haken, Stehzeit 20 h'},
      {id:'schuh40', name:'Fährtenschuhfährte 40 h', soll:1000, info:'mind. 1000 m, 3 nahezu rechtwinklige Haken, Stehzeit 40 h'}
    ]},
    FREI
  ]},
  {id:'teckel', name:'Teckel', hinweis:'', pruefungen:[
    {id:'schwhk', name:'SchwhK / SchwhKF', quelle:DTK + ' (Ausgabe 2020)', faecher:[
      {id:'schweiss', name:'Schweißfährte', soll:1000, info:'1000–1200 m, 3 Haken mit Wundbetten, über Nacht, höchstens 1/4 l Schweiß'},
      {id:'schuh', name:'Fährtenschuhfährte', soll:1000, info:'1000–1200 m, 3 Haken mit Wundbetten, über Nacht'}
    ]},
    {id:'vp', name:'Vp / VpoSp', quelle:DTK + ' (Ausgabe 2020)', faecher:[
      {id:'schweiss', name:'Schweißfährte', soll:600, info:'mind. 600 m, 2 Haken'}
    ]},
    {id:'bhps1', name:'BHPS 1', quelle:DTK + ' (Ausgabe 2020)', faecher:[
      {id:'faehrte', name:'Fährte', soll:300, info:'300 m, 2 Haken'}
    ]},
    {id:'kschl', name:'KSchlH', quelle:DTK + ' (Ausgabe 2020)', faecher:[
      {id:'kaninschleppe', name:'Kaninchenschleppe', soll:250, info:'mind. 250 m vom Anschuss, möglichst durch einen Bestand'}
    ]},
    FREI
  ]}
];

const HKEY = 'revierfaehrten.v1', LAUF = 'revierfaehrten.lauf';
const lies = (k, leer) => { try { return JSON.parse(localStorage.getItem(k)) || leer; } catch(e) { return leer; } };
// revier: Fährten anderer Mitglieder, ergebnisse: deren Nacharbeit an meinen Fährten (beides nur Kopie der letzten Abfrage)
let D = Object.assign({liste:{}, queue:{}, revier:[], ergebnisse:[], wahl:{rasse:'dl', pruefung:'hzp', fach:'haarschleppe'}}, lies(HKEY, {}));
let lauf = lies(LAUF, null);      // laufende Aufzeichnung: {art:'legen'|'nach', f, weg, marken}
const merken = () => { try { localStorage.setItem(HKEY, JSON.stringify(D)); return true; } catch(e) { toast('Nicht speicherbar, Speicher voll.'); return false; } };
const laufMerken = () => { try { lauf ? localStorage.setItem(LAUF, JSON.stringify(lauf)) : localStorage.removeItem(LAUF); } catch(e) {} };

/* ---------- Rechnen ---------- */
const meter = weg => weg.reduce((s, p, i) => i ? s + map.distance(weg[i - 1], p) : 0, 0);
const uhr = t => new Date(t).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
const tag = t => new Date(t).toLocaleDateString('de-DE', {day:'2-digit', month:'2-digit', year:'numeric'});
const dauer = ms => { const m = Math.max(0, Math.round(ms / 60e3)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; };
const stehzeit = f => (f.nach ? f.nach.ts : Date.now()) - f.ende;
const rasseVon = id => RASSEN.find(r => r.id === id) || RASSEN[0];

/* ---------- Linien auf der Karte ---------- */
const lage = L.layerGroup().addTo(map);
RW.ownLayers.push(lage);
const ROT = '#d7261e', BLAU = '#1565d8';
const punkt = (ll, farbe, text) => L.circleMarker(ll, {radius:7, color:'#fff', weight:2, fillColor:farbe, fillOpacity:1, pmIgnore:true})
  .bindTooltip(text, {permanent:true, direction:'right', className:'htip'});
const leeren = () => { lage.clearLayers(); $('#hAus').hidden = true; };
$('#hAus').onclick = leeren;
function zeichnen(f){
  leeren();
  $('#hAus').hidden = !!lauf || !f.weg.length;
  if (f.weg.length) {
    L.polyline(f.weg, {color:ROT, weight:5, pmIgnore:true}).addTo(lage);
    punkt(f.weg[0], ROT, 'Anschuss').addTo(lage);
    if (f.ende) punkt(f.weg[f.weg.length - 1], '#111', 'Stück').addTo(lage);
    for (const m of f.marken) punkt([m.lat, m.lng], m.art === 'haken' ? '#c9a24a' : '#7a3b12', m.art === 'haken' ? 'Haken' : 'Wundbett').addTo(lage);
  }
  if (f.nach && f.nach.weg.length) L.polyline(f.nach.weg, {color:BLAU, weight:4, dashArray:'8 8', pmIgnore:true}).addTo(lage);
}

/* ---------- Aufzeichnen ---------- */
const leiste = $('#hLeiste');
let watch = null, sperre = null, genau = null;
async function wachHalten(){
  try { if (lauf && navigator.wakeLock && document.visibilityState === 'visible') sperre = await navigator.wakeLock.request('screen'); } catch(e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wachHalten(); });
function anzeige(){
  if (!lauf) return;
  const f = lauf.f, weg = lauf.weg;
  $('#hMeter').textContent = Math.round(meter(weg)) + ' m';
  $('#hInfo').textContent = (lauf.art === 'legen' ? 'Fährte legen' : 'Nacharbeiten') + (f.soll && lauf.art === 'legen' ? ` · Soll ${f.soll} m` : lauf.art === 'nach' ? ` · gelegt ${Math.round(meter(f.weg))} m` : '');
  $('#hGps').textContent = genau == null ? 'Warte auf GPS…' : genau > 25 ? `GPS zu ungenau (±${Math.round(genau)} m), Punkte werden nicht gezählt` : `GPS ±${Math.round(genau)} m`;
  $('#hHaken').hidden = $('#hBett').hidden = lauf.art !== 'legen';
  $('#hHaken').disabled = $('#hBett').disabled = !weg.length;
  const n = art => lauf.marken.filter(m => m.art === art).length;
  $('#hHaken').textContent = 'Haken' + (n('haken') ? ' · ' + n('haken') : '');
  $('#hBett').textContent = 'Wundbett' + (n('wundbett') ? ' · ' + n('wundbett') : '');
}
const bild = () => zeichnen(lauf.art === 'legen' ? {...lauf.f, weg:lauf.weg, marken:lauf.marken, ende:0} : {...lauf.f, nach:{weg:lauf.weg}});
function position(pos){
  if (!lauf) return;
  const c = pos.coords, p = [+c.latitude.toFixed(6), +c.longitude.toFixed(6)], t = Date.now();
  genau = c.accuracy;
  const alt = lauf.weg[lauf.weg.length - 1];
  // Zittern im Stand und Ausreißer nicht mitzählen (höchstens 10 m/s)
  if (c.accuracy <= 25 && (!alt || (map.distance(alt, p) >= 4 && map.distance(alt, p) / Math.max(1, (t - lauf.zuletzt) / 1000) <= 10))) {
    lauf.weg.push(p); lauf.zuletzt = t; laufMerken(); bild();
    map.setView(p, Math.max(map.getZoom(), 17), {animate:false});
    if (lauf.weg.length === 1 && lauf.art === 'legen') wetterAn(p).then(w => { if (lauf && lauf.art === 'legen') { lauf.f.wetter = w; laufMerken(); } });
  }
  anzeige();
}
function starten(){
  RW.prepare(); $('#hunde').hidden = true; genau = null;
  document.body.classList.add('spur'); leiste.hidden = false; bild(); anzeige(); wachHalten();
  watch = navigator.geolocation.watchPosition(position, e => {
    $('#hGps').textContent = e.code === 1 ? 'Kein Standortzugriff. Bitte in den Einstellungen erlauben.' : 'GPS nicht verfügbar, warte…';
  }, {enableHighAccuracy:true, maximumAge:0, timeout:30000});
}
function beenden(){
  if (watch != null) navigator.geolocation.clearWatch(watch);
  watch = null; if (sperre) sperre.release().catch(() => {}); sperre = null;
  lauf = null; laufMerken(); leiste.hidden = true; document.body.classList.remove('spur');
}
function ablegen(f){
  f.upd = Math.max(Date.now(), (f.upd || 0) + 1);
  D.liste[f.id] = f; D.queue[f.id] = 1;
  const ok = merken(); abgleich(); return ok;
}
const marke = art => {
  if (!lauf || !lauf.weg.length) return;
  const p = lauf.weg[lauf.weg.length - 1];
  lauf.marken.push({art, lat:p[0], lng:p[1]}); laufMerken(); bild(); anzeige(); toast((art === 'haken' ? 'Haken' : 'Wundbett') + ' gesetzt.');
};
$('#hHaken').onclick = () => marke('haken');
$('#hBett').onclick = () => marke('wundbett');
$('#hStopp').onclick = () => {
  if (!lauf) return;
  if (lauf.weg.length < 2) return toast('Noch keine Strecke aufgezeichnet. Ein Stück gehen oder „Verwerfen“.', 4000);
  const f = lauf.f, art = lauf.art;
  if (art === 'legen') { f.weg = lauf.weg; f.marken = lauf.marken; f.ende = Date.now(); }
  else f.nach = {ts:lauf.ts, ende:Date.now(), weg:lauf.weg, wetter:lauf.wetter || null};
  if (!ablegen(f)) return;      // Speicher voll: Aufzeichnung nicht wegwerfen
  beenden(); zeichnen(f); map.fitBounds(L.latLngBounds(f.weg.concat(f.nach ? f.nach.weg : [])), {padding:[40, 40], maxZoom:18});
  liste(); $('#hunde').hidden = false; toast('Fährte gespeichert.');
};
armButton($('#hWeg'), 'Wirklich verwerfen?', () => { beenden(); leeren(); });
function legen(){
  if (!navigator.geolocation) return toast('Dieses Gerät liefert keinen Standort.');
  const {r, p, f} = gewaehlt();
  lauf = {art:'legen', weg:[], marken:[], zuletzt:0, f:{id:newId(), rasse:r.id, pruefung:p.name, fach:f.name, soll:f.soll || null, ts:Date.now(), weg:[], marken:[]}};
  laufMerken(); starten();
}
function nacharbeiten(f){
  if (!navigator.geolocation) return toast('Dieses Gerät liefert keinen Standort.');
  lauf = {art:'nach', f, weg:[], marken:[], zuletzt:0, ts:Date.now()};
  laufMerken(); starten(); map.setView(f.weg[0], 17);
  wetterAn(f.weg[0]).then(w => { if (lauf && lauf.art === 'nach') { lauf.wetter = w; laufMerken(); } });
}

// Fremde Fährte: Das Original bleibt unberührt, gespeichert wird erst beim Stopp eine eigene Kopie mit dem Ergebnis
const meineKopie = r => Object.values(D.liste).find(f => !f.deleted && f.von && f.von.user === r.user && f.von.id === r.id);
const fremdeNacharbeiten = r => nacharbeiten({...r.f, id:newId(), von:{user:r.user, id:r.id, name:r.name}});

/* ---------- Auswahl und Liste ---------- */
function gewaehlt(){
  const r = rasseVon(D.wahl.rasse);
  const p = r.pruefungen.find(x => x.id === D.wahl.pruefung) || r.pruefungen[0];
  const f = p.faecher.find(x => x.id === D.wahl.fach) || p.faecher[0];
  return {r, p, f};
}
function chips(box, eintraege, aktiv, key){
  box.textContent = '';
  for (const e of eintraege) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = e.name;
    b.className = e === aktiv ? 'on' : ''; b.setAttribute('aria-pressed', e === aktiv);
    b.onclick = () => { D.wahl[key] = e.id; merken(); auswahl(); };
    box.append(b);
  }
}
function auswahl(){
  const {r, p, f} = gewaehlt();
  chips($('#hRasse'), RASSEN, r, 'rasse'); chips($('#hPruef'), r.pruefungen, p, 'pruefung'); chips($('#hFach'), p.faecher, f, 'fach');
  $('#hVorgabe').textContent = f.info + (p.quelle ? ` (Quelle: ${p.quelle})` : '') + (r.hinweis && p.quelle ? ' ' + r.hinweis : '');
  if (RW.hundeNeu) RW.hundeNeu();
}
function aufKarte(f){
  zeichnen(f); $('#hunde').hidden = true;
  map.fitBounds(L.latLngBounds(f.weg.concat(f.nach ? f.nach.weg : [])), {padding:[40, 40], maxZoom:18});
}
function liste(){
  const box = $('#hListe'); box.textContent = '';
  const alle = Object.values(D.liste).filter(f => !f.deleted && f.kind !== 'uebung').sort((a, b) => b.ts - a.ts);
  if (!alle.length) box.innerHTML = '<p class="kmeta">Noch keine Fährte gespeichert.</p>';
  for (const f of alle) {
    const el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${RW.esc(f.fach)} · ${RW.esc(rasseVon(f.rasse).name)}</b>${RW.esc(f.pruefung)} · ${tag(f.ts)} ${uhr(f.ts)} · ${Math.round(meter(f.weg))} m<br>`
      + (f.von ? `gelegt von ${RW.esc(f.von.name)} · ` : '') + (f.nach ? `nachgearbeitet nach ${dauer(stehzeit(f))}` : `steht seit ${dauer(stehzeit(f))}`) + '<div class="acts"></div></div>';
    const acts = el.querySelector('.acts');
    const knopf = (text, tun) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (tun) b.onclick = tun; acts.append(b); return b; };
    if (f.nach) armButton(knopf('Neu nacharbeiten'), 'Zweite Linie ersetzen?', () => nacharbeiten(f));
    else knopf('Nacharbeiten', () => nacharbeiten(f));
    knopf('Karte', () => aufKarte(f));
    knopf('Teilen', e => teilen(f, e.currentTarget));
    armButton(knopf('Löschen'), 'Wirklich löschen?', () => {
      ablegen({id:f.id, ts:f.ts, upd:f.upd, deleted:true, weg:[], marken:[]}); leeren(); liste();
    });
    // So haben andere Mitglieder diese Fährte gearbeitet
    if (!f.von) for (const e of D.ergebnisse.filter(x => x.id === f.id)) {
      const g = {...f, nach:e.nach}, z = document.createElement('div'); z.className = 'kmeta';
      z.textContent = `${e.name}: ${tag(e.nach.ts)} ${uhr(e.nach.ts)}, nach ${dauer(stehzeit(g))}, ${Math.round(meter(e.nach.weg))} m`;
      const za = document.createElement('div'); za.className = 'acts';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Karte'; b.setAttribute('aria-label', `Nacharbeit von ${e.name} auf der Karte`);
      b.onclick = () => aufKarte(g); za.append(b); z.append(za); el.querySelector('.i').append(z);
    }
    box.append(el);
  }
  revierListe();
  const n = Object.keys(D.queue).length;
  $('#hStand').textContent = n ? `${n} Änderung(en) nur auf diesem Gerät, noch nicht in der Cloud.` : '';
}
function revierListe(){
  const box = $('#hRevier'); box.textContent = '';
  if (!D.revier.length) box.innerHTML = '<p class="kmeta">Noch keine Fährte von anderen Mitgliedern.</p>';
  for (const r of [...D.revier].sort((a, b) => b.f.ts - a.f.ts)) {
    const f = r.f, fertig = meineKopie(r), el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${RW.esc(f.fach)} · ${RW.esc(rasseVon(f.rasse).name)}</b>gelegt von ${RW.esc(r.name)} · ${RW.esc(f.pruefung)} · ${tag(f.ts)} ${uhr(f.ts)} · ${Math.round(meter(f.weg))} m<br>`
      + (fertig ? 'von dir nachgearbeitet, siehe „Gespeicherte Fährten“' : `steht seit ${dauer(stehzeit(f))}`) + '<div class="acts"></div></div>';
    const knopf = (text, tun) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = tun; el.querySelector('.acts').append(b); };
    if (!fertig) knopf('Nacharbeiten', () => fremdeNacharbeiten(r));
    knopf('Karte', () => aufKarte(f));
    box.append(el);
  }
}
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bHunde" role="menuitem">Hundeausbildung <small>Fährten und Übungen</small></button>');
$('#bHunde').onclick = () => {
  RW.showMenu(false);
  if (lauf) return toast('Es läuft bereits eine Aufzeichnung.');
  auswahl(); liste(); $('#hVorschau').hidden = true; $('#hunde').hidden = false; abgleich();
};
$('#hLegen').onclick = legen;

/* ---------- Bild zum Verschicken ---------- */
const kachel = (z, x, y) => new Promise(ok => {
  const i = new Image(); i.crossOrigin = 'anonymous';
  i.onload = () => ok(i); i.onerror = () => ok(null);
  setTimeout(() => ok(null), 8000);
  i.src = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
});
async function karteMalen(g, f, x0, y0, b, h){
  const alle = f.weg.concat(f.nach ? f.nach.weg : []), grenzen = L.latLngBounds(alle);
  let z = 19;
  const px = (ll, z) => map.project(ll, z);
  while (z > 10 && (px(grenzen.getSouthEast(), z).x - px(grenzen.getNorthWest(), z).x > b - 200
    || px(grenzen.getSouthEast(), z).y - px(grenzen.getNorthWest(), z).y > h - 160)) z--;
  const m = px(grenzen.getCenter(), z), ox = m.x - b / 2, oy = m.y - h / 2;
  g.save(); g.beginPath(); g.rect(x0, y0, b, h); g.clip();
  g.fillStyle = '#eee'; g.fillRect(x0, y0, b, h);
  const laden = [];
  for (let x = Math.floor(ox / 256); x * 256 < ox + b; x++)
    for (let y = Math.floor(oy / 256); y * 256 < oy + h; y++)
      laden.push(kachel(z, x, y).then(i => { if (i) g.drawImage(i, x0 + x * 256 - ox, y0 + y * 256 - oy, 256, 256); return !!i; }));
  const fehlt = (await Promise.all(laden)).includes(false);
  const xy = ll => { const q = px(ll, z); return [x0 + q.x - ox, y0 + q.y - oy]; };
  const linie = (weg, farbe, strich) => {
    g.beginPath(); weg.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...xy(p)));
    g.lineJoin = 'round'; g.lineCap = 'round'; g.setLineDash([]);
    if (!strich) { g.strokeStyle = '#fff'; g.lineWidth = 13; g.stroke(); }
    g.setLineDash(strich || []); g.strokeStyle = farbe; g.lineWidth = strich ? 6 : 8; g.stroke(); g.setLineDash([]);
  };
  linie(f.weg, ROT);
  if (f.nach) linie(f.nach.weg, BLAU, [14, 14]);
  const marke = (ll, farbe, text) => {
    const [x, y] = xy(ll);
    g.beginPath(); g.arc(x, y, 11, 0, 7); g.fillStyle = farbe; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    g.font = '700 24px sans-serif'; g.lineWidth = 5; g.strokeText(text, x + 17, y + 8); g.fillStyle = '#111'; g.fillText(text, x + 17, y + 8);
  };
  marke(f.weg[0], ROT, 'Anschuss');
  for (const k of f.marken) marke([k.lat, k.lng], k.art === 'haken' ? '#c9a24a' : '#7a3b12', k.art === 'haken' ? 'Haken' : 'Wundbett');
  marke(f.weg[f.weg.length - 1], '#111', 'Stück');
  g.restore();
  return fehlt;
}
async function bildMachen(f){
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1080, 1350);
  const text = (t, x, y, groesse, fett, farbe = '#111') => { g.font = `${fett ? 700 : 400} ${groesse}px sans-serif`; g.fillStyle = farbe; g.fillText(t, x, y, 1080 - x - 40); };
  text(`${f.fach} · ${rasseVon(f.rasse).name}`, 40, 72, 48, true);
  text(`${f.pruefung} · ${tag(f.ts)}`, 40, 118, 30, false, '#555');
  const fehlt = await karteMalen(g, f, 40, 145, 1000, 850);
  g.textAlign = 'right';
  g.font = '18px sans-serif'; const q = '© OpenStreetMap-Mitwirkende';
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(1040 - g.measureText(q).width - 12, 969, g.measureText(q).width + 12, 26);
  g.fillStyle = '#333'; g.fillText(q, 1034, 988); g.textAlign = 'left';
  // Legende
  const strich = (x, farbe, muster) => { g.setLineDash(muster); g.strokeStyle = farbe; g.lineWidth = 8; g.beginPath(); g.moveTo(x, 1034); g.lineTo(x + 70, 1034); g.stroke(); g.setLineDash([]); };
  strich(40, ROT, []); text('gelegt', 122, 1043, 28);
  if (f.nach) { strich(260, BLAU, [14, 10]); text('gearbeitet', 342, 1043, 28); }
  let y = 1102;
  const zeile = (k, v) => { text(k, 40, y, 30, false, '#555'); text(v, 330, y, 30, true); y += 48; };
  zeile('Gelegt', `${Math.round(meter(f.weg))} m · ${uhr(f.ts)}–${uhr(f.ende)} Uhr`);
  if (f.nach) zeile('Gearbeitet', `${Math.round(meter(f.nach.weg))} m · ${tag(f.nach.ts) === tag(f.ts) ? '' : tag(f.nach.ts) + ' '}${uhr(f.nach.ts)}–${uhr(f.nach.ende)} Uhr`);
  zeile(f.nach ? 'Stehzeit' : 'Steht seit', dauer(stehzeit(f)));
  const n = art => f.marken.filter(m => m.art === art).length;
  zeile('Haken / Wundbett', `${n('haken')} / ${n('wundbett')}`);
  zeile('Wetter beim Legen', wetterText(f.wetter) || 'nicht verfügbar');
  if (f.nach && f.nach.wetter) zeile('Beim Arbeiten', wetterText(f.nach.wetter));
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  return {datei:new File([blob], `faehrte-${new Date(f.ts).toISOString().slice(0, 10)}.png`, {type:'image/png'}), fehlt};
}
const kannTeilen = d => !!(navigator.canShare && navigator.canShare({files:[d]}));
function speichern(d){ const a = document.createElement('a'); a.href = URL.createObjectURL(d); a.download = d.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
let vorschau = null;
async function senden(d){
  if (!kannTeilen(d)) return speichern(d);
  try { await navigator.share({files:[d]}); }
  catch(e) { if (e.name === 'NotAllowedError') toast('Tippe auf „Bild senden“.'); else if (e.name !== 'AbortError') speichern(d); }
}
async function teilen(f, knopf){
  if (!f.ende) return;
  knopf.disabled = true; knopf.textContent = 'Bild wird erstellt…';
  try {
    const {datei, fehlt} = await bildMachen(f);
    if (fehlt) toast('Karte unvollständig (offline?). Wege und Werte sind im Bild.', 4000);
    if (vorschau) URL.revokeObjectURL(vorschau.url);
    vorschau = {datei, url:URL.createObjectURL(datei)};
    $('#hBild').src = vorschau.url; $('#hVorschau').hidden = false;
    $('#hSenden').textContent = kannTeilen(datei) ? 'Bild senden' : 'Bild speichern';
    $('#hVorschau').scrollIntoView({block:'start'});
    await senden(datei);
  } catch(e) { console.warn('Bild', e); toast('Bild konnte nicht erstellt werden.'); }
  knopf.disabled = false; knopf.textContent = 'Teilen';
}
$('#hSenden').onclick = () => { if (vorschau) senden(vorschau.datei); };

/* ---------- Cloud-Abgleich: Tabelle nur eigene Zeilen (RLS), Fährten des Reviers nur lesend über faehrten_im_revier() ---------- */
async function revierHolen(){
  const {data, error} = await sb.rpc('faehrten_im_revier');
  if (error) throw error;
  const gut = data.filter(r => r.art === 'ergebnis' ? r.data.nach.weg.length : r.data.weg.length);
  D.revier = gut.filter(r => r.art === 'faehrte').map(r => ({user:r.user_id, id:r.id, name:r.name, f:r.data}));
  D.ergebnisse = gut.filter(r => r.art === 'ergebnis').map(r => ({id:r.data.von.id, name:r.name, nach:r.data.nach}));
  merken();
}
let laeuft = false, nochmal = false;
async function abgleich(){
  if (!sb || !session || !navigator.onLine) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  try {
    const {data, error} = await sb.from('faehrten').select('id,data,updated_at,deleted');
    if (error) throw error;
    for (const r of data) {
      const x = D.liste[r.id], t = Date.parse(r.updated_at);
      if (x && x.upd >= t) continue;
      D.liste[r.id] = {...r.data, id:r.id, upd:t, deleted:r.deleted}; delete D.queue[r.id];
    }
    const hoch = Object.keys(D.queue).map(id => D.liste[id]).filter(Boolean).map(f => ({id:f.id, data:f, updated_at:new Date(f.upd).toISOString(), deleted:!!f.deleted}));
    if (hoch.length) {
      const {error:e2} = await sb.from('faehrten').upsert(hoch, {onConflict:'user_id,id'});
      if (e2) throw e2;
      for (const h of hoch) if (D.liste[h.id] && D.liste[h.id].upd === h.data.upd) delete D.queue[h.id];
    }
    merken();
  } catch(e) { console.warn('Fährten-Abgleich', e); }
  try { await revierHolen(); } catch(e) { console.warn('Fährten im Revier', e); }   // offline bleibt die letzte Kopie
  laeuft = false;
  if (!$('#hunde').hidden) { liste(); if (RW.hundeNeu) RW.hundeNeu(); }
  if (nochmal) { nochmal = false; abgleich(); }
}
addEventListener('online', abgleich);
if (sb) sb.auth.onAuthStateChange((ev, s) => { if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN')) setTimeout(abgleich, 500); });
RW.hunde = {D, ablegen, merken};
RW.faehrtenOffen = () => Object.keys(D.queue).length + (lauf ? 1 : 0);

// Nach einem Neuladen mitten in der Fährte weiter aufzeichnen
if (lauf) starten();
})();
