/* Modul „Wildkamera“ (nur Admin): Kamera-Standorte auf der Karte setzen/verschieben/löschen und die per Mail
   eingegangenen Fotos (Tabelle kamera_fotos) einem Standort zuordnen, dazu Ampel und Aussicht je Wildart (ohne Wetter,
   siehe PLAN-Wildkamera.md). Local-first wie die anderen Module, aber ohne updated_at-Spalten in den Tabellen:
   Änderungen laufen als Warteschlange (wie bei Kirrmeldungen), nach dem Abschicken gewinnt der volle Neu-Abruf. */
(() => {
'use strict';
/* ---------- Ampel: Rechenlogik (ohne Karte und Datenbank, Test: node wildkamera-test.js) ----------
   Grobe Einschätzung aus den Besuchen der letzten 14 Tage. Ein „Tag“ geht von Mittag bis Mittag, damit eine Nacht
   zusammenbleibt. Schwarzwild zieht schnell weiter: Dort zählt nur, wie lange der letzte Besuch her ist. */
const TAG = 864e5, STD = 36e5;
const FENSTER = 14;               // Tage, die in die Auswertung eingehen
const WARTEN = 4;                 // so viele Tage läuft eine Kamera, bis es für alle Wildarten eine Einschätzung gibt
const BESUCH_PAUSE = 30 * 6e4;    // Fotos mit höchstens 30 min Abstand sind derselbe Besuch
const HALBWERT = 3;               // Tage, nach denen ein Besuch nur noch halb zählt (nicht Schwarzwild)
const KEIN_WILD = ['mensch', 'fahrzeug', 'fehlauslöser'];
const REIHE = ['Schwarzwild', 'Rotwild', 'Damwild', 'Reh'];
const RANG = {gruen:3, gelb:2, rot:1, grau:0};
const ortFmt = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin', hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'});
function ort(ms){
  const p = {}; for (const x of ortFmt.formatToParts(ms)) p[x.type] = x.value;
  return {tag:Date.UTC(p.year, p.month - 1, p.day) / TAG, h:+p.hour, datum:`${p.day}.${p.month}.`, zeit:`${p.hour}:${p.minute}`};
}
const jagdtag = ms => { const o = ort(ms); return o.h < 12 ? o.tag - 1 : o.tag; };
function zuletztText(ms, jetzt){
  const o = ort(ms), d = ort(jetzt).tag - o.tag;
  return `${['heute', 'gestern', 'vorgestern'][d] || 'am ' + o.datum} ${o.zeit} Uhr`;
}
// Häufigstes Drei-Stunden-Fenster; erst ab 3 Besuchen und nur, wenn mindestens die Hälfte hineinfällt
function uhrzeit(besuche){
  if (besuche.length < 3) return null;
  const h = besuche.map(b => ort(b.von).h);
  let best = 0, start = 0;
  for (let s = 0; s < 24; s++) {
    const n = h.filter(x => (x - s + 24) % 24 < 3).length;
    if (n > best && h.includes(s)) { best = n; start = s; }
  }
  return best * 2 >= h.length && best > 1 ? `${start}–${(start + 3) % 24} Uhr` : 'wechselt';
}
function auswerten(fotos, jetzt){
  const wahr = x => x === true || x === 'true';
  const echt = fotos.filter(f => !wahr(f.testfoto) && !wahr(f.zeit_pruefen))
    .map(f => ({t:Date.parse(f.aufnahme_zeit), w:String(f.wildart || '').trim()}))
    .filter(f => f.t <= jetzt + STD).sort((a, b) => a.t - b.t);
  const r = {farbe:'grau', erstes:null, letztes:null, fertig:false, tageGesamt:0, unklar:0, arten:[]};
  if (!echt.length) return r;
  r.erstes = echt[0].t; r.letztes = echt[echt.length - 1].t;
  r.fertig = jetzt - r.erstes >= WARTEN * TAG;
  const heute = jagdtag(jetzt), arten = new Map();
  // Der laufende Tag zählt erst mit, wenn schon Wild da war oder die Nacht vorbei ist (ab 6 Uhr).
  const h = ort(jetzt).h, vorbei = h >= 6 && h < 12;
  const wild = echt.filter(f => f.w && f.w.toLowerCase() !== 'unbekannt' && !KEIN_WILD.includes(f.w.toLowerCase()));
  const ende = vorbei || wild.some(f => jagdtag(f.t) >= heute) ? heute : heute - 1;
  const anfang = Math.max(jagdtag(r.erstes), ende - FENSTER + 1);
  r.tageGesamt = Math.max(1, ende - anfang + 1);
  r.unklar = echt.filter(f => jagdtag(f.t) >= anfang && (!f.w || f.w.toLowerCase() === 'unbekannt')).length;
  for (const f of wild) {
    if (!arten.has(f.w)) arten.set(f.w, []);
    const l = arten.get(f.w), b = l[l.length - 1];
    if (b && f.t - b.bis <= BESUCH_PAUSE) b.bis = f.t; else l.push({von:f.t, bis:f.t});
  }
  for (const [wildart, alle] of arten) {
    const besuche = alle.filter(b => jagdtag(b.von) >= anfang); if (!besuche.length) continue;
    const da = new Set(besuche.map(b => jagdtag(b.von))), zuletzt = besuche[besuche.length - 1].bis;
    let farbe;
    if (wildart === 'Schwarzwild') { const std = (jetzt - zuletzt) / STD; farbe = std <= 36 ? 'gruen' : std <= 72 ? 'gelb' : 'rot'; }
    else if (!r.fertig) farbe = 'grau';
    else {
      let summe = 0, treffer = 0;
      for (let t = anfang; t <= ende; t++) { const g = 0.5 ** ((ende - t) / HALBWERT); summe += g; if (da.has(t)) treffer += g; }
      const anteil = treffer / summe; farbe = anteil >= 0.5 ? 'gruen' : anteil >= 0.2 ? 'gelb' : 'rot';
    }
    r.arten.push({wildart, farbe, besuche, tage:da.size, zuletzt, uhrzeit:uhrzeit(besuche)});
  }
  const reihe = a => { const i = REIHE.indexOf(a.wildart); return i < 0 ? 9 : i; };
  r.arten.sort((a, b) => RANG[b.farbe] - RANG[a.farbe] || reihe(a) - reihe(b) || b.zuletzt - a.zuletzt);
  if (r.arten.length) r.farbe = r.arten[0].farbe;
  return r;
}
if (typeof window === 'undefined') { module.exports = {auswerten, jagdtag, zuletztText}; return; }

const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

/* ---------- Speicher ---------- */
const LS = 'wildkamera.v1';
const EMPTY = () => ({user:null, admin:false, kamera_standorte:[], kamera_fotos:[], queue:[]});
let WK = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) WK = Object.assign(WK, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(WK)); } catch(e) { toast('Speicher voll – nicht gesichert.', 5000); } };

// Schlanke Fotodaten der letzten Tage nur für die Ampel (die Fotoliste hat höchstens 300). Eigener Speicherplatz:
// Ist er voll, fehlt offline nur ein Teil der Auswertung, die Warteschlange bleibt sicher.
const LSA = 'wildkamera.ampel.v1';
let ampelFotos = [];
try { const a = JSON.parse(localStorage.getItem(LSA)); if (Array.isArray(a)) ampelFotos = a; } catch(e) {}
function setAmpelFotos(l){
  ampelFotos = l;
  try { if (l.length) localStorage.setItem(LSA, JSON.stringify(l)); else localStorage.removeItem(LSA); }
  catch(e) { try { localStorage.removeItem(LSA); } catch(e2) {} }
}

const liveStandorte = () => WK.kamera_standorte.filter(s => !s.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
const standort = id => WK.kamera_standorte.find(s => s.id === id);
const fmtZeit = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('de-DE') + ' ' + d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}); };

function wkChange(table, id, values, insert){
  // Standorte/Fotos liegen lokal schon als Platzhalter vor (Marker beim Antippen, Fotos vom Abgleich):
  // vorhandenen Eintrag aktualisieren statt doppelt anzulegen.
  const vorhanden = WK[table].find(r => r.id === id);
  if (vorhanden) Object.assign(vorhanden, values); else WK[table].push({deleted:false, ...values});
  WK.queue.push({table, id, insert:!!insert, values});
  save(); queueSync(700);
}

/* ---------- Kameraname → Standort ---------- */
// Der Bildstreifen liefert den Namen ohne Umlaute und mit Kürzel: „MULLERSACKE AA“ = Standort „Müllersacke“.
const ohneKuerzel = n => String(n || '').trim().replace(/(^|\s+)AA$/i, '');
const kameraKey = n => ohneKuerzel(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fotoKey = f => f.testfoto === 'true' ? '' : kameraKey(f.kamera);
const zugeordnet = f => { const s = f.kamera_standort_id && standort(f.kamera_standort_id); return !!s && !s.deleted; };
const gleichesRevier = (s, f) => !s.revier || !f.revier || s.revier === f.revier;
// Zuerst zählt der Name des Standorts, sonst die neueste vorhandene Zuordnung derselben Kamera (z. B. nach Umbenennen).
function standortFuer(f){
  const key = fotoKey(f); if (!key) return null;
  const s = liveStandorte().find(x => !x._neu && gleichesRevier(x, f) && kameraKey(x.name) === key);
  if (s) return s.id;
  const v = WK.kamera_fotos.filter(x => fotoKey(x) === key && x.revier === f.revier && zugeordnet(x))
    .sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''))[0];
  return v ? v.kamera_standort_id : null;
}
const versucht = new Set();   // je Sitzung nur einmal, falls die Datenbank ablehnt
function autoZuordnen(){
  for (const f of WK.kamera_fotos) {
    if (zugeordnet(f)) continue;
    const id = standortFuer(f);
    if (!id || versucht.has(f.id + id)) continue;
    versucht.add(f.id + id);
    wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
  }
}
// Kameras mit Namen, aber ohne Standort
function offeneKameras(){
  const m = new Map();
  for (const f of WK.kamera_fotos) {
    const key = fotoKey(f); if (!key || zugeordnet(f) || standortFuer(f)) continue;
    const k = f.revier + '|' + key;
    if (!m.has(k)) m.set(k, {k, key, revier:f.revier, name:ohneKuerzel(f.kamera), n:0});
    m.get(k).n++;
  }
  return [...m.values()];
}
function drawOffen(){
  const o = offeneKameras(), b = $('#wkOffen');
  b.hidden = !o.length;
  b.textContent = o.length === 1 ? `📷 ${o[0].name}: noch nicht zugeordnet` : `📷 ${o.length} Kameras noch nicht zugeordnet`;
}

/* ---------- Ampel je Standort ---------- */
const AMPEL = {gruen:{z:'✓', t:'gut'}, gelb:{z:'~', t:'möglich'}, rot:{z:'–', t:'eher nicht'}, grau:{z:'?', t:'noch offen'}};
async function ladeAmpelFotos(){
  const seit = new Date(Date.now() - (FENSTER + 2) * TAG).toISOString(), l = [];
  for (let von = 0; von < 10000; von += 1000) {   // die Datenbank liefert höchstens 1000 Zeilen je Abruf
    const {data, error} = await sb.from('kamera_fotos')
      .select('id,revier,kamera_standort_id,aufnahme_zeit,wildart,kamera:rohdaten->>kamera,testfoto:rohdaten->>testfoto,zeit_pruefen:rohdaten->>zeit_pruefen')
      .gte('aufnahme_zeit', seit).order('aufnahme_zeit', {ascending:false}).order('id').range(von, von + 999);
    if (error) throw error;
    l.push(...data);
    if (data.length < 1000) break;
  }
  return l;
}
function auswertungen(){
  const fotos = new Map(ampelFotos.map(f => [f.id, f]));
  for (const f of WK.kamera_fotos) fotos.set(f.id, f);   // hat auch die noch nicht hochgeladenen Korrekturen
  const proStandort = new Map(), perName = new Map();
  for (const f of fotos.values()) {
    let id = f.kamera_standort_id;
    if (!zugeordnet(f)) {
      const k = f.revier + '|' + fotoKey(f);
      if (!perName.has(k)) perName.set(k, standortFuer(f));
      id = perName.get(k);
    }
    if (!id) continue;
    if (!proStandort.has(id)) proStandort.set(id, []);
    proStandort.get(id).push(f);
  }
  const jetzt = Date.now();
  return id => auswerten(proStandort.get(id) || [], jetzt);
}
function artHtml(a, r, jetzt){
  const sau = a.wildart === 'Schwarzwild', wann = zuletztText(a.zuletzt, jetzt);
  const kopf = sau && a.farbe === 'gruen' ? `Schwarzwild da: zuletzt ${wann}` : a.wildart;
  const zeilen = [];
  if (!(sau && a.farbe === 'gruen')) zeilen.push(`Zuletzt ${wann}`);
  zeilen.push((r.tageGesamt === 1 ? 'Da am ersten Tag' : `Da an ${a.tage} der letzten ${r.tageGesamt} Tage`) + (a.besuche.length > a.tage ? `, ${a.besuche.length} Besuche` : ''));
  zeilen.push(!a.uhrzeit ? 'Uhrzeit: noch zu wenig Besuche' : a.uhrzeit === 'wechselt' ? 'Uhrzeit wechselt' : `Meist ${a.uhrzeit}`);
  if (sau) zeilen.push(a.farbe === 'gruen' ? 'Zieht oft nach 2–3 Tagen weiter.' : a.farbe === 'gelb' ? 'Kann schon weitergezogen sein.' : 'Vermutlich weitergezogen.');
  return `<div class="wkArt"><span class="wkZ wk-${a.farbe}" aria-hidden="true">${AMPEL[a.farbe].z}</span><div class="i"><b>${esc(kopf)}</b>
    <div class="wkAus">Nächste Tage: ${AMPEL[a.farbe].t}</div>${zeilen.map(z => `<div>${esc(z)}</div>`).join('')}</div></div>`;
}
function ampelHtml(r){
  const jetzt = Date.now(), hin = [];
  if (!r.erstes) hin.push('Noch kein Foto von dieser Kamera.');
  else {
    const still = Math.floor((jetzt - r.letztes) / TAG);
    if (!r.fertig) hin.push(`Einschätzung ab ${ort(r.erstes + WARTEN * TAG).datum} ${ort(r.erstes + WARTEN * TAG).zeit} Uhr, falls bis dahin Wild auf Fotos war. Schwarzwild zeigt die App sofort.`);
    if (!r.arten.length) hin.push(`Kein erkanntes Wild in den letzten ${FENSTER} Tagen.`);
    if (r.unklar) hin.push(`${r.unklar} ${r.unklar === 1 ? 'Foto' : 'Fotos'} ohne erkannte Wildart. Unter „Fotos“ nachtragen, dann zählen sie mit.`);
    if (still >= 5) hin.push(`Seit ${still} Tagen kein Foto. Akku und Empfang prüfen.`);
  }
  if (r.arten.length) hin.push('Grobe Einschätzung aus den eigenen Fotos, ohne Wetter. Ein Tag zählt von Mittag bis Mittag.');
  return `<div class="wkAmpel"><h3>Aussichten</h3>${r.arten.map(a => artHtml(a, r, jetzt)).join('')}${hin.map(h => `<div class="hint">${esc(h)}</div>`).join('')}</div>`;
}

/* ---------- Abgleich ---------- */
let syncing = false, again = false, syncErr = null, timer;
function queueSync(ms){ clearTimeout(timer); timer = setTimeout(sync, ms); }
function status(){
  const n = WK.queue.length, b = $('#wkSync'); if (!b) return;
  b.textContent = !navigator.onLine || !sb ? `📴 offline${n ? ' · nur auf dem Gerät' : ''}`
    : syncing ? '☁️ gleicht ab…' : syncErr ? '⚠️ Fehler' : n ? '☁️ ausstehend' : '☁️ synchronisiert';
  b.title = syncErr || 'Jetzt abgleichen';
}
async function sync(){
  if (!sb || !WK.user || !navigator.onLine) return status();
  if (syncing) { again = true; return; }
  syncing = true; status();
  try {
    while (WK.queue.length) {
      const op = WK.queue[0];
      const {error} = await (op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id));
      if (error) {
        if (!/^(22|23|42501)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      WK.queue.shift(); save();
    }
    const me = await sb.from('mitglieder').select('rolle').eq('user_id', WK.user).maybeSingle();
    if (me.error) throw me.error;
    WK.admin = !!me.data && me.data.rolle === 'admin';
    save(); gate();
    if (WK.admin) {
      const res = await Promise.all([sb.from('kamera_standorte').select('id,revier,name,lat,lng,deleted'),
        sb.from('kamera_fotos').select('id,revier,kamera_standort_id,aufnahme_zeit,wildart,foto_pfad,kamera:rohdaten->>kamera,testfoto:rohdaten->>testfoto,zeit_pruefen:rohdaten->>zeit_pruefen').order('aufnahme_zeit', {ascending:false}).limit(300)]);
      const bad = res.find(r => r.error); if (bad) throw bad.error;
      const af = await ladeAmpelFotos();
      const neu = WK.kamera_standorte.filter(s => s._neu);
      [WK.kamera_standorte, WK.kamera_fotos] = res.map(r => r.data);
      WK.kamera_standorte.push(...neu); setAmpelFotos(af);
      for (const op of WK.queue) {
        const row = WK[op.table].find(r => r.id === op.id);
        if (row) Object.assign(row, op.values); else if (op.insert) WK[op.table].push({deleted:false, ...op.values});
      }
      autoZuordnen();
      save(); urlCache.clear(); drawMap(); if (!$('#wkFotos').hidden) renderFotos();
    }
    syncErr = null;
  } catch(e) { console.warn('Wildkamera', e); syncErr = e.message || String(e); }
  syncing = false; status();
  if (again) { again = false; queueSync(300); }
}

/* ---------- Oberfläche: Menü und Rahmen ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
  #wkTop{position:absolute;z-index:1000;top:calc(8px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));
    right:calc(12px + env(safe-area-inset-right));max-width:460px;display:none}
  #wkTop h1{margin:0 0 6px;font:700 20px/1.2 var(--tf);background:#2e4a3a;color:#eef2ec;border-radius:12px;padding:8px 14px;
    box-shadow:0 4px 14px rgba(0,0,0,.35)}
  #wkBar{display:flex;gap:5px}
  #wkBar button{background:#2e4a3a;color:#eef2ec;border:1px solid #567a63;border-radius:10px;min-height:44px;padding:0 12px;font-size:14px;cursor:pointer}
  body.night #wkTop h1,body.night #wkBar button{background:#000;color:var(--fg);border-color:var(--line)}
  #wkSync,#wkOffen{margin-top:6px}
  #wkOffen[hidden]{display:none}
  body.wild #wkTop{display:block}
  body.wild #bar,body.wild .pills,body.wild #menu,body.wild #panel{display:none}
  body.wkplace .stand-ic{pointer-events:none!important}   /* Kamera auch direkt neben/auf einen Ansitz setzen */
  body.wild .leaflet-top,body.wild #toast,body.wild #install{top:calc(100px + env(safe-area-inset-top))}
  #wkDraw{position:absolute;z-index:1100;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:420px;margin:auto;
    background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;display:grid;gap:8px}
  #wkDraw[hidden]{display:none}
  #wbWild[hidden]{display:none!important}
  .wkic{width:30px;height:30px;border-radius:50%;background:#2e4a3a;border:2px solid #fff;color:#fff;font-size:16px;
    display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}
  .wklbl{position:absolute;left:34px;top:4px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;padding:2px 6px;border-radius:6px;white-space:nowrap}
  .wk-gruen{background:#1f7a3d!important;color:#fff}
  .wk-gelb{background:#f2c230!important;color:#1b1b1b}
  .wk-rot{background:#b3261e!important;color:#fff}
  .wk-grau{background:#5f6b66!important;color:#fff}
  .wkic .wkZ{position:absolute;right:-9px;top:-9px;width:18px;height:18px;font-size:12px}
  .wkZ{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;border:1px solid #fff;font:700 17px/1 sans-serif;flex:none}
  .wkAmpel{margin-bottom:12px}
  .wkAmpel h3{margin:0 0 4px;font-size:16px}
  .wkAmpel .hint{margin-top:6px}
  .wkArt{display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--line)}
  .wkArt .i{flex:1;min-width:0;font-size:13px;color:var(--muted)}
  .wkArt b,.wkArt .wkAus{display:block;color:var(--fg);font-size:15px}
  #wkSheet .sp{min-width:0}
  #wkFotos .foto{width:76px;height:76px;object-fit:cover;border-radius:10px;flex:none;background:var(--panel2)}
  #wkFotos img.foto{cursor:zoom-in}
  #wkFotos select{font:inherit;font-size:15px;color:var(--fg);background:var(--panel2);border:1px solid var(--line);border-radius:10px;min-height:38px;padding:0 8px;margin-top:4px;max-width:100%}
  #wkGross{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;padding:20px}
  #wkGross.show{display:flex}
  #wkGross img{max-width:100%;max-height:100%;border-radius:8px}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="wkTop">
  <h1>Wildkamera</h1>
  <div id="wkBar">
    <button type="button" data-a="neu">Neuer Standort</button>
    <button type="button" data-a="fotos">Fotos</button>
    <button type="button" data-a="fertig">Fertig</button>
  </div>
  <button id="wkSync" class="pill">…</button>
  <button id="wkOffen" class="pill" type="button" hidden></button>
</div>
<div id="wkSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body sp"></div></div></div>
<div id="wkDraw" hidden><div id="wkDrawText"></div><div class="seg"><button type="button" class="on" data-a="stop">Fertig</button></div></div>
<div id="wkFotos" class="ov" hidden>
  <div class="sh">
    <div class="sh-head"><h2>Wildkamera-Fotos</h2><button class="x" type="button" data-close aria-label="Schließen">×</button></div>
    <div id="wkFFilter" class="row"><select id="wkFFStandort"></select><select id="wkFFWildart"></select></div>
    <div id="wkFOffen"></div>
    <div id="wkFList"></div>
  </div>
</div>
<div id="wkGross"><img alt=""></div>`);
$('#bHunt').insertAdjacentHTML('afterend', '<button id="bWild" role="menuitem" hidden>Wildkamera <small>Admin</small></button>');
const gate = () => { $('#bWild').hidden = !WK.admin; if (!WK.admin && active) setActive(false); };

/* ---------- Karte ---------- */
const group = L.featureGroup();
const markers = new Map();
let active = false, mode = null, moving = null;
const ll = p => [+p.lat.toFixed(6), +p.lng.toFixed(6)];

function drawMap(){
  drawOffen();
  if (moving) return;
  group.clearLayers(); markers.clear();
  const werte = auswertungen();
  for (const s of liveStandorte()) {
    if (s.lat == null || s.lng == null) continue;
    const w = werte(s.id), art = w.farbe !== 'grau' && w.arten[0];
    const m = L.marker([s.lat, s.lng], {pmIgnore:true, zIndexOffset:1000, icon:L.divIcon({className:'wkic wk-' + w.farbe, iconSize:[30,30], iconAnchor:[15,15],
      html:`📷<span class="wkZ wk-${w.farbe}">${AMPEL[w.farbe].z}</span><div class="wklbl">${esc(s.name || 'ohne Namen')}${art ? `<br>${esc(art.wildart)}: ${AMPEL[w.farbe].t}` : ''}</div>`})}).addTo(group);
    m.on('click', () => { if (mode) map.fire('click', {latlng:m.getLatLng()}); else if (!moving) openStandort(s.id); });
    markers.set(s.id, m);
  }
}
map.on('click', e => {
  if (!active || !mode) return;
  const p = ll(e.latlng), k = mode.kamera;
  stopMode();
  const id = newId();
  if (k) {   // unbekannte Kamera: Name steht schon fest, alle ihre Fotos gleich mit zuordnen
    const name = k.name.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()).slice(0, 60);
    wkChange('kamera_standorte', id, {id, name, lat:p[0], lng:p[1], ...(k.revier ? {revier:k.revier} : {})}, true);
    for (const f of WK.kamera_fotos.filter(x => fotoKey(x) === k.key && x.revier === k.revier && !zugeordnet(x)))
      wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
    drawMap(); openStandort(id);
    return toast(`„${name}“ gesetzt, Fotos zugeordnet. Den Namen kannst du hier ändern.`, 4000);
  }
  // name ist in der Datenbank Pflicht (nicht leer): lokal anlegen, erst mit Namen hochladen.
  WK.kamera_standorte.push({id, name:'', lat:p[0], lng:p[1], deleted:false, _neu:true});
  save(); drawMap(); openStandort(id);
});
function startMode(kamera){ closeSheet(); $('#wkFotos').hidden = true; mode = {type:'neu', kamera}; map.doubleClickZoom.disable(); drawBar(); }
function stopMode(){ mode = null; map.doubleClickZoom.enable(); drawBar(); }
function drawBar(){
  $('#wkDraw').hidden = !mode; document.body.classList.toggle('wkplace', !!mode);
  $('#wkDrawText').textContent = mode && mode.kamera ? `Wo hängt „${mode.kamera.name}“? Stelle auf der Karte antippen.` : 'Neuen Standort antippen.';
}
$('#wkDraw').onclick = e => { if (e.target.dataset.a === 'stop') stopMode(); };
L.DomEvent.disableClickPropagation($('#wkDraw'));

/* ---------- Standort-Blatt ---------- */
function closeSheet(){ $('#wkSheet').hidden = true; }
function openStandort(id){
  const s = standort(id); if (!s) return closeSheet();
  const sh = $('#wkSheet'); sh.querySelector('h2').textContent = s.name || 'Kamera-Standort';
  const body = sh.querySelector('.body');
  body.innerHTML = `${s._neu ? '' : ampelHtml(auswertungen()(id))}<label>Name<input data-n maxlength="60"></label>
    <div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>`;
  body.querySelector('[data-n]').value = s.name || '';
  body.querySelector('[data-n]').onchange = e => {
    const name = e.target.value.trim();
    const cur = standort(id); if (!cur) return;
    if (!name) return toast('Bitte einen Namen eingeben.');
    if (cur._neu) { delete cur._neu; wkChange('kamera_standorte', id, {id, name, lat:cur.lat, lng:cur.lng}, true); }
    else wkChange('kamera_standorte', id, {name});
    autoZuordnen(); drawMap();
  };
  body.querySelector('[data-move]').onclick = () => {
    const m = markers.get(id); if (!m) return; moving = id; sh.hidden = true; m.dragging.enable(); map.panTo(m.getLatLng());
    toast('Standort an die neue Stelle ziehen.', 4000);
    m.once('dragend', () => {
      const [lat, lng] = ll(m.getLatLng()); moving = null;
      const cur = standort(id);
      if (cur && cur._neu) { Object.assign(cur, {lat, lng}); save(); } else wkChange('kamera_standorte', id, {lat, lng});
      drawMap();
    });
  };
  armButton(body.querySelector('[data-rm]'), 'Wirklich entfernen?', () => {
    const cur = standort(id);
    if (cur && cur._neu) { WK.kamera_standorte = WK.kamera_standorte.filter(x => x.id !== id); save(); }
    else wkChange('kamera_standorte', id, {deleted:true});
    drawMap(); closeSheet();
  });
  sh.hidden = false;
}
$('#wkSheet .x').onclick = closeSheet;

/* ---------- Fotoliste ---------- */
let wkFilterStandort = '', wkFilterWildart = '';
const urlCache = new Map();
async function fotoUrls(paths){
  const fehlend = paths.filter(p => p && !urlCache.has(p));
  if (fehlend.length && sb) {
    try {
      const {data, error} = await sb.storage.from('kamera-fotos').createSignedUrls(fehlend, 3600);
      if (!error) for (const r of data) if (r.signedUrl) urlCache.set(r.path, r.signedUrl);
    } catch(e) { console.warn('Wildkamera Fotos', e); }
  }
}
const WILDARTEN = ['Reh', 'Rotwild', 'Damwild', 'Schwarzwild', 'Fuchs', 'Dachs', 'Marder', 'Marderhund', 'Waschbär', 'Hase', 'Mensch', 'Fahrzeug', 'Fehlauslöser'];
async function renderFotos(){
  const alle = WK.kamera_fotos.slice().sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''));
  const sOpts = ['<option value="">Alle Standorte</option>', `<option value="-"${wkFilterStandort === '-' ? ' selected' : ''}>Nicht zugeordnet</option>`].concat(liveStandorte().map(s =>
    `<option value="${esc(s.id)}"${s.id === wkFilterStandort ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
  $('#wkFFStandort').innerHTML = sOpts.join('');
  const wOpts = ['<option value="">Alle Wildarten</option>'].concat(WILDARTEN.map(w =>
    `<option value="${esc(w)}"${w === wkFilterWildart ? ' selected' : ''}>${esc(w)}</option>`));
  $('#wkFFWildart').innerHTML = wOpts.join('');
  $('#wkFFStandort').onchange = e => { wkFilterStandort = e.target.value; renderFotos(); };
  $('#wkFFWildart').onchange = e => { wkFilterWildart = e.target.value; renderFotos(); };
  const list = alle.filter(f =>
    (!wkFilterStandort || (wkFilterStandort === '-' ? !zugeordnet(f) : f.kamera_standort_id === wkFilterStandort)) &&
    (!wkFilterWildart || f.wildart === wkFilterWildart));
  const offen = offeneKameras();
  $('#wkFOffen').innerHTML = offen.map((o, i) => `<div class="kitem"><div class="i"><b>${esc(o.name)}</b> · noch nicht zugeordnet · ${o.n} ${o.n === 1 ? 'Foto' : 'Fotos'}
    <div class="acts"><button type="button" class="del" data-setz="${i}">Auf der Karte setzen</button></div></div></div>`).join('');
  $('#wkFOffen').querySelectorAll('[data-setz]').forEach(b => b.onclick = () => startMode(offen[+b.dataset.setz]));
  await fotoUrls(list.map(f => f.foto_pfad));
  $('#wkFList').innerHTML = list.map(f => {
    const url = urlCache.get(f.foto_pfad);
    const img = url ? `<img class="foto" src="${esc(url)}" alt="">` : '<div class="foto"></div>';
    const opts = (zugeordnet(f) ? [] : ['<option value="">– nicht zugeordnet –</option>']).concat(liveStandorte().map(s =>
      `<option value="${esc(s.id)}"${s.id === f.kamera_standort_id ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
    const wopts = ['<option value="">– Wildart wählen/korrigieren –</option>'].concat(WILDARTEN.map(w =>
      `<option value="${esc(w)}"${w === f.wildart ? ' selected' : ''}>${esc(w)}</option>`));
    return `<div class="kitem">${img}<div class="i"><b>${esc(fmtZeit(f.aufnahme_zeit))}</b>${f.wildart ? ' · ' + esc(f.wildart) : ''}
      <select class="wkStandort" data-id="${esc(f.id)}">${opts.join('')}</select>
      <select class="wkWildart" data-id="${esc(f.id)}">${wopts.join('')}</select>
      <div class="acts"><button type="button" class="del" data-del="${esc(f.id)}">Löschen</button></div></div></div>`;
  }).join('') || `<div class="hint">${alle.length ? 'Keine Fotos für diesen Filter.' : 'Noch keine Fotos.'}</div>`;
  $('#wkFList').querySelectorAll('select.wkStandort').forEach(sel => sel.onchange = () => {
    wkChange('kamera_fotos', sel.dataset.id, {kamera_standort_id:sel.value || null});
    autoZuordnen(); drawMap(); renderFotos();   // gilt gleich für alle offenen Fotos derselben Kamera
  });
  $('#wkFList').querySelectorAll('select.wkWildart').forEach(sel => sel.onchange = () => { wkChange('kamera_fotos', sel.dataset.id, {wildart:sel.value || null}); drawMap(); });
  $('#wkFList').querySelectorAll('img.foto').forEach(im => {
    im.onclick = () => { $('#wkGross img').src = im.src; $('#wkGross').classList.add('show'); };
  });
  $('#wkFList').querySelectorAll('[data-del]').forEach(btn => armButton(btn, 'Wirklich löschen?', () => wkDeleteFoto(btn.dataset.del)));
}
$('#wkGross').onclick = () => { $('#wkGross').classList.remove('show'); $('#wkGross img').src = ''; };

async function wkDeleteFoto(id){
  const f = WK.kamera_fotos.find(x => x.id === id);
  if (!f) return;
  WK.kamera_fotos = WK.kamera_fotos.filter(x => x.id !== id);
  setAmpelFotos(ampelFotos.filter(x => x.id !== id));
  save(); drawMap(); renderFotos();
  if (!sb) return;
  try {
    if (f.foto_pfad) await sb.storage.from('kamera-fotos').remove([f.foto_pfad]);
    const {error} = await sb.from('kamera_fotos').delete().eq('id', id);
    if (error) console.warn('Wildkamera Foto löschen', error);
  } catch(e) { console.warn('Wildkamera Foto löschen', e); }
}
$('#wkFotos [data-close]').onclick = () => { $('#wkFotos').hidden = true; };

/* ---------- Modus ---------- */
function setActive(onOff){
  RW.prepare(); closeSheet(); if (mode) stopMode(); moving = null;
  active = onOff;
  document.body.classList.toggle('wild', onOff);
  // Ansitze, Grenzen und Wind bleiben sichtbar (gleiche Karte wie die Ansitzkarte), Kameras kommen nur dazu.
  if (onOff) {
    group.addTo(map); drawMap();
    if (group.getLayers().length && !group.getLayers().some(m => map.getBounds().contains(m.getLatLng())))
      map.fitBounds(group.getBounds(), {padding:[40, 40], maxZoom:17});
    queueSync(100);
  }
  else map.removeLayer(group);
  status();
}
$('#bWild').onclick = () => { RW.showMenu(false); setActive(true); };
$('#wkBar').onclick = e => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'neu') startMode();
  else if (a === 'fotos') { renderFotos(); $('#wkFotos').hidden = false; }
  else if (a === 'fertig') setActive(false);
};
$('#wkOffen').onclick = () => { renderFotos(); $('#wkFotos').hidden = false; };
$('#wkSync').onclick = () => { syncErr = null; sync(); };

/* ---------- Konto ---------- */
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== WK.user)) {
    if (active) setActive(false);
    WK = EMPTY(); WK.user = id; setAmpelFotos([]); save(); gate();
  }
  if (id) queueSync(700);
}, 0));
addEventListener('online', () => queueSync(700));
addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync(700); });
setInterval(() => { if (active && document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);
gate(); status();
})();
