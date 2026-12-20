/* Modul „Drückjagdplanung“ (nur Admin): Jagden mit Ständen, Teilnehmern (Schütze/Treiber/offen), Rotten und Treiben.
   Eine Zeile je Jagd in der Tabelle drueckjagden. Local-first: sofort lokal gespeichert, neueres updated_at gewinnt. */
(() => {
'use strict';
const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

const FARBEN = ['#ff9f1c', '#3da5ff', '#e84ad0', '#7ee04a', '#ffe135', '#ff5a4a'];
const okFarbe = (c, d = "#ccc") => FARBEN.includes(c) ? c : d;   // nur bekannte Farben ins style-Attribut

/* ---------- Speicher ---------- */
const LS = 'drueckjagd.v1';
const EMPTY = () => ({user:null, admin:false, cur:null, treiben:null, jagden:[]});
let J = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) J = Object.assign(J, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(J)); } catch(e) { toast('Speicher voll – nicht gesichert.', 5000); } };

const liveJagden = () => J.jagden.filter(j => !j.deleted).sort((a, b) => (b.data.datum || '9').localeCompare(a.data.datum || '9'));
const jagd = () => J.jagden.find(j => j.id === J.cur && !j.deleted);
// Standnummern folgen immer der Lage: von Norden nach Süden (bei gleicher Höhe von West nach Ost)
const renumber = d => { d.staende.slice().sort((a, b) => b.lat - a.lat || a.lng - b.lng).forEach((s, i) => s.nr = i + 1); return d; };
const data = () => jagd() && renumber(jagd().data);
const treiben = () => { const d = data(); return d && (d.treiben.find(t => t.id === J.treiben) || d.treiben[0]); };
const fmtDate = s => s ? new Date(s).toLocaleDateString('de-DE') : 'ohne Datum';
const jTitle = d => [d.titel || 'Drückjagd', fmtDate(d.datum)].join(' · ');
const blank = () => ({titel:'', datum:'', treffen:'', beginn:'', ende:'', treffpunkt:'', tp:null, leiter:'', notfall:'', schuessel:'', schuesselzeit:'', freigaben:'', notiz:'',
  staende:[], schuetzen:[], rotten:[], treiber:[], offen:[], treiben:[]});
const standName = s => `Nr.${s.nr}${s.name ? ` ${s.name}` : ''}`;
const sortNr = list => list.slice().sort((a, b) => a.nr - b.nr);
const nextNr = d => d.staende.reduce((n, s) => Math.max(n, s.nr), 0) + 1;
const shooterAt = (d, standId) => d.schuetzen.find(p => p.stand === standId);
const rotte = (d, id) => d.rotten.find(r => r.id === id);
const members = (d, id) => d.treiber.filter(t => t.rotte === id);

/* ---------- Teilnehmer: je Person Schütze (schuetzen), Treiber (treiber) oder offen ---------- */
const ROLLEN = [['schuetzen', 'Schütze'], ['treiber', 'Treiber'], ['offen', 'offen']];
const alle = d => ROLLEN.flatMap(([k]) => d[k] || []);
const gleich = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// Einmalig je Jagd: wer als Schütze und als Treiber drinsteht, wird eine Person (Schütze); gibt die Namen zurück
function migrate(d){
  if (d.offen) return [];
  d.offen = [];
  const doppelt = [];
  d.treiber = d.treiber.filter(t => {
    const p = d.schuetzen.find(p => p.rotte === undefined && gleich(p.name, t.name));
    if (!p) return true;
    Object.assign(p, {rotte:t.rotte, hund:t.hund}); doppelt.push(p.name);
    return false;
  });
  if (doppelt.length) fixLeaders(d);
  return doppelt;
}
// Die Person behält alle Angaben (Haken, Stand, Rotte, Hund) und wechselt nur die Liste
function setRolle(d, id, ziel){
  const von = ROLLEN.map(r => r[0]).find(k => d[k].some(p => p.id === id));
  if (!von || von === ziel) return;
  const p = d[von].find(p => p.id === id);
  if (ziel === 'schuetzen' && p.stand && shooterAt(d, p.stand)) { p.stand = null; toast(`Der bisherige Stand von ${p.name} ist inzwischen besetzt.`, 4000); }
  d[von] = d[von].filter(x => x !== p); d[ziel].push(p); fixLeaders(d);
}

function touched(j){ j.updated_at = new Date().toISOString(); j.dirty = true; save(); queueSync(1200); }
// Änderung an der aktuellen Jagd; redraw=false lässt das Formular stehen (Tabulator/Tippen)
function mutate(fn, redraw = true){
  const j = jagd(); if (!j) return;
  const doppelt = migrate(j.data);
  if (doppelt.length) toast(`Zusammengeführt als Schütze: ${doppelt.join(', ')}`, 8000);
  fn(j.data); renumber(j.data); touched(j); drawMap(); title();
  if (redraw) refresh();
}
function newJagd(d){
  const j = {id:newId(), data:d, deleted:false};
  J.jagden.push(j); J.cur = j.id; J.treiben = null; touched(j); drawMap(); title(); refresh();
}

/* ---------- Abgleich ---------- */
let syncing = false, again = false, syncErr = null, timer;
function queueSync(ms){ clearTimeout(timer); timer = setTimeout(sync, ms); }
async function sync(){
  if (!sb || !J.user || !navigator.onLine) return status();
  if (syncing) { again = true; return; }
  syncing = true; status();
  const user = J.user;
  try {
    const me = await sb.from('mitglieder').select('rolle').eq('user_id', user).maybeSingle();
    if (me.error) throw me.error;
    if (user !== J.user) throw null;
    J.admin = !!me.data && (me.data.rolle === 'admin' || me.data.rolle === 'foerster');   // Admin und Förster
    save(); gate();
    if (J.admin) {
      const res = await sb.from('drueckjagden').select('*');
      if (res.error) throw res.error;
      if (user !== J.user) throw null;
      let changed = false;
      for (const r of res.data) {
        const i = J.jagden.findIndex(j => j.id === r.id);
        if (i < 0) { J.jagden.push(r); changed = true; }
        else if (new Date(r.updated_at) > new Date(J.jagden[i].updated_at)) { J.jagden[i] = r; changed = true; }
      }
      save();
      for (const j of J.jagden.filter(j => j.dirty)) {
        const sent = j.updated_at;
        const {error} = await sb.from('drueckjagden').upsert({id:j.id, data:j.data, deleted:j.deleted, updated_at:sent});
        if (error) throw error;
        if (j.updated_at === sent) { delete j.dirty; save(); }
      }
      // nicht neu zeichnen, während gerade etwas eingetippt wird
      if (changed && !document.activeElement.closest('#jSheet')) { drawMap(); title(); refresh(); }
    }
    syncErr = null;
  } catch(e) { if (e) { console.warn('Drückjagd', e); syncErr = e.message || String(e); } }
  syncing = false; status();
  if (again) { again = false; queueSync(300); }
}
function status(){
  const n = J.jagden.filter(j => j.dirty).length, b = $('#jSync');
  b.textContent = !navigator.onLine || !sb ? `📴 offline${n ? ' · nur auf dem Gerät' : ''}`
    : syncing ? '☁️ gleicht ab…' : syncErr ? '⚠️ Fehler' : n ? '☁️ ausstehend' : '☁️ synchronisiert';
  b.title = syncErr || 'Jetzt abgleichen';
}

/* ---------- Oberfläche ---------- */
const ico = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
document.head.insertAdjacentHTML('beforeend', `<style>
  #jTop{position:absolute;z-index:1000;top:calc(8px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));
    right:calc(12px + env(safe-area-inset-right));max-width:520px;display:none}
  #jTop h1{margin:0 0 6px;font:700 20px/1.2 var(--tf);background:#4a2a17;color:#f2ead6;border-radius:12px;padding:8px 14px;
    box-shadow:0 4px 14px rgba(0,0,0,.35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #jBar{display:flex;gap:5px}
  #jBar .tb{background:#4a2a17;color:#f2ead6;border-color:#8a5c3c}
  #jBar .tb.more{flex:0 0 44px}
  body.night #jTop h1,body.night #jBar .tb{background:#000;color:var(--fg);border-color:var(--line)}
  #jSync{margin-top:6px}
  body.hunt #jTop{display:block}
  body.hunt #bar,body.hunt .pills,body.hunt #menu,body.hunt #panel,body.hunt .leaflet-wind-pane{display:none}
  body.hunt .leaflet-top,body.hunt #toast,body.hunt #install{top:calc(150px + env(safe-area-inset-top))}
  #jMenu{position:absolute;z-index:1200;top:calc(100px + env(safe-area-inset-top));right:calc(12px + env(safe-area-inset-right));width:250px;
    background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:6px;box-shadow:0 12px 32px rgba(0,0,0,.55)}
  #jMenu[hidden]{display:none}
  #jMenu button{display:block;width:100%;min-height:48px;padding:0 12px;background:none;border:0;text-align:left;font-size:15.5px;cursor:pointer}
  #bHunt[hidden]{display:none!important}
  #jDraw{position:absolute;z-index:1100;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:460px;margin:auto;
    background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;display:grid;gap:8px}
  #jDraw[hidden]{display:none}
  #jSheet .sp{min-width:0}
  .jst{width:30px;height:30px;border-radius:50%;background:#2e7d46;border:2px solid #fff;color:#fff;font:700 14px/1 var(--tf);
    display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}
  .jst.free{background:#8d8d8d}
  .jtp{font-size:26px;line-height:28px;text-align:center;color:#ffd34d;text-shadow:0 0 4px #000}
  .jhead svg{width:28px;height:28px;display:block;filter:drop-shadow(0 1px 2px #000)}
  .jbad{color:var(--dangerFg);font-weight:700}
  .jh{margin:6px 0 0;font:700 17px var(--tf)}
  .jrow{display:flex;gap:8px;align-items:center}
  .jrow>*{min-width:0}
  .jrow .grow{flex:1}
  .sp .jrow>select{max-width:55%}
  .sp .jchk{display:flex;flex-direction:row;align-items:center;gap:8px;min-height:40px;color:var(--fg);font-size:15px}
  .sp .jchk input{width:22px;height:22px;min-height:0;margin:0;accent-color:var(--accent)}
  .sp .jp{display:grid;gap:6px;border-top:1px solid var(--line);padding-top:8px}
  .jdot{width:14px;height:14px;border-radius:50%;flex:none}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="jTop">
  <h1>Drückjagdplanung</h1>
  <div id="jBar">
    <button class="tb" data-go="jagd">${ico('<path d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h5"/>')}<span>Jagd</span></button>
    <button class="tb" data-go="staende">${ico('<path d="M6 21l3-18h6l3 18M8 9h8M7 15h10"/>')}<span>Stände</span></button>
    <button class="tb" data-go="teilnehmer">${ico('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M15 14c3 0 6 2 6 5"/>')}<span>Teilnehmer</span></button>
    <button class="tb" data-go="treiben">${ico('<path d="M4 18C9 18 9 6 14 6h6M16 2l4 4-4 4"/>')}<span>Treiben</span></button>
    <button class="tb more" id="jMore">${ico('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')}<span>Mehr</span></button>
  </div>
  <button id="jSync" class="pill">…</button>
</div>
<div id="jMenu" hidden></div>
<div id="jSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body"></div></div></div>
<div id="jDraw" hidden><div></div><div class="seg"></div></div>
<input type="file" id="jFile" accept=".json,.geojson,application/json,application/geo+json" hidden>`);
$('#bTasks').insertAdjacentHTML('afterend', '<button id="bHunt" role="menuitem" hidden>Drückjagdplanung <small>Admin · Förster</small></button>');
const gate = () => { $('#bHunt').hidden = !J.admin; if (!J.admin && active) setMode(false); };
const title = () => { $('#jTop h1').textContent = data() ? jTitle(data()) : 'Drückjagdplanung'; };

/* ---------- Karte ---------- */
const group = L.featureGroup();
const markers = new Map();
let active = false, mode = null, moving = null;   // mode: {type:'stand'|'tp'} oder {type:'pfeil', rotte, treiben, pts}
const ll = p => [+p.lat.toFixed(6), +p.lng.toFixed(6)];

function arrow(pts, color, layer){
  const style = {pmIgnore:true, interactive:false};
  L.polyline(pts, {...style, color:'#000', weight:8, opacity:.45}).addTo(layer);
  L.polyline(pts, {...style, color, weight:4}).addTo(layer);
  if (pts.length < 2) return;
  const a = map.project(pts[pts.length - 2], 18), b = map.project(pts[pts.length - 1], 18);
  const deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  L.marker(pts[pts.length - 1], {pmIgnore:true, interactive:false, icon:L.divIcon({className:'jhead', iconSize:[28,28], iconAnchor:[14,14],
    html:`<svg viewBox="0 0 28 28" style="transform:rotate(${deg}deg)"><path d="M26 14L6 4l5 10-5 10z" fill="${color}" stroke="#000" stroke-width="1"/></svg>`})}).addTo(layer);
}
function drawMap(){
  if (moving) return;
  group.clearLayers(); markers.clear();
  const d = data(); if (!d) return;
  const t = treiben();
  if (t) for (const p of t.pfeile) arrow(p.pts, okFarbe((rotte(d, p.rotte) || {}).farbe, "#fff"), group);
  if (mode && mode.type === 'pfeil') {
    arrow(mode.pts, okFarbe((rotte(d, mode.rotte) || {}).farbe, "#fff"), group);
    for (const p of mode.pts) L.circleMarker(p, {pmIgnore:true, interactive:false, radius:5, color:'#000', weight:1, fillColor:'#fff', fillOpacity:1}).addTo(group);
  }
  if (d.tp) L.marker(d.tp, {pmIgnore:true, interactive:false, icon:L.divIcon({className:'jtp', iconSize:[28,28], html:'★'})}).addTo(group);
  for (const s of d.staende) {
    const p = shooterAt(d, s.id);
    const m = L.marker([s.lat, s.lng], {pmIgnore:true, icon:L.divIcon({className:'stand-ic', iconSize:[30,30], iconAnchor:[15,15],
      html:`<div class="jst${p ? '' : ' free'}">${esc(s.nr)}</div><div class="lbl">${esc(standName(s) + (p ? ` · ${p.name}` : ''))}</div>`})}).addTo(group);
    m.on('click', () => { if (mode) map.fire('click', {latlng:m.getLatLng()}); else if (!moving) showStand(s.id); });
    markers.set(s.id, m);
  }
}
map.on('click', e => {
  if (!active || !mode) return;
  const p = ll(e.latlng);
  if (mode.type === 'pfeil') { mode.pts.push(p); drawMap(); drawBar(); return; }
  const m = mode; stopMode();
  if (m.type === 'tp') mutate(d => d.tp = p, false);
  else mutate(d => d.staende.push({id:newId(), nr:nextNr(d), name:'', lat:p[0], lng:p[1], hinweis:''}), false);
  if (m.type === 'tp') showJagd(); else { startMode({type:'stand'}); }
});
function startMode(m){ closeSheet(); mode = m; map.doubleClickZoom.disable(); drawBar(); drawMap(); }
function stopMode(){ mode = null; map.doubleClickZoom.enable(); drawBar(); drawMap(); }
function drawBar(){
  const bar = $('#jDraw'); bar.hidden = !mode; if (!mode) return;
  const [text, btns] = bar.children;
  const pfeil = mode.type === 'pfeil';
  text.textContent = pfeil ? `Pfeil für ${(rotte(data(), mode.rotte) || {}).name}: Punkte in Laufrichtung antippen (${mode.pts.length}).`
    : mode.type === 'tp' ? 'Treffpunkt auf der Karte antippen.' : 'Neuen Stand antippen.';
  btns.innerHTML = pfeil ? '<button type="button" data-a="stop">Abbrechen</button><button type="button" data-a="undo">Punkt zurück</button><button type="button" class="on" data-a="done">Fertig</button>'
    : '<button type="button" class="on" data-a="stop">Fertig</button>';
}
$('#jDraw').onclick = e => {
  const a = e.target.dataset.a; if (!a) return;
  e.stopPropagation();
  if (a === 'undo') { mode.pts.pop(); drawMap(); drawBar(); return; }
  const m = mode;
  if (a === 'done') {
    if (m.pts.length < 2) return toast('Mindestens zwei Punkte antippen.');
    stopMode(); mutate(d => d.treiben.find(t => t.id === m.treiben).pfeile.push({id:newId(), rotte:m.rotte, pts:m.pts}), false);
  } else stopMode();
  if (m.type === 'pfeil') showTreiben(); else if (m.type === 'stand') showStaende(); else showJagd();
};
L.DomEvent.disableClickPropagation($('#jDraw'));

/* ---------- Blätter ---------- */
let view = null;   // Funktion, die das offene Blatt neu zeichnet
function sheet(titel, redraw, html){
  view = redraw; $('#jSheet h2').textContent = titel; $('#jSheet').hidden = false;
  const body = $('#jSheet .body'), top = body.scrollTop, el = document.createElement('div');
  el.className = 'sp'; el.innerHTML = html; body.replaceChildren(el); body.scrollTop = top;
  return el;
}
function closeSheet(){ view = null; $('#jSheet').hidden = true; }
function refresh(){ if (view) view(); }
$('#jSheet').addEventListener('click', e => { e.stopPropagation(); if (e.target.id === 'jSheet' || e.target.closest('.x')) closeSheet(); });
const on = (el, sel, ev, fn) => el.querySelectorAll(sel).forEach(x => x['on' + ev] = e => { e.preventDefault(); e.stopPropagation(); fn(x, e); });
const onVal = (el, sel, fn) => el.querySelectorAll(sel).forEach(x => x.onchange = () => fn(x));
const opts = (list, cur, empty) => `<option value="">${empty}</option>` + list.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
// Ohne Jagd führen alle Knöpfe zur Jagd-Seite
const need = () => { if (data()) return true; showJagd(); toast('Zuerst eine Jagd anlegen.'); return false; };

function showJagd(){
  const d = data(), list = liveJagden();
  const feld = (k, label, type = 'text') => `<label>${label}<input data-f="${k}" type="${type}" maxlength="120"></label>`;
  const el = sheet('Jagd', showJagd, `
    ${list.length > 1 ? `<label>Ausgewählte Jagd<select data-pick>${list.map(j => `<option value="${esc(j.id)}"${j.id === J.cur ? ' selected' : ''}>${esc(jTitle(j.data))}</option>`).join('')}</select></label>` : ''}
    <div class="seg"><button type="button" data-new>Neue Jagd</button>${d ? '<button type="button" data-copy>Als Vorlage kopieren</button>' : ''}</div>
    ${d ? `<label class="jchk"><input type="checkbox" data-people> Beim Kopieren Personen mitnehmen</label>
      ${feld('titel', 'Bezeichnung')}${feld('datum', 'Datum', 'date')}
      <div class="jrow">${feld('treffen', 'Treffen', 'time')}${feld('beginn', 'Beginn', 'time')}${feld('ende', 'Ende', 'time')}</div>
      ${feld('treffpunkt', 'Treffpunkt')}
      <div class="row"><span class="ha">${d.tp ? '★ auf der Karte gesetzt' : 'Nicht auf der Karte'}</span><button type="button" class="del" data-tp>Auf Karte setzen</button></div>
      <div class="jrow">${feld('schuessel', 'Schüsseltreiben (Ort)')}${feld('schuesselzeit', 'Uhrzeit', 'time')}</div>
      ${feld('leiter', 'Jagdleiter')}${feld('notfall', 'Notfallnummer', 'tel')}
      <label>Freigaben<textarea data-f="freigaben" rows="3"></textarea></label>
      <label>Notiz<textarea data-f="notiz" rows="2"></textarea></label>
      <div class="row"><span></span><button type="button" class="del" data-rm>Jagd löschen</button></div>` : '<div class="hint">Noch keine Jagd angelegt.</div>'}`);
  onVal(el, '[data-pick]', x => { J.cur = x.value; J.treiben = null; save(); drawMap(); title(); fit(); showJagd(); });
  on(el, '[data-new]', 'click', () => newJagd(blank()));
  if (!d) return;
  el.querySelectorAll('[data-f]').forEach(x => { x.value = d[x.dataset.f] || ''; x.onchange = () => mutate(d => d[x.dataset.f] = x.value, false); });
  on(el, '[data-copy]', 'click', () => {
    const people = el.querySelector('[data-people]').checked, c = JSON.parse(JSON.stringify(data()));
    Object.assign(c, {datum:'', titel:`${c.titel || 'Drückjagd'} (Kopie)`});
    migrate(c);
    if (!people) { c.schuetzen = []; c.treiber = []; c.offen = []; c.rotten.forEach(r => r.fuehrer = null); }
    alle(c).forEach(p => [...PRUEF.map(x => x[0]), 'lotto', 'lottonr', 'kosten', 'betrag'].forEach(k => delete p[k])); // Haken gelten nur für diesen Jagdtag
    newJagd(c); toast('Kopiert. Bitte Datum eintragen.');
  });
  on(el, '[data-tp]', 'click', () => startMode({type:'tp'}));
  armButton(el.querySelector('[data-rm]'), 'Wirklich löschen?', () => {
    const j = jagd(); j.deleted = true; touched(j);
    J.cur = liveJagden()[0] ? liveJagden()[0].id : null; save(); drawMap(); title(); showJagd();
  });
}

function showStaende(){
  if (!need()) return;
  const d = data();
  const el = sheet(`Stände (${d.staende.length})`, showStaende, `
    <div class="seg"><button type="button" data-add>Auf Karte setzen</button><button type="button" data-own>Meine Sitze übernehmen</button></div>
    ${sortNr(d.staende).map(s => { const p = shooterAt(d, s.id); return `<div class="titem" data-id="${esc(s.id)}"><div class="i"><b>${esc(standName(s))}</b>${p ? esc(p.name) : '<span class="jbad">nicht besetzt</span>'}${s.hinweis ? ` · ${esc(s.hinweis)}` : ''}</div></div>`; }).join('') || '<div class="hint">Noch keine Stände.</div>'}`);
  on(el, '[data-add]', 'click', () => startMode({type:'stand'}));
  on(el, '[data-own]', 'click', () => addStands(state.stands.map(s => ({lat:s.lat, lng:s.lng, name:s.name || '', hinweis:s.note || '', src:s.id}))));
  on(el, '[data-id]', 'click', x => showStand(x.dataset.id));
}
function addStands(list){
  if (!need()) return;
  const d = data(), has = new Set(d.staende.map(s => s.src || `${s.lat},${s.lng}`));
  const neu = list.filter(s => !has.has(s.src || `${s.lat},${s.lng}`));
  if (!neu.length) return toast(list.length ? 'Alle schon übernommen.' : 'Keine Sitze gefunden.');
  mutate(d => neu.forEach(s => d.staende.push({id:newId(), nr:nextNr(d), ...s})));
  toast(`${neu.length} Stände übernommen.`); fit();
}
$('#jFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (f.size > 3e6) return toast('Datei zu groß (max. 3 MB).');
  try {
    const gj = JSON.parse(await f.text());
    addStands((gj.features || []).filter(x => x.geometry && x.geometry.type === 'Point').map(x => ({
      lat:+x.geometry.coordinates[1], lng:+x.geometry.coordinates[0],
      name:String((x.properties || {}).name || ''), hinweis:String((x.properties || {}).note || '')}))
      .filter(s => isFinite(s.lat) && isFinite(s.lng)));
  } catch(err) { toast('Datei nicht lesbar.'); }
};

function showStand(id){
  const d = data(), s = d && d.staende.find(s => s.id === id); if (!s) return closeSheet();
  const p = shooterAt(d, id);
  const el = sheet(standName(s), () => showStand(id), `
    <label>Name<input data-n maxlength="60"></label>
    <label>Hinweise zum Schussfeld<textarea data-h rows="3"></textarea></label>
    <label>Schütze<select data-p>${opts(d.schuetzen.map(x => [x.id, x.name + (x.stand && x.stand !== id ? ` (Stand ${d.staende.find(s => s.id === x.stand).nr})` : '')]), p && p.id, '– nicht besetzt –')}</select></label>
    <div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>`);
  el.querySelector('[data-n]').value = s.name || ''; el.querySelector('[data-h]').value = s.hinweis || '';
  const set = (k, v) => mutate(d => d.staende.find(s => s.id === id)[k] = v, false);
  onVal(el, '[data-n]', x => set('name', x.value.trim()));
  onVal(el, '[data-h]', x => set('hinweis', x.value));
  onVal(el, '[data-p]', x => mutate(d => {
    d.schuetzen.forEach(o => { if (o.stand === id) o.stand = null; });
    const o = d.schuetzen.find(o => o.id === x.value); if (o) o.stand = id;
  }));
  on(el, '[data-move]', 'click', () => {
    const m = markers.get(id); moving = id; closeSheet(); m.dragging.enable(); map.panTo(m.getLatLng());
    toast('Stand an die neue Stelle ziehen.', 4000);
    m.once('dragend', () => { const [lat, lng] = ll(m.getLatLng()); moving = null;
      mutate(d => Object.assign(d.staende.find(s => s.id === id), {lat, lng}), false); });
  });
  armButton(el.querySelector('[data-rm]'), 'Wirklich entfernen?', () => {
    mutate(d => { d.staende = d.staende.filter(s => s.id !== id); alle(d).forEach(o => { if (o.stand === id) o.stand = null; }); }, false);
    showStaende();
  });
}

function showTeilnehmer(){
  if (!need()) return;
  if (!data().offen) mutate(() => {}, false);
  const d = data();
  const sortName = list => list.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const nr = p => (d.staende.find(s => s.id === p.stand) || {}).nr || 0;
  const staende = (p, cur, leer) => `<select class="grow" data-s>${opts(sortNr(d.staende).map(s => { const o = shooterAt(d, s.id); return [s.id, `Stand ${s.nr}${o && o.id !== p.id ? ' · ' + o.name : ''}`]; }), cur, leer)}</select>`;
  const rotten = (cur, leer) => `<select class="grow" data-r>${opts(d.rotten.map(r => [r.id, r.name]), cur, leer)}</select>`;
  const person = (p, rolle) => `<div class="jp" data-id="${esc(p.id)}">
    <div class="jrow"><input class="grow${rolle === 'schuetzen' && !p.stand ? ' jbad' : ''}" data-name maxlength="60" autocomplete="off" aria-label="Name">
      <button type="button" class="del" data-rm aria-label="Entfernen">×</button></div>
    <div class="seg">${ROLLEN.map(([k, t]) => `<button type="button" data-rolle="${k}"${k === rolle ? ' class="on"' : ''}>${t}</button>`).join('')}</div>
    ${rolle === 'schuetzen' ? staende(p, p.stand, 'kein Stand') : ''}
    ${rolle === 'treiber' ? `<div class="jrow">${rotten(p.rotte, 'ohne Rotte')}
      <label class="jchk"><input type="checkbox" data-hund${p.hund ? ' checked' : ''}> Hund</label></div>` : ''}
    ${rolle === 'offen' ? `<div class="jrow">${staende(p, null, 'Stand wählen')}${rotten(null, 'Rotte wählen')}</div>` : ''}</div>`;
  const ohneStand = d.schuetzen.filter(p => !p.stand).length;
  const ohneRotte = sortName(d.treiber.filter(t => !rotte(d, t.rotte)));
  const el = sheet(`Teilnehmer (${alle(d).length})`, showTeilnehmer, `
    <form class="jrow"><input class="grow" maxlength="60" placeholder="Name" autocomplete="off"><button type="submit" class="act">Hinzufügen</button></form>
    <div class="hint">${d.schuetzen.length} Schützen · ${d.treiber.length} Treiber · ${d.treiber.filter(t => t.hund).length} Hunde · ${d.offen.length} offen</div>
    ${d.offen.length ? `<div class="jh">Offen (${d.offen.length})</div>${sortName(d.offen).map(p => person(p, 'offen')).join('')}` : ''}
    <div class="jh">Schützen (${d.schuetzen.length})</div>
    ${ohneStand ? `<div class="jbad">${ohneStand} ohne Stand</div>` : ''}
    ${sortName(d.schuetzen).sort((a, b) => nr(a) - nr(b)).map(p => person(p, 'schuetzen')).join('')}
    <div class="jh">Treiber (${d.treiber.length})</div>
    ${ohneRotte.length ? `<div class="jbad">Ohne Rotte (${ohneRotte.length})</div>${ohneRotte.map(p => person(p, 'treiber')).join('')}` : ''}
    ${d.rotten.map(r => { const m = members(d, r.id); return `<div class="mitgl sp" data-rot="${esc(r.id)}">
      <div class="jrow"><span class="jdot" style="background:${okFarbe(r.farbe)}"></span><input class="grow" data-rn maxlength="40">
        <button type="button" class="del" data-rrm>Auflösen</button></div>
      <div class="hint">${m.length} Treiber · ${m.filter(t => t.hund).length} Hunde</div>
      <label>Rottenführer<select data-f>${opts(m.map(t => [t.id, t.name]), r.fuehrer, m.length ? '– wählen –' : 'noch keine Treiber')}</select></label>
      ${m.map(p => person(p, 'treiber')).join('')}</div>`; }).join('')}
    <div class="seg"><button type="button" data-newr>Neue Rotte</button></div>`);
  addForm(el, name => {
    if (alle(data()).some(p => gleich(p.name, name))) return toast(`${name} steht schon in der Liste.`, 4000);
    mutate(d => d.offen.push({id:newId(), name}));
  });
  const pid = x => x.closest('[data-id]').dataset.id, rid = x => x.closest('[data-rot]').dataset.rot;
  const treiber = (d, x) => d.treiber.find(t => t.id === pid(x));
  el.querySelectorAll('[data-name]').forEach(x => x.value = alle(d).find(p => p.id === pid(x)).name);
  onVal(el, '[data-name]', x => {
    const id = pid(x), list = alle(data()), alt = list.find(p => p.id === id).name, name = x.value.trim();
    if (name && list.some(p => p.id !== id && gleich(p.name, name))) toast(`${name} steht schon in der Liste.`, 4000);
    // ohne Neuzeichnen, damit der nächste Tipp nicht ins Leere geht
    else if (name && name !== alt) {
      mutate(d => alle(d).find(p => p.id === id).name = name, false);
      el.querySelectorAll(`option[value="${CSS.escape(String(id))}"]`).forEach(o => o.textContent = name); x.value = name;
      return;
    }
    x.value = alt;
  });
  on(el, '[data-rolle]', 'click', x => mutate(d => setRolle(d, pid(x), x.dataset.rolle)));
  onVal(el, '[data-s]', x => mutate(d => {
    const id = pid(x), other = x.value && shooterAt(d, x.value);
    alle(d).find(p => p.id === id).stand = null; setRolle(d, id, 'schuetzen');
    if (other && other.id !== id) { other.stand = null; toast(`${other.name} hat jetzt keinen Stand.`, 4000); }
    d.schuetzen.find(p => p.id === id).stand = x.value || null;
  }));
  onVal(el, '[data-hund]', x => mutate(d => treiber(d, x).hund = x.checked));
  onVal(el, '[data-r]', x => mutate(d => { setRolle(d, pid(x), 'treiber'); treiber(d, x).rotte = x.value || null; fixLeaders(d); }));
  onVal(el, '[data-f]', x => mutate(d => { rotte(d, rid(x)).fuehrer = x.value || null; fixLeaders(d); }));
  el.querySelectorAll('[data-rn]').forEach(x => x.value = rotte(d, rid(x)).name);
  onVal(el, '[data-rn]', x => { if (x.value.trim()) mutate(d => rotte(d, rid(x)).name = x.value.trim(), false); });
  on(el, '[data-newr]', 'click', () => mutate(d => d.rotten.push({id:newId(), name:`Rotte ${d.rotten.length + 1}`, farbe:FARBEN[d.rotten.length % FARBEN.length], fuehrer:null})));
  el.querySelectorAll('[data-rm]').forEach(b => armButton(b, 'Weg?', () => {
    const id = pid(b);
    mutate(d => { ROLLEN.forEach(([k]) => d[k] = d[k].filter(p => p.id !== id)); fixLeaders(d); });
  }));
  el.querySelectorAll('[data-rrm]').forEach(b => armButton(b, 'Wirklich?', () => {
    const id = rid(b);
    mutate(d => {
      d.rotten = d.rotten.filter(r => r.id !== id);
      alle(d).forEach(t => { if (t.rotte === id) t.rotte = null; });
      d.treiben.forEach(t => t.pfeile = t.pfeile.filter(p => p.rotte !== id));
    });
  }));
}

function addForm(el, add){
  const form = el.querySelector('form'), inp = form.querySelector('input');
  form.onsubmit = e => {
    e.preventDefault(); e.stopPropagation();
    const name = inp.value.trim(); if (!name) return;
    add(name); $('#jSheet form input').focus();
  };
}

// Jede Rotte braucht einen Führer aus den eigenen Leuten
function fixLeaders(d){
  d.rotten.forEach(r => { const m = members(d, r.id); if (!m.some(t => t.id === r.fuehrer)) r.fuehrer = m.length ? m[0].id : null; });
}
function showTreiben(){
  if (!need()) return;
  const d = data(), t = treiben();
  const el = sheet('Treiben', showTreiben, `
    <div class="seg">${d.treiben.map(x => `<button type="button" data-t="${esc(x.id)}" class="${x === t ? 'on' : ''}">${esc(x.name)}</button>`).join('')}
      <button type="button" data-newt>+ Treiben</button></div>
    ${t ? `<label>Name<input data-f="name" maxlength="40"></label>
      <div class="jrow"><label class="grow">Beginn<input data-f="start" type="time"></label><label class="grow">Ende<input data-f="ende" type="time"></label></div>
      <div class="jh">Pfeile je Rotte</div>
      ${d.rotten.map(r => `<div class="mitgl sp" data-rot="${esc(r.id)}"><div class="jrow"><span class="jdot" style="background:${okFarbe(r.farbe)}"></span><span class="grow">${esc(r.name)}</span>
          <button type="button" class="del" data-draw>Pfeil zeichnen</button></div>
        ${t.pfeile.filter(p => p.rotte === r.id).map((p, i) => `<div class="row" data-p="${esc(p.id)}"><span class="ha">Pfeil ${i + 1}</span><button type="button" class="del" data-rm>Löschen</button></div>`).join('')}</div>`).join('')
        || '<div class="hint">Zuerst unter „Teilnehmer“ eine Rotte anlegen.</div>'}
      <div class="row"><span></span><button type="button" class="del" data-rmt>Treiben löschen</button></div>` : '<div class="hint">Noch kein Treiben angelegt.</div>'}`);
  on(el, '[data-newt]', 'click', () => { const id = newId(); J.treiben = id; mutate(d => d.treiben.push({id, name:`Treiben ${d.treiben.length + 1}`, start:'', ende:'', pfeile:[]})); });
  on(el, '[data-t]', 'click', x => { J.treiben = x.dataset.t; save(); drawMap(); showTreiben(); });
  if (!t) return;
  const cur = d => d.treiben.find(x => x.id === t.id);
  el.querySelectorAll('[data-f]').forEach(x => { x.value = t[x.dataset.f] || ''; x.onchange = () => mutate(d => cur(d)[x.dataset.f] = x.value, false); });
  on(el, '[data-draw]', 'click', x => startMode({type:'pfeil', treiben:t.id, rotte:x.closest('[data-rot]').dataset.rot, pts:[]}));
  el.querySelectorAll('[data-rm]').forEach(b => armButton(b, 'Wirklich?', () => {
    const id = b.closest('[data-p]').dataset.p;
    mutate(d => cur(d).pfeile = cur(d).pfeile.filter(p => p.id !== id));
  }));
  armButton(el.querySelector('[data-rmt]'), 'Wirklich löschen?', () => { J.treiben = null; mutate(d => d.treiben = d.treiben.filter(x => x.id !== t.id)); });
}

/* ---------- Drucken / PDF (ein A4-Blatt, Vorder- und Rückseite) ---------- */
// Wörtlich aus dem Jagdheft – nicht umformulieren
const REGELN_TITEL = 'Hauptregeln für das Verhalten der Jäger auf Treibjagden und sonstigen Gesellschaftsjagden';
const REGELN = [
  'Das Gewehr ist außerhalb eines Treibens stets mit der Mündung nach oben zu tragen.',
  'Das Gewehr darf nur während der tatsächlichen Jagdausübung (des Treibens, der Suche usw.) geladen sein, ist aber nach Beendigung der Jagdausübung sofort zu entladen. Ist das Entladen nicht möglich, so ist dies dem Jagdleiter alsbald mitzuteilen.',
  'Der Jäger hat seinen Stand den beiden Nachbarn genau zu bezeichnen und darf ihn ohne vorherige Benachrichtigung nicht ändern.',
  'Der Stand darf vor Beendigung des Treibens nicht verlassen werden, wenn nicht der Jagdleiter etwas anderes bestimmt.',
  'Wenn sich Jäger oder Treiber in Gefahr bringender Nähe befinden, darf in Richtung dieser Personen weder geschossen noch angeschlagen werden; das Durchziehen durch die Schützen- oder Treiberlinie mit angeschlagenem Gewehr ist verboten.',
  'Das Schießen mit der Kugel in das Treiben hinein ist nur mit ausdrücklicher Genehmigung des Jagdleiters erlaubt.',
  'Bei Kesseltreiben darf auf das Signal „Treiber rein“ nicht mehr in den Kessel geschossen werden.',
  'Nach Beendigung des Treibens und nach Versammlung der Jäger oder Treiber darf nicht mehr geschossen werden.',
  'Niemand darf einen Schuss abgeben, bevor er das betreffende Stück Wild genau angesprochen (erkannt) hat.',
  'In allen besonderen Gefahrenfällen, z. B. vor dem Überschreiten von Geländehindernissen (Gräben, Zäunen), vor Besteigen oder Verlassen eines Hochsitzes sowie vor Rückkehr zum Versammlungsplatz oder zu den Wagen usw. ist das Gewehr zu entladen.'
];
const REGELN_SCHLUSS = 'Im Übrigen wird auf die Unfallverhütungsvorschrift „Jagd“ der Landwirtschaftlichen Berufsgenossenschaften in der jeweils aktuellen Fassung hingewiesen.';
// Nicht Teil der 10 Regeln
const WARNKLEIDUNG = 'Warnkleidung: Schützen, Treiber und Hunde tragen großflächige Oberbekleidung in Signalfarbe, zum Beispiel Warnwesten. Ein bloßes Signalhutband oder eine kleine Armbinde reicht dafür nicht aus.';
const STRICHE = ['', '14 8', '3 7', '18 6 3 6'];

/* ---------- Kontrolle am Jagdtag (Abhaken) ---------- */
const PRUEF = [['jagdschein', 'Jagdschein'], ['nachweis', 'Schießnachweis'], ['belehrt', 'Belehrung']];
const offenBei = p => PRUEF.some(([k]) => !p[k]) || !p.kosten;
const nachStand = d => {
  const nr = p => (d.staende.find(s => s.id === p.stand) || {}).nr || 999;
  return d.schuetzen.map(p => ({p, nr:nr(p)})).sort((a, b) => a.nr - b.nr || a.p.name.localeCompare(b.p.name));
};
function showKontrolle(){
  if (!need()) return;
  const d = data(), offen = d.schuetzen.filter(offenBei).length;
  const el = sheet('Kontrolle', showKontrolle, `
    <div class="${offen ? 'jbad' : 'hint'}">${d.schuetzen.length ? offen ? `Bei ${offen} von ${d.schuetzen.length} Schützen fehlt noch etwas` : 'Alle Schützen vollständig' : 'Noch keine Schützen.'}</div>
    ${nachStand(d).map(({p, nr}) => `<div class="mitgl sp" data-id="${esc(p.id)}"><b>${nr < 999 ? `Nr.${nr} ` : ''}${esc(p.name)}</b>
      <div class="jrow jpruef">${PRUEF.map(([k, t]) => `<label class="jchk"><input type="checkbox" data-k="${k}"${p[k] ? ' checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="jrow jpruef"><label class="jchk"><input type="checkbox" data-k="lotto"${p.lotto ? ' checked' : ''}> Kreaturenlotto</label><input class="grow" data-t="lottonr" placeholder="Nummer" maxlength="20" value="${esc(p.lottonr || '')}"></div>
      <div class="jrow jpruef"><label class="jchk"><input type="checkbox" data-k="kosten"${p.kosten ? ' checked' : ''}> Jagdbetriebskosten</label><input class="grow" data-t="betrag" placeholder="Betrag in €" inputmode="decimal" maxlength="20" value="${esc(p.betrag || '')}"></div></div>`).join('')}
    <div class="seg"><button type="button" data-liste>Liste drucken</button></div>`);
  onVal(el, '[data-k]', x => mutate(d => d.schuetzen.find(p => p.id === x.closest('[data-id]').dataset.id)[x.dataset.k] = x.checked));
  onVal(el, '[data-t]', x => mutate(d => d.schuetzen.find(p => p.id === x.closest('[data-id]').dataset.id)[x.dataset.t] = x.value.trim(), false));
  on(el, '[data-liste]', 'click', showListe);
}
function showListe(){
  const d = data(); closeSheet();
  const box = openPrint(`<section class="jseite liste">
    <h1>Kontrolle – ${esc(d.titel || 'Drückjagd')} – ${esc(fmtDate(d.datum))}</h1>
    <table><thead><tr><th>Stand</th><th>Schütze</th><th>Jagd&shy;schein</th><th>Schieß&shy;nachweis</th><th>Beleh&shy;rung</th><th class="pz">Kreaturen&shy;lotto Nr.</th><th class="pz">Betriebs&shy;kosten €</th><th class="pu">Unterschrift</th></tr></thead>
    <tbody>${nachStand(d).map(({p, nr}) => `<tr><td>${nr < 999 ? nr : '–'}</td><td>${esc(p.name)}</td>${PRUEF.map(([k]) => `<td class="pk">${p[k] ? '☒' : '☐'}</td>`).join('')}<td class="pz"><span class="pb">${p.lotto ? '☒' : '☐'}</span> ${esc(p.lottonr || '')}</td><td class="pz"><span class="pb">${p.kosten ? '☒' : '☐'}</span> ${esc(p.betrag || '')}</td><td></td></tr>`).join('')}
    ${'<tr><td></td><td></td><td class="pk">☐</td><td class="pk">☐</td><td class="pk">☐</td><td class="pz"><span class="pb">☐</span></td><td class="pz"><span class="pb">☐</span></td><td></td></tr>'.repeat(3)}</tbody></table>
    <p class="psig">Jagdleiter: ${esc(d.leiter || '')} ______________________</p>
  </section>`, 'A4');
  box.querySelector('[data-go]').disabled = false;
}
// Druckvorschau öffnen (Teilnehmerblatt und Kontrollliste)
function openPrint(seiten, hinweis){
  const box = $('#jPrint');
  box.innerHTML = `<div class="pbar"><button type="button" data-close>Zurück</button><span data-state>${hinweis}</span><button type="button" data-go disabled>Drucken / PDF</button></div>${seiten}`;
  box.style.setProperty('--pz', Math.min(1, (innerWidth - 24) / 794)); // schmale Bildschirme: ganze Seite zeigen
  box.hidden = false; box.scrollTop = 0; document.body.classList.add('printing');
  box.querySelector('[data-close]').onclick = closePrint;
  box.querySelector('[data-go]').onclick = () => window.print();
  return box;
}

let pMap = null, pTiles = null;
function closePrint(){
  if (pMap) { pMap.remove(); pMap = pTiles = null; }
  $('#jPrint').hidden = true; document.body.classList.remove('printing');
}
function printArrow(m, pts, dash, color){
  const style = {interactive:false, pmIgnore:true};
  L.polyline(pts, {...style, color:'#000', weight:7, opacity:1, dashArray:dash, lineCap:'butt'}).addTo(m);
  L.polyline(pts, {...style, color, weight:4, opacity:1, dashArray:dash, lineCap:'butt'}).addTo(m);
  const a = m.project(pts[pts.length - 2], 18), b = m.project(pts[pts.length - 1], 18);
  const deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  L.marker(pts[pts.length - 1], {...style, icon:L.divIcon({className:'ph', iconSize:[24,24], iconAnchor:[12,12],
    html:`<svg viewBox="0 0 28 28" style="transform:rotate(${deg}deg)"><path d="M26 14L4 3l6 11-6 11z" fill="${color}" stroke="#000" stroke-width="2"/></svg>`})}).addTo(m);
}
// Lange Kartenschilder umbrechen und ihre Größe schätzen
const umbruch = (text, max = 14) => String(text).split(/\s+/).filter(Boolean).reduce((z, w) => {
  if (z.length && `${z[z.length - 1]} ${w}`.length <= max) z[z.length - 1] += ` ${w}`; else z.push(w);
  return z;
}, []);
const schild = zeilen => ({w:Math.max(...zeilen.map(z => z.length)) * 5.2 + 8, h:zeilen.length * 11 + 3, html:`<span>${zeilen.map(esc).join('<br>')}</span>`});
// Beschriftung am Anfang des Pfeils: in der Karte, möglichst ohne Stände oder andere Schilder zu verdecken
function printLabel(m, pts, zeilen, belegt){
  const c = m.latLngToContainerPoint(pts[0]), size = m.getSize(), {w, h, html} = schild(zeilen);
  let best, bestCost = Infinity;
  for (const [dx, dy] of [[0, 0], [0, -20], [0, 20], [w / 2, 0], [-w / 2, 0], [w / 2, -20], [-w / 2, -20], [w / 2, 20], [-w / 2, 20], [0, -40], [0, 40]]) {
    const x = Math.max(w / 2 + 3, Math.min(size.x - w / 2 - 3, c.x + dx)), y = Math.max(h, Math.min(size.y - h, c.y + dy));
    const cost = belegt.filter(b => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < (b.h + h) / 2).length;
    if (cost < bestCost) { best = {x, y, w, h}; bestCost = cost; }
    if (!cost) break;
  }
  belegt.push(best);
  L.marker(m.containerPointToLatLng([best.x, best.y]), {interactive:false, pmIgnore:true, zIndexOffset:500,
    icon:L.divIcon({className:'pl', iconSize:[0,0], html})}).addTo(m);
}
// Standpunkte, die sich verdecken würden, auseinanderrücken (Karten-Pixel; ox/oy = echte Lage)
function entzerren(pts){
  const p = pts.map(c => ({x:c.x, y:c.y, ox:c.x, oy:c.y, w:24, h:24}));
  for (let n = 0; n < 400; n++) for (let i = 0; i < p.length; i++) for (let k = i + 1; k < p.length; k++) {
    const a = p[i], b = p[k], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    if (l >= 27) continue;
    const ux = l ? dx / l : 1, uy = l ? dy / l : 0, s = (27 - l) / 2;
    a.x -= ux * s; a.y -= uy * s; b.x += ux * s; b.y += uy * s;
  }
  return p;
}
const trifft = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 2;
// Freien Platz für ein Namensschild: schrittweise weiter vom Punkt weg, die Linie dorthin soll möglichst nichts kreuzen
function freierPlatz(punkt, w, h, size, punkte, belegt){
  for (let r = 0; r < 300; r += 6) {
    let best = null, bestCost = Infinity;
    for (let a = 0; a < 24; a++) {
      const cx = Math.cos(a / 12 * Math.PI), cy = Math.sin(a / 12 * Math.PI);
      const p = {x:punkt.x + cx * (w / 2 + 15 + r), y:punkt.y + cy * (h / 2 + 15 + r), w, h};
      if (p.x - w / 2 < 2 || p.x + w / 2 > size.x - 2 || p.y - h / 2 < 2 || p.y + h / 2 > size.y - 2 || belegt.some(o => trifft(p, o))) continue;
      let cost = Math.abs(cy);
      for (let t = 2; t < 9; t++) {
        const q = {x:punkt.x + (p.x - punkt.x) * t / 10, y:punkt.y + (p.y - punkt.y) * t / 10, w:0, h:0};
        cost += 10 * belegt.filter(o => o !== punkt && trifft(q, o)).length;
      }
      if (cost < bestCost) { best = p; bestCost = cost; }
    }
    if (best && (bestCost < 10 || r > 90)) return best;
  }
  return {x:punkt.x, y:punkt.y + 21, w, h};
}
function printLinie(m, a, b){
  const pts = [a, b].map(p => m.containerPointToLatLng([p.x, p.y])), style = {interactive:false, pmIgnore:true};
  L.polyline(pts, {...style, color:'#fff', weight:3, opacity:1}).addTo(m);
  L.polyline(pts, {...style, color:'#000', weight:1, opacity:1}).addTo(m);
}
// leiter = true: Namen an den Ständen (Jagdleiter); sonst nur Standnummern (Schützen)
function showPrint(leiter){
  if (!need()) return;
  closeSheet(); if (mode) stopMode();
  const d = data(), besetzt = sortNr(d.staende).filter(s => shooterAt(d, s.id));
  const name = id => (d.treiber.find(t => t.id === id) || {}).name;
  const zeit = [['Treffen', d.treffen], ['Beginn', d.beginn], ['Ende', d.ende]].filter(x => x[1]).map(x => `${x[0]} ${x[1]} Uhr`).join(' · ');
  const feld = (k, v) => `<div><b>${k}:</b> ${esc(v || '–')}</div>`;
  const rotten = d.rotten.map(r => {
    const m = members(d, r.id), andere = m.filter(t => t.id !== r.fuehrer);
    const hund = t => t.name + (t.hund ? ' (Hund)' : '');
    const f = m.find(t => t.id === r.fuehrer);
    return `<div><b>${esc(r.name)}</b> – Führer: ${f ? esc(hund(f)) : '–'}${andere.length ? ` · Treiber: ${esc(andere.map(hund).join(', '))}` : ''} · Hunde: ${m.filter(t => t.hund).length}</div>`;
  }).join('');
  const treib = d.treiben.map((t, i) => `${esc(t.name)}${t.start || t.ende ? ` ${esc(t.start || '')}–${esc(t.ende || '')}` : ''}`).join(' · ');
  const box = openPrint(`
    <section class="jseite front">
      <h1>${esc(d.titel || 'Drückjagd')} – ${esc(fmtDate(d.datum))}</h1>
      <div class="pkopf">${feld('Zeiten', zeit)}${feld('Treffpunkt', d.treffpunkt)}${feld('Jagdleiter', d.leiter)}${feld('Notfallnummer', d.notfall)}${d.schuessel || d.schuesselzeit ? feld('Schüsseltreiben', [d.schuesselzeit && `${d.schuesselzeit} Uhr`, d.schuessel].filter(Boolean).join(', ')) : ''}</div>
      <div id="pKarte"></div>
      <div class="pq">${treib ? `Treiben: ${treib}` : ''}<span>Karte: © <span data-attr></span></span></div>
    </section>
    <section class="jseite back">
      <h2>Schützen</h2>
      <div class="pst">${besetzt.map(s => `<div>${esc(standName(s))} → <b>${esc(shooterAt(d, s.id).name)}</b></div>`).join('') || '<div>Keine besetzten Stände.</div>'}</div>
      ${rotten ? `<h2>Rotten</h2>${rotten}` : ''}
      ${d.freigaben ? `<h2>Freigaben</h2><div class="pfrei">${esc(d.freigaben)}</div>` : ''}
      <p class="pwarn">${esc(WARNKLEIDUNG)}</p>
      <h2>${esc(REGELN_TITEL)}</h2>
      <ol>${REGELN.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
      <p>${esc(REGELN_SCHLUSS)}</p>
    </section>`, 'Karte lädt…');

  // Karte mit fester Größe, damit Vorschau und Ausdruck gleich aussehen
  pMap = L.map('pKarte', {zoomControl:false, attributionControl:false, zoomSnap:.25, dragging:false, touchZoom:false,
    scrollWheelZoom:false, doubleClickZoom:false, boxZoom:false, keyboard:false, fadeAnimation:false, zoomAnimation:false});
  const osm = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const pts = besetzt.map(s => [s.lat, s.lng]).concat(...d.treiben.map(t => [].concat(...t.pfeile.map(p => p.pts))));
  if (pts.length) pMap.fitBounds(pts, {padding:[75, 30], maxZoom:17}); else pMap.setView(map.getCenter(), map.getZoom());
  pTiles = L.tileLayer(osm, {maxZoom:19}).addTo(pMap);
  box.querySelector('[data-attr]').textContent = 'OpenStreetMap-Mitwirkende';
  const ready = () => { const b = box.querySelector('[data-go]'); if (!b) return; b.disabled = false; box.querySelector('[data-state]').textContent = 'A4, beidseitig (lange Kante)'; };
  pTiles.on('load', ready); setTimeout(ready, 6000);
  const punkte = entzerren(besetzt.map(s => pMap.latLngToContainerPoint([s.lat, s.lng])));
  const belegt = punkte.slice(), size = pMap.getSize();
  punkte.forEach(p => {
    if (Math.hypot(p.x - p.ox, p.y - p.oy) <= 3) return;
    printLinie(pMap, {x:p.ox, y:p.oy}, p);
    L.circleMarker(pMap.containerPointToLatLng([p.ox, p.oy]), {interactive:false, pmIgnore:true, radius:2.5, stroke:false, fillColor:'#000', fillOpacity:1}).addTo(pMap);
  });
  if (leiter) {
    // die dichtesten Stände zuerst, solange um sie noch Platz ist
    const dichte = p => punkte.filter(o => Math.hypot(o.x - p.x, o.y - p.y) < 60).length;
    besetzt.map((s, i) => ({s, p:punkte[i]})).sort((a, b) => dichte(b.p) - dichte(a.p)).forEach(({s, p}) => {
      const {html} = schild(umbruch(`${s.nr} ${shooterAt(d, s.id).name}`));
      const marker = L.marker(pMap.containerPointToLatLng([p.x, p.y]), {interactive:false, pmIgnore:true, zIndexOffset:900,
        icon:L.divIcon({className:'pl pn', iconSize:[0,0], html})}).addTo(pMap);
      const span = marker.getElement().firstChild, platz = freierPlatz(p, span.offsetWidth, span.offsetHeight, size, punkte, belegt);
      belegt.push(platz);
      marker.setLatLng(pMap.containerPointToLatLng([platz.x, platz.y]));
      printLinie(pMap, p, platz);
    });
  }
  d.treiben.forEach((t, i) => t.pfeile.forEach(p => {
    const r = rotte(d, p.rotte);
    printArrow(pMap, p.pts, STRICHE[i % STRICHE.length], okFarbe(r && r.farbe, "#ff9f1c"));
    printLabel(pMap, p.pts, [...(d.treiben.length > 1 || !r ? [t.name] : []), ...(r ? umbruch(r.name) : [])], belegt);
  }));
  besetzt.forEach((s, i) => L.marker(pMap.containerPointToLatLng([punkte[i].x, punkte[i].y]), {interactive:false, pmIgnore:true, zIndexOffset:1000,
    icon:L.divIcon({className:'pst-ic', iconSize:[24,24], iconAnchor:[12,12], html:`<div>${esc(s.nr)}</div>`})}).addTo(pMap));
}
document.head.insertAdjacentHTML('beforeend', `<style>
  #jPrint{position:fixed;inset:0;z-index:2500;overflow:auto;background:#555;padding:calc(8px + env(safe-area-inset-top)) 0 24px}
  #jPrint[hidden]{display:none}
  #jPrint .pbar{display:flex;gap:10px;align-items:center;justify-content:space-between;width:190mm;max-width:100%;margin:0 auto 8px;padding:0 8px;box-sizing:border-box;color:#fff}
  #jPrint .pbar button{min-height:44px;padding:0 14px;border-radius:10px;border:0;background:#fff;color:#000;font-weight:700;cursor:pointer}
  #jPrint .pbar button:disabled{opacity:.5}
  .jseite{width:190mm;height:265mm;box-sizing:content-box;padding:8mm 10mm;margin:0 auto 12px;background:#fff;color:#000;overflow:hidden;
    font:9pt/1.3 Arial,Helvetica,sans-serif;text-align:left}
  .jseite.liste{height:auto;min-height:265mm;overflow:visible}
  .liste table{width:100%;border-collapse:collapse;font-size:9pt}
  .liste .pz{width:22mm;white-space:nowrap}
  .liste .pb{font-size:14pt}
  .liste td:nth-child(2){min-width:36mm}
  .liste th,.liste td{border:1px solid #000;padding:0 1.5mm;height:6.5mm;text-align:left}
  .liste tr{break-inside:avoid}
  .liste .pk{text-align:center;font-size:14pt}
  .liste .pu{width:30mm}
  .liste .psig{margin-top:8mm;font-size:10pt}
  #jSheet .jpruef{flex-wrap:wrap;column-gap:16px}
  .jseite h1{margin:0 0 2mm;font:700 18pt/1.15 Arial,Helvetica,sans-serif}
  .jseite h2{margin:3mm 0 1mm;font:700 10pt/1.25 Arial,Helvetica,sans-serif}
  .jseite p{margin:1.5mm 0}
  .jseite.front{display:flex;flex-direction:column}
  .pkopf{font-size:11pt;line-height:1.4}
  #pKarte{flex:1;margin-top:3mm;border:1px solid #000;background:#fff}
  .pq{display:flex;justify-content:space-between;gap:4mm;margin-top:1mm;font-size:8pt}
  .pq>span{margin-left:auto}
  .pst{display:grid;grid-template-columns:repeat(3,1fr);gap:0 4mm}
  .pfrei{white-space:pre-wrap}
  .pwarn{border:2px solid #e65c00;background:#ffe0b2;padding:1.5mm 2mm;font-weight:700;margin-top:3mm!important}
  .jseite ol{margin:0;padding-left:6mm}
  .pst-ic div{width:24px;height:24px;box-sizing:border-box;border-radius:50%;background:#2e7d46;border:2.5px solid #fff;box-shadow:0 0 0 1px #000;color:#fff;font:700 12px/19px Arial,sans-serif;text-align:center}
  .ph svg{width:24px;height:24px;display:block}
  .pl span{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;background:#fff;color:#000;border:1px solid #000;border-radius:3px;padding:0 3px;text-align:center;font:700 9px/11px Arial,sans-serif}
  @media screen{.jseite{zoom:var(--pz,1)}}
  @media print{
    @page{size:A4 portrait;margin:10mm}
    html,body{height:auto!important;overflow:visible!important;background:#fff!important;margin:0!important}
    body.printing>*:not(#jPrint){display:none!important}
    #jPrint{position:static;overflow:visible;background:none;padding:0}
    #jPrint .pbar{display:none}
    .jseite{margin:0 auto;padding:0;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .jseite.front{break-after:page}
    .jseite.liste{break-inside:auto;min-height:0}
  }
</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="jPrint" hidden></div>');

/* ---------- Modus und Menü ---------- */
function fit(){ if (group.getLayers().length) map.fitBounds(group.getBounds(), {padding:[40, 40], maxZoom:17}); }
function setMode(onOff){
  RW.prepare(); closeSheet(); if (mode) stopMode(); $('#jMenu').hidden = true; moving = null;
  active = onOff; if (!onOff) closePrint();
  document.body.classList.toggle('hunt', onOff);
  for (const l of RW.ownLayers) { if (onOff) map.removeLayer(l); else l.addTo(map); }
  if (onOff) {
    if (!jagd() && liveJagden()[0]) J.cur = liveJagden()[0].id;
    group.addTo(map); drawMap(); title(); fit(); queueSync(100);
    if (!data()) showJagd();
  } else map.removeLayer(group);
  status();
}
$('#bHunt').onclick = () => { RW.showMenu(false); setMode(true); };
const SEITEN = {jagd:showJagd, staende:showStaende, teilnehmer:showTeilnehmer, treiben:showTreiben};
$('#jBar').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  e.stopPropagation(); if (mode) stopMode();
  if (b.id !== 'jMore') { $('#jMenu').hidden = true; return SEITEN[b.dataset.go](); }
  const menu = $('#jMenu');
  menu.innerHTML = `<button type="button" data-a="back">Ansitzkarte</button>
    <button type="button" data-a="load">Stände laden (GeoJSON)</button>
    <button type="button" data-a="pruef">Kontrolle (Abhaken)</button>
    <button type="button" data-a="print">Ausdruck Jagdleiter</button>
    <button type="button" data-a="printS">Ausdruck Schützen</button>
    <button type="button" data-a="night">Nachtmodus</button>`;
  menu.hidden = !menu.hidden;
};
document.addEventListener('click', e => {
  const b = e.target.closest('#jMenu button');
  $('#jMenu').hidden = true;
  if (!b) return;
  if (b.dataset.a === 'back') setMode(false);
  if (b.dataset.a === 'load') $('#jFile').click();
  if (b.dataset.a === 'pruef') showKontrolle();
  if (b.dataset.a === 'print') showPrint(true);
  if (b.dataset.a === 'printS') showPrint(false);
  if (b.dataset.a === 'night') $('#bNight').click();
});
$('#jSync').onclick = () => { syncErr = null; sync(); };

/* ---------- Konto ---------- */
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  // Gästedaten beim Abmelden oder Kontowechsel vom Gerät löschen
  if (ev === 'SIGNED_OUT' || (id && id !== J.user)) {
    if (active) setMode(false);
    J = EMPTY(); J.user = id; save(); gate();
  }
  if (id) queueSync(700);
}, 0));
addEventListener('online', () => queueSync(700));
addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync(700); });
setInterval(() => { if (active && document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);
gate(); status();
})();
