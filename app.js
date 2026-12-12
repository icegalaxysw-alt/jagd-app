'use strict';
const $ = s => document.querySelector(s);
const D2R = Math.PI / 180;
const DIRS = ['N','NNO','NO','ONO','O','OSO','SO','SSO','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const dirName = d => DIRS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
const TYPES = {
  hochsitz:{l:'Hochsitz (offen)', c:'H'},
  kanzel:  {l:'Kanzel', c:'K'},
  leiter:  {l:'Ansitzleiter', c:'L'},
  bock:    {l:'Drückjagdbock', c:'D'},
  schirm:  {l:'Bodensitz / Schirm', c:'S'}
};
const REVIER_STYLE = {color:'#c9a24a', weight:3, fillColor:'#c9a24a', fillOpacity:.07};

function toast(msg, ms = 2600){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms);
}

/* ---------- Speicher ---------- */
// Jedes Revier-Polygon und jeder Sitz ist ein eigener Eintrag mit id + upd (Änderungszeit, ms).
// queue: noch nicht hochgeladene Änderungen (fertige Tabellenzeilen), id → Zeile.
const LS = 'revierwind.v2';
let state = {reviere:[], stands:[], queue:{}, view:null, base:'OpenStreetMap'};
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) state = Object.assign(state, s); } catch(e) {}
function save(){ try { localStorage.setItem(LS, JSON.stringify(state)); } catch(e) {} }
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function rowOf(kind, x, deleted){
  return {id:x.id, kind, name:x.name || '', updated_at:new Date(x.upd).toISOString(), deleted:!!deleted,
    data: kind === 'stand' ? {lat:x.lat, lng:x.lng, type:x.type, note:x.note || ''} : x.geom};
}
// Änderung lokal speichern und für den Abgleich vormerken
function touch(kind, x, deleted){
  x.upd = Math.max(Date.now(), (x.upd || 0) + 1);
  state.queue[x.id] = rowOf(kind, x, deleted);
  save(); queueSync(); setStatus();
}

/* ---------- Karte ---------- */
const map = L.map('map', {zoomControl:false}).setView(state.view ? state.view.c : [51.1, 10.4], state.view ? state.view.z : 6);
L.control.zoom({position:'topright'}).addTo(map);
// iOS-Home-Bildschirm-App mit durchsichtiger Statusleiste meldet die Höhe zu kurz → volle Bildschirmhöhe setzen
function fitHeight(){
  if (navigator.standalone !== true) { document.documentElement.style.removeProperty('--appH'); return; }
  const portrait = matchMedia('(orientation: portrait)').matches;
  const h = portrait ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width);
  document.documentElement.style.setProperty('--appH', h + 'px');
  map.invalidateSize();
}
addEventListener('resize', fitHeight);
addEventListener('orientationchange', () => setTimeout(fitHeight, 300));
fitHeight();
const bases = {
  'OpenStreetMap': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom:19, crossOrigin:'', attribution:'&copy; OpenStreetMap'}),
  'Topografisch': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    {maxZoom:17, crossOrigin:'', attribution:'&copy; OpenStreetMap, SRTM | OpenTopoMap (CC-BY-SA)'}),
  'Satellit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {maxZoom:19, crossOrigin:'', attribution:'Esri, Maxar, Earthstar Geographics'})
};
(bases[state.base] || bases['OpenStreetMap']).addTo(map);
L.control.layers(bases, null, {position:'topright'}).addTo(map);
map.on('baselayerchange', e => { state.base = e.name; save(); });
map.on('moveend', () => { state.view = {c:[map.getCenter().lat, map.getCenter().lng], z:map.getZoom()}; save(); });

new ResizeObserver(() => {
  const mobile = innerWidth <= 600;
  document.documentElement.style.setProperty('--panelH', mobile ? $('#panel').offsetHeight + 'px' : '0px');
}).observe($('#panel'));

map.pm.setLang('de');
map.pm.setGlobalOptions({pathOptions:REVIER_STYLE, snappable:true});

/* ---------- Revier ---------- */
const revierGroup = L.featureGroup().addTo(map);
const coneGroup = L.layerGroup().addTo(map);
const standGroup = L.layerGroup().addTo(map);

function hookRevier(l){
  l.setStyle(REVIER_STYLE);
  l.on('pm:edit pm:dragend pm:markerdragend pm:vertexremoved', saveRevier);
  l.on('click', e => {   // Popup (Name, löschen) nur im Modus „Bearbeiten“
    if (!editing || placing || map.pm.globalDrawModeEnabled()) return;
    L.popup(popupOpts()).setLatLng(e.latlng).setContent(revierPopup(l)).openOn(map);
  });
}
const revierOf = l => state.reviere.find(r => r.id === l._rid);
const fmtHa = m2 => `${(m2 / 1e4).toLocaleString('de-DE', {maximumFractionDigits: m2 < 1e6 ? 1 : 0})} ha`;
function layerArea(l){
  let m2 = 0, r = l.getLatLngs();
  const poly = rings => { m2 += ringArea(rings[0]); for (let i = 1; i < rings.length; i++) m2 -= ringArea(rings[i]); };
  if (!Array.isArray(r[0])) m2 += ringArea(r);
  else if (Array.isArray(r[0][0])) r.forEach(poly);   // MultiPolygon
  else poly(r);
  return m2;
}
function revierPopup(l){
  const r = revierOf(l), el = document.createElement('div'); el.className = 'sp';
  el.innerHTML = `<label>Name<input name="n" maxlength="40"></label>
    <div class="row"><span class="ha">${fmtHa(layerArea(l))}</span><button class="del" type="button">Revier löschen</button></div>`;
  const n = el.querySelector('[name=n]'); n.value = r ? r.name : '';
  n.oninput = () => { if (r) { r.name = n.value; touch('revier', r); } };
  armButton(el.querySelector('.del'), 'Wirklich löschen?', () => {
    map.closePopup(); revierGroup.removeLayer(l);
    if (r) { state.reviere = state.reviere.filter(x => x !== r); touch('revier', r, true); }
    updateArea(); queueWind(600); toast(`„${r ? r.name : 'Revier'}“ gelöscht.`);
  });
  return el;
}
function ringArea(ring){ // m², sphärisch
  let a = 0; const n = ring.length;
  for (let i = 0; i < n; i++){
    const p1 = ring[i], p2 = ring[(i + 1) % n];
    a += (p2.lng - p1.lng) * D2R * (2 + Math.sin(p1.lat * D2R) + Math.sin(p2.lat * D2R));
  }
  return Math.abs(a * 6378137 * 6378137 / 2);
}
function updateArea(){
  let m2 = 0, n = 0;
  revierGroup.eachLayer(l => { m2 += layerArea(l); n++; });
  $('#area').textContent = !n ? '' : n === 1 ? `Revier: ${fmtHa(m2)}` : `${n} Reviere: ${fmtHa(m2)}`;
}
// Nach Bearbeiten: geänderte Geometrien erkennen und vormerken
function saveRevier(){
  revierGroup.eachLayer(l => {
    const r = revierOf(l); if (!r) return;
    const g = l.toGeoJSON().geometry;
    if (JSON.stringify(g) !== JSON.stringify(r.geom)) { r.geom = g; touch('revier', r); }
  });
  updateArea(); queueWind(600);
}
function addRevierLayer(r){
  L.geoJSON(r.geom).eachLayer(l => { l._rid = r.id; revierGroup.addLayer(l); hookRevier(l); });
}
function removeRevierLayer(id){
  revierGroup.eachLayer(l => { if (l._rid === id) revierGroup.removeLayer(l); });
}
function newRevier(geom, name){
  const r = {id:newId(), name: name || `Revier ${state.reviere.length + 1}`, geom};
  state.reviere.push(r); touch('revier', r);
  return r;
}

$('#bDraw').onclick = () => {
  if (editing) { setEditing(false); saveRevier(); }
  stopPlacing();
  if (map.pm.globalDrawModeEnabled()) { map.pm.disableDraw(); $('#bDraw').classList.remove('on'); return; }
  map.pm.enableDraw('Polygon', {pathOptions:REVIER_STYLE, finishOn:null});
  $('#bDraw').classList.add('on');
  toast('Grenzpunkte antippen, zum Abschließen den ersten Punkt erneut antippen.', 4000);
};
map.on('pm:drawend', () => $('#bDraw').classList.remove('on'));
map.on('pm:create', e => {
  if (e.shape !== 'Polygon') return;
  map.removeLayer(e.layer);
  const r = newRevier(e.layer.toGeoJSON().geometry);
  addRevierLayer(r); updateArea(); queueWind(600);
  toast(`„${r.name}“ gespeichert. Umbenennen: „Bearbeiten“, dann antippen.`);
});
// Bearbeiten-Modus: Reviergrenzen verändern UND Sitze verschieben (sonst sind Sitze fest)
let editing = false;
function setEditing(on){
  editing = on;
  if (on && !map.pm.globalEditModeEnabled() && revierGroup.getLayers().length) map.pm.enableGlobalEditMode();
  if (!on && map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
  if (on) selected = null; else map.closePopup();
  markers.forEach((m, id) => {
    const s = state.stands.find(x => x.id === id);
    if (on) { m.dragging.enable(); if (s) bindStandPopup(s, m); }
    else { m.dragging.disable(); m.closePopup(); m.unbindPopup(); }
  });
  if (wind) buildStrip();
  document.body.classList.toggle('editing', on);
  $('#bEdit').classList.toggle('on', on);
}
$('#bEdit').onclick = () => {
  stopPlacing();
  if (!editing && !revierGroup.getLayers().length && !state.stands.length) return toast('Noch nichts zum Bearbeiten da.');
  setEditing(!editing);
  if (editing) toast('Sitze und Eckpunkte verschiebbar, Revier antippen für Name/Löschen. Fertig: „Bearbeiten“ erneut antippen.', 4000);
  else { saveRevier(); toast('Bearbeiten beendet.'); }
};
$('#bClear').addEventListener('click', e => {
  if (!revierGroup.getLayers().length) { e.stopImmediatePropagation(); toast('Kein Revier vorhanden.'); }
});
armButton($('#bClear'), 'Wirklich alle löschen?', () => {
  if (editing) setEditing(false);
  revierGroup.clearLayers();
  for (const r of state.reviere) touch('revier', r, true);
  state.reviere = []; save(); updateArea(); queueWind(600);
  toast('Alle Reviergrenzen gelöscht. Die Sitze bleiben erhalten.');
});

/* ---------- Ansitzeinrichtungen ---------- */
const markers = new Map();
let placing = false;
let selected = null;   // ID des angeklickten Sitzes – Windanzeige bezieht sich dann auf ihn
let popupWd = null;    // Wind-Zeile im offenen Sitz-Popup
function stopPlacing(){ placing = false; document.body.classList.remove('placing'); $('#bStand').classList.remove('on'); }
$('#bStand').onclick = () => {
  if (placing) return stopPlacing();
  if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw();
  placing = true; document.body.classList.add('placing'); $('#bStand').classList.add('on');
  toast('Auf die Karte tippen, um den Sitz zu setzen.');
};
map.on('click', e => {
  if (!placing) {
    if (!editing && selected) { selected = null; if (wind) buildStrip(); }
    return;
  }
  stopPlacing();
  const s = {id:newId(), lat:+e.latlng.lat.toFixed(6), lng:+e.latlng.lng.toFixed(6), type:'hochsitz',
    name:`Sitz ${state.stands.length + 1}`, note:''};
  state.stands.push(s); touch('stand', s);
  const m = addMarker(s);
  if (editing) m.openPopup(); else toast(`„${s.name}“ gesetzt. Name und Notiz: „Bearbeiten“, dann antippen.`, 4000);
  drawCones(); queueWind(600);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { stopPlacing(); if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw(); }
});

// Zwei-Tipp-Bestätigung direkt am Knopf (confirm() wird in manchen Browsern/Web-Apps blockiert)
function armButton(btn, armedText, action){
  const orig = btn.innerHTML; let timer = null;
  btn.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    if (!btn.classList.contains('armed')) {
      btn.classList.add('armed'); btn.textContent = armedText;
      timer = setTimeout(() => { btn.classList.remove('armed'); btn.innerHTML = orig; }, 3500);
      return;
    }
    clearTimeout(timer); btn.classList.remove('armed'); btn.innerHTML = orig;
    action();
  });
}
function esc(t){ return String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function standIcon(s){
  const t = TYPES[s.type] || TYPES.hochsitz;
  return L.divIcon({className:'stand-ic', iconSize:[26,26], iconAnchor:[13,13], popupAnchor:[0,-12],
    html:`<div class="stand t-${s.type}">${t.c}</div><div class="lbl">${esc(s.name || '')}</div>`});
}
// Fenster zwischen oberen Knöpfen und Windanzeige halten, lange Inhalte scrollen
function popupOpts(){
  const top = Math.ceil($('.pills').getBoundingClientRect().bottom) + 8, bottom = $('#panel').offsetHeight + 20;
  return {minWidth:220, maxHeight:Math.max(140, map.getSize().y - top - bottom - 60),
    autoPanPaddingTopLeft:[10, top], autoPanPaddingBottomRight:[10, bottom]};
}
function bindStandPopup(s, m){ m.unbindPopup(); m.bindPopup(() => standPopup(s, m), popupOpts()); }
function addMarker(s){
  const m = L.marker([s.lat, s.lng], {icon:standIcon(s), draggable:false, pmIgnore:true, autoPan:true}).addTo(standGroup);
  if (editing) { m.dragging.enable(); bindStandPopup(s, m); }
  m.on('click', () => {   // außerhalb „Bearbeiten“: nur für die Windanzeige auswählen
    if (editing || map.pm.globalDrawModeEnabled()) return;
    selected = s.id; if (wind) buildStrip();
    toast([s.name || 'Sitz', s.note].filter(Boolean).join('\n'), 4000);
  });
  m.on('popupopen', () => { selected = s.id; if (wind) buildStrip(); });
  m.on('popupclose', () => { if (selected === s.id) { selected = null; popupWd = null; if (wind) buildStrip(); } });
  m.on('dragend', () => { const p = m.getLatLng(); s.lat = +p.lat.toFixed(6); s.lng = +p.lng.toFixed(6); touch('stand', s); drawCones(); if (wind && selected === s.id) buildStrip(); });
  markers.set(s.id, m);
  return m;
}
function standPopup(s, m){
  const el = document.createElement('div'); el.className = 'sp';
  el.innerHTML = `
    <label>Name<input name="n" maxlength="40"></label>
    <label>Typ<select name="t">${Object.entries(TYPES).map(([k,v]) => `<option value="${k}">${v.l}</option>`).join('')}</select></label>
    <label>Notiz<textarea name="o" rows="2" placeholder="z. B. Wechsel von Nordost, gut bei W-Wind"></textarea></label>
    <div class="wd"></div>
    <div class="row"><span class="hint">Verschieben: Sitz ziehen</span><button class="del" type="button">Entfernen</button></div>`;
  const n = el.querySelector('[name=n]'), t = el.querySelector('[name=t]'), o = el.querySelector('[name=o]');
  n.value = s.name; t.value = s.type; o.value = s.note;
  const upd = () => { s.name = n.value; s.type = t.value; s.note = o.value; touch('stand', s); m.setIcon(standIcon(s)); };
  n.oninput = upd; t.onchange = upd; o.oninput = upd;
  popupWd = el.querySelector('.wd');
  armButton(el.querySelector('.del'), 'Wirklich entfernen?', () => {
    m.closePopup(); removeStand(s); touch('stand', s, true);
    toast(`„${s.name || 'Sitz'}“ entfernt.`);
  });
  return el;
}
function removeStand(s){
  state.stands = state.stands.filter(x => x.id !== s.id);
  const m = markers.get(s.id); if (m) { standGroup.removeLayer(m); markers.delete(s.id); }
  if (selected === s.id) selected = null;
  drawCones();
}

/* ---------- Witterungskegel ---------- */
function offset(lat, lng, bearing, m){
  const b = bearing * D2R;
  return [lat + m * Math.cos(b) / 111320, lng + m * Math.sin(b) / (111320 * Math.cos(lat * D2R))];
}
function drawCones(){
  coneGroup.clearLayers();
  if (!field || !$('#cCones').checked) return;
  for (const s of state.stands){
    const w = sample(s.lat, s.lng);
    const to = (w.d + 180) % 360;
    const half = w.s < 5 ? 45 : w.s < 12 ? 28 : 18; // schwacher Wind = Witterung streut mehr
    const len = 300 + Math.min(w.s, 30) * 8;
    const pts = [[s.lat, s.lng]];
    for (let a = -half; a <= half; a += half / 6) pts.push(offset(s.lat, s.lng, to + a, len));
    L.polygon(pts, {pmIgnore:true, interactive:false, stroke:true, weight:2, color:'#d9893b',
      fillColor:'#d9893b', fillOpacity:.3, dashArray:'5 4'}).addTo(coneGroup);
  }
}
$('#cCones').onchange = drawCones;

/* ---------- Wind (Open-Meteo) ---------- */
let wind = null;   // Rohdaten
let field = null;  // Werte zum gewählten Zeitpunkt pro Rasterpunkt
let tIdx = 0;      // 0 = jetzt, n = +n Stunden
let fetchTimer, lastBoundsKey = '';

function queueWind(ms = 900){ clearTimeout(fetchTimer); fetchTimer = setTimeout(fetchWind, ms); }
function areaBounds(){
  // Revier nur verwenden, wenn es im sichtbaren Kartenausschnitt liegt – sonst gilt der Ausschnitt
  // Sitze zählen mit, damit auch Sitze außerhalb der Grenze im Windraster liegen
  if (!revierGroup.getLayers().length && !state.stands.length) return null;
  const rb = revierGroup.getLayers().length ? L.latLngBounds(revierGroup.getBounds().getSouthWest(), revierGroup.getBounds().getNorthEast()) : null;
  let b = rb;
  for (const s of state.stands) {
    if (!rb && !map.getBounds().contains([s.lat, s.lng])) continue; // ohne Revier nur sichtbare Sitze
    b = b ? b.extend([s.lat, s.lng]) : L.latLngBounds([s.lat, s.lng], [s.lat, s.lng]);
  }
  return b && map.getBounds().intersects(b) ? b : null;
}
async function fetchWind(force){
  const rb = areaBounds();
  const b = (rb || map.getBounds()).pad(rb ? 0.4 : 0);
  const n = rb ? 3 : 4;
  const key = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => v.toFixed(3)).join(',');
  if (!force && key === lastBoundsKey && wind && Date.now() - wind.at < 15 * 60e3) return;
  const pts = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++){
    pts.push({
      lat: b.getSouth() + (b.getNorth() - b.getSouth()) * (i + .5) / n,
      lng: b.getWest() + (b.getEast() - b.getWest()) * (j + .5) / n
    });
  }
  const vars = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + pts.map(p => p.lat.toFixed(4)).join(',')
    + '&longitude=' + pts.map(p => p.lng.toFixed(4)).join(',')
    + `&current=${vars}&hourly=${vars},temperature_2m,precipitation,precipitation_probability,weather_code,is_day&forecast_days=3&timeformat=unixtime&timezone=auto&wind_speed_unit=kmh`;
  $('#bRefresh').disabled = true;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j = await r.json(); if (!Array.isArray(j)) j = [j];
    const times = j[0].hourly.time;
    const now = Date.now() / 1000;
    let start = 0; while (start + 1 < times.length && times[start + 1] <= now) start++;
    wind = {
      at: Date.now(), pts, times, start,
      cur: j.map(x => ({s:x.current.wind_speed_10m, d:x.current.wind_direction_10m, g:x.current.wind_gusts_10m})),
      h: j.map(x => ({s:x.hourly.wind_speed_10m, d:x.hourly.wind_direction_10m, g:x.hourly.wind_gusts_10m})),
      wx: j.map(x => ({t:x.hourly.temperature_2m, p:x.hourly.precipitation, pp:x.hourly.precipitation_probability, c:x.hourly.weather_code, day:x.hourly.is_day}))
    };
    lastBoundsKey = key;
    const max = Math.min(48, times.length - start - 1);
    $('#slider').max = max; if (tIdx > max) tIdx = max; $('#slider').value = tIdx;
    $('#fetched').textContent = 'Stand ' + new Date().toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}) + ' · Open-Meteo / DWD';
    buildField(); buildStrip();
    fetchStation();
  } catch(e) {
    console.error(e);
    toast('Winddaten konnten nicht geladen werden. Internetverbindung prüfen.');
    if (!wind) $('#wTitle').textContent = 'Keine Winddaten';
  } finally { $('#bRefresh').disabled = false; }
}
// Gemessener Wind der nächstgelegenen DWD-Station (über Bright Sky, kostenlos)
async function fetchStation(){
  const c = centerLL();
  try {
    const j = await fetch(`https://api.brightsky.dev/current_weather?lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`).then(r => r.json());
    const w = j.weather || {};
    const d = w.wind_direction_10 != null ? w.wind_direction_10 : w.wind_direction_60;
    const s = w.wind_speed_10 != null ? w.wind_speed_10 : w.wind_speed_60;
    const src = (j.sources || []).find(x => x.id === (w.source_id || (w.fallback_source_ids || {}).wind_direction_10)) || (j.sources || [])[0] || {};
    if (d == null || s == null) { $('#wObs').textContent = ''; return; }
    const km = src.distance != null ? ` (${(src.distance / 1000).toFixed(0)} km)` : '';
    const t = w.timestamp ? new Date(w.timestamp).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}) : '';
    $('#wObs').textContent = `Gemessen: aus ${dirName(d)} · ${Math.round(s)} km/h – DWD ${src.station_name || 'Station'}${km}, ${t} Uhr`;
  } catch(e) { $('#wObs').textContent = ''; }
}
function pointVals(i, t){
  if (t === 0) return wind.cur[i];
  const k = wind.start + t, h = wind.h[i];
  return {s:h.s[k], d:h.d[k], g:h.g[k]};
}
function toUV(o){ const r = o.d * D2R; return {u:-o.s * Math.sin(r), v:-o.s * Math.cos(r), g:o.g}; }
function fromUV(u, v, g){ return {u, v, g, s:Math.hypot(u, v), d:(Math.atan2(-u, -v) / D2R + 360) % 360}; }
function weights(lat, lng){
  const c = Math.cos(lat * D2R);
  const ws = wind.pts.map(p => { const dx = (p.lng - lng) * c, dy = p.lat - lat, d2 = dx*dx + dy*dy; return d2 < 1e-12 ? 1e12 : 1 / d2; });
  const sum = ws.reduce((a, b) => a + b, 0);
  return ws.map(w => w / sum);
}
function buildField(){
  field = wind.pts.map((p, i) => Object.assign({lat:p.lat, lng:p.lng}, toUV(pointVals(i, tIdx))));
  updateInfo(); drawCones();
  for (const p of parts) p.k = 0; // Partikel neu abtasten
}
function sample(lat, lng){
  const w = weights(lat, lng); let u = 0, v = 0, g = 0;
  field.forEach((f, i) => { u += w[i] * f.u; v += w[i] * f.v; g += w[i] * f.g; });
  return fromUV(u, v, g);
}
function centerLL(){ const b = areaBounds(); return b ? b.getCenter() : map.getCenter(); }
function selStand(){ return selected ? state.stands.find(x => x.id === selected) : null; }
function focusLL(){ const s = selStand(); return s ? L.latLng(s.lat, s.lng) : centerLL(); }
function timeLabel(t){
  if (t === 0) return 'Jetzt';
  return new Date(wind.times[wind.start + t] * 1000).toLocaleString('de-DE', {weekday:'short', hour:'2-digit', minute:'2-digit'});
}
function updateInfo(){
  const c = focusLL(), w = sample(c.lat, c.lng), st = selStand();
  const pre = st ? `${st.name || 'Sitz'}: ` : '';
  $('#arr').style.transform = `rotate(${(w.d + 180) % 360}deg)`;
  if (w.s < 2) {
    $('#wTitle').textContent = `${pre}nahezu windstill (${w.s.toFixed(0)} km/h)`;
    $('#wSub').textContent = 'Witterung steht oder dreht, Thermik beachten';
  } else {
    $('#wTitle').textContent = `${pre}Wind aus ${dirName(w.d)} · ${Math.round(w.s)} km/h`;
    $('#wSub').textContent = `Böen ${Math.round(w.g)} km/h · Witterung zieht nach ${dirName(w.d + 180)} (${Math.round(w.d)}°)`;
  }
  if (popupWd) {
    popupWd.textContent = w.s < 2
      ? `${timeLabel(tIdx)}: fast windstill, Witterung steht`
      : `${timeLabel(tIdx)}: aus ${dirName(w.d)}, ${Math.round(w.s)} km/h (Böen ${Math.round(w.g)}) → Witterung nach ${dirName(w.d + 180)}`;
  }
  $('#tLabel').textContent = timeLabel(tIdx);
  document.querySelectorAll('.hr').forEach(el => el.classList.toggle('sel', +el.dataset.t === tIdx));
}
/* ---------- Wetter (Open-Meteo, gleiche Abfrage wie Wind) ---------- */
const WX_ICON = {
  sun:'<circle cx="10" cy="10" r="3.5"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4"/>',
  moon:'<path d="M15.5 12.5A6 6 0 0 1 7.5 4.5a6 6 0 1 0 8 8z"/>',
  part:'<path d="M7 4.5V3M3.5 8H2M4.5 5.5l-1-1"/><path d="M5.2 9.5A3 3 0 0 1 10 6.3"/><path d="M6.5 16h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 6.5 16z"/>',
  cloud:'<path d="M5.5 15h9a3.5 3.5 0 0 0 0-7 4.5 4.5 0 0 0-8.6 1.4A2.8 2.8 0 0 0 5.5 15z"/>',
  fog:'<path d="M3 8h14M3 11.5h14M5 15h10"/>',
  rain:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M7 13.5l-1 3M10.5 13.5l-1 3M14 13.5l-1 3"/>',
  snow:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M7 14v.1M10 16v.1M13 14v.1M8.5 17.5v.1M11.5 13.5v.1"/>',
  storm:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M10.5 11.5l-2 3.5h3l-2 3.5"/>'
};
const WX_TEXT = {sun:'klar', moon:'klar', part:'teils bewölkt', cloud:'bewölkt', fog:'Nebel', rain:'Regen', snow:'Schnee', storm:'Gewitter'};
function wxKind(c, day){
  if (c >= 95) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c >= 51) return 'rain';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloud';
  if (c === 2) return day ? 'part' : 'cloud';
  return day ? 'sun' : 'moon';
}
// Wetter zur Stunde t (0 = jetzt), gewichtet wie der Wind; Symbol vom nächstgelegenen Rasterpunkt
function wxAt(t, w){
  const k = wind.start + t; let T = 0, P = 0, PP = 0, bi = 0;
  wind.wx.forEach((x, i) => { T += w[i] * (x.t[k] || 0); P += w[i] * (x.p[k] || 0); PP += w[i] * ((x.pp && x.pp[k]) || 0); if (w[i] > w[bi]) bi = i; });
  const b = wind.wx[bi];
  return {T, P, PP, kind: wxKind(b.c[k], b.day[k])};
}
function wxCell(t, w){
  if (!wind.wx || wind.start + t >= wind.wx[0].t.length) return '';
  const x = wxAt(t, w), pp = Math.round(PPround(x.PP));
  return `<span class="wxp" title="${WX_TEXT[x.kind]}, ${Math.round(x.T)} °C, Regen ${pp} % / ${x.P.toFixed(1)} mm"><svg viewBox="0 0 20 20">${WX_ICON[x.kind]}</svg>` +
    `<span class="tp">${Math.round(x.T)}°</span><span class="pp${pp >= 50 ? ' hi' : ''}">${pp ? pp + '%' : '–'}</span>` +
    `<span class="mm">${x.P >= 0.1 ? x.P.toFixed(1).replace('.', ',') : ''}</span></span>`;
}
function PPround(v){ return Math.round(v / 5) * 5; }
// Zusammenfassung der nächsten 24 h: Temperaturspanne + wann es regnet
function wxSummary(w, max){
  if (!wind.wx) { $('#wxSum').textContent = ''; return; }
  const n = Math.min(24, max), hrs = [];
  for (let t = 0; t <= n; t++) hrs.push(wxAt(t, w));
  const lo = Math.round(Math.min(...hrs.map(h => h.T))), hi = Math.round(Math.max(...hrs.map(h => h.T)));
  const wet = h => h.P >= 0.2 || (h.PP >= 60 && h.P >= 0.1);
  const hh = t => { if (t === 0) return 'jetzt'; const d = new Date(wind.times[wind.start + t] * 1000); return (d.getDate() !== new Date().getDate() ? 'morgen ' : '') + d.getHours() + ' Uhr'; };
  let s = hrs.findIndex(wet), txt;
  if (s < 0) txt = 'Nächste 24 h trocken';
  else {
    let e = s, sum = 0;
    while (e <= n && hrs[e].P >= 0.1) { sum += hrs[e].P; e++; }
    const kind = hrs[s].kind === 'snow' ? 'Schnee' : 'Regen';
    const amt = sum >= 0.1 ? `ca. ${sum.toFixed(1).replace('.', ',')} mm` : 'leicht';
    txt = (s === 0 ? `${kind} jetzt` : `${kind} ab ${hh(s)}`) + (e > n ? ` (${amt}, länger anhaltend)` : ` (${amt} bis ${hh(e)})`);
  }
  $('#wxSum').textContent = `${lo === hi ? lo : lo + ' bis ' + hi} °C · ${txt}`;
}

function buildStrip(){
  const c = focusLL(), w = weights(c.lat, c.lng), max = +$('#slider').max;
  const out = [];
  for (let t = 0; t <= max; t++){
    let u = 0, v = 0, g = 0;
    wind.pts.forEach((_, i) => { const o = toUV(pointVals(i, t)); u += w[i]*o.u; v += w[i]*o.v; g += w[i]*o.g; });
    const r = fromUV(u, v, g);
    const lab = t === 0 ? 'jetzt' : new Date(wind.times[wind.start + t] * 1000).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
    const col = r.s < 8 ? '#cfe3c9' : r.s < 20 ? '#c9a24a' : '#d9893b';
    out.push(`<div class="hr" data-t="${t}" title="${timeLabel(t)}: aus ${dirName(r.d)}, ${Math.round(r.s)} km/h, Böen ${Math.round(r.g)}">${lab}
      <svg viewBox="0 0 20 20"><path d="M10 2 L15 11 L11.5 10 L11.5 18 L8.5 18 L8.5 10 L5 11 Z" fill="${col}" transform="rotate(${(r.d + 180) % 360} 10 10)"/></svg>
      <b>${Math.round(r.s)}</b>${wxCell(t, w)}</div>`);
  }
  $('#strip').innerHTML = out.join('');
  wxSummary(w, max);
  updateInfo();
  const sel = $('#strip .hr.sel'); if (sel) sel.scrollIntoView({block:'nearest', inline:'center'});
}
$('#strip').onclick = e => { const h = e.target.closest('.hr'); if (!h) return; tIdx = +h.dataset.t; $('#slider').value = tIdx; buildField(); };
$('#slider').oninput = () => { tIdx = +$('#slider').value; if (wind) { buildField(); const s = $('#strip .hr.sel'); if (s) s.scrollIntoView({block:'nearest', inline:'center'}); } };
$('#bRefresh').onclick = () => fetchWind(true);
map.on('moveend', () => { queueWind(1200); if (wind) updateInfo(); });
setInterval(() => fetchWind(true), 30 * 60e3);

/* ---------- Animierte Windpfeile ---------- */
const pane = map.createPane('windPane');
pane.style.zIndex = 450; pane.style.pointerEvents = 'none';
const cv = document.createElement('canvas'); pane.appendChild(cv);
const ctx = cv.getContext('2d');
let W = 0, H = 0, layerPos = L.point(0, 0), parts = [];
const dpr = Math.min(window.devicePixelRatio || 1, 2);

function spawn(p){ p.x = Math.random() * W; p.y = Math.random() * H; p.age = 0; p.life = 70 + Math.random() * 110; p.k = 0; return p; }
function resetCanvas(){
  const s = map.getSize(); W = s.x; H = s.y;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  layerPos = map.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(cv, layerPos);
  const n = Math.min(450, Math.round(W * H / 4500));
  parts = Array.from({length:n}, () => { const p = spawn({}); p.age = Math.random() * p.life; return p; });
  cv.style.display = '';
}
map.on('zoomstart', () => { cv.style.display = 'none'; });
map.on('moveend resize', resetCanvas);
resetCanvas();
$('#cParts').onchange = () => { pane.style.display = $('#cParts').checked ? '' : 'none'; };

const K = 0.05; // px pro Frame je km/h
function frame(){
  requestAnimationFrame(frame);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!field || !$('#cParts').checked || cv.style.display === 'none') return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of parts){
    if (p.age >= p.life) spawn(p);
    if (p.k-- <= 0){
      const ll = map.layerPointToLatLng(L.point(layerPos.x + p.x, layerPos.y + p.y));
      const w = sample(ll.lat, ll.lng);
      p.dx = w.u * K; p.dy = -w.v * K; p.s = w.s; p.k = 25;
    }
    p.x += p.dx; p.y += p.dy; p.age++;
    if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) { spawn(p); continue; }
    const a = Math.min(1, p.age / 18, (p.life - p.age) / 18);
    if (a <= 0) continue;
    const ang = Math.atan2(p.dy, p.dx);
    const len = 7 + Math.min(p.s, 40) * 0.18, hd = 4;
    const cx = Math.cos(ang), sy = Math.sin(ang);
    const tx = p.x - cx * len, ty = p.y - sy * len;
    const h1x = p.x - Math.cos(ang - 0.55) * hd, h1y = p.y - Math.sin(ang - 0.55) * hd;
    const h2x = p.x - Math.cos(ang + 0.55) * hd, h2y = p.y - Math.sin(ang + 0.55) * hd;
    const path = () => { ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(p.x, p.y); ctx.moveTo(h1x, h1y); ctx.lineTo(p.x, p.y); ctx.lineTo(h2x, h2y); };
    ctx.globalAlpha = a * .55; ctx.strokeStyle = '#000'; ctx.lineWidth = 3.2; path(); ctx.stroke();
    ctx.globalAlpha = a; ctx.strokeStyle = p.s < 8 ? '#f2f7ee' : p.s < 20 ? '#ffd166' : '#ff7b4a'; ctx.lineWidth = 1.6; path(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
requestAnimationFrame(frame);

/* ---------- Standort ---------- */
let meMarker;
$('#bLocate').onclick = () => map.locate({setView:true, maxZoom:16, enableHighAccuracy:true});
map.on('locationfound', e => {
  if (meMarker) map.removeLayer(meMarker);
  meMarker = L.circleMarker(e.latlng, {radius:7, color:'#fff', weight:2, fillColor:'#2f8cff', fillOpacity:1, pmIgnore:true}).addTo(map);
});
map.on('locationerror', () => toast('Standort nicht verfügbar.'));

/* ---------- Export / Import ---------- */
$('#bExport').onclick = () => {
  const fc = {type:'FeatureCollection', features:[]};
  for (const r of state.reviere) fc.features.push({type:'Feature', geometry:r.geom, properties:{kind:'revier', id:r.id, name:r.name}});
  for (const s of state.stands) fc.features.push({type:'Feature', geometry:{type:'Point', coordinates:[s.lng, s.lat]},
    properties:{kind:'stand', id:s.id, type:s.type, name:s.name, note:s.note}});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(fc, null, 1)], {type:'application/geo+json'}));
  a.download = 'revier.geojson'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#bImport').onclick = () => $('#file').click();
$('#file').onchange = async () => {
  const f = $('#file').files[0]; if (!f) return; $('#file').value = '';
  try {
    const gj = JSON.parse(await f.text());
    const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{type:'Feature', geometry:gj, properties:{}}];
    const polys = feats.filter(x => x.geometry && /Polygon/.test(x.geometry.type));
    const points = feats.filter(x => x.geometry && x.geometry.type === 'Point');
    if (polys.length) { // ersetzt vorhandene Reviere (vorher ggf. exportieren)
      revierGroup.clearLayers();
      for (const r of state.reviere) touch('revier', r, true);
      state.reviere = [];
      for (const x of polys) addRevierLayer(newRevier(x.geometry, x.properties && x.properties.name));
      updateArea(); queueWind(600);
    }
    for (const x of points){
      const p = x.properties || {};
      const s = {id:newId(), lat:x.geometry.coordinates[1], lng:x.geometry.coordinates[0],
        type: TYPES[p.type] ? p.type : 'hochsitz', name: p.name || `Sitz ${state.stands.length + 1}`, note: p.note || ''};
      state.stands.push(s); addMarker(s); touch('stand', s);
    }
    drawCones();
    const b = revierGroup.getLayers().length ? revierGroup.getBounds() : null;
    if (b) map.fitBounds(b, {padding:[30, 30]});
    toast(`Importiert: ${polys.length} Fläche(n), ${points.length} Sitz(e).`);
  } catch(e) { toast('Datei konnte nicht gelesen werden (GeoJSON erwartet).'); }
};

/* ---------- Sonnenzeiten (ohne Internet berechnet, Verfahren wie SunCalc) ---------- */
function sunTimes(date, lat, lng){
  const dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = D2R * 23.4397, PI2 = 2 * Math.PI;
  const fromJ = j => new Date((j + 0.5 - J1970) * dayMs);
  const d = date.valueOf() / dayMs - 0.5 + J1970 - J2000, lw = -lng * D2R, phi = lat * D2R;
  const n = Math.round(d - 0.0009 - lw / PI2), ds = 0.0009 + lw / PI2 + n;
  const M = D2R * (357.5291 + 0.98560028 * ds);
  const L = M + D2R * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + D2R * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const transit = a => J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const noon = transit(ds);
  const at = h => {
    const w = Math.acos((Math.sin(h * D2R) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
    const set = transit(0.0009 + (w + lw) / PI2 + n);
    return [fromJ(noon - (set - noon)), fromJ(set)];
  };
  const [rise, set] = at(-0.833), [dawn, dusk] = at(-6);
  return {rise, set, dawn, dusk};
}
function updateSun(){
  const c = revierGroup.getLayers().length ? revierGroup.getBounds().getCenter() : map.getCenter();
  const t = sunTimes(new Date(), c.lat, c.lng);
  const f = d => isNaN(d) ? '–' : d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
  $('#wSun').textContent = `Sonne ${f(t.rise)}–${f(t.set)} · Dämmerung ${f(t.dawn)} / ${f(t.dusk)}`;
  $('#wSun').title = 'Sonnenauf- und -untergang; Dämmerung = Beginn/Ende der bürgerlichen Dämmerung (Sonne 6° unter dem Horizont)';
}
map.on('moveend', updateSun);
updateSun();
setInterval(updateSun, 10 * 60e3);

/* ---------- Revier offline speichern (Satellitenkarte) ---------- */
// Lädt die Kacheln aller Reviere (Zoom 12–18, 15 % Rand) – der Service Worker legt sie im Kachel-Speicher ab.
const SAT_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
function tileUrls(b, z){
  const n = 2 ** z, tx = lng => Math.floor((lng + 180) / 360 * n);
  const ty = lat => { const r = lat * D2R; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
  const out = [];
  for (let x = tx(b.getWest()); x <= tx(b.getEast()); x++)
    for (let y = ty(b.getNorth()); y <= ty(b.getSouth()); y++) out.push(SAT_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x));
  return out;
}
let offSaving = false;
try { const d = localStorage.getItem('rw.offline'); if (d) $('#offState').textContent = 'Stand ' + d; } catch(e) {}
$('#bOffline').onclick = async () => {
  if (offSaving) return;
  if (!revierGroup.getLayers().length) return toast('Erst ein Revier zeichnen.');
  if (!navigator.onLine) return toast('Zum Speichern braucht es Internet.');
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return toast('Geht nur in der installierten App (über die Internetadresse).');
  const set = new Set();
  revierGroup.eachLayer(l => { const b = l.getBounds().pad(0.15); for (let z = 12; z <= 18; z++) tileUrls(b, z).forEach(u => set.add(u)); });
  const urls = [...set];
  if (urls.length > 8000) return toast(`Zu groß: ${urls.length} Kacheln. Höchstens 8000 möglich.`, 4000);
  offSaving = true; showMenu(false);
  let i = 0, done = 0, fail = 0;
  const st = $('#offState');
  toast(`Speichere ${urls.length} Kartenkacheln … (Fortschritt im Menü „Mehr“)`, 4000);
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      try { const r = await fetch(u, {mode:'cors'}); if (!r.ok) fail++; } catch(e) { fail++; }
      if (++done % 10 === 0) st.textContent = Math.round(done / urls.length * 100) + ' %';
    }
  };
  await Promise.all(Array.from({length:6}, worker));
  offSaving = false;
  const day = new Date().toLocaleDateString('de-DE');
  if (!fail) { st.textContent = 'Stand ' + day; try { localStorage.setItem('rw.offline', day); } catch(e) {} }
  else st.textContent = fail + ' fehlgeschlagen';
  toast(fail ? `${fail} von ${urls.length} Kacheln fehlgeschlagen – bitte nochmal speichern.`
             : `Reviere offline gespeichert (${urls.length} Kacheln, Satellit).`, 4500);
};

/* ---------- Abschuss erfassen + Strecke (nur auf diesem Gerät, IndexedDB) ---------- */
const ARTEN = [['reh','Reh','Rehwild'],['dam','Dam','Damwild'],['schwarz','Schwarz','Schwarzwild'],['fuchs','Fuchs','Fuchs'],
  ['dachs','Dachs','Dachs'],['waschbaer','Waschbär','Waschbär'],['nutria','Nutria','Nutria'],['ente','Ente','Ente'],['gans','Gans','Gans']];
const SEX = [['m','männlich'],['w','weiblich']];
const artName = k => (ARTEN.find(a => a[0] === k) || [k, k, k])[2];
const sexName = k => (SEX.find(a => a[0] === k) || [k, k])[1];
let kdbP = null;
function kdb(){
  return kdbP || (kdbP = new Promise((res, rej) => {
    const r = indexedDB.open('revierwind', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kills', {keyPath:'id'});
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}
async function kTx(mode, fn){
  const db = await kdb();
  return new Promise((res, rej) => {
    const tx = db.transaction('kills', mode), req = fn(tx.objectStore('kills'));
    tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error);
  });
}
const killsAll = () => kTx('readonly', s => s.getAll());
async function updateKillCount(){ try { const n = (await killsAll()).length; $('#streckeN').textContent = n ? n : ''; } catch(e) {} }
updateKillCount();

function shrinkPhoto(file, max = 1600){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('Foto')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Foto nicht lesbar')); };
    img.src = url;
  });
}
function inRing(p, ring){
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++){
    const a = ring[i], b = ring[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lng < (b.lng - a.lng) * (p.lat - a.lat) / (b.lat - a.lat) + a.lng) ins = !ins;
  }
  return ins;
}
function revierAt(p){
  let name = '';
  revierGroup.eachLayer(l => {
    const r = l.getLatLngs(), polys = !Array.isArray(r[0]) ? [[r]] : Array.isArray(r[0][0]) ? r : [r];
    if (polys.some(poly => inRing(p, poly[0]))) { const x = revierOf(l); name = x ? x.name : 'Revier'; }
  });
  return name;
}
function nearestStand(p){
  let best = null, d = Infinity;
  for (const s of state.stands) { const m = map.distance([p.lat, p.lng], [s.lat, s.lng]); if (m < d) { d = m; best = s; } }
  return best && d <= 600 ? {name: best.name || 'Sitz', m: Math.round(d)} : null;
}
function killText(k){
  const t = new Date(k.ts);
  const lines = [`Abschuss ${t.toLocaleDateString('de-DE')}`,
    artName(k.art) + ', ' + sexName(k.sex) + (k.kg ? `, ${String(k.kg).replace('.', ',')} kg` : '')];
  const where = [k.revier, k.sitz ? 'Sitz ' + k.sitz : ''].filter(Boolean).join(' · ');
  if (where) lines.push(where);
  if (k.lat != null) lines.push(`📍 https://maps.google.com/?q=${k.lat.toFixed(5)},${k.lng.toFixed(5)}`);
  return lines.join('\n');
}
// Teilen muss direkt im Tipp-Ereignis starten (iOS) – daher keine Wartezeit davor
function shareKill(k){
  const data = {text: killText(k)};
  if (k.photo) {
    const f = new File([k.photo], 'Abschuss-' + new Date(k.ts).toISOString().slice(0, 10) + '.jpg', {type:'image/jpeg'});
    if (navigator.canShare && navigator.canShare({files:[f]})) data.files = [f];
  }
  if (navigator.share) return navigator.share(data).catch(e => { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  window.open('https://wa.me/?text=' + encodeURIComponent(data.text), '_blank');
  return Promise.resolve();
}

let kForm = null;
function kRender(){
  $('#kArt').innerHTML = ARTEN.map(a => `<button type="button" data-v="${a[0]}" class="${kForm.art === a[0] ? 'on' : ''}">${a[1]}</button>`).join('');
  $('#kSex').innerHTML = SEX.map(a => `<button type="button" data-v="${a[0]}" class="${kForm.sex === a[0] ? 'on' : ''}">${a[1]}</button>`).join('');
  $('#kSave').disabled = !(kForm.art && kForm.sex);
  const t = new Date(kForm.ts).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
  const where = kForm.lat == null ? (kForm.locating ? 'Position wird ermittelt…' : 'ohne Position')
    : [kForm.revier || 'außerhalb der Reviere', kForm.sitz ? `nächster Sitz ${kForm.sitz} (${kForm.sitzM} m)` : ''].filter(Boolean).join(' · ');
  $('#kMeta').textContent = `${t} Uhr · ${where}`;
}
function kSetPos(lat, lng){
  const p = {lat, lng}, ns = nearestStand(p);
  Object.assign(kForm, {lat, lng, locating:false, revier: revierAt(p), sitz: ns ? ns.name : '', sitzM: ns ? ns.m : 0});
  kRender();
}
function openOv(id, on){ $(id).hidden = !on; }
document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', e => {
  if (e.target === o || e.target.closest('[data-close]')) o.hidden = true;
}));
$('#bKill').onclick = () => {
  stopPlacing();
  kForm = {ts: Date.now(), art:'', sex:'', photo:null, lat:null, lng:null, locating:true};
  $('#kPhotoBox').classList.remove('has'); $('#kImg').removeAttribute('src'); $('#kKg').value = '';
  kRender(); openOv('#kill', true);
  const sel = selStand();
  if (!navigator.geolocation) { if (sel) kSetPos(sel.lat, sel.lng); else { kForm.locating = false; kRender(); } return; }
  navigator.geolocation.getCurrentPosition(
    pos => { if (kForm) kSetPos(pos.coords.latitude, pos.coords.longitude); },
    () => { if (!kForm) return; if (sel) kSetPos(sel.lat, sel.lng); else { kForm.locating = false; kRender(); } },
    {enableHighAccuracy:true, timeout:10000, maximumAge:60000});
};
$('#kArt').onclick = e => { const b = e.target.closest('button'); if (b) { kForm.art = b.dataset.v; kRender(); } };
$('#kSex').onclick = e => { const b = e.target.closest('button'); if (b) { kForm.sex = b.dataset.v; kRender(); } };
$('#kPhoto').onchange = async () => {
  const f = $('#kPhoto').files[0]; $('#kPhoto').value = ''; if (!f) return;
  try {
    kForm.photo = await shrinkPhoto(f);
    if ($('#kImg').src) URL.revokeObjectURL($('#kImg').src);
    $('#kImg').src = URL.createObjectURL(kForm.photo); $('#kPhotoBox').classList.add('has');
  } catch(e) { toast('Foto konnte nicht gelesen werden.'); }
};
$('#kSave').onclick = () => {
  const kg = parseFloat($('#kKg').value.replace(',', '.'));
  const k = {id:newId(), ts:kForm.ts, art:kForm.art, sex:kForm.sex, kg: isFinite(kg) && kg > 0 ? kg : null,
    lat:kForm.lat, lng:kForm.lng, revier:kForm.revier || '', sitz:kForm.sitz || '', photo:kForm.photo};
  const shared = shareKill(k);   // zuerst teilen (Tipp-Ereignis), dann speichern
  kTx('readwrite', s => s.put(k)).then(() => { updateKillCount(); toast('Abschuss gespeichert.'); })
    .catch(e => toast('Speichern fehlgeschlagen: ' + e.message));
  shared.finally(() => { openOv('#kill', false); kForm = null; });
};

let sUrls = [], sItems = [];
async function renderStrecke(){
  sUrls.forEach(u => URL.revokeObjectURL(u)); sUrls = [];
  sItems = (await killsAll()).sort((a, b) => b.ts - a.ts);
  const sum = {};
  for (const k of sItems) { const s = sum[k.art] || (sum[k.art] = {n:0, m:0, w:0}); s.n++; s[k.sex] = (s[k.sex] || 0) + 1; }
  $('#sSum').textContent = Object.entries(sum).map(([a, s]) => `${artName(a)} ${s.n} (${s.m || 0} m, ${s.w || 0} w)`).join(' · ');
  $('#sList').innerHTML = sItems.map((k, i) => {
    let img = '<div class="noimg"></div>';
    if (k.photo) { const u = URL.createObjectURL(k.photo); sUrls.push(u); img = `<img src="${u}" alt="">`; }
    const t = new Date(k.ts);
    return `<div class="kitem">${img}<div class="i"><b>${esc(artName(k.art))}, ${esc(sexName(k.sex))}${k.kg ? ', ' + String(k.kg).replace('.', ',') + ' kg' : ''}</b>
      ${t.toLocaleDateString('de-DE')} ${t.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'})} Uhr
      ${k.revier || k.sitz ? '<br>' + esc([k.revier, k.sitz ? 'Sitz ' + k.sitz : ''].filter(Boolean).join(' · ')) : ''}
      <div class="acts"><button type="button" data-share="${i}">Teilen</button><button type="button" data-del="${i}">Löschen</button></div></div></div>`;
  }).join('');
  $('#sList').querySelectorAll('[data-del]').forEach(b => armButton(b, 'Wirklich löschen?', async () => {
    await kTx('readwrite', s => s.delete(sItems[+b.dataset.del].id)); updateKillCount(); renderStrecke();
  }));
  prepZip();
}
$('#sList').addEventListener('click', e => { const b = e.target.closest('[data-share]'); if (b) shareKill(sItems[+b.dataset.share]); });
// Sicherung: ZIP mit Strecke.csv + fotos/ (ZIP ohne Kompression, ohne Bibliothek).
// Wird beim Öffnen der Strecke vorbereitet, damit das Teilen direkt im Tipp starten kann (iOS).
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8){ let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files){
  const enc = new TextEncoder(), parts = [], central = [], d = new Date();
  const dt = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dd = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
    parts.push(lh.buffer, nm, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(ch.buffer, nm);
    off += 30 + nm.length + sz;
  }
  const cd = central.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cd, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], {type:'application/zip'});
}
let sZip = null, sZipBusy = false;
async function prepZip(){
  sZip = null; if (!sItems.length) return;
  sZipBusy = true;
  try {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const num = (v, d) => v == null ? '' : v.toFixed(d).replace('.', ',');
    const rows = [['Datum', 'Uhrzeit', 'Tierart', 'Geschlecht', 'Gewicht kg', 'Revier', 'Sitz', 'Breite', 'Länge', 'Karte', 'Foto']];
    const files = [], used = {};
    for (const k of [...sItems].reverse()) {
      const t = new Date(k.ts), day = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      let foto = '';
      if (k.photo) {
        const base = day + '_' + k.art; used[base] = (used[base] || 0) + 1;
        foto = 'fotos/' + base + '_' + used[base] + '.jpg';
        files.push({name: foto, data: new Uint8Array(await k.photo.arrayBuffer())});
      }
      rows.push([t.toLocaleDateString('de-DE'), t.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}), artName(k.art), sexName(k.sex),
        k.kg ? String(k.kg).replace('.', ',') : '', k.revier, k.sitz, num(k.lat, 5), num(k.lng, 5),
        k.lat != null ? `https://maps.google.com/?q=${k.lat.toFixed(5)},${k.lng.toFixed(5)}` : '', foto]);
    }
    const csv = '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
    files.unshift({name: 'Strecke.csv', data: new TextEncoder().encode(csv)});
    const name = 'Strecke-' + new Date().toISOString().slice(0, 10) + '.zip';
    sZip = new File([makeZip(files)], name, {type:'application/zip'});
  } catch(e) { console.warn('ZIP', e); }
  sZipBusy = false;
}
$('#sExport').onclick = () => {
  if (!sItems.length) return toast('Noch keine Abschüsse erfasst.');
  if (!sZip) { toast(sZipBusy ? 'Sicherung wird vorbereitet – gleich nochmal tippen.' : 'Sicherung fehlgeschlagen.'); if (!sZipBusy) prepZip(); return; }
  if (navigator.canShare && navigator.canShare({files:[sZip]}))
    navigator.share({files:[sZip], title:sZip.name}).catch(e => { if (e.name !== 'AbortError') toast('Sichern nicht möglich: ' + e.message); });
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(sZip); a.download = sZip.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
};
$('#bStrecke').onclick = () => { showMenu(false); openOv('#strecke', true); renderStrecke().catch(e => toast('Strecke nicht lesbar: ' + e.message)); };

/* ---------- Kirrmeldung (gemeinsam für alle Mitglieder, local-first) ---------- */
const KLS = 'revierkirr.v1';
const kiEmpty = () => ({user:null, mitglieder:[], kirrungen:[], kirrmeldungen:[], queue:[]});
let KD = kiEmpty();
try { const o = JSON.parse(localStorage.getItem(KLS)); if (o) KD = Object.assign(KD, o); } catch(e) {}
const kiSel = new Set();
let kiEditing = false, kiSyncing = false, kiAgain = false, kiErr = false;
function kiSave(){ try { localStorage.setItem(KLS, JSON.stringify(KD)); return true; } catch(e) { toast('Liste nicht speicherbar.'); return false; } }
const kiLive = () => KD.kirrungen.filter(k => !k.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
// Frühere Liste, die nur auf diesem Gerät lag, übernehmen. Feste Kennung je Name: kein doppelter Eintrag durch ein zweites Gerät.
try {
  const alt = JSON.parse(localStorage.getItem('rw.kirr'));
  if (Array.isArray(alt)) {
    for (const name of alt) {
      const id = 'alt-' + String(name).trim().toLowerCase();
      if (KD.kirrungen.some(k => k.id === id)) continue;
      KD.kirrungen.push({id, name, deleted:false});
      KD.queue.push({table:'kirrungen', id, insert:true, values:{id, name}});
    }
    if (kiSave()) localStorage.removeItem('rw.kirr');
  }
} catch(e) {}
// „heute, Name“ / „gestern, Name“ / „vor 3 Tagen, Name“
function kiLast(id){
  let m = null;
  for (const x of KD.kirrmeldungen) if (x.kirrung_id === id && (!m || Date.parse(x.am) > Date.parse(m.am))) m = x;
  if (!m) return 'noch nie';
  const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
  const n = day(new Date()) - day(new Date(m.am));
  const wer = (KD.mitglieder.find(x => x.user_id === m.user_id) || {}).name;
  return (n <= 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`) + (wer ? ', ' + wer : '');
}
function kiRender(){
  const box = $('#kiList'); box.textContent = '';
  const list = kiLive();
  const edit = kiEditing || !list.length;
  for (const k of list) {
    const b = document.createElement('button'); b.type = 'button';
    if (edit) {
      b.className = 'del'; b.textContent = k.name + ' ×';
      armButton(b, 'Für alle entfernen?', () => { kiChange('kirrungen', k.id, {deleted:true}); kiSel.delete(k.id); kiRender(); });
    } else {
      const sm = document.createElement('small'); sm.textContent = kiLast(k.id);
      b.append(k.name, sm); b.className = kiSel.has(k.id) ? 'on' : ''; b.setAttribute('aria-pressed', kiSel.has(k.id));
      b.onclick = () => { kiSel.has(k.id) ? kiSel.delete(k.id) : kiSel.add(k.id); kiRender(); };
    }
    box.append(b);
  }
  $('#kiForm').hidden = !edit;
  $('#kiEdit').textContent = kiEditing ? 'Fertig' : 'Liste ändern';
  $('#kiEdit').hidden = !list.length;
  $('#kiAll').hidden = $('#kiSend').hidden = edit;
  $('#kiAll').classList.toggle('on', list.length > 0 && list.every(k => kiSel.has(k.id)));
  const n = KD.queue.length;
  $('#kiState').textContent = n ? `${n} Änderung(en) noch nicht in der Cloud.` : kiErr ? 'Abgleich nicht möglich – Stand vom letzten Mal.' : '';
}
function kiChange(table, id, values, insert){
  if (insert) KD[table].push({deleted:false, user_id:KD.user, ...values});
  else Object.assign(KD[table].find(r => r.id === id) || {}, values);
  KD.queue.push({table, id, insert:!!insert, values});
  kiSave(); queueSync(800);
}
// Läuft bei jedem Abgleich mit (siehe sync).
async function kiSync(){
  if (kiSyncing) { kiAgain = true; return; }
  kiSyncing = true;
  const user = session.user.id;
  if (KD.user && KD.user !== user) KD = kiEmpty();
  KD.user = user;
  const before = JSON.stringify(KD), hadErr = kiErr;
  try {
    while (KD.queue.length) {
      const op = KD.queue[0];
      const {error} = await (op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id));
      // Endgültig abgelehnt: verwerfen (23505 = gibt es schon), sonst später erneut versuchen
      if (error) {
        if (!/^(22|23|42501)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      KD.queue.shift(); kiSave();
    }
    const res = await Promise.all([sb.from('mitglieder').select('user_id,name'), sb.from('kirrungen').select('id,name,deleted'),
      sb.from('kirrmeldungen').select('id,kirrung_id,user_id,am').order('am', {ascending:false}).limit(1000)]);
    const bad = res.find(r => r.error); if (bad) throw bad.error;
    [KD.mitglieder, KD.kirrungen, KD.kirrmeldungen] = res.map(r => r.data);
    // während des Ladens entstandene Änderungen wieder darüberlegen
    for (const op of KD.queue) {
      const row = KD[op.table].find(r => r.id === op.id);
      if (row) Object.assign(row, op.values); else if (op.insert) KD[op.table].push({deleted:false, user_id:KD.user, ...op.values});
    }
    kiErr = false; kiSave();
  } catch(e) { console.warn('Kirrliste', e); kiErr = true; }
  kiSyncing = false;
  if (!$('#kirr').hidden && (hadErr !== kiErr || before !== JSON.stringify(KD))) kiRender();
  if (kiAgain) { kiAgain = false; queueSync(300); }
}
$('#bKirr').onclick = () => { showMenu(false); kiSel.clear(); kiEditing = false; kiRender(); openOv('#kirr', true); queueSync(0); };
$('#kiEdit').onclick = () => { kiEditing = !kiEditing; kiRender(); };
$('#kiAll').onclick = () => {
  const list = kiLive();
  if (list.every(k => kiSel.has(k.id))) kiSel.clear(); else list.forEach(k => kiSel.add(k.id));
  kiRender();
};
$('#kiForm').onsubmit = e => {
  e.preventDefault();
  const name = $('#kiName').value.trim();
  if (name && !kiLive().some(k => k.name.toLowerCase() === name.toLowerCase())) {
    const id = newId(); kiEditing = true; kiChange('kirrungen', id, {id, name}, true);
  }
  $('#kiName').value = ''; kiRender();
};
$('#kiSend').onclick = () => {
  const sel = kiLive().filter(k => kiSel.has(k.id));
  if (!sel.length) return toast('Erst eine Kirrung antippen.');
  const text = 'Habe gekirrt an: ' + sel.map(k => k.name).join(', ');
  // Ob WhatsApp wirklich abschickt, ist nicht erkennbar: vermerkt wird beim Teilen (nicht bei Abbruch).
  const merken = () => {
    const am = new Date().toISOString();
    for (const k of sel) { const id = newId(); kiChange('kirrmeldungen', id, {id, kirrung_id:k.id, am}, true); }
    openOv('#kirr', false);
  };
  if (navigator.share) return navigator.share({text}).then(merken)
    .catch(e => { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  merken();
};

/* ---------- Menü „Mehr“ + Nachtmodus ---------- */
function showMenu(on){ $('#menu').hidden = !on; $('#bMore').classList.toggle('on', on); $('#bMore').setAttribute('aria-expanded', on); }
$('#bMore').onclick = e => { e.stopPropagation(); showMenu($('#menu').hidden); };
document.addEventListener('click', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) showMenu(false); });
for (const id of ['#bExport', '#bImport', '#bNight']) $(id).addEventListener('click', () => showMenu(false));
function setNight(on){
  document.body.classList.toggle('night', on);
  $('#nightState').textContent = on ? 'an' : 'aus';
  document.querySelector('meta[name=theme-color]').content = on ? '#000000' : '#1d2a1f';
  try { localStorage.setItem('rw.night', on ? '1' : '0'); } catch(e) {}
}
$('#bNight').onclick = () => setNight(!document.body.classList.contains('night'));
try { setNight(localStorage.getItem('rw.night') === '1'); } catch(e) {}
// Kompass-Skala (32 Striche, Hauptrichtungen kräftiger)
$('#ticks').innerHTML = Array.from({length:32}, (_, i) => {
  const a = i * 11.25 * D2R, r1 = i % 8 ? 33 : 29;
  return `<line x1="${38 + r1 * Math.sin(a)}" y1="${38 - r1 * Math.cos(a)}" x2="${38 + 36 * Math.sin(a)}" y2="${38 - 36 * Math.cos(a)}" stroke="var(--accent)" stroke-width="${i % 8 ? 1 : 2}" opacity="${i % 2 ? .45 : .9}"/>`;
}).join('');

/* ---------- App / Offline ---------- */
// Version: bei jedem Upload erhöhen (auch VERSION in sw.js und ?v= bei den eigenen Dateien). Neue Version wird beim Zurückkehren
// in die App gesucht; sobald sie aktiv ist, lädt die Seite sich einmal selbst neu.
const APP_VERSION = 24;
$('#ver').textContent = 'Version ' + APP_VERSION;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadCtrl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(e => console.warn('SW', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCtrl || reloading) return;
    reloading = true;
    try { sessionStorage.setItem('rw.updated', '1'); } catch(e) {}
    location.reload();
  });
}
try { if (sessionStorage.getItem('rw.updated')) { sessionStorage.removeItem('rw.updated'); setTimeout(() => toast(`Neue Version geladen (Version ${APP_VERSION}).`), 800); } } catch(e) {}
(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let seen = false; try { seen = localStorage.getItem('rw.installHint') === '1'; } catch(e) {}
  if (ios && !standalone && !seen) {
    $('#install').hidden = false;
    $('#install button').onclick = () => { $('#install').hidden = true; try { localStorage.setItem('rw.installHint', '1'); } catch(e) {} };
  }
})();
window.addEventListener('online', () => { fetchWind(true); queueSync(300); });
window.addEventListener('offline', setStatus);
// iPhone pausiert Apps im Hintergrund: beim Zurückkehren neu laden, wenn Daten älter als 10 Minuten
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!wind || Date.now() - wind.at > 10 * 60e3) fetchWind(true);
  queueSync(300);
});
setInterval(() => { if (document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);

/* ---------- Cloud-Abgleich (Supabase) ---------- */
// Local-first: alles wird sofort lokal gespeichert. Abgleich: erst Cloud lesen und einmischen
// (neuere Änderung gewinnt, auch gegenüber noch nicht hochgeladenen lokalen), dann Warteschlange hochladen.
const SB_URL = 'https://cwbxqfkunnedsokdgwli.supabase.co';
const SB_KEY = 'sb_publishable_RwXmOIfTyLZfIpJ7n0p1ww_wnxkoUwx';
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY,
  {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false}}) : null;
let session = null, syncing = false, again = false, syncErr = null, syncTimer;

function queueSync(ms = 1500){ clearTimeout(syncTimer); syncTimer = setTimeout(sync, ms); }
function pending(){ return Object.keys(state.queue).length; }
function setStatus(){
  const n = pending(), b = $('#bSync');
  let ic = '☁️', t;
  if (!sb) { ic = '📴'; t = n ? `offline · ${n} ausstehend` : 'offline'; }
  else if (!session) t = 'nicht angemeldet';
  else if (!navigator.onLine) { ic = '📴'; t = n ? `offline · ${n} ausstehend` : 'offline'; }
  else if (syncing) t = 'gleicht ab…';
  else if (syncErr) { ic = '⚠️'; t = n ? `Fehler · ${n} ausstehend` : 'Abgleich-Fehler'; }
  else if (n) t = `${n} ausstehend`;
  else t = 'synchronisiert';
  b.innerHTML = `${ic} <span class="t">${esc(t)}</span>`;
  b.title = syncErr ? 'Fehler: ' + syncErr + ' – antippen zum Wiederholen' : 'Cloud-Abgleich – antippen zum Abgleichen';
}
$('#bSync').onclick = () => { if (!session) return; syncErr = null; sync(); };

async function sync(){
  if (!sb || !session || !navigator.onLine) return setStatus();
  if (syncing) { again = true; return; }
  syncing = true; setStatus();
  kiSync();
  try {
    const {data, error} = await sb.from('features').select('id,kind,name,data,updated_at,deleted');
    if (error) throw error;
    let changed = false;
    for (const r of data) changed = applyRemote(r) || changed;
    if (changed) { save(); updateArea(); drawCones(); queueWind(600); }
    const rows = Object.values(state.queue);
    if (rows.length) {
      const {error:e2} = await sb.from('features').upsert(rows);
      if (e2) throw e2;
      for (const r of rows) if (state.queue[r.id] === r) delete state.queue[r.id];  // während des Uploads geänderte bleiben
      save();
    }
    syncErr = null;
  } catch(e) {
    console.warn('Sync', e); syncErr = (e && e.message) || String(e);
  }
  syncing = false; setStatus();
  if (again) { again = false; queueSync(300); }
}

// Eine Zeile aus der Cloud einmischen; true, wenn sich lokal etwas geändert hat
function applyRemote(r){
  const t = Date.parse(r.updated_at), q = state.queue[r.id];
  if (q) { if (Date.parse(q.updated_at) >= t) return false; delete state.queue[r.id]; } // Cloud ist neuer
  const d = r.data || {};
  if (r.kind === 'stand') {
    const s = state.stands.find(x => x.id === r.id);
    if (s && (s.upd || 0) >= t) return false;
    if (r.deleted) { if (!s) return false; markers.get(s.id) && markers.get(s.id).closePopup(); removeStand(s); return true; }
    const v = {lat:d.lat, lng:d.lng, type: TYPES[d.type] ? d.type : 'hochsitz', name:r.name || '', note:d.note || '', upd:t};
    if (s) {
      Object.assign(s, v);
      const m = markers.get(s.id); if (m) { m.setLatLng([s.lat, s.lng]); m.setIcon(standIcon(s)); }
    } else { const ns = {id:r.id, ...v}; state.stands.push(ns); addMarker(ns); }
    return true;
  }
  if (r.kind === 'revier') {
    const x = state.reviere.find(y => y.id === r.id);
    if (x && (x.upd || 0) >= t) return false;
    if (r.deleted) { if (!x) return false; state.reviere = state.reviere.filter(y => y !== x); removeRevierLayer(x.id); return true; }
    if (x) {
      const geoChanged = JSON.stringify(x.geom) !== JSON.stringify(r.data);
      Object.assign(x, {name:r.name || '', geom:r.data, upd:t});
      if (geoChanged) { removeRevierLayer(x.id); addRevierLayer(x); }
    } else { const nr = {id:r.id, name:r.name || '', geom:r.data, upd:t}; state.reviere.push(nr); addRevierLayer(nr); }
    return true;
  }
  return false;
}

/* ---------- Anmeldung (E-Mail + Passwort) ---------- */
function showLogin(on){ $('#login').hidden = !on; if (on) $('#lPass').value = ''; }
$('#fLogin').onsubmit = async e => {
  e.preventDefault();
  if (!navigator.onLine) { $('#lMsg').textContent = 'Keine Internetverbindung – Anmeldung braucht Netz.'; return; }
  const btn = $('#fLogin button'); btn.disabled = true; $('#lMsg').textContent = 'Anmeldung läuft…';
  const {error} = await sb.auth.signInWithPassword({email:$('#lMail').value.trim(), password:$('#lPass').value});
  btn.disabled = false;
  if (error) $('#lMsg').textContent = /invalid/i.test(error.message) ? 'E-Mail oder Passwort falsch.' : 'Fehler: ' + error.message;
  else $('#lMsg').textContent = 'Bitte anmelden.';
};

armButton($('#bLogout'), 'Wirklich abmelden?', async () => {
  const offen = pending() + KD.queue.length;
  if (offen && !confirmLogout) { confirmLogout = true; toast(`${offen} Änderung(en) noch nicht in der Cloud – nochmal „Abmelden“ zum Verwerfen.`, 4000); return; }
  try { await sb.auth.signOut({scope:'local'}); } catch(e) {}
  try { localStorage.removeItem(LS); localStorage.removeItem('revierteam.v1'); localStorage.removeItem(KLS); } catch(e) {}
  location.reload();
});
let confirmLogout = false;

if (sb) {
  sb.auth.onAuthStateChange((ev, s) => {
    session = s; showLogin(!s); setStatus();
    if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN')) queueSync(300);
  });
} else {
  // Bibliothek nicht geladen (z. B. erster Start offline): mit gespeicherter Anmeldung trotzdem lokal arbeiten
  let has = false; try { has = !!localStorage.getItem('sb-cwbxqfkunnedsokdgwli-auth-token'); } catch(e) {}
  showLogin(!has);
  if (!has) { $('#lMsg').textContent = 'Anmeldedienst nicht erreichbar – bitte mit Internet erneut öffnen.'; $('#fLogin').hidden = true; }
}

/* ---------- Start ---------- */
state.reviere.forEach(addRevierLayer); updateArea();
if (state.reviere.length && !state.view) map.fitBounds(revierGroup.getBounds(), {padding:[30, 30]});
state.stands.forEach(addMarker);
setStatus();
fetchWind(true);
// Schnittstelle für das Modul „Revieraufgaben“ (aufgaben.js)
window.RW = {map, sb, toast, esc, armButton, newId, showMenu, ownLayers:[revierGroup, coneGroup, standGroup],
  prepare(){ stopPlacing(); if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw(); if (editing) { setEditing(false); saveRevier(); } map.closePopup(); }};
