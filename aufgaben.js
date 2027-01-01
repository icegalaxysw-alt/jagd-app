/* Modul „Revieraufgaben“: gemeinsame Einrichtungen und Aufgaben für alle Mitglieder.
   Eigene Tabellen (mitglieder, revierflaechen, einrichtungen, aufgaben); die Ansitzkarte bleibt unberührt.
   Local-first: Änderungen werden sofort lokal gespeichert und als Warteschlange hochgeladen. */
(() => {
'use strict';
const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

const TYP = {leiter:['Ansitzleiter','L'], bock:['Drückjagdbock','D'], kanzel:['Kanzel','K'], hochsitz:['Hochsitz (offen)','H']};
const ZUSTAND = {gut:'gut', pruefen:'prüfen', gesperrt:'gesperrt'};
const PRIO = {hoch:'hoch', normal:'normal', niedrig:'niedrig'};

/* ---------- Speicher ---------- */
const LS = 'revierteam.v1';
const EMPTY = () => ({user:null, mitglieder:[], reviere:[], revierflaechen:[], einrichtungen:[], aufgaben:[], queue:[]});
let T = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) T = Object.assign(T, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(T)); } catch(e) {} };

const me = () => T.mitglieder.find(m => m.user_id === T.user);
const isAdmin = () => !!me() && me().rolle === 'admin';
// Förster: dürfen Reviere und Einrichtungen einzeichnen/ändern (aber keine Mitglieder verwalten)
const isBearb = () => !!me() && (me().rolle === 'admin' || me().rolle === 'foerster');
const RV = () => T.reviere.length ? T.reviere : [{id:'isenbuettel', name:'Isenbüttel'}];
const revierName = () => { const r = me() && me().revier; return (RV().find(x => x.id === r) || {}).name || ''; };
RW.revierName = revierName;   // für die Jagdplanung
const nameOf = id => (T.mitglieder.find(m => m.user_id === id) || {}).name || 'unbekannt';
const einr = id => T.einrichtungen.find(e => e.id === id);
const liveEinr = () => T.einrichtungen.filter(e => !e.deleted);
const liveAuf = () => T.aufgaben.filter(a => !a.deleted);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
// Zuständig: niemand (offen), beliebig viele Personen oder alle Mitglieder
const zust = a => a.zustaendige || [];
const meins = a => a.an_alle || zust(a).includes(T.user);
const zustText = a => a.an_alle ? 'Alle' : zust(a).map(nameOf).join(', ');
const fmtDate = s => s ? new Date(s).toLocaleDateString('de-DE') : '';

// Änderung lokal anwenden und vormerken. Aktualisierungen übertragen nur die geänderten Spalten.
function change(table, id, values, insert){
  const list = T[table];
  let row = list.find(r => r.id === id);
  if (insert) { row = {deleted:false, ...values, id}; list.push(row); }
  if (!row) return;
  const patch = {...values};
  if ('zustand' in patch && patch.zustand !== row.zustand) Object.assign(row, {zustand_von:T.user, zustand_am:new Date().toISOString()});
  if ('erledigt' in patch) Object.assign(row, {erledigt_von: patch.erledigt ? T.user : null, erledigt_am: patch.erledigt ? new Date().toISOString() : null});
  Object.assign(row, patch);
  T.queue.push({table, id, insert:!!insert, values: insert ? {...values, id} : patch});
  save(); render(); queueSync(800);
}

/* ---------- Abgleich ---------- */
let syncing = false, again = false, syncErr = null, timer, loaded = false;
function queueSync(ms){ clearTimeout(timer); timer = setTimeout(sync, ms); }
async function sync(){
  if (!sb || !T.user || !navigator.onLine) return status();
  if (syncing) { again = true; return; }
  syncing = true; status();
  try {
    while (T.queue.length) {
      const op = T.queue[0], user = T.user;
      const q = op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id);
      const {error} = await q;
      if (user !== T.user) break;
      if (error) {
        // Von der Datenbank endgültig abgelehnt (Rechte, ungültige Werte): verwerfen, sonst später erneut versuchen
        if (!/^(23|22|42|P0)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      T.queue.shift(); save();
    }
    const names = ['mitglieder', 'revierflaechen', 'einrichtungen', 'aufgaben'];
    const user = T.user;
    const res = await Promise.all(names.map(n => sb.from(n).select('*')));
    const bad = res.find(r => r.error); if (bad) throw bad.error;
    const rv = await sb.from('reviere').select('*');   // fehlt vor der Revier-Migration: dann ignorieren
    if (user === T.user) {
      if (!rv.error) T.reviere = rv.data;
      names.forEach((n, i) => { T[n] = res[i].data; });
      // noch nicht hochgeladene Änderungen (während des Ladens entstanden) wieder darüberlegen
      for (const op of T.queue) {
        const row = T[op.table].find(r => r.id === op.id);
        if (row) Object.assign(row, op.values); else if (op.insert) T[op.table].push({deleted:false, ...op.values});
      }
      loaded = true; save(); render();
    }
    syncErr = null;
  } catch(e) { console.warn('Revieraufgaben', e); syncErr = (e && e.message) || String(e); }
  syncing = false; status();
  if (again) { again = false; queueSync(300); }
}
function status(){
  const n = T.queue.length, b = $('#tSync');
  b.textContent = !navigator.onLine || !sb ? `📴 offline${n ? ` · ${n} ausstehend` : ''}`
    : syncing ? '☁️ gleicht ab…' : syncErr ? '⚠️ Fehler' : n ? `☁️ ${n} ausstehend` : '☁️ synchronisiert';
  b.title = syncErr || 'Jetzt abgleichen';
}

/* ---------- Oberfläche ---------- */
const ico = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
document.head.insertAdjacentHTML('beforeend', `<style>
  #tTop{position:absolute;z-index:1000;top:calc(8px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));
    right:calc(12px + env(safe-area-inset-right));max-width:520px;display:none}
  #tTop h1{margin:0 0 6px;font:700 24px/1.15 var(--tf);background:#1f3550;color:#f2ead6;border-radius:12px;padding:8px 14px;
    box-shadow:0 4px 14px rgba(0,0,0,.35)}
  #tBar{display:flex;gap:6px}
  #tBar .tb{background:#1f3550;color:#f2ead6;border-color:#4d6b8f;position:relative}
  #tBar .tb.more{flex:0 0 46px}
  #tBar b{position:absolute;top:2px;right:6px;min-width:17px;border-radius:9px;background:var(--accent);color:var(--accInk);font-size:11px;line-height:17px}
  #tBar b:empty{display:none}
  body.night #tTop h1,body.night #tBar .tb{background:#000;color:var(--fg);border-color:var(--line)}
  #tSync{margin-top:6px}
  body.tasks #tTop{display:block}
  body.tasks.far .stand-ic .lbl,body.tasks .leaflet-wind-pane{display:none}
  body.tasks #bar,body.tasks .pills,body.tasks #menu,body.tasks #panel{display:none}
  body.tasks .leaflet-top,body.tasks #toast,body.tasks #install{top:calc(150px + env(safe-area-inset-top))}
  #tMenu{top:calc(100px + env(safe-area-inset-top))}
  .einr{width:28px;height:28px;border-radius:50%;background:#2e7d46;border:2px solid #fff;color:#fff;font:700 13px/1 var(--tf);
    display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}
  .einr.z-pruefen{background:#d99a1e;color:#1f1a0c}.einr.z-gesperrt{background:#c0392b}
  .warn svg{width:30px;height:30px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
  .seg{display:flex;gap:6px}
  .seg button,.sp .act{flex:1;min-height:38px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);cursor:pointer;font-size:14px}
  .seg button.on{background:var(--accent);color:var(--accInk);border-color:var(--accent);font-weight:700}
  .titem{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line);cursor:pointer}
  .titem input{width:24px;height:24px;margin:0;accent-color:var(--accent);flex:none}
  .titem .i{flex:1;min-width:0;font-size:13px;color:var(--muted)}
  .titem .i b{display:block;color:var(--fg);font-size:15px}
  .titem.done .i b{text-decoration:line-through;opacity:.6}
  .titem .late{color:var(--dangerFg);font-weight:700}
  #tSheet .sp{min-width:0}
  .mitgl{padding:10px 0;border-top:1px solid var(--line)}
  .wer{border:1px solid var(--line);border-radius:10px;margin:0;padding:4px 12px 8px}
  .sp .wer label{display:flex;flex-direction:row;align-items:center;gap:10px;min-height:40px;margin:0;color:var(--fg);font-size:15px}
  .sp .wer input{width:22px;height:22px;min-height:0;margin:0;flex:none;accent-color:var(--accent)}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="tTop">
  <h1>Revieraufgaben</h1>
  <div id="tBar">
    <button class="tb" data-go="alle">${ico('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>')}<span>Aufgaben</span></button>
    <button class="tb" data-go="meine">${ico('<path d="M5 12l5 5 9-10"/>')}<span>Meine Aufgaben</span><b id="tCount"></b></button>
    <button class="tb" data-go="liste">${ico('<path d="M6 21l3-18h6l3 18M8 9h8M7 15h10"/>')}<span>Liste</span></button>
    <button class="tb more" id="tMore">${ico('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')}<span>Mehr</span></button>
  </div>
  <button id="tSync" class="pill">…</button>
</div>
<div id="tMenu" class="tmenu" hidden></div>
<div id="tSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body"></div></div></div>
<input type="file" id="tFile" accept=".json,.geojson,application/json,application/geo+json" hidden>`);
document.head.insertAdjacentHTML('beforeend', `<style>
  #tMenu{position:absolute;z-index:1200;right:calc(12px + env(safe-area-inset-right));width:250px;background:var(--panel);
    border:1px solid var(--line);border-radius:16px;padding:6px;box-shadow:0 12px 32px rgba(0,0,0,.55)}
  #tMenu[hidden]{display:none}
  #tMenu button{display:block;width:100%;min-height:48px;padding:0 12px;background:none;border:0;text-align:left;font-size:15.5px;cursor:pointer}
  #tMenu p{margin:4px 12px;font-size:12.5px;color:var(--muted)}
</style>`);
$('#bExport').insertAdjacentHTML('beforebegin', '<button id="bTasks" role="menuitem">Revieraufgaben <small>gemeinsam</small></button><hr>');

/* ---------- Karte ---------- */
const teamGroup = L.featureGroup();   // nur im Modul
const warnGroup = L.layerGroup().addTo(map);   // gesperrte Einrichtungen in der Ansitzkarte
let active = false, placing = false, moving = null;
const markers = new Map();

const WARN = '<svg viewBox="0 0 30 30"><path d="M15 3L29 27H1Z" fill="#d62d20" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M15 12v7M15 22.5v.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
const sperrInfo = e => e.zustand_am ? `von ${nameOf(e.zustand_von)} am ${fmtDate(e.zustand_am)}` : '';

function drawMap(){
  warnGroup.clearLayers();
  for (const e of liveEinr().filter(e => e.zustand === 'gesperrt')) {
    L.marker([e.lat, e.lng], {pmIgnore:true, zIndexOffset:1000, icon:L.divIcon({className:'warn', iconSize:[30,30], iconAnchor:[15,18], html:WARN})})
      .bindPopup(`<b>Gesperrt: ${esc(e.name)}</b><br>${esc(TYP[e.typ][0])} ${esc(sperrInfo(e))}`).addTo(warnGroup);
  }
  if (moving || (active && map._popup && map.hasLayer(map._popup))) return;   // offenes Popup nicht wegreißen
  teamGroup.clearLayers(); markers.clear();
  for (const f of T.revierflaechen.filter(f => !f.deleted))
    L.geoJSON(f.geom, {pmIgnore:true, interactive:false, style:{color:'#6f9bd1', weight:3, fillOpacity:.06}}).addTo(teamGroup);
  for (const e of liveEinr()) {
    const m = L.marker([e.lat, e.lng], {pmIgnore:true, icon:L.divIcon({className:'stand-ic', iconSize:[28,28], iconAnchor:[14,14], popupAnchor:[0,-12],
      html:`<div class="einr z-${esc(e.zustand)}">${TYP[e.typ][1]}</div><div class="lbl">${esc(e.name)}</div>`})}).addTo(teamGroup);
    m.on('click', () => { if (!moving && !placing) showEinr(e.id); });
    markers.set(e.id, m);
  }
}
map.on('popupclose', () => setTimeout(drawMap, 0));
// Namen erst nah heranzoomen, sonst überlappen sie
const zoomClass = () => document.body.classList.toggle('far', map.getZoom() < 15);
map.on('zoomend', zoomClass); zoomClass();

function showEinr(id){
  const e = einr(id); if (!e) return;
  const body = openSheet(e.name, 'einr'), top = body.scrollTop;
  body.replaceChildren(einrContent(id)); body.scrollTop = top;
}
function einrContent(id){
  const e = einr(id), el = document.createElement('div'); el.className = 'sp';
  const open = liveAuf().filter(a => a.einrichtung_id === id && !a.erledigt);
  const redraw = () => showEinr(id);
  el.innerHTML = `
    ${isBearb() ? `<label>Name<input name="n" maxlength="60"></label>
      <label>Typ<select name="t">${Object.entries(TYP).map(([k,v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
      <label>Notiz<textarea name="o" rows="2"></textarea></label>`
    : `<div><b>${esc(e.name)}</b><div class="ha">${TYP[e.typ][0]}</div>${e.notiz ? `<div>${esc(e.notiz)}</div>` : ''}</div>`}
    <div class="seg">${Object.entries(ZUSTAND).map(([k,v]) => `<button type="button" data-z="${k}" class="${e.zustand === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="hint">${esc(e.zustand_am ? `Zustand „${ZUSTAND[e.zustand]}“ ${sperrInfo(e)}` : '')}</div>
    <div class="row"><span class="ha">Kontrolle: ${e.letzte_kontrolle ? fmtDate(e.letzte_kontrolle) : 'noch keine'}</span><button type="button" class="del" data-k>Heute geprüft</button></div>
    ${open.map(a => `<div class="hint">• ${a.art === 'mangel' ? 'Mangel: ' : ''}${esc(a.titel)}</div>`).join('')}
    <div class="seg"><button type="button" data-new="mangel">Mangel melden</button><button type="button" data-new="aufgabe">Aufgabe anlegen</button></div>
    ${isBearb() ? '<div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>' : ''}`;
  el.querySelectorAll('[data-z]').forEach(b => b.onclick = ev => { ev.stopPropagation(); change('einrichtungen', id, {zustand:b.dataset.z}); redraw(); });
  el.querySelector('[data-k]').onclick = ev => { ev.stopPropagation(); change('einrichtungen', id, {letzte_kontrolle:today()}); redraw(); };
  el.querySelectorAll('[data-new]').forEach(b => b.onclick = ev => { ev.stopPropagation(); taskForm(null, {art:b.dataset.new, einrichtung_id:id}); });
  if (isBearb()) {
    const n = el.querySelector('[name=n]'), t = el.querySelector('[name=t]'), o = el.querySelector('[name=o]');
    n.value = e.name; t.value = e.typ; o.value = e.notiz || '';
    n.onchange = () => { if (n.value.trim()) change('einrichtungen', id, {name:n.value.trim()}); };
    t.onchange = () => change('einrichtungen', id, {typ:t.value});
    o.onchange = () => change('einrichtungen', id, {notiz:o.value});
    el.querySelector('[data-move]').onclick = ev => {
      ev.stopPropagation(); const m = markers.get(id); moving = id; closeSheet(); m.dragging.enable();
      toast('Symbol an die neue Stelle ziehen.', 4000);
      m.once('dragend', () => { const p = m.getLatLng(); moving = null;
        change('einrichtungen', id, {lat:+p.lat.toFixed(6), lng:+p.lng.toFixed(6)}); });
    };
    armButton(el.querySelector('[data-rm]'), 'Wirklich entfernen?', () => { change('einrichtungen', id, {deleted:true}); closeSheet(); });
  }
  return el;
}

/* ---------- Listen und Formulare ---------- */
let view = null;   // 'alle' | 'meine' | 'liste' | 'form'
function openSheet(title, v){ view = v; $('#tSheet h2').textContent = title; $('#tSheet').hidden = false; return $('#tSheet .body'); }
function closeSheet(){ view = null; $('#tSheet').hidden = true; }
$('#tSheet').addEventListener('click', e => { if (e.target.id === 'tSheet' || e.target.closest('.x')) closeSheet(); });

const RANK = {hoch:0, normal:1, niedrig:2};
const sortAuf = (a, b) => (a.erledigt - b.erledigt) || (a.frist || '9999').localeCompare(b.frist || '9999') || (RANK[a.prioritaet] - RANK[b.prioritaet]);

function showTasks(mine){
  const body = openSheet(mine ? 'Meine Aufgaben' : 'Aufgaben', mine ? 'meine' : 'alle');
  const list = liveAuf().filter(a => !mine || meins(a)).sort(sortAuf);
  body.innerHTML = '<button class="kgo alt" type="button" data-add>Neue Aufgabe</button>' + (list.map(a => {
    const e = einr(a.einrichtung_id);
    const late = !a.erledigt && a.frist && a.frist < today();
    const info = [e && e.name, mine ? '' : zustText(a), a.prioritaet !== 'normal' ? 'Priorität ' + PRIO[a.prioritaet] : ''].filter(Boolean).join(' · ');
    return `<div class="titem${a.erledigt ? ' done' : ''}" data-id="${esc(a.id)}"><input type="checkbox" ${a.erledigt ? 'checked' : ''} aria-label="erledigt">
      <div class="i"><b>${a.art === 'mangel' ? '⚠️ ' : ''}${esc(a.titel)}</b>${esc(info)}
      ${a.frist ? `<div class="${late ? 'late' : ''}">bis ${fmtDate(a.frist)}</div>` : ''}
      ${a.erledigt ? `<div>erledigt von ${esc(nameOf(a.erledigt_von))} am ${fmtDate(a.erledigt_am)}</div>` : ''}</div></div>`;
  }).join('') || `<p class="ha">${mine ? 'Dir ist nichts zugeteilt.' : 'Noch keine Aufgaben.'}</p>`);
  body.querySelector('[data-add]').onclick = () => taskForm(null, {art:'aufgabe'});
  body.querySelectorAll('.titem').forEach(row => row.onclick = ev => {
    const id = row.dataset.id;
    if (ev.target.tagName === 'INPUT') change('aufgaben', id, {erledigt:ev.target.checked});
    else taskForm(id);
  });
}

function taskForm(id, preset){
  const a = id ? T.aufgaben.find(x => x.id === id) : {titel:'', prioritaet:'normal', frist:null, zustaendige:[], an_alle:false, einrichtung_id:null, ...preset};
  const body = openSheet(id ? 'Bearbeiten' : a.art === 'mangel' ? 'Mangel melden' : 'Neue Aufgabe', 'form');
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === (cur || '') ? 'selected' : ''}>${esc(l)}</option>`;
  body.innerHTML = `<div class="sp">
    <label>${a.art === 'mangel' ? 'Was ist kaputt?' : 'Titel'}<input name="t" maxlength="120"></label>
    <label>Einrichtung<select name="e">${opt('', '– keine –', a.einrichtung_id)}${liveEinr().sort((x, y) => x.name.localeCompare(y.name, 'de'))
      .map(e => opt(e.id, `${e.name} (${TYP[e.typ][0]})`, a.einrichtung_id)).join('')}</select></label>
    ${id && einr(a.einrichtung_id) ? '<button class="kgo alt" type="button" data-show>Auf Karte zeigen</button>' : ''}
    <label>Priorität<select name="p">${Object.entries(PRIO).map(([k,v]) => opt(k, v, a.prioritaet)).join('')}</select></label>
    <label>Frist<input type="date" name="f"></label>
    <fieldset class="wer"><legend>Zuständig</legend>
      <label><input type="checkbox" name="alle" ${a.an_alle ? 'checked' : ''}>Alle</label>
      ${T.mitglieder.filter(m => !me() || m.revier === me().revier || zust(a).includes(m.user_id)).sort((x, y) => x.name.localeCompare(y.name, 'de')).map(m =>
        `<label><input type="checkbox" name="z" value="${esc(m.user_id)}" ${zust(a).includes(m.user_id) ? 'checked' : ''}>${esc(m.name)}</label>`).join('')}
      <div class="ha">Nichts angekreuzt = offen</div></fieldset>
    <button class="kgo" type="button" data-ok>Speichern</button>
    ${id && isAdmin() ? '<button class="del" type="button" data-rm>Aufgabe löschen</button>' : ''}</div>`;
  const f = n => body.querySelector(`[name=${n}]`);
  f('t').value = a.titel; f('f').value = a.frist || '';
  const boxes = [...body.querySelectorAll('[name=z]')], alle = f('alle');
  alle.onchange = () => { if (alle.checked) boxes.forEach(b => b.checked = false); };
  boxes.forEach(b => b.onchange = () => { if (b.checked) alle.checked = false; });
  body.querySelector('[data-ok]').onclick = () => {
    const v = {titel:f('t').value.trim(), einrichtung_id:f('e').value || null, prioritaet:f('p').value, frist:f('f').value || null, an_alle:alle.checked, zustaendige:boxes.filter(b => b.checked).map(b => b.value)};
    if (!v.titel) return toast('Bitte einen Titel eingeben.');
    if (id) change('aufgaben', id, v); else change('aufgaben', newId(), {...v, art:a.art, erledigt:false}, true);
    closeSheet(); toast('Gespeichert.');
  };
  const show = body.querySelector('[data-show]');
  if (show) show.onclick = () => zeigeEinr(a.einrichtung_id);
  const rm = body.querySelector('[data-rm]');
  if (rm) armButton(rm, 'Wirklich löschen?', () => { change('aufgaben', id, {deleted:true}); closeSheet(); });
}

function zeigeEinr(id){
  const m = markers.get(id); closeSheet(); if (!m) return;
  map.setView(m.getLatLng(), Math.max(map.getZoom(), 16), {animate:false});
  const i = m.getElement()?.querySelector('.einr');   // kurz pulsieren, damit man sie findet
  if (i) i.animate([{transform:'scale(1)', boxShadow:'0 0 0 0 #ffd23f'}, {transform:'scale(1.5)', boxShadow:'0 0 0 10px #ffd23f'}, {transform:'scale(1)', boxShadow:'0 0 0 0 #ffd23f'}], {duration:900, iterations:4});
}

function showList(){
  const body = openSheet('Einrichtungen', 'liste');
  const list = liveEinr().sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
  body.innerHTML = (isBearb() ? '<button class="kgo alt" type="button" data-add>Neue Einrichtung</button>' : '') + (list.map(e =>
    `<div class="titem" data-id="${esc(e.id)}"><div class="einr z-${esc(e.zustand)}">${TYP[e.typ][1]}</div>
     <div class="i"><b>${esc(e.name)}</b>${TYP[e.typ][0]} · ${ZUSTAND[e.zustand]}</div></div>`).join('') || '<p class="ha">Noch keine Einrichtungen.</p>');
  const add = body.querySelector('[data-add]');
  if (add) add.onclick = () => { closeSheet(); placing = true; toast('Auf die Karte tippen, um die Einrichtung zu setzen.', 4000); };
  body.querySelectorAll('.titem').forEach(row => row.onclick = () => {
    const m = markers.get(row.dataset.id); closeSheet(); if (!m) return;
    map.setView(m.getLatLng(), Math.max(map.getZoom(), 16), {animate:false}); showEinr(row.dataset.id);
  });
}
map.on('click', e => {
  if (!placing || !active) return;
  placing = false;
  const id = newId();
  change('einrichtungen', id, {name:`Einrichtung ${liveEinr().length + 1}`, typ:'hochsitz', lat:+e.latlng.lat.toFixed(6), lng:+e.latlng.lng.toFixed(6),
    notiz:'', zustand:'gut'}, true);
  showEinr(id);
});

// Erstbefüllung aus der GeoJSON-Datei (nur Admin, nur in eine leere Liste)
$('#tFile').onchange = async () => {
  const file = $('#tFile').files[0]; $('#tFile').value = ''; if (!file) return;
  try {
    if (liveEinr().length) return toast('Es sind schon Einrichtungen vorhanden – nichts geladen.');
    if (file.size > 3e6) return toast('Datei zu groß (max. 3 MB).');
    const fs = JSON.parse(await file.text()).features;
    const pts = fs.filter(f => f.geometry && f.geometry.type === 'Point' && isFinite(+f.geometry.coordinates[0]) && isFinite(+f.geometry.coordinates[1])).slice(0, 2000);
    const key = p => p.name + '|' + p.type, total = {}, used = {};
    pts.forEach(f => { total[key(f.properties)] = (total[key(f.properties)] || 0) + 1; });
    for (const f of fs.filter(f => f.geometry && /Polygon$/.test(f.geometry.type)).slice(0, 50))
      change('revierflaechen', newId(), {name:f.properties.name || 'Revier', geom:f.geometry}, true);
    for (const f of pts) {
      const p = f.properties, k = key(p);
      used[k] = (used[k] || 0) + 1;
      change('einrichtungen', newId(), {name: total[k] > 1 ? `${p.name} ${used[k]}` : p.name || 'Einrichtung', typ: TYP[p.type] ? p.type : 'hochsitz',
        lat:f.geometry.coordinates[1], lng:f.geometry.coordinates[0], notiz:p.note || '', zustand:'gut'}, true);
    }
    toast(`${pts.length} Einrichtungen geladen.`);
    if (teamGroup.getLayers().length) map.fitBounds(teamGroup.getBounds(), {padding:[30, 30]});
  } catch(e) { toast('Datei nicht lesbar: ' + e.message); }
};

/* ---------- Mitglieder (nur Admin, nur mit Netz) ---------- */
// Konten werden in Supabase angelegt; Zugriff haben sie erst, wenn der Admin sie hier freigibt.
function showMembers(){
  const body = openSheet('Mitglieder', 'mitglieder');
  const list = [...T.mitglieder].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  body.innerHTML = list.map(m => { const self = m.user_id === T.user; return `<div class="sp mitgl" data-id="${esc(m.user_id)}">
    <label>${self ? 'Du (Admin)' : 'Name'}<input maxlength="40" value="${esc(m.name)}"></label>
    ${self ? '' : `<div class="row"><select aria-label="Rolle" data-rolle><option value="mitglied">Mitglied</option>
      <option value="foerster" ${m.rolle === 'foerster' ? 'selected' : ''}>Förster</option>
      ${m.rolle === 'admin' ? '<option value="admin" selected>Admin</option>' : ''}</select>
      <select aria-label="Revier" data-rev>${RV().map(r => `<option value="${esc(r.id)}" ${m.revier === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
      <button type="button" class="del" data-rm>Zugriff entziehen</button></div>`}</div>`; }).join('')
    + '<div data-wait></div><p class="ha">Neue Konten legst du in Supabase an und gibst sie dann hier frei.</p>';
  showWaiting(body.querySelector('[data-wait]'));
  body.querySelectorAll('.mitgl').forEach(row => {
    const id = row.dataset.id, inp = row.querySelector('input'), sel = row.querySelector('[data-rolle]'), rev = row.querySelector('[data-rev]'), rm = row.querySelector('[data-rm]');
    inp.onchange = () => { const name = inp.value.trim(); if (name) member(sb.from('mitglieder').update({name}), `Name: ${name}`); else showMembers(); };
    if (sel) sel.onchange = () => member(sb.from('mitglieder').update({rolle:sel.value}), `Rolle: ${sel.options[sel.selectedIndex].text}`);
    if (rev) rev.onchange = () => member(sb.from('mitglieder').update({revier:rev.value}), `Revier: ${rev.options[rev.selectedIndex].text}`);
    if (rm) armButton(rm, 'Wirklich entziehen?', () => member(sb.from('mitglieder').delete()));
    async function member(q, was){
      let ok = false;
      if (navigator.onLine) try { const {data, error} = await q.eq('user_id', id).select(); ok = !error && data.length === 1; } catch(e) {}
      toast(ok ? `Gespeichert${was ? ' – ' + was : ''}.` : 'Nicht gespeichert – dafür ist Netz nötig.', 4000);
      if (ok) await sync();
      if (view === 'mitglieder') showMembers();
    }
  });
}

// Konten ohne Freigabe (nur mit Netz, die Liste kommt direkt vom Server).
async function showWaiting(box){
  if (!navigator.onLine) return;
  let konten = [];
  try { const {data, error} = await sb.rpc('wartende_konten'); if (!error) konten = data; } catch(e) {}
  box.innerHTML = konten.map(k => `<div class="sp mitgl" data-id="${esc(k.user_id)}">
    <p class="ha">Wartet auf Freigabe: ${esc(k.email)}</p>
    <label>Name<input maxlength="40" value="${esc(String(k.email).split('@')[0])}"></label>
    <label>Revier<select data-rv><option value="" selected disabled>– bitte wählen –</option>${RV().map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></label>
    <div class="row"><button type="button" class="del" data-ok>Freigeben</button></div></div>`).join('');
  box.querySelectorAll('.mitgl').forEach(row => {
    row.querySelector('[data-ok]').onclick = async ev => {
      const name = row.querySelector('input').value.trim();
      if (!name) return toast('Bitte einen Namen eintragen.');
      const revSel = row.querySelector('[data-rv]');
      if (T.reviere.length && revSel && !revSel.value) return toast('Bitte ein Revier wählen.');
      ev.target.disabled = true;
      let ok = false;
      const args = {konto:row.dataset.id, anzeigename:name};
      if (T.reviere.length) args.revier_id = revSel.value;   // vor der Revier-Migration ohne Revier
      try { const {error} = await sb.rpc('mitglied_freigeben', args); ok = !error; } catch(e) {}
      const revTxt = revSel ? revSel.options[revSel.selectedIndex].text : '';
      toast(ok ? `Freigegeben: ${name}${revTxt ? ' – ' + revTxt : ''}.` : 'Nicht gespeichert – dafür ist Netz nötig.', 4000);
      if (!ok) ev.target.disabled = false;
      if (ok) await sync();
      if (view === 'mitglieder') showMembers();
    };
  });
}

/* ---------- Revier wechseln (nur Admin, nur mit Netz) ---------- */
function showRevierWechsel(){
  const body = openSheet('Revier wechseln', 'revierwahl');
  const cur = me() && me().revier;
  body.innerHTML = RV().map(r => `<button type="button" class="kgo${r.id === cur ? '' : ' alt'}" data-r="${esc(r.id)}">${esc(r.name)}${r.id === cur ? ' (aktiv)' : ''}</button>`).join('')
    + '<p class="ha">Nur mit Netz. Die App lädt danach neu.</p>';
  body.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
    if (b.dataset.r === cur) return closeSheet();
    if (!navigator.onLine) return toast('Dafür ist Netz nötig.', 4000);
    if (T.queue.length) return toast('Erst abgleichen – es sind noch Änderungen offen.', 5000);
    let ok = false;
    try { const {error} = await sb.rpc('revier_wechseln', {revier_id:b.dataset.r}); ok = !error; } catch(e) {}
    if (!ok) return toast('Nicht gewechselt.', 4000);
    // lokale Kopien des alten Reviers verwerfen (Revieraufgaben, Drückjagden, Kirrungen)
    try { [LS, 'drueckjagd.v1', 'revierkirr.v1'].forEach(k => localStorage.removeItem(k)); } catch(e) {}
    location.reload();
  });
}

/* ---------- Reviergrenzen (Admin und Förster) ---------- */
let teamDraw = false;
function showReviere(){
  const body = openSheet('Reviere (Grenzen)', 'reviere');
  const list = T.revierflaechen.filter(f => !f.deleted);
  body.innerHTML = '<button class="kgo alt" type="button" data-draw>Neues Revier einzeichnen</button>'
    + (list.map(f => `<div class="sp mitgl" data-id="${esc(f.id)}"><label>Name<input maxlength="60" value="${esc(f.name)}"></label>
      <div class="row"><button type="button" class="del" data-zoom>Anzeigen</button><button type="button" class="del" data-rm>Löschen</button></div></div>`).join('')
      || '<p class="ha">Noch keine Reviere eingezeichnet.</p>');
  body.querySelector('[data-draw]').onclick = () => {
    closeSheet(); placing = false; teamDraw = true; window.RW_TEAMDRAW = true;
    map.pm.enableDraw('Polygon', {pathOptions:{color:'#6f9bd1', weight:3, fillOpacity:.06}, finishOn:null});
    toast('Grenzpunkte antippen, zum Abschließen den ersten Punkt erneut antippen.', 5000);
  };
  body.querySelectorAll('.mitgl').forEach(row => {
    const id = row.dataset.id, f = T.revierflaechen.find(x => x.id === id), inp = row.querySelector('input');
    inp.onchange = () => { const n = inp.value.trim(); if (n) change('revierflaechen', id, {name:n}); };
    row.querySelector('[data-zoom]').onclick = () => { closeSheet(); map.fitBounds(L.geoJSON(f.geom).getBounds(), {padding:[30, 30]}); };
    armButton(row.querySelector('[data-rm]'), 'Wirklich löschen?', () => { change('revierflaechen', id, {deleted:true}); showReviere(); });
  });
}
map.on('pm:create', e => {
  if (!teamDraw || e.shape !== 'Polygon') return;
  map.removeLayer(e.layer);
  change('revierflaechen', newId(), {name:`Revier ${T.revierflaechen.filter(f => !f.deleted).length + 1}`, geom:e.layer.toGeoJSON().geometry}, true);
  toast('Revier gespeichert. Umbenennen unter „Reviere (Grenzen)“.', 5000);
});
map.on('pm:drawend', () => setTimeout(() => { teamDraw = false; window.RW_TEAMDRAW = false; }, 0));

/* ---------- Eigenes Passwort ändern (nur mit Netz) ---------- */
function showPassword(){
  const body = openSheet('Passwort ändern', 'passwort');
  body.innerHTML = '<form><label>Neues Passwort<input type="password" autocomplete="new-password" minlength="8" required></label>'
    + '<label>Wiederholen<input type="password" autocomplete="new-password" minlength="8" required></label>'
    + '<button class="kgo">Speichern</button></form><p class="ha">Mindestens 8 Zeichen.</p>';
  const form = body.querySelector('form'), [neu, wdh] = form.querySelectorAll('input'), go = form.querySelector('button');
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (neu.value !== wdh.value) return toast('Die Passwörter stimmen nicht überein.', 4000);
    go.disabled = true;
    let fehler = 'dafür ist Netz nötig';
    try { const {error} = await sb.auth.updateUser({password:neu.value}); fehler = error && error.message; } catch(e) {}
    go.disabled = false;
    if (fehler) return toast('Nicht geändert: ' + fehler, 6000);
    toast('Passwort geändert.', 4000);
    if (view === 'passwort') closeSheet();
  };
}

/* ---------- Export (CSV für Excel) ---------- */
// Werte, die Excel als Formel lesen würde, bekommen ein Hochkomma davor.
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const csvFile = (name, rows) => new File(['\ufeff' + rows.map(r => r.map(csvCell).join(';')).join('\r\n') + '\r\n'], name, {type:'text/csv'});
function exportCsv(){
  const who = id => id ? nameOf(id) : '';
  const einrichtungen = [['Name','Typ','Zustand','Zustand geändert von','Zustand geändert am','Letzte Kontrolle','Notiz','Breite','Länge'],
    ...liveEinr().sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true})).map(e => [e.name, TYP[e.typ][0], ZUSTAND[e.zustand],
      who(e.zustand_von), fmtDate(e.zustand_am), fmtDate(e.letzte_kontrolle), e.notiz, String(e.lat).replace('.', ','), String(e.lng).replace('.', ',')])];
  const aufgaben = [['Art','Titel','Einrichtung','Priorität','Frist','Zuständig','Status','Erledigt von','Erledigt am'],
    ...liveAuf().sort(sortAuf).map(a => [a.art === 'mangel' ? 'Mangel' : 'Aufgabe', a.titel, (einr(a.einrichtung_id) || {}).name, PRIO[a.prioritaet],
      fmtDate(a.frist), zustText(a), a.erledigt ? 'erledigt' : 'offen', who(a.erledigt_von), fmtDate(a.erledigt_am)])];
  const files = [csvFile(`Einrichtungen_${today()}.csv`, einrichtungen), csvFile(`Aufgaben_${today()}.csv`, aufgaben)];
  if (navigator.canShare && navigator.canShare({files}))
    return navigator.share({files}).catch(e => { if (e.name !== 'AbortError') toast('Export nicht möglich: ' + e.message); });
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
}

/* ---------- Umschalten ---------- */
function setMode(on){
  RW.prepare(); closeSheet(); $('#tMenu').hidden = true; placing = false; moving = null;
  active = on;
  document.body.classList.toggle('tasks', on);
  for (const l of RW.ownLayers) { if (on) map.removeLayer(l); else l.addTo(map); }
  if (on) {
    map.removeLayer(warnGroup); teamGroup.addTo(map); drawMap();
    if (teamGroup.getLayers().length) map.fitBounds(teamGroup.getBounds(), {padding:[30, 30]});
    if (loaded && !me()) toast('Dein Konto ist für die Revieraufgaben noch nicht freigeschaltet.', 6000);
    queueSync(100);
  } else { map.removeLayer(teamGroup); warnGroup.addTo(map); }
  status();
}
$('#bTasks').onclick = () => { RW.showMenu(false); setMode(true); };
$('#tBar').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  e.stopPropagation(); placing = false; map.closePopup();
  if (b.id !== 'tMore') { $('#tMenu').hidden = true; return b.dataset.go === 'liste' ? showList() : showTasks(b.dataset.go === 'meine'); }
  const menu = $('#tMenu');
  menu.innerHTML = `<button type="button" data-a="back">Ansitzkarte</button>
    <button type="button" data-a="plan">Jagdplanung</button>
    ${isAdmin() ? '<button type="button" data-a="members">Mitglieder</button>' + (T.reviere.length ? '<button type="button" data-a="revier">Revier wechseln</button>' : '') : ''}
    ${isBearb() ? '<button type="button" data-a="reviere">Reviere (Grenzen)</button><button type="button" data-a="load">Einrichtungen laden (GeoJSON)</button>' : ''}
    ${me() ? '<button type="button" data-a="export">Export (CSV)</button>' : ''}
    <button type="button" data-a="pass">Passwort ändern</button>
    <button type="button" data-a="night">Nachtmodus</button><p>${esc(me() ? `Angemeldet als ${me().name}${isAdmin() ? ' (Admin)' : me().rolle === 'foerster' ? ' (Förster)' : ''}${revierName() ? ' · Revier ' + revierName() : ''}` : 'Nicht freigeschaltet')}</p>`;
  menu.hidden = !menu.hidden;
};
document.addEventListener('click', e => {
  const b = e.target.closest('#tMenu button');
  $('#tMenu').hidden = true;
  if (!b) return;
  if (b.dataset.a === 'back') setMode(false);
  if (b.dataset.a === 'plan') RW.jagdplan ? RW.jagdplan.oeffnen() : toast('Jagdplanung ist gerade nicht verfügbar.');
  if (b.dataset.a === 'members') showMembers();
  if (b.dataset.a === 'revier') showRevierWechsel();
  if (b.dataset.a === 'reviere') showReviere();
  if (b.dataset.a === 'load') $('#tFile').click();
  if (b.dataset.a === 'export') exportCsv();
  if (b.dataset.a === 'pass') showPassword();
  if (b.dataset.a === 'night') $('#bNight').click();
});
$('#tSync').onclick = () => { syncErr = null; sync(); };

function render(){
  drawMap();
  const n = liveAuf().filter(a => !a.erledigt && meins(a)).length;
  $('#tCount').textContent = n || '';
  if (view === 'alle') showTasks(false); else if (view === 'meine') showTasks(true); else if (view === 'liste') showList();
}

/* ---------- Konto ---------- */
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (id !== T.user) { T = EMPTY(); T.user = id; loaded = false; save(); if (active) setMode(false); render(); }
  if (id) queueSync(500);
}, 0));
addEventListener('online', () => queueSync(500));
addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync(500); });
setInterval(() => { if (document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);
render(); status();
})();
