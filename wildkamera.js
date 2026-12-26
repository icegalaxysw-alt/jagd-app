/* Modul „Wildkamera“ (nur Admin): Kamera-Standorte auf der Karte setzen/verschieben/löschen und die per Mail
   eingegangenen Fotos (Tabelle kamera_fotos) einem Standort zuordnen. Noch ohne Prognose/Ampel (spätere Stufe,
   siehe PLAN-Wildkamera.md). Local-first wie die anderen Module, aber ohne updated_at-Spalten in den Tabellen:
   Änderungen laufen als Warteschlange (wie bei Kirrmeldungen), nach dem Abschicken gewinnt der volle Neu-Abruf. */
(() => {
'use strict';
const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

/* ---------- Speicher ---------- */
const LS = 'wildkamera.v1';
const EMPTY = () => ({user:null, admin:false, kamera_standorte:[], kamera_fotos:[], queue:[]});
let WK = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) WK = Object.assign(WK, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(WK)); } catch(e) { toast('Speicher voll – nicht gesichert.', 5000); } };

const liveStandorte = () => WK.kamera_standorte.filter(s => !s.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
const standort = id => WK.kamera_standorte.find(s => s.id === id);
const fmtZeit = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('de-DE') + ' ' + d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}); };

function wkChange(table, id, values, insert){
  // Standorte/Fotos liegen lokal schon als Platzhalter vor (Marker beim Antippen, Fotos vom Abgleich):
  // vorhandenen Eintrag aktualisieren statt doppelt anzulegen.
  const vorhanden = WK[table].find(r => r.id === id);
  if (vorhanden) Object.assign(vorhanden, values); else WK[table].push({deleted:false, ...values});
  WK.queue.push({table, id, insert:!!insert, values});
  save(); queueSync(700);
}

/* ---------- Kameraname → Standort ---------- */
// Der Bildstreifen liefert den Namen ohne Umlaute und mit Kürzel: „MULLERSACKE AA“ = Standort „Müllersacke“.
const ohneKuerzel = n => String(n || '').trim().replace(/(^|\s+)AA$/i, '');
const kameraKey = n => ohneKuerzel(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fotoKey = f => f.testfoto === 'true' ? '' : kameraKey(f.kamera);
const zugeordnet = f => { const s = f.kamera_standort_id && standort(f.kamera_standort_id); return !!s && !s.deleted; };
const gleichesRevier = (s, f) => !s.revier || !f.revier || s.revier === f.revier;
// Zuerst zählt der Name des Standorts, sonst die neueste vorhandene Zuordnung derselben Kamera (z. B. nach Umbenennen).
function standortFuer(f){
  const key = fotoKey(f); if (!key) return null;
  const s = liveStandorte().find(x => !x._neu && gleichesRevier(x, f) && kameraKey(x.name) === key);
  if (s) return s.id;
  const v = WK.kamera_fotos.filter(x => fotoKey(x) === key && x.revier === f.revier && zugeordnet(x))
    .sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''))[0];
  return v ? v.kamera_standort_id : null;
}
const versucht = new Set();   // je Sitzung nur einmal, falls die Datenbank ablehnt
function autoZuordnen(){
  for (const f of WK.kamera_fotos) {
    if (zugeordnet(f)) continue;
    const id = standortFuer(f);
    if (!id || versucht.has(f.id + id)) continue;
    versucht.add(f.id + id);
    wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
  }
}
// Kameras mit Namen, aber ohne Standort
function offeneKameras(){
  const m = new Map();
  for (const f of WK.kamera_fotos) {
    const key = fotoKey(f); if (!key || zugeordnet(f) || standortFuer(f)) continue;
    const k = f.revier + '|' + key;
    if (!m.has(k)) m.set(k, {k, key, revier:f.revier, name:ohneKuerzel(f.kamera), n:0});
    m.get(k).n++;
  }
  return [...m.values()];
}
function drawOffen(){
  const o = offeneKameras(), b = $('#wkOffen');
  b.hidden = !o.length;
  b.textContent = o.length === 1 ? `📷 ${o[0].name}: noch nicht zugeordnet` : `📷 ${o.length} Kameras noch nicht zugeordnet`;
}

/* ---------- Abgleich ---------- */
let syncing = false, again = false, syncErr = null, timer;
function queueSync(ms){ clearTimeout(timer); timer = setTimeout(sync, ms); }
function status(){
  const n = WK.queue.length, b = $('#wkSync'); if (!b) return;
  b.textContent = !navigator.onLine || !sb ? `📴 offline${n ? ' · nur auf dem Gerät' : ''}`
    : syncing ? '☁️ gleicht ab…' : syncErr ? '⚠️ Fehler' : n ? '☁️ ausstehend' : '☁️ synchronisiert';
  b.title = syncErr || 'Jetzt abgleichen';
}
async function sync(){
  if (!sb || !WK.user || !navigator.onLine) return status();
  if (syncing) { again = true; return; }
  syncing = true; status();
  try {
    while (WK.queue.length) {
      const op = WK.queue[0];
      const {error} = await (op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id));
      if (error) {
        if (!/^(22|23|42501)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      WK.queue.shift(); save();
    }
    const me = await sb.from('mitglieder').select('rolle').eq('user_id', WK.user).maybeSingle();
    if (me.error) throw me.error;
    WK.admin = !!me.data && me.data.rolle === 'admin';
    save(); gate();
    if (WK.admin) {
      const res = await Promise.all([sb.from('kamera_standorte').select('id,revier,name,lat,lng,deleted'),
        sb.from('kamera_fotos').select('id,revier,kamera_standort_id,aufnahme_zeit,wildart,foto_pfad,kamera:rohdaten->>kamera,testfoto:rohdaten->>testfoto').order('aufnahme_zeit', {ascending:false}).limit(300)]);
      const bad = res.find(r => r.error); if (bad) throw bad.error;
      const neu = WK.kamera_standorte.filter(s => s._neu);
      [WK.kamera_standorte, WK.kamera_fotos] = res.map(r => r.data);
      WK.kamera_standorte.push(...neu);
      for (const op of WK.queue) {
        const row = WK[op.table].find(r => r.id === op.id);
        if (row) Object.assign(row, op.values); else if (op.insert) WK[op.table].push({deleted:false, ...op.values});
      }
      autoZuordnen();
      save(); urlCache.clear(); drawMap(); if (!$('#wkFotos').hidden) renderFotos();
    }
    syncErr = null;
  } catch(e) { console.warn('Wildkamera', e); syncErr = e.message || String(e); }
  syncing = false; status();
  if (again) { again = false; queueSync(300); }
}

/* ---------- Oberfläche: Menü und Rahmen ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
  #wkTop{position:absolute;z-index:1000;top:calc(8px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));
    right:calc(12px + env(safe-area-inset-right));max-width:460px;display:none}
  #wkTop h1{margin:0 0 6px;font:700 20px/1.2 var(--tf);background:#2e4a3a;color:#eef2ec;border-radius:12px;padding:8px 14px;
    box-shadow:0 4px 14px rgba(0,0,0,.35)}
  #wkBar{display:flex;gap:5px}
  #wkBar button{background:#2e4a3a;color:#eef2ec;border:1px solid #567a63;border-radius:10px;min-height:44px;padding:0 12px;font-size:14px;cursor:pointer}
  body.night #wkTop h1,body.night #wkBar button{background:#000;color:var(--fg);border-color:var(--line)}
  #wkSync,#wkOffen{margin-top:6px}
  #wkOffen[hidden]{display:none}
  body.wild #wkTop{display:block}
  body.wild #bar,body.wild .pills,body.wild #menu,body.wild #panel{display:none}
  body.wkplace .stand-ic{pointer-events:none!important}   /* Kamera auch direkt neben/auf einen Ansitz setzen */
  body.wild .leaflet-top,body.wild #toast,body.wild #install{top:calc(100px + env(safe-area-inset-top))}
  #wkDraw{position:absolute;z-index:1100;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:420px;margin:auto;
    background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;display:grid;gap:8px}
  #wkDraw[hidden]{display:none}
  #wbWild[hidden]{display:none!important}
  .wkic{width:30px;height:30px;border-radius:50%;background:#2e4a3a;border:2px solid #fff;color:#fff;font-size:16px;
    display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}
  .wklbl{position:absolute;left:34px;top:4px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;padding:2px 6px;border-radius:6px;white-space:nowrap}
  #wkSheet .sp{min-width:0}
  #wkFotos .foto{width:76px;height:76px;object-fit:cover;border-radius:10px;flex:none;background:var(--panel2)}
  #wkFotos img.foto{cursor:zoom-in}
  #wkFotos select{font:inherit;font-size:15px;color:var(--fg);background:var(--panel2);border:1px solid var(--line);border-radius:10px;min-height:38px;padding:0 8px;margin-top:4px;max-width:100%}
  #wkGross{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;padding:20px}
  #wkGross.show{display:flex}
  #wkGross img{max-width:100%;max-height:100%;border-radius:8px}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="wkTop">
  <h1>Wildkamera</h1>
  <div id="wkBar">
    <button type="button" data-a="neu">Neuer Standort</button>
    <button type="button" data-a="fotos">Fotos</button>
    <button type="button" data-a="fertig">Fertig</button>
  </div>
  <button id="wkSync" class="pill">…</button>
  <button id="wkOffen" class="pill" type="button" hidden></button>
</div>
<div id="wkSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body sp"></div></div></div>
<div id="wkDraw" hidden><div id="wkDrawText"></div><div class="seg"><button type="button" class="on" data-a="stop">Fertig</button></div></div>
<div id="wkFotos" class="ov" hidden>
  <div class="sh">
    <div class="sh-head"><h2>Wildkamera-Fotos</h2><button class="x" type="button" data-close aria-label="Schließen">×</button></div>
    <div id="wkFFilter" class="row"><select id="wkFFStandort"></select><select id="wkFFWildart"></select></div>
    <div id="wkFOffen"></div>
    <div id="wkFList"></div>
  </div>
</div>
<div id="wkGross"><img alt=""></div>`);
$('#bHunt').insertAdjacentHTML('afterend', '<button id="bWild" role="menuitem" hidden>Wildkamera <small>Admin</small></button>');
const gate = () => { $('#bWild').hidden = !WK.admin; if (!WK.admin && active) setActive(false); };

/* ---------- Karte ---------- */
const group = L.featureGroup();
const markers = new Map();
let active = false, mode = null, moving = null;
const ll = p => [+p.lat.toFixed(6), +p.lng.toFixed(6)];

function drawMap(){
  drawOffen();
  if (moving) return;
  group.clearLayers(); markers.clear();
  for (const s of liveStandorte()) {
    if (s.lat == null || s.lng == null) continue;
    const m = L.marker([s.lat, s.lng], {pmIgnore:true, zIndexOffset:1000, icon:L.divIcon({className:'wkic', iconSize:[30,30], iconAnchor:[15,15],
      html:`📷<div class="wklbl">${esc(s.name || 'ohne Namen')}</div>`})}).addTo(group);
    m.on('click', () => { if (mode) map.fire('click', {latlng:m.getLatLng()}); else if (!moving) openStandort(s.id); });
    markers.set(s.id, m);
  }
}
map.on('click', e => {
  if (!active || !mode) return;
  const p = ll(e.latlng), k = mode.kamera;
  stopMode();
  const id = newId();
  if (k) {   // unbekannte Kamera: Name steht schon fest, alle ihre Fotos gleich mit zuordnen
    const name = k.name.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()).slice(0, 60);
    wkChange('kamera_standorte', id, {id, name, lat:p[0], lng:p[1], ...(k.revier ? {revier:k.revier} : {})}, true);
    for (const f of WK.kamera_fotos.filter(x => fotoKey(x) === k.key && x.revier === k.revier && !zugeordnet(x)))
      wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
    drawMap(); openStandort(id);
    return toast(`„${name}“ gesetzt, Fotos zugeordnet. Den Namen kannst du hier ändern.`, 4000);
  }
  // name ist in der Datenbank Pflicht (nicht leer): lokal anlegen, erst mit Namen hochladen.
  WK.kamera_standorte.push({id, name:'', lat:p[0], lng:p[1], deleted:false, _neu:true});
  save(); drawMap(); openStandort(id);
});
function startMode(kamera){ closeSheet(); $('#wkFotos').hidden = true; mode = {type:'neu', kamera}; map.doubleClickZoom.disable(); drawBar(); }
function stopMode(){ mode = null; map.doubleClickZoom.enable(); drawBar(); }
function drawBar(){
  $('#wkDraw').hidden = !mode; document.body.classList.toggle('wkplace', !!mode);
  $('#wkDrawText').textContent = mode && mode.kamera ? `Wo hängt „${mode.kamera.name}“? Stelle auf der Karte antippen.` : 'Neuen Standort antippen.';
}
$('#wkDraw').onclick = e => { if (e.target.dataset.a === 'stop') stopMode(); };
L.DomEvent.disableClickPropagation($('#wkDraw'));

/* ---------- Standort-Blatt ---------- */
function closeSheet(){ $('#wkSheet').hidden = true; }
function openStandort(id){
  const s = standort(id); if (!s) return closeSheet();
  const sh = $('#wkSheet'); sh.querySelector('h2').textContent = 'Kamera-Standort';
  const body = sh.querySelector('.body');
  body.innerHTML = `<label>Name<input data-n maxlength="60"></label>
    <div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>`;
  body.querySelector('[data-n]').value = s.name || '';
  body.querySelector('[data-n]').onchange = e => {
    const name = e.target.value.trim();
    const cur = standort(id); if (!cur) return;
    if (!name) return toast('Bitte einen Namen eingeben.');
    if (cur._neu) { delete cur._neu; wkChange('kamera_standorte', id, {id, name, lat:cur.lat, lng:cur.lng}, true); }
    else wkChange('kamera_standorte', id, {name});
    autoZuordnen(); drawMap();
  };
  body.querySelector('[data-move]').onclick = () => {
    const m = markers.get(id); if (!m) return; moving = id; sh.hidden = true; m.dragging.enable(); map.panTo(m.getLatLng());
    toast('Standort an die neue Stelle ziehen.', 4000);
    m.once('dragend', () => {
      const [lat, lng] = ll(m.getLatLng()); moving = null;
      const cur = standort(id);
      if (cur && cur._neu) { Object.assign(cur, {lat, lng}); save(); } else wkChange('kamera_standorte', id, {lat, lng});
      drawMap();
    });
  };
  armButton(body.querySelector('[data-rm]'), 'Wirklich entfernen?', () => {
    const cur = standort(id);
    if (cur && cur._neu) { WK.kamera_standorte = WK.kamera_standorte.filter(x => x.id !== id); save(); }
    else wkChange('kamera_standorte', id, {deleted:true});
    drawMap(); closeSheet();
  });
  sh.hidden = false;
}
$('#wkSheet .x').onclick = closeSheet;

/* ---------- Fotoliste ---------- */
let wkFilterStandort = '', wkFilterWildart = '';
const urlCache = new Map();
async function fotoUrls(paths){
  const fehlend = paths.filter(p => p && !urlCache.has(p));
  if (fehlend.length && sb) {
    try {
      const {data, error} = await sb.storage.from('kamera-fotos').createSignedUrls(fehlend, 3600);
      if (!error) for (const r of data) if (r.signedUrl) urlCache.set(r.path, r.signedUrl);
    } catch(e) { console.warn('Wildkamera Fotos', e); }
  }
}
const WILDARTEN = ['Reh', 'Rotwild', 'Damwild', 'Schwarzwild', 'Fuchs', 'Dachs', 'Marder', 'Marderhund', 'Waschbär', 'Hase', 'Mensch', 'Fahrzeug', 'Fehlauslöser'];
async function renderFotos(){
  const alle = WK.kamera_fotos.slice().sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''));
  const sOpts = ['<option value="">Alle Standorte</option>', `<option value="-"${wkFilterStandort === '-' ? ' selected' : ''}>Nicht zugeordnet</option>`].concat(liveStandorte().map(s =>
    `<option value="${esc(s.id)}"${s.id === wkFilterStandort ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
  $('#wkFFStandort').innerHTML = sOpts.join('');
  const wOpts = ['<option value="">Alle Wildarten</option>'].concat(WILDARTEN.map(w =>
    `<option value="${esc(w)}"${w === wkFilterWildart ? ' selected' : ''}>${esc(w)}</option>`));
  $('#wkFFWildart').innerHTML = wOpts.join('');
  $('#wkFFStandort').onchange = e => { wkFilterStandort = e.target.value; renderFotos(); };
  $('#wkFFWildart').onchange = e => { wkFilterWildart = e.target.value; renderFotos(); };
  const list = alle.filter(f =>
    (!wkFilterStandort || (wkFilterStandort === '-' ? !zugeordnet(f) : f.kamera_standort_id === wkFilterStandort)) &&
    (!wkFilterWildart || f.wildart === wkFilterWildart));
  const offen = offeneKameras();
  $('#wkFOffen').innerHTML = offen.map((o, i) => `<div class="kitem"><div class="i"><b>${esc(o.name)}</b> · noch nicht zugeordnet · ${o.n} ${o.n === 1 ? 'Foto' : 'Fotos'}
    <div class="acts"><button type="button" class="del" data-setz="${i}">Auf der Karte setzen</button></div></div></div>`).join('');
  $('#wkFOffen').querySelectorAll('[data-setz]').forEach(b => b.onclick = () => startMode(offen[+b.dataset.setz]));
  await fotoUrls(list.map(f => f.foto_pfad));
  $('#wkFList').innerHTML = list.map(f => {
    const url = urlCache.get(f.foto_pfad);
    const img = url ? `<img class="foto" src="${esc(url)}" alt="">` : '<div class="foto"></div>';
    const opts = (zugeordnet(f) ? [] : ['<option value="">– nicht zugeordnet –</option>']).concat(liveStandorte().map(s =>
      `<option value="${esc(s.id)}"${s.id === f.kamera_standort_id ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
    const wopts = ['<option value="">– Wildart wählen/korrigieren –</option>'].concat(WILDARTEN.map(w =>
      `<option value="${esc(w)}"${w === f.wildart ? ' selected' : ''}>${esc(w)}</option>`));
    return `<div class="kitem">${img}<div class="i"><b>${esc(fmtZeit(f.aufnahme_zeit))}</b>${f.wildart ? ' · ' + esc(f.wildart) : ''}
      <select class="wkStandort" data-id="${esc(f.id)}">${opts.join('')}</select>
      <select class="wkWildart" data-id="${esc(f.id)}">${wopts.join('')}</select>
      <div class="acts"><button type="button" class="del" data-del="${esc(f.id)}">Löschen</button></div></div></div>`;
  }).join('') || `<div class="hint">${alle.length ? 'Keine Fotos für diesen Filter.' : 'Noch keine Fotos.'}</div>`;
  $('#wkFList').querySelectorAll('select.wkStandort').forEach(sel => sel.onchange = () => {
    wkChange('kamera_fotos', sel.dataset.id, {kamera_standort_id:sel.value || null});
    autoZuordnen(); drawOffen(); renderFotos();   // gilt gleich für alle offenen Fotos derselben Kamera
  });
  $('#wkFList').querySelectorAll('select.wkWildart').forEach(sel => sel.onchange = () => wkChange('kamera_fotos', sel.dataset.id, {wildart:sel.value || null}));
  $('#wkFList').querySelectorAll('img.foto').forEach(im => {
    im.onclick = () => { $('#wkGross img').src = im.src; $('#wkGross').classList.add('show'); };
  });
  $('#wkFList').querySelectorAll('[data-del]').forEach(btn => armButton(btn, 'Wirklich löschen?', () => wkDeleteFoto(btn.dataset.del)));
}
$('#wkGross').onclick = () => { $('#wkGross').classList.remove('show'); $('#wkGross img').src = ''; };

async function wkDeleteFoto(id){
  const f = WK.kamera_fotos.find(x => x.id === id);
  if (!f) return;
  WK.kamera_fotos = WK.kamera_fotos.filter(x => x.id !== id);
  save(); drawOffen(); renderFotos();
  if (!sb) return;
  try {
    if (f.foto_pfad) await sb.storage.from('kamera-fotos').remove([f.foto_pfad]);
    const {error} = await sb.from('kamera_fotos').delete().eq('id', id);
    if (error) console.warn('Wildkamera Foto löschen', error);
  } catch(e) { console.warn('Wildkamera Foto löschen', e); }
}
$('#wkFotos [data-close]').onclick = () => { $('#wkFotos').hidden = true; };

/* ---------- Modus ---------- */
function setActive(onOff){
  RW.prepare(); closeSheet(); if (mode) stopMode(); moving = null;
  active = onOff;
  document.body.classList.toggle('wild', onOff);
  // Ansitze, Grenzen und Wind bleiben sichtbar (gleiche Karte wie die Ansitzkarte), Kameras kommen nur dazu.
  if (onOff) {
    group.addTo(map); drawMap();
    if (group.getLayers().length && !group.getLayers().some(m => map.getBounds().contains(m.getLatLng())))
      map.fitBounds(group.getBounds(), {padding:[40, 40], maxZoom:17});
    queueSync(100);
  }
  else map.removeLayer(group);
  status();
}
$('#bWild').onclick = () => { RW.showMenu(false); setActive(true); };
$('#wkBar').onclick = e => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'neu') startMode();
  else if (a === 'fotos') { renderFotos(); $('#wkFotos').hidden = false; }
  else if (a === 'fertig') setActive(false);
};
$('#wkOffen').onclick = () => { renderFotos(); $('#wkFotos').hidden = false; };
$('#wkSync').onclick = () => { syncErr = null; sync(); };

/* ---------- Konto ---------- */
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== WK.user)) {
    if (active) setActive(false);
    WK = EMPTY(); WK.user = id; save(); gate();
  }
  if (id) queueSync(700);
}, 0));
addEventListener('online', () => queueSync(700));
addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync(700); });
setInterval(() => { if (active && document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);
gate(); status();
})();
