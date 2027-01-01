'use strict';
/* ---------- Abschuss erfassen + Strecke (auf dem Gerät in IndexedDB, Abgleich mit der Cloud, jeder nur die eigene) ---------- */
const ARTEN = [['reh','Rehwild','Rehwild'],['rot','Rotwild','Rotwild'],['dam','Damwild','Damwild'],['schwarz','Schwarzwild','Schwarzwild'],
  ['fuchs','Fuchs','Fuchs'],['dachs','Dachs','Dachs'],['marder','Marder','Marder'],['waschbaer','Waschbär','Waschbär'],['nutria','Nutria','Nutria'],
  ['ente','Ente','Ente'],['gans','Gans','Gans'],['sonst','Sonstiges','Sonstiges']];
const FALLE_ARTEN = ['fuchs','dachs','marder','waschbaer','nutria','sonst'];   // hier fragt das Formular nach „aus der Falle“
const SEX = [['m','männlich'],['w','weiblich']];
const artName = k => (ARTEN.find(a => a[0] === k) || [k, k, k])[2];
const artOf = k => k.art === 'sonst' && k.sonst ? k.sonst : artName(k.art);
const sexName = k => (SEX.find(a => a[0] === k) || [k, ''])[1];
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
    tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('abgebrochen'));
  });
}
// Jeder Eintrag gehört einem Konto (owner). Fremde bleiben auf dem Gerät liegen, werden aber nie gezeigt oder hochgeladen.
let kUser = null;
try { kUser = localStorage.getItem('rw.user'); } catch(e) {}
const kMeine = async () => (await kTx('readonly', s => s.getAll())).filter(k => !k.owner || k.owner === kUser);
const killsAll = async () => (await kMeine()).filter(k => !k.deleted);
// Noch nicht in der Cloud (auch Löschungen): für die Warnung beim Abmelden
const kOffen = async () => (await kMeine()).filter(k => !k.owner || k.dirty).length;
// Lesen und Schreiben in einem Zug, damit Abgleich und Eingabe sich nicht überschreiben; fn gibt undefined zurück = nichts ändern
const kAendern = (id, fn) => kTx('readwrite', s => {
  const q = s.get(id);
  q.onsuccess = () => { const neu = fn(q.result); if (neu) s.put(neu); };
});
const kUpd = alt => Math.max(Date.now(), ((alt && alt.upd) || 0) + 1);
const killSpeichern = k => kAendern(k.id, alt => {
  const neu = {...k, owner: (alt && alt.owner) || kUser, upd: kUpd(alt), dirty: 1, deleted: false, weg: [...((alt && alt.weg) || [])]};
  if (neu.photo && !neu.foto) neu.foto = newId();
  if (alt && alt.foto && alt.foto !== neu.foto) neu.weg.push(alt.foto);
  const gleich = !!alt && !!alt.foto && alt.foto === neu.foto;
  neu.fotoOben = gleich && !!alt.fotoOben;
  if (gleich && !neu.photo) neu.photo = alt.photo;
  return neu;
});
// Gelöscht bleibt als leerer Merker liegen, damit die Löschung auf den anderen Geräten ankommt
const killLoeschen = id => kAendern(id, alt => alt && {id, owner: alt.owner || kUser, ts: alt.ts, deleted: true, upd: kUpd(alt), dirty: 1,
  weg: [...(alt.weg || []), ...(alt.foto ? [alt.foto] : [])]});
// Abmelden und Daten löschen: nur die eigenen, nur auf diesem Gerät (die Cloud bleibt)
async function kLeeren(){
  const ids = (await kMeine()).map(k => k.id);
  await kTx('readwrite', s => { ids.forEach(id => s.delete(id)); });
}

/* ---------- Cloud-Abgleich ---------- */
const K_BUCKET = 'strecke-fotos';
const K_LOKAL = ['photo', 'owner', 'dirty', 'fotoOben', 'weg', 'deleted', 'upd'];   // bleibt auf dem Gerät bzw. steht in eigenen Spalten
const kZeile = k => ({user_id: k.owner, id: k.id, data: Object.fromEntries(Object.entries(k).filter(([n]) => !K_LOKAL.includes(n))),
  updated_at: new Date(k.upd).toISOString(), deleted: !!k.deleted});
let kLaeuft = null, kNochmal = false;
// Anmeldung: Abschüsse ohne Besitzer (von früher) gehören dem angemeldeten Konto, auch offline
async function kKonto(uid){
  kUser = uid;
  await kNehmen(uid);
  updateKillCount();
  kAbgleich();
}
async function kNehmen(uid){
  for (const k of await kTx('readonly', s => s.getAll())) if (!k.owner)
    await kAendern(k.id, a => a && !a.owner ? {...a, owner: uid, upd: a.upd || a.ts, dirty: 1, foto: a.foto || (a.photo ? newId() : null), fotoOben: false} : undefined);
}
function kAbgleich(){
  if (kLaeuft) { kNochmal = true; return kLaeuft; }
  return kLaeuft = kLauf().catch(e => console.warn('Strecken-Abgleich', e)).then(() => {
    kLaeuft = null;
    kHinweis();
    if (kNochmal) { kNochmal = false; return kAbgleich(); }
  });
}
async function kLauf(){
  const sb = window.RW && RW.sb, user = kUser;
  if (!sb || !user || !navigator.onLine) return;
  const {data:{session}} = await sb.auth.getSession();
  if (!session || session.user.id !== user) return;
  const gleich = () => { if (kUser !== user) throw new Error('Konto gewechselt'); };
  let geaendert = false;
  await kNehmen(user);   // falls die Anmeldung beim Start (ohne Netz) noch nicht bestätigt war
  // 1. holen: die neuere Fassung gewinnt
  for (let von = 0; ; von += 1000) {
    const {data, error} = await sb.from('strecke').select('id,data,updated_at,deleted').order('id').range(von, von + 999);
    if (error) throw error;
    gleich();
    const da = new Map((await kTx('readonly', s => s.getAll())).map(k => [k.id, k]));
    const neuer = (a, t) => !a || ((!a.owner || a.owner === user) && !(a.upd >= t));
    for (const r of data) {
      const t = Date.parse(r.updated_at);
      if (!neuer(da.get(r.id), t)) continue;
      await kAendern(r.id, a => {
        if (!neuer(a, t)) return;
        geaendert = true;
        if (r.deleted) return {id: r.id, owner: user, ts: r.data.ts, deleted: true, upd: t, weg: []};
        const behalten = a && a.photo && a.foto === r.data.foto;
        return {...r.data, id: r.id, owner: user, upd: t, deleted: false, photo: behalten ? a.photo : null, fotoOben: true, weg: []};
      });
    }
    if (data.length < 1000) break;
  }
  // 2. hochladen: je Eintrag, damit ein Fehler die anderen nicht aufhält
  for (const k of (await kMeine()).filter(k => k.owner === user && k.dirty)) {
    try {
      gleich();
      let fotoOben = !!k.fotoOben, fotoFehlt = false;
      if (k.photo && k.foto && !fotoOben) {
        const {error} = await sb.storage.from(K_BUCKET).upload(`${user}/${k.foto}.jpg`, k.photo, {upsert: true, contentType: 'image/jpeg'});
        if (error) { fotoFehlt = true; console.warn('Streckenfoto', error); } else fotoOben = true;
      }
      const {error} = await sb.from('strecke').upsert(kZeile(k), {onConflict: 'user_id,id'});
      if (error) throw error;
      let weg = k.weg || [];
      if (weg.length) {
        const {error: e2} = await sb.storage.from(K_BUCKET).remove(weg.map(f => `${user}/${f}.jpg`));
        if (!e2) weg = [];
      }
      await kAendern(k.id, a => a && a.upd === k.upd ? {...a, fotoOben, weg, dirty: fotoFehlt || weg.length ? 1 : 0} : undefined);
    } catch(e) { console.warn('Strecken-Abgleich', k.id, e); }
  }
  // 3. fehlende Fotos von anderen Geräten holen
  for (const k of (await killsAll()).filter(k => k.owner === user && k.foto && !k.photo)) {
    gleich();
    const {data, error} = await sb.storage.from(K_BUCKET).download(`${user}/${k.foto}.jpg`);
    if (error || !data) { console.warn('Streckenfoto', error); continue; }
    await kAendern(k.id, a => a && a.foto === k.foto && !a.photo ? {...a, photo: new Blob([data], {type: 'image/jpeg'})} : undefined);
    geaendert = true;
  }
  // Änderungen an der Kassenbuch-Übernahme kommen über dessen eigenen Abgleich (hier wird nichts angelegt)
  if (window.RW && RW.kasseAbgleich) RW.kasseAbgleich();
  if (geaendert) { updateKillCount(); if (!$('#strecke').hidden) renderStrecke(); }
}
async function kHinweis(){
  try { const n = await kOffen(); $('#sWarten').textContent = n ? `${n} noch nicht in der Cloud.` : ''; } catch(e) {}
}
addEventListener('online', () => kAbgleich());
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
    [artOf(k), sexName(k.sex)].filter(Boolean).join(', ') + (k.kg ? `, ${String(k.kg).replace('.', ',')} kg` : '') + (k.falle ? ' (aus der Falle)' : '')];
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
  const markShared = () => { k.geteilt = true; return kAendern(k.id, a => a && !a.deleted && !a.geteilt ? {...a, geteilt: true, upd: kUpd(a), dirty: 1} : undefined).then(() => { kAbgleich(); }).catch(() => {}); };
  if (navigator.share) return navigator.share(data).then(markShared).catch(e => { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  window.open('https://wa.me/?text=' + encodeURIComponent(data.text), '_blank');
  return markShared();
}

let kForm = null;
// Feld "Datum und Uhrzeit": Ortszeit im Format des Eingabefelds
const kZeitText = ts => new Date(ts).toLocaleString('sv-SE').slice(0, 16).replace(' ', 'T');
function kZeitSetzen(){ const f = $('#kZeit'); f.value = kZeitText(kForm.ts); f.max = kZeitText(Date.now()); }
// Zeitpunkt aus dem Feld; null = leer, vor 2000 oder in der Zukunft. Unverändert bleibt er sekundengenau.
function kZeitLesen(){
  const v = $('#kZeit').value;
  if (v === kZeitText(kForm.ts)) return kForm.ts;
  const ts = new Date(v).getTime();
  return ts >= Date.parse('2000-01-01') && ts <= Date.now() ? ts : null;
}
function kZeitOk(){
  if (kZeitLesen() !== null) return true;
  toast('Bitte ein Datum eingeben, das nicht in der Zukunft liegt.', 3500); return false;
}
function kRender(){
  if (window.RW && RW.kasseForm) RW.kasseForm(kForm);
  $('#kArt').innerHTML = ARTEN.map(a => `<button type="button" data-v="${a[0]}" class="${kForm.art === a[0] ? 'on' : ''}">${a[1]}</button>`).join('');
  $('#kSex').innerHTML = SEX.map(a => `<button type="button" data-v="${a[0]}" class="${kForm.sex === a[0] ? 'on' : ''}">${a[1]}</button>`).join('');
  $('#kSave').disabled = $('#kLater').disabled = !kForm.art;   // Geschlecht und Gewicht sind freiwillig
  $('#kSonstBox').hidden = kForm.art !== 'sonst';
  $('#kFalleBox').hidden = !FALLE_ARTEN.includes(kForm.art);
  const where = kForm.lat == null ? (kForm.locating ? 'Position wird ermittelt…' : 'ohne Position')
    : [kForm.revier || 'außerhalb der Reviere', kForm.sitz ? `nächster Sitz ${kForm.sitz}${kForm.sitzM ? ` (${kForm.sitzM} m)` : ''}` : ''].filter(Boolean).join(' · ');
  $('#kMeta').textContent = where;
}
function kSetPos(lat, lng, fromMap){
  const p = {lat, lng}, ns = nearestStand(p);
  Object.assign(kForm, {lat, lng, locating:false, revier: revierAt(p), sitz: ns ? ns.name : '', sitzM: ns ? ns.m : 0});
  kRender(); kMapSync(!fromMap);
}
// Mini-Karte im Formular: Standort sehen, Marker ziehen, auf die Karte oder einen Sitz tippen
let kMap = null, kMark = null, kStandLayer = null;
function kMapInit(){
  if (kMap) return;
  kMap = L.map('kMap', {zoomControl:false, attributionControl:false});
  L.tileLayer(SAT_URL, {maxZoom:19, crossOrigin:''}).addTo(kMap);
  kStandLayer = L.layerGroup().addTo(kMap);
  kMap.on('click', e => { if (kForm) kSetPos(e.latlng.lat, e.latlng.lng, true); });
}
function kPickStand(s){
  if (!kForm) return;
  kSetPos(s.lat, s.lng);
  kForm.sitz = s.name || 'Sitz'; kForm.sitzM = 0; kRender();
}
function kMapOpen(){
  if (!kForm) return;
  kMapInit();
  const sel = $('#kSitz');
  sel.innerHTML = '<option value="">– Sitz wählen –</option>' + state.stands.map((s, i) => `<option value="${i}">${esc(s.name || 'Sitz')}</option>`).join('');
  sel.onchange = () => { const s = state.stands[sel.value]; sel.value = ''; if (s) kPickStand(s); };
  kStandLayer.clearLayers();
  state.stands.forEach(s => L.circleMarker([s.lat, s.lng], {radius:7, color:'#fff', weight:2, fillColor:'#c9a24a', fillOpacity:1})
    .on('click', ev => { L.DomEvent.stopPropagation(ev); kPickStand(s); }).addTo(kStandLayer));
  if (kMark) { kMark.remove(); kMark = null; }
  setTimeout(() => { if (!kMap) return; kMap.invalidateSize(); if (kForm && kForm.lat != null) kMapSync(true); else { const c = map.getCenter(); kMap.setView(c, Math.max(14, Math.min(map.getZoom(), 17))); } }, 60);
}
function kMapSync(center){
  if (!kMap || !kForm || kForm.lat == null) return;
  const ll = [kForm.lat, kForm.lng];
  if (!kMark) {
    kMark = L.marker(ll, {draggable:true, icon:L.divIcon({className:'', html:'<div class="kpin"></div>', iconSize:[22,22], iconAnchor:[11,11]})}).addTo(kMap);
    kMark.on('dragend', () => { const q = kMark.getLatLng(); if (kForm) kSetPos(q.lat, q.lng, true); });
  } else kMark.setLatLng(ll);
  if (center) { kMap.invalidateSize(); kMap.setView(ll, 17); }
}
function openOv(id, on){ $(id).hidden = !on; if (on && id === '#kill') kMapOpen(); }
document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', e => {
  if (e.target === o || e.target.closest('[data-close]')) o.hidden = true;
}));
$('#bKill').onclick = () => {
  stopPlacing();
  kForm = {ts: Date.now(), art:'', sex:'', photo:null, lat:null, lng:null, locating:true};
  $('#kPhotoBox').classList.remove('has'); $('#kImg').removeAttribute('src'); $('#kKg').value = '';
  $('#kSonst').value = ''; $('#kFalle').checked = false; $('#kSave').textContent = 'Speichern & teilen'; $('#kLater').hidden = false;
  kZeitSetzen(); kRender(); openOv('#kill', true);
  const sel = selStand();
  if (!navigator.geolocation) { if (sel) kSetPos(sel.lat, sel.lng); else { kForm.locating = false; kRender(); } return; }
  navigator.geolocation.getCurrentPosition(
    pos => { if (kForm) kSetPos(pos.coords.latitude, pos.coords.longitude); },
    () => { if (!kForm) return; if (sel) kSetPos(sel.lat, sel.lng); else { kForm.locating = false; kRender(); } },
    {enableHighAccuracy:true, timeout:10000, maximumAge:60000});
};
$('#kArt').onclick = e => { const b = e.target.closest('button'); if (b) { kForm.art = b.dataset.v; kRender(); } };
$('#kSex').onclick = e => { const b = e.target.closest('button'); if (b) { kForm.sex = kForm.sex === b.dataset.v ? '' : b.dataset.v; kRender(); } };
$('#kPhoto').onchange = async () => {
  const f = $('#kPhoto').files[0]; $('#kPhoto').value = ''; if (!f) return;
  try {
    kForm.photo = await shrinkPhoto(f); kForm.foto = newId();
    if ($('#kImg').src) URL.revokeObjectURL($('#kImg').src);
    $('#kImg').src = URL.createObjectURL(kForm.photo); $('#kPhotoBox').classList.add('has');
  } catch(e) { toast('Foto konnte nicht gelesen werden.'); }
};
function kBuild(){
  const kg = parseFloat($('#kKg').value.replace(',', '.'));
  return {id:kForm.id || newId(), ts:kZeitLesen() ?? kForm.ts, art:kForm.art, sex:kForm.sex, kg: isFinite(kg) && kg > 0 ? kg : null,
    sonst: kForm.art === 'sonst' ? $('#kSonst').value.trim().slice(0, 40) : '',
    falle: FALLE_ARTEN.includes(kForm.art) && $('#kFalle').checked,
    lat:kForm.lat, lng:kForm.lng, revier:kForm.revier || '', sitz:kForm.sitz || '', photo:kForm.photo, foto:kForm.foto || null, geteilt: !!kForm.geteilt};
}
// Speichert den Abschuss; das Formular schließt erst, wenn das Speichern geklappt hat.
function kSichern(meldung, dauer){
  const f = kForm, k = kBuild(), kasse = f.kasse;
  f.id = k.id;   // nochmal tippen legt keinen zweiten Abschuss an
  const gut = killSpeichern(k).then(() => { updateKillCount(); toast(meldung, dauer); if (window.RW && RW.kasseAbschuss) RW.kasseAbschuss(k, kasse); kAbgleich(); return true; })
    .catch(e => { toast('Speichern fehlgeschlagen: ' + e.message, 5000); return false; });
  return {f, k, gut};
}
function kFertig(f){
  if (kForm === f) { openOv('#kill', false); kForm = null; }
  if (!$('#strecke').hidden) renderStrecke();
}
$('#kSave').onclick = () => {
  if (!kZeitOk()) return;
  const shared = shareKill(kBuild());   // zuerst teilen (Tipp-Ereignis), dann speichern
  const {f, gut} = kSichern('Abschuss gespeichert.');
  Promise.all([gut, shared.catch(() => {})]).then(([ok]) => { if (ok) kFertig(f); });
};
// Nur speichern: Entwurf auf diesem Gerät, später in der Strecke ergänzen und teilen
$('#kLater').onclick = () => {
  if (!kZeitOk()) return;
  const {f, gut} = kSichern('Gespeichert – später in der Strecke ergänzen und teilen.', 3500);
  gut.then(ok => { if (ok) kFertig(f); });
};
function kEdit(k){
  kForm = {id:k.id, ts:k.ts, art:k.art, sex:k.sex, photo:k.photo, foto:k.foto, lat:k.lat, lng:k.lng, revier:k.revier, sitz:k.sitz, sitzM:0, geteilt:k.geteilt, locating:false};
  if ($('#kImg').src) URL.revokeObjectURL($('#kImg').src);
  if (k.photo) { $('#kImg').src = URL.createObjectURL(k.photo); $('#kPhotoBox').classList.add('has'); }
  else { $('#kImg').removeAttribute('src'); $('#kPhotoBox').classList.remove('has'); }
  $('#kKg').value = k.kg ? String(k.kg).replace('.', ',') : ''; $('#kSonst').value = k.sonst || ''; $('#kFalle').checked = !!k.falle;
  $('#kSave').textContent = 'Speichern & teilen'; $('#kLater').hidden = false;
  kZeitSetzen(); kRender(); openOv('#kill', true);
}

let sUrls = [], sItems = [];
async function renderStrecke(){
  sUrls.forEach(u => URL.revokeObjectURL(u)); sUrls = [];
  sItems = (await killsAll()).sort((a, b) => b.ts - a.ts);
  const sum = {};
  for (const k of sItems) { const n = artOf(k), s = sum[n] || (sum[n] = {n:0, m:0, w:0}); s.n++; if (k.sex) s[k.sex] = (s[k.sex] || 0) + 1; }
  $('#sSum').textContent = Object.entries(sum).map(([a, s]) => `${a} ${s.n} (${s.m || 0} m, ${s.w || 0} w)`).join(' · ');
  $('#sList').innerHTML = sItems.map((k, i) => {
    let img = '<div class="noimg"></div>';
    if (k.photo) { const u = URL.createObjectURL(k.photo); sUrls.push(u); img = `<img src="${u}" alt="">`; }
    const t = new Date(k.ts);
    return `<div class="kitem">${img}<div class="i"><b>${esc(artOf(k))}${sexName(k.sex) ? ', ' + esc(sexName(k.sex)) : ''}${k.kg ? ', ' + String(k.kg).replace('.', ',') + ' kg' : ''}${k.falle ? ' · Falle' : ''}</b>
      ${k.geteilt ? '' : '<span class="jbad">noch nicht geteilt</span>'}${k.kg ? '' : ' <span class="jbad">Gewicht fehlt</span>'}
      ${t.toLocaleDateString('de-DE')} ${t.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'})} Uhr
      ${k.revier || k.sitz ? '<br>' + esc([k.revier, k.sitz ? 'Sitz ' + k.sitz : ''].filter(Boolean).join(' · ')) : ''}
      <div class="acts"><button type="button" data-edit="${i}">Bearbeiten</button><button type="button" data-share="${i}">Teilen</button><button type="button" data-del="${i}">Löschen</button></div></div></div>`;
  }).join('');
  $('#sList').querySelectorAll('[data-del]').forEach(b => armButton(b, 'Wirklich löschen?', async () => {
    const id = sItems[+b.dataset.del].id;
    await killLoeschen(id); if (window.RW && RW.kasseAbschussWeg) RW.kasseAbschussWeg(id); updateKillCount(); renderStrecke(); kAbgleich();
  }));
  prepZip();
  kHinweis();
}
$('#sList').addEventListener('click', e => {
  const b = e.target.closest('[data-share]'); if (b) shareKill(sItems[+b.dataset.share]).then(() => renderStrecke());
  const c = e.target.closest('[data-edit]'); if (c) kEdit(sItems[+c.dataset.edit]);
});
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
    const rows = [['Datum', 'Uhrzeit', 'Tierart', 'Geschlecht', 'Gewicht kg', 'Aus der Falle', 'Revier', 'Sitz', 'Breite', 'Länge', 'Karte', 'Foto']];
    const files = [], used = {};
    for (const k of [...sItems].reverse()) {
      const t = new Date(k.ts), day = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      let foto = '';
      if (k.photo) {
        const base = day + '_' + k.art; used[base] = (used[base] || 0) + 1;
        foto = 'fotos/' + base + '_' + used[base] + '.jpg';
        files.push({name: foto, data: new Uint8Array(await k.photo.arrayBuffer())});
      }
      rows.push([t.toLocaleDateString('de-DE'), t.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}), artOf(k), sexName(k.sex),
        k.kg ? String(k.kg).replace('.', ',') : '', k.falle ? 'ja' : '', k.revier, k.sitz, num(k.lat, 5), num(k.lng, 5),
        k.lat != null ? `https://maps.google.com/?q=${k.lat.toFixed(5)},${k.lng.toFixed(5)}` : '', foto]);
    }
    const csv = '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
    files.unshift({name: 'Strecke.csv', data: new TextEncoder().encode(csv)});
    const name = 'Strecke-' + new Date().toISOString().slice(0, 10) + '.zip';
    sZip = new File([makeZip(files)], name, {type:'application/zip'});
  } catch(e) { console.warn('ZIP', e); }
  sZipBusy = false;
}
function streckeSichern(){
  if (!sItems.length) return toast('Noch keine Abschüsse erfasst.');
  if (!sZip) { toast(sZipBusy ? 'Sicherung wird vorbereitet – gleich nochmal tippen.' : 'Sicherung fehlgeschlagen.'); if (!sZipBusy) prepZip(); return; }
  if (navigator.canShare && navigator.canShare({files:[sZip]}))
    navigator.share({files:[sZip], title:sZip.name}).catch(e => { if (e.name !== 'AbortError') toast('Sichern nicht möglich: ' + e.message); });
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(sZip); a.download = sZip.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
}
$('#sExport').onclick = streckeSichern;
$('#bStrecke').onclick = () => { showMenu(false); openOv('#strecke', true); renderStrecke().catch(e => toast('Strecke nicht lesbar: ' + e.message)); kAbgleich(); };

