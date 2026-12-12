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
