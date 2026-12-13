/* Modul „Drückjagdplanung“ (nur Admin): Jagden mit Ständen, Schützen, Treibern/Rotten und Treiben.
   Eine Zeile je Jagd in der Tabelle drueckjagden. Local-first: sofort lokal gespeichert, neueres updated_at gewinnt. */
(() => {
'use strict';
const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

const FARBEN = ['#ff9f1c', '#3da5ff', '#e84ad0', '#7ee04a', '#ffe135', '#ff5a4a'];

/* ---------- Speicher ---------- */
const LS = 'drueckjagd.v1';
const EMPTY = () => ({user:null, admin:false, cur:null, treiben:null, jagden:[]});
let J = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) J = Object.assign(J, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(J)); } catch(e) { toast('Speicher voll – nicht gesichert.', 5000); } };

const liveJagden = () => J.jagden.filter(j => !j.deleted).sort((a, b) => (b.data.datum || '9').localeCompare(a.data.datum || '9'));
const jagd = () => J.jagden.find(j => j.id === J.cur && !j.deleted);
const data = () => jagd() && jagd().data;
const treiben = () => { const d = data(); return d && (d.treiben.find(t => t.id === J.treiben) || d.treiben[0]); };
const fmtDate = s => s ? new Date(s).toLocaleDateString('de-DE') : 'ohne Datum';
const jTitle = d => [d.titel || 'Drückjagd', fmtDate(d.datum)].join(' · ');
const blank = () => ({titel:'', datum:'', treffen:'', beginn:'', ende:'', treffpunkt:'', tp:null, leiter:'', notfall:'', freigaben:'', notiz:'',
  staende:[], schuetzen:[], rotten:[], treiber:[], treiben:[]});
const standName = s => `Stand ${s.nr}${s.name ? ` (${s.name})` : ''}`;
const sortNr = list => list.slice().sort((a, b) => a.nr - b.nr);
const nextNr = d => d.staende.reduce((n, s) => Math.max(n, s.nr), 0) + 1;
const shooterAt = (d, standId) => d.schuetzen.find(p => p.stand === standId);
const rotte = (d, id) => d.rotten.find(r => r.id === id);
const members = (d, id) => d.treiber.filter(t => t.rotte === id);

function touched(j){ j.updated_at = new Date().toISOString(); j.dirty = true; save(); queueSync(1200); }
// Änderung an der aktuellen Jagd; redraw=false lässt das Formular stehen (Tabulator/Tippen)
function mutate(fn, redraw = true){
  const j = jagd(); if (!j) return;
  fn(j.data); touched(j); drawMap(); title();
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
    J.admin = !!me.data && me.data.rolle === 'admin'; save(); gate();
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
  .sp .jp{flex-wrap:wrap;border-top:1px solid var(--line);padding-top:6px}
  .sp .jp>select{order:9;flex-basis:100%;max-width:100%}
  .sp .jchk{display:flex;flex-direction:row;align-items:center;gap:8px;min-height:40px;color:var(--fg);font-size:15px}
  .sp .jchk input{width:22px;height:22px;min-height:0;margin:0;accent-color:var(--accent)}
  .jdot{width:14px;height:14px;border-radius:50%;flex:none}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="jTop">
  <h1>Drückjagdplanung</h1>
  <div id="jBar">
    <button class="tb" data-go="jagd">${ico('<path d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h5"/>')}<span>Jagd</span></button>
    <button class="tb" data-go="staende">${ico('<path d="M6 21l3-18h6l3 18M8 9h8M7 15h10"/>')}<span>Stände</span></button>
    <button class="tb" data-go="schuetzen">${ico('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>')}<span>Schützen</span></button>
    <button class="tb" data-go="treiber">${ico('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M15 14c3 0 6 2 6 5"/>')}<span>Treiber</span></button>
    <button class="tb" data-go="treiben">${ico('<path d="M4 18C9 18 9 6 14 6h6M16 2l4 4-4 4"/>')}<span>Treiben</span></button>
    <button class="tb more" id="jMore">${ico('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')}<span>Mehr</span></button>
  </div>
  <button id="jSync" class="pill">…</button>
</div>
<div id="jMenu" hidden></div>
<div id="jSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body"></div></div></div>
<div id="jDraw" hidden><div></div><div class="seg"></div></div>
<input type="file" id="jFile" accept=".json,.geojson,application/json,application/geo+json" hidden>`);
$('#bTasks').insertAdjacentHTML('afterend', '<button id="bHunt" role="menuitem" hidden>Drückjagdplanung <small>nur Admin</small></button>');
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
  if (t) for (const p of t.pfeile) arrow(p.pts, (rotte(d, p.rotte) || {}).farbe || '#fff', group);
  if (mode && mode.type === 'pfeil') {
    arrow(mode.pts, (rotte(d, mode.rotte) || {}).farbe || '#fff', group);
    for (const p of mode.pts) L.circleMarker(p, {pmIgnore:true, interactive:false, radius:5, color:'#000', weight:1, fillColor:'#fff', fillOpacity:1}).addTo(group);
  }
  if (d.tp) L.marker(d.tp, {pmIgnore:true, interactive:false, icon:L.divIcon({className:'jtp', iconSize:[28,28], html:'★'})}).addTo(group);
  for (const s of d.staende) {
    const p = shooterAt(d, s.id);
    const m = L.marker([s.lat, s.lng], {pmIgnore:true, icon:L.divIcon({className:'stand-ic', iconSize:[30,30], iconAnchor:[15,15],
      html:`<div class="jst${p ? '' : ' free'}">${s.nr}</div><div class="lbl">${esc(p ? p.name : '')}</div>`})}).addTo(group);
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
    : mode.type === 'tp' ? 'Treffpunkt auf der Karte antippen.' : `Stand ${nextNr(data())} antippen.`;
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
const opts = (list, cur, empty) => `<option value="">${empty}</option>` + list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
// Ohne Jagd führen alle Knöpfe zur Jagd-Seite
const need = () => { if (data()) return true; showJagd(); toast('Zuerst eine Jagd anlegen.'); return false; };

function showJagd(){
  const d = data(), list = liveJagden();
  const feld = (k, label, type = 'text') => `<label>${label}<input data-f="${k}" type="${type}" maxlength="120"></label>`;
  const el = sheet('Jagd', showJagd, `
    ${list.length > 1 ? `<label>Ausgewählte Jagd<select data-pick>${list.map(j => `<option value="${j.id}"${j.id === J.cur ? ' selected' : ''}>${esc(jTitle(j.data))}</option>`).join('')}</select></label>` : ''}
    <div class="seg"><button type="button" data-new>Neue Jagd</button>${d ? '<button type="button" data-copy>Als Vorlage kopieren</button>' : ''}</div>
    ${d ? `<label class="jchk"><input type="checkbox" data-people> Beim Kopieren Personen mitnehmen</label>
      ${feld('titel', 'Bezeichnung')}${feld('datum', 'Datum', 'date')}
      <div class="jrow">${feld('treffen', 'Treffen', 'time')}${feld('beginn', 'Beginn', 'time')}${feld('ende', 'Ende', 'time')}</div>
      ${feld('treffpunkt', 'Treffpunkt')}
      <div class="row"><span class="ha">${d.tp ? '★ auf der Karte gesetzt' : 'Nicht auf der Karte'}</span><button type="button" class="del" data-tp>Auf Karte setzen</button></div>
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
    if (!people) { c.schuetzen = []; c.treiber = []; c.rotten.forEach(r => r.fuehrer = null); }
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
    ${sortNr(d.staende).map(s => { const p = shooterAt(d, s.id); return `<div class="titem" data-id="${s.id}"><div class="i"><b>${esc(standName(s))}</b>${p ? esc(p.name) : '<span class="jbad">nicht besetzt</span>'}${s.hinweis ? ` · ${esc(s.hinweis)}` : ''}</div></div>`; }).join('') || '<div class="hint">Noch keine Stände.</div>'}`);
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
    <label>Nummer<input data-nr type="number" min="1" inputmode="numeric"></label>
    <label>Name<input data-n maxlength="60"></label>
    <label>Hinweise zum Schussfeld<textarea data-h rows="3"></textarea></label>
    <label>Schütze<select data-p>${opts(d.schuetzen.map(x => [x.id, x.name + (x.stand && x.stand !== id ? ` (Stand ${d.staende.find(s => s.id === x.stand).nr})` : '')]), p && p.id, '– nicht besetzt –')}</select></label>
    <div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>`);
  el.querySelector('[data-nr]').value = s.nr; el.querySelector('[data-n]').value = s.name || ''; el.querySelector('[data-h]').value = s.hinweis || '';
  const set = (k, v) => mutate(d => d.staende.find(s => s.id === id)[k] = v, false);
  onVal(el, '[data-nr]', x => {
    const n = parseInt(x.value, 10);
    if (!(n > 0)) return;
    if (data().staende.some(o => o.id !== id && o.nr === n)) toast(`Nummer ${n} gibt es schon.`);
    set('nr', n);
  });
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
    mutate(d => { d.staende = d.staende.filter(s => s.id !== id); d.schuetzen.forEach(o => { if (o.stand === id) o.stand = null; }); }, false);
    showStaende();
  });
}

function showSchuetzen(){
  if (!need()) return;
  const d = data(), ohne = d.schuetzen.filter(p => !p.stand).length;
  const nr = p => (d.staende.find(s => s.id === p.stand) || {}).nr || 0;
  const list = d.schuetzen.slice().sort((a, b) => nr(a) - nr(b) || a.name.localeCompare(b.name));
  const el = sheet(`Schützen (${d.schuetzen.length})`, showSchuetzen, `
    <form class="jrow"><input class="grow" maxlength="60" placeholder="Name" autocomplete="off"><button type="submit" class="act">Hinzufügen</button></form>
    ${ohne ? `<div class="jbad">${ohne} ohne Stand</div>` : ''}
    ${list.map(p => `<div class="jrow" data-id="${p.id}"><span class="grow${p.stand ? '' : ' jbad'}">${esc(p.name)}</span>
      <select data-s>${opts(sortNr(d.staende).map(s => { const o = shooterAt(d, s.id); return [s.id, `${s.nr}${o && o.id !== p.id ? ' · ' + o.name : ''}`]; }), p.stand, 'kein Stand')}</select>
      <button type="button" class="del" data-rm aria-label="Entfernen">×</button></div>`).join('')}`);
  addForm(el, name => mutate(d => d.schuetzen.push({id:newId(), name, stand:null})));
  onVal(el, '[data-s]', x => mutate(d => {
    const id = x.closest('[data-id]').dataset.id, other = x.value && shooterAt(d, x.value);
    if (other && other.id !== id) { other.stand = null; toast(`${other.name} hat jetzt keinen Stand.`, 4000); }
    d.schuetzen.find(p => p.id === id).stand = x.value || null;
  }));
  el.querySelectorAll('[data-rm]').forEach(b => armButton(b, 'Weg?', () => {
    const id = b.closest('[data-id]').dataset.id;
    mutate(d => d.schuetzen = d.schuetzen.filter(p => p.id !== id));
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
function showTreiber(){
  if (!need()) return;
  const d = data();
  const person = t => `<div class="jrow jp" data-id="${t.id}"><span class="grow">${esc(t.name)}</span>
    <label class="jchk"><input type="checkbox" data-hund${t.hund ? ' checked' : ''}> Hund</label>
    <select data-r>${opts(d.rotten.map(r => [r.id, r.name]), t.rotte, 'ohne Rotte')}</select>
    <button type="button" class="del" data-rm aria-label="Entfernen">×</button></div>`;
  const ohne = d.treiber.filter(t => !rotte(d, t.rotte));
  const el = sheet(`Treiber (${d.treiber.length}) · ${d.treiber.filter(t => t.hund).length} Hunde`, showTreiber, `
    <form class="jrow"><input class="grow" maxlength="60" placeholder="Name" autocomplete="off"><button type="submit" class="act">Hinzufügen</button></form>
    ${ohne.length ? `<div class="jbad">Ohne Rotte (${ohne.length})</div>${ohne.map(person).join('')}` : ''}
    ${d.rotten.map(r => { const m = members(d, r.id); return `<div class="mitgl sp" data-rot="${r.id}">
      <div class="jrow"><span class="jdot" style="background:${r.farbe}"></span><input class="grow" data-rn maxlength="40">
        <button type="button" class="del" data-rrm>Auflösen</button></div>
      <div class="hint">${m.length} Treiber · ${m.filter(t => t.hund).length} Hunde</div>
      <label>Rottenführer<select data-f>${opts(m.map(t => [t.id, t.name]), r.fuehrer, m.length ? '– wählen –' : 'noch keine Treiber')}</select></label>
      ${m.map(person).join('')}</div>`; }).join('')}
    <div class="seg"><button type="button" data-newr>Neue Rotte</button></div>`);
  addForm(el, name => mutate(d => d.treiber.push({id:newId(), name, hund:false, rotte:null})));
  const pid = x => x.closest('[data-id]').dataset.id, rid = x => x.closest('[data-rot]').dataset.rot;
  onVal(el, '[data-hund]', x => mutate(d => d.treiber.find(t => t.id === pid(x)).hund = x.checked));
  onVal(el, '[data-r]', x => mutate(d => { d.treiber.find(t => t.id === pid(x)).rotte = x.value || null; fixLeaders(d); }));
  onVal(el, '[data-f]', x => mutate(d => { rotte(d, rid(x)).fuehrer = x.value || null; fixLeaders(d); }));
  el.querySelectorAll('[data-rn]').forEach(x => x.value = rotte(d, rid(x)).name);
  onVal(el, '[data-rn]', x => { if (x.value.trim()) mutate(d => rotte(d, rid(x)).name = x.value.trim(), false); });
  on(el, '[data-newr]', 'click', () => mutate(d => d.rotten.push({id:newId(), name:`Rotte ${d.rotten.length + 1}`, farbe:FARBEN[d.rotten.length % FARBEN.length], fuehrer:null})));
  el.querySelectorAll('[data-rm]').forEach(b => armButton(b, 'Weg?', () => {
    const id = pid(b);
    mutate(d => { d.treiber = d.treiber.filter(t => t.id !== id); fixLeaders(d); });
  }));
  el.querySelectorAll('[data-rrm]').forEach(b => armButton(b, 'Wirklich?', () => {
    const id = rid(b);
    mutate(d => {
      d.rotten = d.rotten.filter(r => r.id !== id);
      d.treiber.forEach(t => { if (t.rotte === id) t.rotte = null; });
      d.treiben.forEach(t => t.pfeile = t.pfeile.filter(p => p.rotte !== id));
    });
  }));
}

function showTreiben(){
  if (!need()) return;
  const d = data(), t = treiben();
  const el = sheet('Treiben', showTreiben, `
    <div class="seg">${d.treiben.map(x => `<button type="button" data-t="${x.id}" class="${x === t ? 'on' : ''}">${esc(x.name)}</button>`).join('')}
      <button type="button" data-newt>+ Treiben</button></div>
    ${t ? `<label>Name<input data-f="name" maxlength="40"></label>
      <div class="jrow"><label class="grow">Beginn<input data-f="start" type="time"></label><label class="grow">Ende<input data-f="ende" type="time"></label></div>
      <div class="jh">Pfeile je Rotte</div>
      ${d.rotten.map(r => `<div class="mitgl sp" data-rot="${r.id}"><div class="jrow"><span class="jdot" style="background:${r.farbe}"></span><span class="grow">${esc(r.name)}</span>
          <button type="button" class="del" data-draw>Pfeil zeichnen</button></div>
        ${t.pfeile.filter(p => p.rotte === r.id).map((p, i) => `<div class="row" data-p="${p.id}"><span class="ha">Pfeil ${i + 1}</span><button type="button" class="del" data-rm>Löschen</button></div>`).join('')}</div>`).join('')
        || '<div class="hint">Zuerst unter „Treiber“ eine Rotte anlegen.</div>'}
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

/* ---------- Modus und Menü ---------- */
function fit(){ if (group.getLayers().length) map.fitBounds(group.getBounds(), {padding:[40, 40], maxZoom:17}); }
function setMode(onOff){
  RW.prepare(); closeSheet(); if (mode) stopMode(); $('#jMenu').hidden = true; moving = null;
  active = onOff;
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
const SEITEN = {jagd:showJagd, staende:showStaende, schuetzen:showSchuetzen, treiber:showTreiber, treiben:showTreiben};
$('#jBar').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  e.stopPropagation(); if (mode) stopMode();
  if (b.id !== 'jMore') { $('#jMenu').hidden = true; return SEITEN[b.dataset.go](); }
  const menu = $('#jMenu');
  menu.innerHTML = `<button type="button" data-a="back">Ansitzkarte</button>
    <button type="button" data-a="load">Stände laden (GeoJSON)</button>
    <button type="button" data-a="night">Nachtmodus</button>`;
  menu.hidden = !menu.hidden;
};
document.addEventListener('click', e => {
  const b = e.target.closest('#jMenu button');
  $('#jMenu').hidden = true;
  if (!b) return;
  if (b.dataset.a === 'back') setMode(false);
  if (b.dataset.a === 'load') $('#jFile').click();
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
