'use strict';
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
  if (f.size > 3e6) return toast('Datei zu groß (max. 3 MB).');
  try {
    const gj = JSON.parse(await f.text());
    const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{type:'Feature', geometry:gj, properties:{}}];
    const polys = feats.filter(x => x.geometry && /Polygon/.test(x.geometry.type));
    const points = feats.filter(x => x.geometry && x.geometry.type === 'Point' && isFinite(+x.geometry.coordinates[0]) && isFinite(+x.geometry.coordinates[1])).slice(0, 2000);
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
  if (!fail) { showMenu(false); st.textContent = 'Stand ' + day; try { localStorage.setItem('rw.offline', day); } catch(e) {} }
  else st.textContent = fail + ' fehlgeschlagen';
  toast(fail ? `${fail} von ${urls.length} Kacheln fehlgeschlagen – bitte nochmal speichern.`
             : `Reviere offline gespeichert (${urls.length} Kacheln, Satellit).`, 4500);
};

