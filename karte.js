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
    <label>Luft zog nach (nur auf diesem Gerät)<select name="b"><option value="">– wählen –</option>${['N','NO','O','SO','S','SW','W','NW'].map((r, i) => `<option value="${i * 45}">${r}</option>`).join('')}</select></label>
    <button class="bweg" type="button">Beobachtungen dieses Sitzes löschen</button>
    <div class="row"><span class="hint">Verschieben: Sitz ziehen</span><button class="del" type="button">Entfernen</button></div>`;
  const n = el.querySelector('[name=n]'), t = el.querySelector('[name=t]'), o = el.querySelector('[name=o]');
  n.value = s.name; t.value = s.type; o.value = s.note;
  const upd = () => { s.name = n.value; s.type = t.value; s.note = o.value; touch('stand', s); m.setIcon(standIcon(s)); };
  n.oninput = upd; t.onchange = upd; o.oninput = upd;
  popupWd = el.querySelector('.wd');
  const b = el.querySelector('[name=b]');
  b.onchange = () => {
    if (b.value === '' || !field) return;
    const w = sample(s.lat, s.lng);
    if (w.s < FLAUTE_KMH) toast('Flaute: nicht gespeichert, ohne Windrichtung kein Vergleich.', 4000);
    else {
      (beob[s.id] = beob[s.id] || []).push({nach:+b.value, wd:Math.round(w.d), t:Date.now()});
      saveBeob(); drawCones(); toast(`Gespeichert zu Wind aus ${dirName(w.d)} (${timeLabel(tIdx)}).`, 4000);
    }
    b.value = '';
  };
  el.querySelector('.bweg').onclick = () => { delete beob[s.id]; saveBeob(); drawCones(); toast('Beobachtungen gelöscht.'); };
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
// Reine Darstellungsgrößen: Für eine Reichweite der Witterung gibt es keinen Beleg, deshalb feste Länge und weicher Rand.
const FLAUTE_KMH = 5, KEGEL_M = 350, FLAUTE_M = 150, HANG_GRAD = 2, STUFEN = 10;
// Hangabwind entsteht in windschwachen, wolkenarmen Nächten; die beiden Grenzwerte sind selbst gewählt
const HANG_WIND_KMH = 10, HANG_WOLKEN = 50;
const DUFT = {pmIgnore:true, interactive:false, stroke:false, fillColor:'#ff9a2e', fillOpacity:.085};

// Hangrichtung je Sitz aus vier Höhenpunkten im Abstand von 150 m (Open-Meteo, Raster ca. 90 m)
let slopes = {};
try { slopes = JSON.parse(localStorage.getItem('rw.hang') || '{}'); } catch(e) {}
const slopeAsked = new Set();
const slopeKey = s => (+s.lat).toFixed(5) + ',' + (+s.lng).toFixed(5);
async function fetchSlopes(stands){
  const open = stands.filter(s => !slopes[slopeKey(s)] && !slopeAsked.has(slopeKey(s))).slice(0, 25); // max. 100 Punkte je Abruf
  if (!open.length) return;
  open.forEach(s => slopeAsked.add(slopeKey(s)));
  const pts = open.flatMap(s => [0, 90, 180, 270].map(b => offset(+s.lat, +s.lng, b, 150))); // N, O, S, W
  try {
    const r = await fetch('https://api.open-meteo.com/v1/elevation?latitude=' + pts.map(p => p[0].toFixed(5)).join(',')
      + '&longitude=' + pts.map(p => p[1].toFixed(5)).join(','));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const h = (await r.json()).elevation;
    open.forEach((s, i) => {
      const [n, o, so, w] = h.slice(i * 4, i * 4 + 4);
      const dx = (o - w) / 300, dy = (n - so) / 300;
      slopes[slopeKey(s)] = {fall:(Math.atan2(-dx, -dy) / D2R + 360) % 360, grad:Math.atan(Math.hypot(dx, dy)) / D2R};
    });
    try { localStorage.setItem('rw.hang', JSON.stringify(slopes)); } catch(e) {}
    drawCones();
  } catch(e) {
    console.error(e);
    setTimeout(() => open.forEach(s => slopeAsked.delete(slopeKey(s))), 60e3); // später erneut versuchen
  }
}

/* Waldhinweis aus OpenStreetMap (Overpass). WALD_M ist selbst gewählt. */
const WALD_M = 50;
let woods = {};
try { woods = JSON.parse(localStorage.getItem('rw.wald') || '{}'); } catch(e) {}
let woodBusy = false, woodPause = 0;
async function fetchWoods(stands){
  if (woodBusy || Date.now() < woodPause) return;
  const open = stands.filter(s => woods[slopeKey(s)] === undefined).slice(0, 20);
  if (!open.length) return;
  woodBusy = true;
  const q = '[out:json][timeout:60];' + open.map(s => {
    const p = (+s.lat).toFixed(5) + ',' + (+s.lng).toFixed(5);
    const near = ['way', 'rel'].map(t => ['"landuse"="forest"', '"natural"="wood"'].map(f => `${t}(around:${WALD_M},${p})[${f}];`).join('')).join('');
    return `is_in(${p})->.a;(area.a["landuse"="forest"];area.a["natural"="wood"];${near});out count;`;
  }).join('');
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', {method:'POST', body:new URLSearchParams({data:q})});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const counts = (j.elements || []).filter(x => x.type === 'count');
    if (j.remark || counts.length !== open.length) throw new Error(j.remark || 'Antwort unvollständig');
    open.forEach((s, i) => woods[slopeKey(s)] = +counts[i].tags.total > 0);
    try { localStorage.setItem('rw.wald', JSON.stringify(woods)); } catch(e) {}
  } catch(e) {
    console.error(e);
    woodPause = Date.now() + 60e3; // später erneut versuchen
  }
  woodBusy = false;
  drawCones();
}

/* Eigene Beobachtungen, nur in diesem Browser. BEOB_GRAD ist selbst gewählt. */
const BEOB_GRAD = 30;
let beob = {};
try { beob = JSON.parse(localStorage.getItem('rw.beob') || '{}'); } catch(e) {}
function saveBeob(){ try { localStorage.setItem('rw.beob', JSON.stringify(beob)); } catch(e) {} }
const winkel = (a, b) => Math.abs((a - b + 540) % 360 - 180);
const passendeBeob = (s, w) => (beob[s.id] || []).slice().reverse().find(o => winkel(o.wd, w.d) <= BEOB_GRAD);

function arrow(s, bearing, len, style){
  const tip = offset(+s.lat, +s.lng, bearing, len);
  L.polyline([[s.lat, s.lng], tip], style).addTo(coneGroup);
  L.polyline([offset(tip[0], tip[1], bearing + 150, 35), tip, offset(tip[0], tip[1], bearing - 150, 35)], {...style, dashArray:null}).addTo(coneGroup);
}

const scentNote = L.control({position:'topleft'});
scentNote.onAdd = () => { // zugeklappt nur ⓘ, Tipp öffnet und schließt den Text
  const el = L.DomUtil.create('div', 'scentNote');
  el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Hinweis zur Witterung'); el.tabIndex = 0;
  L.DomEvent.disableClickPropagation(el);
  el.onclick = () => el.classList.toggle('offen');
  el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } };
  return el;
};
scentNote.addTo(map);
function setScentNote(html){
  const el = scentNote.getContainer();
  el.innerHTML = '<i>ⓘ</i><span>' + html + '</span>'; el.hidden = !html;
}
coneGroup.on('remove', () => scentNote.getContainer().hidden = true); // z. B. in der Drückjagdansicht
coneGroup.on('add', () => drawCones());

function drawCones(){
  coneGroup.clearLayers();
  if (!field || !$('#cCones').checked || !state.stands.length) return setScentNote('');
  const hour = wind.start + tIdx, night = wind.wx[0].day[hour] === 0, clear = wind.wx[0].cl[hour] < HANG_WOLKEN;
  let calm = false, arrows = false, forest = false, seen = false;
  for (const s of state.stands){
    const w = sample(s.lat, s.lng);
    const to = (w.d + 180) % 360;
    const half = w.s < 12 ? 28 : 18;
    const unsicher = woods[slopeKey(s)] === true;
    const duft = unsicher ? {...DUFT, fillOpacity:DUFT.fillOpacity / 2} : DUFT;
    if (unsicher){
      forest = true;
      L.marker(offset(+s.lat, +s.lng, w.s < FLAUTE_KMH ? 0 : to, 110), {pmIgnore:true, interactive:false,
        icon:L.divIcon({className:'unsicher', iconSize:[56,14], iconAnchor:[28,7], html:'unsicher'})}).addTo(coneGroup);
    }
    for (let i = 1; i <= STUFEN; i++){ // übereinander gelegte Stufen = nach außen verblassend
      if (w.s < FLAUTE_KMH) { calm = true; L.circle([s.lat, s.lng], {...duft, radius:FLAUTE_M * i / STUFEN}).addTo(coneGroup); continue; }
      const pts = [[s.lat, s.lng]];
      for (let k = -6; k <= 6; k++) pts.push(offset(+s.lat, +s.lng, to + half * k / 6, KEGEL_M * i / STUFEN));
      L.polygon(pts, duft).addTo(coneGroup);
    }
    const hang = slopes[slopeKey(s)];
    if (night && clear && w.s < HANG_WIND_KMH && hang && hang.grad >= HANG_GRAD){
      arrows = true;
      arrow(s, hang.fall, 160, {pmIgnore:true, interactive:false, color:'#49b6ff', weight:4});
    }
    const o = w.s >= FLAUTE_KMH && passendeBeob(s, w);
    if (o){
      seen = true;
      arrow(s, o.nach, 200, {pmIgnore:true, interactive:false, color:'#e056ff', weight:4, dashArray:'8 7'});
    }
  }
  setScentNote('<b>Witterung: Richtung, keine Reichweite.</b>'
    + (calm ? ' Flaute (Kreis): kann in jede Richtung ziehen.' : '')
    + (arrows ? ' Blauer Pfeil: ruhige, klare Nacht, Kaltluft fließt hangabwärts.' : '')
    + (seen ? ' Violetter Pfeil: deine Beobachtung bei ähnlichem Wind.' : '')
    + (forest ? ' Blass und „unsicher“: Sitz im Wald oder nah am Waldrand (laut OpenStreetMap).' : '')
    + '<br>Im Wald und am Waldrand: schwächer, unstet, am Rand auch gegenläufig.');
  if (night && clear) fetchSlopes(state.stands);
  fetchWoods(state.stands);
}
$('#cCones').onchange = drawCones;

