'use strict';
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

