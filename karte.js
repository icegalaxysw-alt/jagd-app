'use strict';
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
  if (e.shape !== 'Polygon' || window.RW_TEAMDRAW) return;   // RW_TEAMDRAW: Revierflächen der Revieraufgaben (aufgaben.js)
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

